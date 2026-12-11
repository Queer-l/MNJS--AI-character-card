const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = process.argv[2];
const source = (...parts) => path.join(root, 'desktop', ...parts);
const read = file => fs.readFileSync(file, 'utf8');
const write = (file, text) => fs.writeFileSync(path.join(output, file), text);
const web = path.join(output, 'web');
fs.mkdirSync(web, { recursive: true });

let html = read(source('src', 'index.html'));
html = html.replace('img-src \'self\' role-image:', 'img-src \'self\'')
  .replace('<script src="ui.js"', '<link rel="stylesheet" href="mobile.css">\n  <script src="platform.js" defer></script>\n  <script src="ui.js"');
write('web/index.html', html);
for (const name of ['ui.js', 'style.css', 'mnjs-icon.svg']) fs.copyFileSync(source('src', name), path.join(web, name));
const bgmSource = source('src', 'bgm');
if (fs.existsSync(bgmSource)) {
  const bgmDest = path.join(web, 'bgm');
  fs.mkdirSync(bgmDest, { recursive: true });
  for (const name of fs.readdirSync(bgmSource)) fs.copyFileSync(path.join(bgmSource, name), path.join(bgmDest, name));
}
const presetsSource = source('src', 'presets');
if (fs.existsSync(presetsSource)) {
  for (const sub of ['avatars', 'backgrounds']) {
    const srcSub = path.join(presetsSource, sub);
    if (!fs.existsSync(srcSub)) continue;
    const dstSub = path.join(web, 'presets', sub);
    fs.mkdirSync(dstSub, { recursive: true });
    for (const name of fs.readdirSync(srcSub)) fs.copyFileSync(path.join(srcSub, name), path.join(dstSub, name));
  }
}
fs.copyFileSync(path.join(__dirname, 'web', 'mobile.css'), path.join(web, 'mobile.css'));

const store = read(source('src', 'store.cjs'))
  .replace(/^(?:const .* = require\('node:[^']+'\);\r?\n)+/, '')
  .replace(/function createStore\(file, encryption\) \{[\s\S]*?(?=function createStoreWithStorage)/, '');
const formats = read(source('src', 'formats.cjs'));
const workspace = read(source('src', 'workspace.cjs'))
  .replace(/^(?:const [\s\S]*?require\(.*\);\r?\n)+/, '');
const attachment = read(source('src', 'main.cjs')).match(/function saveAttachment\(file\) \{[\s\S]*?\n\}/)[0];
const platform = read(path.join(__dirname, 'web', 'platform.js'));
const stripExport = script => script.replace(/^module\.exports\s*=[\s\S]*?;\s*$/m, '');
write('web/platform.js', [
  '(() => {',
  stripExport(store),
  stripExport(formats),
  'const maxJsonBytes = 128 * 1024;',
  attachment,
  stripExport(workspace),
  platform,
  '})();'
].join('\n'));
