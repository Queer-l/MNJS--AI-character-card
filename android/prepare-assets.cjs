const fs = require('node:fs');
const path = require('node:path');

const shared = path.resolve(__dirname, '../shared');
const web = path.resolve(process.argv[2], 'web');
fs.mkdirSync(web, { recursive: true });

for (const name of ['ui.js', 'roulette-tree.js', 'roulette-ui.js', 'werewolf-ui.js', 'undercover-ui.js', 'battle-ui.js', 'battle-meadow.png', 'style.css', 'mnjs-icon.svg', 'bgm', 'presets']) {
  fs.cpSync(path.join(shared, 'web', name), path.join(web, name), { recursive: true });
}
fs.cpSync(path.join(shared, 'core'), path.join(web, 'core'), { recursive: true });
for (const name of ['mobile.css', 'platform.mjs']) {
  fs.copyFileSync(path.join(__dirname, 'web', name), path.join(web, name));
}

const html = fs.readFileSync(path.join(shared, 'web/index.html'), 'utf8');
const desktopEntry = '<script src="ui.js" defer></script>';
const androidEntry = '<link rel="stylesheet" href="mobile.css">\n  <script type="module" src="platform.mjs"></script>';
if (!html.includes(desktopEntry)) throw new Error('Shared HTML is missing its UI entry point.');
fs.writeFileSync(path.join(web, 'index.html'), html
  .replace("img-src 'self' role-image:", "img-src 'self'")
  .replace(desktopEntry, androidEntry));
