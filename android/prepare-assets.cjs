const fs = require('node:fs');
const path = require('node:path');

const shared = path.resolve(__dirname, '../shared');
const web = path.resolve(process.argv[2], 'web');
fs.mkdirSync(web, { recursive: true });
fs.copyFileSync(path.join(__dirname, '../LICENSE'), path.resolve(process.argv[2], 'LICENSE-MNJS.txt'));

for (const name of ['launch.js', 'reading.js', 'art-ui.js', 'ui.js', 'battle-meadow.png', 'style.css', 'mnjs-icon.svg', 'bgm', 'presets', 'plugins/games', 'plugins/images']) {
  fs.cpSync(path.join(shared, 'web', name), path.join(web, name), { recursive: true });
}
fs.cpSync(path.join(shared, 'core'), path.join(web, 'core'), { recursive: true });
const pluginDirectory = path.join(shared, 'web', 'plugins', 'android');
const plugins = fs.readdirSync(pluginDirectory).filter(name => name.endsWith('.json'))
  .map(name => JSON.parse(fs.readFileSync(path.join(pluginDirectory, name), 'utf8')));
fs.writeFileSync(path.join(web, 'core', 'android-plugins.mjs'), 'export default ' + JSON.stringify(plugins) + ';\n');
for (const name of ['mobile.css', 'platform.mjs']) {
  fs.copyFileSync(path.join(__dirname, 'web', name), path.join(web, name));
}

const html = fs.readFileSync(path.join(shared, 'web/index.html'), 'utf8');
const desktopEntry = '<script src="ui.js" defer></script>';
const androidEntry = '<link rel="stylesheet" href="mobile.css">\n  <script type="module" src="platform.mjs"></script>';
if (!html.includes(desktopEntry)) throw new Error('Shared HTML is missing its UI entry point.');
const androidHtml = html
  .replace("img-src 'self' role-image:", "img-src 'self'")
  .replace(desktopEntry, androidEntry);

// A packaged script still returns 404 if the WebView cannot serve its path.
const activity = fs.readFileSync(path.join(__dirname, 'src/MainActivity.java'), 'utf8');
const scripts = new Set();
for (const group of activity.matchAll(/case\s+([^;{}]+?)\s*->\s*"text\/javascript";/g)) {
  for (const [, url] of group[1].matchAll(/"\/(.*?)"/g)) scripts.add(url);
}
// platform.mjs starts the UI by dynamic import, outside the HTML script list.
const entries = [...androidHtml.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(match => match[1]);
for (const entry of [...entries, 'ui.js']) {
  if (!fs.existsSync(path.join(web, entry))) throw new Error('Missing Android startup script: ' + entry);
  if (!scripts.has(entry)) throw new Error('WebView does not serve Android startup script: /' + entry);
}
fs.writeFileSync(path.join(web, 'index.html'), androidHtml);
