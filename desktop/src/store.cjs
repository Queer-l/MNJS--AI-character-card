const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const { createStoreWithStorage } = require('../../shared/core/store.mjs');

function createStore(file, encryption) {
  return createStoreWithStorage({
    read: () => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null,
    write: content => {
      const temp = `${file}.${randomUUID()}.tmp`;
      try {
        fs.writeFileSync(temp, content, { mode: 0o600, flush: true });
        fs.renameSync(temp, file);
      } finally {
        fs.rmSync(temp, { force: true });
      }
    }
  }, {
    isEncryptionAvailable: () => encryption.isEncryptionAvailable() && encryption.getSelectedStorageBackend?.() !== 'basic_text',
    encrypt: key => encryption.encryptString(key).toString('base64'),
    decrypt: secret => encryption.decryptString(Buffer.from(secret, 'base64'))
  }, randomUUID);
}

module.exports = { createStore };
