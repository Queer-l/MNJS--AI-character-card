import { createStoreWithStorage, field } from './core/store.mjs';
import { registerBuiltinSkills } from './core/skills.mjs';
import builtinSkillFiles from './core/android-skills.mjs';
import { createWorkspace } from './core/workspace.mjs';
import { normalizeUsage } from './core/model-usage.mjs';
import { fromBase64, toBase64 } from './core/formats.mjs';
import bundled from './core/android-plugins.mjs';

import { extractStreamingReply, plainReplyText } from './core/stream-reply.mjs';

function initializePlatform() {
  const native = window.DZMMNative;

  function access(action, value = null) {
    const response = JSON.parse(native.access(action, JSON.stringify(value)));
    if (response.error) throw new Error(response.error);
    return response.value;
  }

  const store = createStoreWithStorage({
    read: () => access('read'),
    write: content => access('write', content),
    readDrafts: () => access('readDrafts'),
    writeDrafts: content => access('writeDrafts', content)
  }, {
    isEncryptionAvailable: () => true,
    encrypt: key => access('encrypt', key),
    decrypt: secret => access('decrypt', secret)
  }, () => crypto.randomUUID());

  function saveImage(file) {
    const name = field(file.name, '图片文件名', 255);
    const bytes = new Uint8Array(file.bytes);
    let binary = '';
    for (let start = 0; start < bytes.length; start += 8192) {
      binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
    }
    const response = JSON.parse(native.saveRoleImage(name, btoa(binary)));
    if (response.error) throw new Error(response.error);
    return response.value;
  }

  const requests = new Map();
  window.dzmmModelResult = (id, response) => {
    const pending = requests.get(id);
    if (!pending) return;
    requests.delete(id);
    Object.assign(pending.usage, normalizeUsage(response.usage));
    if (response.error) {
      if (pending.onDelta && response.tail) {
        const raw = pending.raw + response.tail;
        const text = pending.plain ? plainReplyText(raw) : extractStreamingReply(raw);
        if (text) pending.onDelta(text, true);
      }
      pending.reject(new Error(response.error));
    } else {
      pending.resolve(response.value);
    }
  };

  window.dzmmModelDelta = (id, chunk) => {
    const pending = requests.get(id);
    if (!pending?.onDelta) return;
    pending.raw += chunk;
    const reply = pending.plain ? plainReplyText(pending.raw) : extractStreamingReply(pending.raw);
    if (reply && reply !== pending.last) pending.onDelta(pending.last = reply);
  };

  function modelRequest(payload, timeout, onDelta) {
    const id = crypto.randomUUID();
    const usage = {};
    const result = new Promise((resolve, reject) => {
      requests.set(id, { resolve, reject, onDelta, usage, plain: payload.plainReply, raw: '' });
      try { native.model(id, JSON.stringify({ ...payload, previewReply: !!onDelta }), timeout); }
      catch (error) { requests.delete(id); reject(error); }
    });
    return { result, usage, cancel: () => native.cancel(id) };
  }

  function saveFile(startSave) {
    return new Promise((resolve, reject) => {
      if (window.dzmmFileSaved) {
        reject(new Error('已有文件正在保存'));
        return;
      }
      window.dzmmFileSaved = (saved, error) => {
        delete window.dzmmFileSaved;
        if (error) reject(new Error(error));
        else resolve(saved);
      };
      try {
        startSave();
      } catch (error) {
        delete window.dzmmFileSaved;
        reject(error);
      }
    });
  }

  async function rolePortrait(role) {
    const key = role.cover?.key;
    if (typeof key !== 'string') return null;
    const image = new Image();
    if (/^preset:avatars\/[a-z-]+\.svg$/.test(key)) image.src = '/presets/' + key.slice(7);
    else if (/^[a-f0-9]{64}\.(png|jpg)$/.test(key)) image.src = '/role-images/' + key;
    else return null;
    try {
      await image.decode();
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 160 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.8);
    } catch { return null; }
  }

  let listener;
  const workspace = createWorkspace({
    townMap: window.townMap,
    store, modelRequest, saveImage,
    imageRequest: (config, timeout) => {
      const request = modelRequest({ ...config, drawing: true }, timeout);
      return { cancel: request.cancel, result: request.result.then(raw => {
        const response = JSON.parse(raw);
        if (response.error) throw new Error(response.error);
        return response.value;
      }) };
    },
    saveArtFile: (filename, bytes) => saveFile(() => native.saveArtwork(filename, toBase64(bytes))),
    writeImageBytes: (key, bytes) => saveImage({ name: key, bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }),
    saveText: (filename, text) => saveFile(() => native.saveNovelText(filename, text)),
    saveRolePng: (filename, bytes) => saveFile(() => native.saveRolePng(filename, toBase64(bytes))),
    readImageBytes: key => fromBase64(access('readImage', key)),
    notify: update => listener?.(update),
    plugins: { platform: 'android', bundled, rolePortrait, launch: plugin => native.openPlugin(plugin.name, plugin.document) }
  });
  const actions = {
    pluginPlatform: 'android',
    setBattleLandscape: active => native.setBattleLandscape(active),
    roleImageAccept: 'image/png,image/jpeg,image/webp,image/heic,image/heif',
    roleImageUrl: key => '/role-images/' + encodeURIComponent(key),
    onGeneration: callback => { listener = callback; }
  };
  workspace.register((name, action) => {
    actions[name] = async (...args) => {
      try { return { value: await action(...args) }; }
      catch (error) { return { error: error.message }; }
    };
  });
  window.desk = actions;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) workspace.flushDrafts();
  });
}

registerBuiltinSkills(builtinSkillFiles);
initializePlatform();
await import('./ui.js');
