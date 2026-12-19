import { field } from './store.mjs';
import { fromBase64, isPng, toBase64 } from './formats.mjs';

const platforms = { android: 'Android', pc: 'Windows' };
const maxPackageBytes = 256 * 1024;
const maxImageBytes = 64 * 1024;
const maxImageEdge = 1024;

function readPluginImage(value) {
  if (!value) throw new Error('插件包必须包含图片');
  const match = typeof value === 'string' && /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw new Error('插件图片须为内嵌的 PNG 图片');
  if (match[1].length > 4 * Math.ceil(maxImageBytes / 3)) throw new Error('插件图片最大支持 64 KB');
  let bytes;
  try {
    bytes = fromBase64(match[1]);
  } catch {
    throw new Error('插件 PNG 图片无效');
  }
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!isPng(bytes) || bytes.length < 45 || toBase64(bytes) !== match[1] ||
      header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452 ||
      header.getUint32(bytes.length - 12) !== 0 || header.getUint32(bytes.length - 8) !== 0x49454e44) {
    throw new Error('插件 PNG 图片无效');
  }
  if (bytes.length > maxImageBytes) throw new Error('插件图片最大支持 64 KB');
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  if (width < 1 || height < 1 || width > maxImageEdge || height > maxImageEdge) {
    throw new Error('插件图片的宽高须在 1 至 1024 像素之间');
  }
  return value;
}

function readPackage(file, platform) {
  if (!(file?.bytes instanceof ArrayBuffer) || file.bytes.byteLength > maxPackageBytes) {
    throw new Error('请选择 256 KB 以内的 MNJS 插件包');
  }
  let manifest;
  try {
    manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(file.bytes));
  } catch {
    throw new Error('无法读取插件包，请选择 UTF-8 JSON 文件');
  }
  if (manifest?.format !== 'mnjs-plugin') throw new Error('这不是 MNJS 插件包');
  if (!Object.hasOwn(platforms, manifest.platform)) throw new Error('插件包必须指定 android 或 pc 平台');
  if (manifest.platform !== platform) {
    throw new Error(`${platforms[manifest.platform]} 插件只能在 ${platforms[manifest.platform]} 端导入`);
  }
  if (manifest.apiVersion !== 1) throw new Error('当前版本不支持此插件包的接口版本');
  const id = field(manifest.id, '插件 ID', 100);
  if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(id)) throw new Error('插件 ID 只能使用小写字母、数字、点和连字符');
  if (id.startsWith('mnjs.')) throw new Error('官方插件随 MNJS 安装包提供');
  if (manifest.rolePicker !== undefined && (manifest.rolePicker !== 'single' || id === 'ball-arena.pc')) {
    throw new Error('插件角色选择器配置无效');
  }
  return {
    platform, id,
    ...(manifest.rolePicker ? { rolePicker: manifest.rolePicker } : {}),
    name: field(manifest.name, '插件名称', 80),
    version: field(manifest.version, '插件版本', 32),
    description: field(manifest.description ?? '', '插件说明', 300, false),
    html: field(manifest.html, '插件内容', maxPackageBytes),
    image: readPluginImage(manifest.image)
  };
}

function pluginInfo({ platform, id, name, version, description, image = 'mnjs-icon.svg', rolePicker }) {
  return { platform, id, name, version, description, image, ...(rolePicker ? { rolePicker } : {}) };
}

function pluginDocument(html, card) {
  const selection = card
    ? `<script type="application/json" id="mnjs-role">${JSON.stringify(card).replaceAll('<', '\\u003c')}</script>`
    : '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; font-src data:; form-action 'none'; base-uri 'none'">
    <title>MNJS 插件</title></head><body>${selection}${html}</body></html>`;
}

export function registerPlugins(handle, { store, platform, launch, bundled = [], rolePortrait }) {
  const official = new Map(bundled
    .filter(plugin => plugin?.format === 'mnjs-plugin' && plugin.apiVersion === 1 && plugin.platform === platform &&
      typeof plugin.page === 'string' && /^[a-z-]+$/.test(plugin.page) && plugin.id === 'mnjs.' + plugin.page)
    .sort((left, right) => left.order - right.order)
    .map(plugin => [plugin.id, { ...pluginInfo(plugin), page: plugin.page }]));
  const isRemoved = id => store.getRemovedBundledPlugins(platform).includes(id);
  const installed = () => store.getPlugins(platform).filter(plugin => plugin?.platform === platform && !official.has(plugin.id));
  const get = id => {
    const plugin = installed().find(entry => entry.id === id);
    if (!plugin) throw new Error('当前平台未安装此插件');
    return plugin;
  };
  const readNew = file => {
    const plugin = readPackage(file, platform);
    if (installed().some(entry => entry.id === plugin.id)) throw new Error('此插件已安装，请先卸载旧版本');
    return plugin;
  };

  handle('listPlugins', () => [
    ...[...official.values()].filter(plugin => !isRemoved(plugin.id)),
    ...installed().map(pluginInfo)
  ]);
  handle('previewPlugin', file => pluginInfo(readNew(file)));
  handle('installPlugin', file => {
    const plugin = readNew(file);
    store.update(next => { next.plugins[platform].push(plugin); });
    return pluginInfo(plugin);
  });
  async function launchSelected(plugin, roleId) {
    if (typeof roleId !== 'string' || !roleId) throw new Error('请选择一张角色卡');
    const role = store.getRole(roleId);
    const card = {
      name: role.name, description: role.description ?? '', tags: role.tags ?? [],
      prompt: (role.prompt ?? '').slice(0, 2400), portrait: await rolePortrait?.(role) ?? null
    };
    const document = pluginDocument(plugin.html, card);
    if (new TextEncoder().encode(document).length > maxPackageBytes) {
      throw new Error('选卡后的插件页面超过 256 KB，请精简插件包');
    }
    return launch({ ...pluginInfo(plugin), document });
  }

  handle('openPlugin', (id, roleId) => {
    const bundledPlugin = official.get(id);
    if (bundledPlugin && !isRemoved(id)) return { page: bundledPlugin.page };
    const plugin = get(id);
    if (plugin.rolePicker === 'single') return launchSelected(plugin, roleId);
    return launch({ ...pluginInfo(plugin), document: pluginDocument(plugin.html) });
  });
  handle('uninstallPlugin', id => {
    if (official.has(id)) {
      if (isRemoved(id)) throw new Error('当前平台未安装此插件');
      store.update(next => { next.removedBundledPlugins[platform].push(id); });
      return;
    }
    get(id);
    store.update(next => { next.plugins[platform] = next.plugins[platform].filter(plugin => plugin.id !== id); });
  });
}
