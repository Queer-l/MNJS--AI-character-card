import { createStoreWithStorage, field } from './core/store.mjs';
import { createWorkspace } from './core/workspace.mjs';
import { fromBase64, toBase64 } from './core/formats.mjs';
import bundled from './core/android-plugins.mjs';

import { extractStreamingReply } from './core/stream-reply.mjs';

function initializePlatform() {
  const native = window.DZMMNative;

  function access(action, value = null) {
    const response = JSON.parse(native.access(action, JSON.stringify(value)));
    if (response.error) throw new Error(response.error);
    return response.value;
  }

  const store = createStoreWithStorage({
    read: () => access('read'),
    write: content => access('write', content)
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
    if (response.error) pending.reject(new Error(response.error));
    else pending.resolve(response.value);
  };

  window.dzmmModelDelta = (id, chunk) => {
    const pending = requests.get(id);
    if (!pending?.onDelta) return;
    pending.raw += chunk;
    const reply = extractStreamingReply(pending.raw);
    if (reply && reply !== pending.last) pending.onDelta(pending.last = reply);
  };

  function modelRequest(payload, timeout, onDelta) {
    const id = crypto.randomUUID();
    const result = new Promise((resolve, reject) => {
      requests.set(id, { resolve, reject, onDelta, raw: '' });
      try { native.model(id, JSON.stringify({ ...payload, previewReply: !!onDelta }), timeout); }
      catch (error) { requests.delete(id); reject(error); }
    });
    return { result, cancel: () => native.cancel(id) };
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

  let listener;
  const workspace = createWorkspace({
    store, modelRequest, saveImage,
    saveText: (filename, text) => saveFile(() => native.saveNovelText(filename, text)),
    saveRolePng: (filename, bytes) => saveFile(() => native.saveRolePng(filename, toBase64(bytes))),
    readImageBytes: key => fromBase64(access('readImage', key)),
    notify: update => listener?.(update),
    plugins: { platform: 'android', bundled, launch: plugin => native.openPlugin(plugin.name, plugin.document) }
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

initializePlatform();
await import('./ui.js');
