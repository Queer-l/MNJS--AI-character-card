/**
 * @file 开发环境本地角色包自动导入器。
 * 从 desktop/role-packs/dzmm-popular 导入尚未导入且未被用户手动删除的预置角色卡。
 */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

/**
 * 导入本地打包的角色卡与封面图（仅在 manifest 存在时执行）。
 * @param {object} store 工作区 Store 实例
 * @param {string} assetDirectory role-images 目录路径
 */
function importBundledRoles(store, assetDirectory) {
  const directory = path.join(__dirname, '../role-packs/dzmm-popular');
  const manifest = path.join(directory, 'roles.json');
  if (!fs.existsSync(manifest)) return;
  const pack = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const snapshot = store.snapshot();
  const imported = new Set([
    ...snapshot.roles.map(role => role.source?.id).filter(Boolean),
    ...snapshot.deletedRoleSources
  ]);
  for (const entry of pack.roles) {
    if (imported.has(entry.source.id)) continue;
    let cover = null;
    if (entry.cover) {
      const bytes = fs.readFileSync(path.join(directory, entry.cover));
      const key = createHash('sha256').update(bytes).digest('hex') + '.png';
      const target = path.join(assetDirectory, key);
      if (!fs.existsSync(target)) fs.writeFileSync(target, bytes, { flag: 'wx' });
      cover = { key, name: path.basename(entry.cover) };
    }
    store.saveRole({ ...entry, cover });
    imported.add(entry.source.id);
  }
}

module.exports = { importBundledRoles };
