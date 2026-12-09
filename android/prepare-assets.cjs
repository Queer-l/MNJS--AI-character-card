const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = process.argv[2];
const source = (...parts) => path.join(root, 'desktop', ...parts);
const read = file => fs.readFileSync(file, 'utf8');
const write = (file, text) => fs.writeFileSync(path.join(output, file), text);
const web = path.join(output, 'web');
const roles = path.join(output, 'roles');
const rolePack = source('role-packs', 'dzmm-popular');
fs.mkdirSync(web, { recursive: true });
fs.mkdirSync(roles, { recursive: true });

let html = read(source('src', 'index.html'));
html = html.replace('img-src \'self\' role-image:', 'img-src \'self\'')
  .replace('<script src="ui.js"', '<link rel="stylesheet" href="mobile.css">\n  <script src="platform.js" defer></script>\n  <script src="ui.js"');
write('web/index.html', html);
for (const name of ['ui.js', 'style.css', 'mnjs-icon.svg']) fs.copyFileSync(source('src', name), path.join(web, name));
fs.copyFileSync(path.join(__dirname, 'web', 'mobile.css'), path.join(web, 'mobile.css'));

const store = read(source('src', 'store.cjs'))
  .replace(/^(?:const .* = require\('node:[^']+'\);\r?\n)+/, '')
  .replace(/function createStore\(file, encryption\) \{[\s\S]*?(?=function createStoreWithStorage)/, '');
const workspace = read(source('src', 'workspace.cjs')).replace(/^const .*require\(.*\);\r?\n/, '');
const attachment = read(source('src', 'main.cjs')).match(/function saveAttachment\(file\) \{[\s\S]*?\n\}/)[0];
const platform = read(path.join(__dirname, 'web', 'platform.js'));
const stripExport = script => script.replace(/^module\.exports\s*=.*$/m, '');
write('web/platform.js', [
  '(() => {',
  stripExport(store),
  'const maxJsonBytes = 128 * 1024;',
  attachment,
  stripExport(workspace),
  platform,
  '})();'
].join('\n'));

let pack = { roles: [] };
if (process.argv[3] === '--include-local-roles') {
  pack = JSON.parse(read(path.join(rolePack, 'roles.json')));
  const selected = new Set(JSON.parse(read(path.join(__dirname, 'starter-roles.json'))));
  pack.roles = pack.roles.filter(role => selected.has(role.source.id));
  if (pack.roles.length !== selected.size) throw new Error('A selected role was not found in the desktop pack');
  fs.mkdirSync(path.join(roles, 'images'), { recursive: true });
  for (const role of pack.roles) {
    if (role.cover) fs.copyFileSync(path.join(rolePack, role.cover), path.join(roles, role.cover));
  }
}
write('roles/roles.json', JSON.stringify(pack));
