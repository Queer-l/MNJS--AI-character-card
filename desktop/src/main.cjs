/**
 * @file Electron 主进程入口。
 * 负责应用单实例锁、本地媒体协议（role-image://、role-audio://）、
 * 文件读写与清理、IPC 安全校验，以及主窗口生命周期管理。
 */
const { app, BrowserWindow, ipcMain, safeStorage, dialog, nativeImage, protocol } = require('electron');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createStore } = require('./store.cjs');
const { field } = require('../../shared/core/store.mjs');
const { registerBallArena } = require('../../shared/core/ball-arena.mjs');
const { createWorkspace } = require('../../shared/core/workspace.mjs');
const { importBundledRoles } = require('./role-pack.cjs');
const { modelRequest, ttsRequest } = require('./model-client.cjs');
const { imageRequest } = require('./image-client.cjs');
const { embedPlugin, isEmbeddedPluginURL, openPluginWindow, serveEmbeddedPlugin } = require('./plugins.cjs');

let window;
let workspace;
const maxImageBytes = 8 * 1024 * 1024;
const maxAudioBytes = 20 * 1024 * 1024;
const webDirectory = path.resolve(__dirname, '../../shared/web');
let assetDirectory;
let audioDirectory;

protocol.registerSchemesAsPrivileged([
  { scheme: 'role-image', privileges: { standard: true, secure: true } },
  { scheme: 'role-audio', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } },
  { scheme: 'mnjs-plugin', privileges: { standard: true, secure: true } }
]);

/**
 * 校验并按 SHA-256 去重保存角色图片（PNG / JPEG，上限 8 MB）。
 * @param {{ name: string, bytes: ArrayBuffer }} file 上传的文件对象
 * @returns {{ key: string, name: string }} 内容寻址键名与原始文件名
 */
function saveImage(file) {
  if (!(file.bytes instanceof ArrayBuffer) || !file.bytes.byteLength || file.bytes.byteLength > maxImageBytes) {
    throw new Error('图片大小须在 8 MB 以内');
  }
  const bytes = Buffer.from(file.bytes);
  const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  if ((!png && !jpeg) || nativeImage.createFromBuffer(bytes).isEmpty()) {
    throw new Error('请选择可读取的 PNG 或 JPEG 图片');
  }
  const name = field(file.name, '图片文件名', 255);
  const key = createHash('sha256').update(bytes).digest('hex') + (png ? '.png' : '.jpg');
  const target = path.join(assetDirectory, key);
  if (!fs.existsSync(target)) {
    const temporary = target + '.tmp';
    try {
      fs.writeFileSync(temporary, bytes);
      fs.renameSync(temporary, target);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  }
  return { key, name };
}

async function saveText(filename, text, filterName = '文本文档', extensions = ['txt']) {
  const result = await dialog.showSaveDialog(window, {
    defaultPath: filename,
    filters: [{ name: filterName, extensions }]
  });
  if (result.canceled) return false;
  await fs.promises.writeFile(result.filePath, text, 'utf8');
  return true;
}

async function saveBinary(filename, bytes, filterName = '文件', extensions = ['bin']) {
  const result = await dialog.showSaveDialog(window, {
    defaultPath: filename,
    filters: [{ name: filterName, extensions }]
  });
  if (result.canceled) return false;
  await fs.promises.writeFile(result.filePath, Buffer.from(bytes));
  return true;
}

function readImageBytes(key) {
  if (!/^[a-f0-9]{64}\.(png|jpg)$/.test(key)) return null;
  const target = path.join(assetDirectory, key);
  if (!fs.existsSync(target)) return null;
  const buf = fs.readFileSync(target);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function pluginRolePortrait(role) {
  const key = role.cover?.key;
  if (typeof key !== 'string') return null;
  try {
    if (/^preset:avatars\/[a-z-]+\.svg$/.test(key)) {
      const image = fs.readFileSync(path.join(webDirectory, 'presets', key.slice(7)));
      return 'data:image/svg+xml;base64,' + image.toString('base64');
    }
    const bytes = readImageBytes(key);
    if (!bytes) return null;
    const image = nativeImage.createFromBuffer(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    if (image.isEmpty()) return null;
    const { width, height } = image.getSize();
    const thumbnail = Math.max(width, height) <= 160 ? image : image.resize(width >= height ? { width: 160 } : { height: 160 });
    return thumbnail.toDataURL();
  } catch {
    return null;
  }
}

function writeImageBytes(key, bytes) {
  if (!/^[a-f0-9]{64}\.(png|jpg)$/.test(key)) return;
  const target = path.join(assetDirectory, key);
  if (fs.existsSync(target)) return;
  const temp = target + '.tmp';
  try {
    fs.writeFileSync(temp, Buffer.from(bytes));
    fs.renameSync(temp, target);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function cleanupUnusedImages(referencedKeys) {
  let removed = 0;
  let freedBytes = 0;
  for (const name of fs.readdirSync(assetDirectory)) {
    if (!/^[a-f0-9]{64}\.(png|jpg)$/.test(name)) continue;
    if (referencedKeys.has(name)) continue;
    const full = path.join(assetDirectory, name);
    try {
      const stat = fs.statSync(full);
      fs.rmSync(full, { force: true });
      removed++;
      freedBytes += stat.size;
    } catch {}
  }
  return { removed, freedBytes };
}

function detectAudioExtension(bytes, filename = '') {
  if (bytes.length < 12) return null;
  if (bytes.subarray(0, 3).equals(Buffer.from('ID3')) || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return '.mp3';
  if (bytes.subarray(0, 4).equals(Buffer.from('RIFF')) && bytes.subarray(8, 12).equals(Buffer.from('WAVE'))) return '.wav';
  if (bytes.subarray(0, 4).equals(Buffer.from('OggS'))) return '.ogg';
  if (bytes.subarray(0, 4).equals(Buffer.from('fLaC'))) return '.flac';
  if (bytes.subarray(4, 8).equals(Buffer.from('ftyp'))) return '.m4a';
  const ext = path.extname(filename).toLowerCase();
  if (['.mp3', '.wav', '.ogg', '.m4a', '.flac'].includes(ext)) return ext;
  return null;
}

const audioMimeTypes = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac'
};

/**
 * 校验并按 SHA-256 去重保存角色背景音乐（MP3/WAV/OGG/M4A/FLAC，上限 20 MB）。
 * @param {{ name: string, bytes: ArrayBuffer }} file 上传的音频对象
 * @returns {{ key: string, name: string }} 内容寻址键名与原始文件名
 */
function saveAudio(file) {
  if (!(file.bytes instanceof ArrayBuffer) || !file.bytes.byteLength || file.bytes.byteLength > maxAudioBytes) {
    throw new Error('音频大小须在 20 MB 以内');
  }
  const bytes = Buffer.from(file.bytes);
  const ext = detectAudioExtension(bytes, file.name);
  if (!ext) throw new Error('请选择 MP3、WAV、OGG、M4A 或 FLAC 格式的音频文件');
  const name = field(file.name, '音频文件名', 255);
  const key = createHash('sha256').update(bytes).digest('hex') + ext;
  const target = path.join(audioDirectory, key);
  if (!fs.existsSync(target)) {
    const temporary = target + '.tmp';
    try {
      fs.writeFileSync(temporary, bytes);
      fs.renameSync(temporary, target);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  }
  return { key, name };
}

/**
 * 清理 role-audio 目录中未被任何角色或会话引用的孤儿音频文件。
 * @param {Set<string>} referencedKeys 当前仍在被引用的音频键集合
 * @returns {{ removed: number, freedBytes: number }} 删除数量与释放字节数
 */
function cleanupUnusedAudio(referencedKeys) {
  let removed = 0;
  let freedBytes = 0;
  for (const name of fs.readdirSync(audioDirectory)) {
    if (!/^[a-f0-9]{64}\.(mp3|wav|ogg|m4a|flac)$/.test(name)) continue;
    if (referencedKeys.has(name)) continue;
    const full = path.join(audioDirectory, name);
    try {
      const stat = fs.statSync(full);
      fs.rmSync(full, { force: true });
      removed++;
      freedBytes += stat.size;
    } catch {}
  }
  return { removed, freedBytes };
}

/**
 * 响应 role-audio://local/<key> 自定义协议请求，支持 HTTP Range 分段流式播放。
 * @param {Request} request 协议请求
 * @returns {Response} 完整或 206 分段音频响应
 */
function serveRoleAudio(request) {
  const url = new URL(request.url);
  const key = url.pathname.slice(1);
  if (url.host !== 'local' || !/^[a-f0-9]{64}\.(mp3|wav|ogg|m4a|flac)$/.test(key)) return new Response(null, { status: 404 });
  try {
    const data = fs.readFileSync(path.join(audioDirectory, key));
    const mime = audioMimeTypes[path.extname(key)] || 'audio/mpeg';
    const range = request.headers.get('range');
    if (range) {
      const match = range.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), data.length - 1) : data.length - 1;
        if (start >= 0 && start <= end && start < data.length) {
          return new Response(data.subarray(start, end + 1), {
            status: 206,
            headers: {
              'Content-Type': mime,
              'Accept-Ranges': 'bytes',
              'Content-Range': `bytes ${start}-${end}/${data.length}`,
              'Content-Length': String(end - start + 1)
            }
          });
        }
      }
    }
    return new Response(data, {
      headers: { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Content-Length': String(data.length) }
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

/**
 * 响应 role-image://local/<key> 自定义协议请求，返回本地角色图片。
 * @param {Request} request 协议请求
 * @returns {Response} 图片二进制响应或 404
 */
function serveRoleImage(request) {
  const url = new URL(request.url);
  const key = url.pathname.slice(1);
  if (url.host !== 'local' || !/^[a-f0-9]{64}\.(png|jpg)$/.test(key)) return new Response(null, { status: 404 });
  try {
    return new Response(fs.readFileSync(path.join(assetDirectory, key)), {
      headers: { 'Content-Type': key.endsWith('.png') ? 'image/png' : 'image/jpeg' }
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function handle(name, action) {
  ipcMain.handle(name, async (event, ...args) => {
    if (event.sender !== window?.webContents || event.senderFrame !== window.webContents.mainFrame) return { error: '无效请求' };
    try {
      return { value: await action(...args) };
    } catch (error) {
      return { error: error.message };
    }
  });
}

function notify(update) {
  if (window && !window.isDestroyed()) window.webContents.send('generation', update);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(() => {
    const directory = app.getPath('userData');
    assetDirectory = path.join(directory, 'role-images');
    audioDirectory = path.join(directory, 'role-audio');
    fs.mkdirSync(assetDirectory, { recursive: true });
    fs.mkdirSync(audioDirectory, { recursive: true });
    protocol.handle('role-image', serveRoleImage);
    protocol.handle('role-audio', serveRoleAudio);
    protocol.handle('mnjs-plugin', serveEmbeddedPlugin);
    const store = createStore(path.join(directory, 'workspace.json'), safeStorage);
    importBundledRoles(store, assetDirectory);
    const pluginDirectory = path.join(webDirectory, 'plugins', 'pc');
    const bundled = fs.readdirSync(pluginDirectory).filter(name => name.endsWith('.json'))
      .map(name => JSON.parse(fs.readFileSync(path.join(pluginDirectory, name), 'utf8')));
    workspace = createWorkspace({
      townMap: require('../../shared/web/town-map.js'),
      store, modelRequest, saveImage, saveAudio, saveText, saveBinary,
      imageRequest: (config, timeout) => imageRequest(config, timeout, saveImage),
      readImageBytes, writeImageBytes, cleanupUnusedImages, cleanupUnusedAudio, ttsRequest, notify,
      plugins: {
        platform: 'pc', bundled, rolePortrait: pluginRolePortrait,
        launch: plugin => plugin.id === 'ball-arena.pc'
          ? embedPlugin(plugin)
          : openPluginWindow(window, plugin)
      }
    });
    workspace.register(handle);
    registerBallArena(handle, { store, modelRequest: workspace.modelRequest, isEmbeddedPluginURL });
    handle('ballArenaPortraits', (url, roleIds) => {
      if (!isEmbeddedPluginURL(url) || !Array.isArray(roleIds) || roleIds.length < 3 || roleIds.length > 5) {
        throw new Error('请从球球大战中选择 3 至 5 张角色卡');
      }
      return roleIds.map(id => pluginRolePortrait(store.getRole(id)));
    });
    window = new BrowserWindow({
      title: 'MNJS（模拟角色）',
      icon: path.join(webDirectory, 'mnjs-icon.png'),
      width: 1220, height: 830, minWidth: 740, minHeight: 560,
      backgroundColor: '#171b19',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false
      }
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.webContents.on('will-frame-navigate', event => {
      if (!event.isMainFrame && !isEmbeddedPluginURL(event.url)) event.preventDefault();
    });
    return window.loadFile(path.join(webDirectory, 'index.html'));
  }).catch(() => {
    dialog.showErrorBox('启动失败', '无法读取本地工作台数据。请检查应用数据目录中的 workspace.json。');
    app.quit();
  });
}

app.on('before-quit', () => workspace?.close());
app.on('window-all-closed', () => app.quit());
