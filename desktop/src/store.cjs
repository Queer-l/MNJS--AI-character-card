/**
 * @file 桌面端本地持久化存储适配器。
 * 结合 Node.js 原子写盘（tmp + rename）与 Electron safeStorage 系统级加密，
 * 为 shared/core/store.mjs 提供平台存储与加解密能力。
 */
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const { createStoreWithStorage } = require('../../shared/core/store.mjs');

/**
 * 创建桌面端工作区 Store 实例。
 * @param {string} file workspace.json 绝对路径
 * @param {import('electron').SafeStorage} encryption Electron safeStorage 实例
 */
function createStore(file, encryption) {
  const drafts = file + '.drafts';
  const read = path => fs.existsSync(path) ? fs.readFileSync(path, 'utf8') : null;
  function write(path, content) {
    const temp = `${path}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temp, content, { mode: 0o600, flush: true });
      fs.renameSync(temp, path);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }
  return createStoreWithStorage({
    read: () => read(file),
    write: content => write(file, content),
    readDrafts: () => read(drafts),
    writeDrafts: content => write(drafts, content)
  }, {
    isEncryptionAvailable: () => encryption.isEncryptionAvailable() && encryption.getSelectedStorageBackend?.() !== 'basic_text',
    encrypt: key => encryption.encryptString(key).toString('base64'),
    decrypt: secret => encryption.decryptString(Buffer.from(secret, 'base64'))
  }, randomUUID);
}

module.exports = { createStore };
