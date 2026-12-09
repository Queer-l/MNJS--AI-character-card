(() => {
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

  const pack = JSON.parse(access('pack'));
  const snapshot = store.snapshot();
  const imported = new Set([
    ...snapshot.roles.map(role => role.source?.id),
    ...snapshot.deletedRoleSources
  ]);
  for (const entry of pack.roles) {
    if (imported.has(entry.source.id)) continue;
    const cover = entry.cover ? access('bundledImage', entry.cover) : null;
    store.saveRole({ ...entry, cover });
    imported.add(entry.source.id);
  }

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

  function modelRequest(payload, timeout) {
    const id = crypto.randomUUID();
    const result = new Promise((resolve, reject) => {
      requests.set(id, { resolve, reject });
      try { native.model(id, JSON.stringify(payload), timeout); }
      catch (error) { requests.delete(id); reject(error); }
    });
    return { result, cancel: () => native.cancel(id) };
  }

  let listener;
  const workspace = createWorkspace({
    store, modelRequest, saveImage, saveAttachment,
    saveText: (filename, text) => new Promise((resolve, reject) => {
      if (window.dzmmNovelSaved) {
        reject(new Error('已有小说正在保存'));
        return;
      }
      window.dzmmNovelSaved = (saved, error) => {
        delete window.dzmmNovelSaved;
        if (error) reject(new Error(error));
        else resolve(saved);
      };
      try {
        native.saveNovelText(filename, text);
      } catch (error) {
        delete window.dzmmNovelSaved;
        reject(error);
      }
    }),
    notify: update => listener?.(update)
  });
  const actions = {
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
})();
