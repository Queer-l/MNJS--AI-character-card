const { app, BrowserWindow, ipcMain, safeStorage, dialog, nativeImage, protocol } = require('electron');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createInterface } = require('node:readline');
const fs = require('node:fs');
const path = require('node:path');
const { field, createStore } = require('./store.cjs');
const { createWorkspace } = require('./workspace.cjs');
const { importBundledRoles } = require('./role-pack.cjs');

let window;
let workspace;
const maxImageBytes = 8 * 1024 * 1024;
const maxJsonBytes = 128 * 1024;
let assetDirectory;

protocol.registerSchemesAsPrivileged([
  { scheme: 'role-image', privileges: { standard: true, secure: true } }
]);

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

function saveAttachment(file) {
  if (!(file.bytes instanceof ArrayBuffer) || file.bytes.byteLength > maxJsonBytes) {
    throw new Error('JSON 设定文件须在 128 KB 以内');
  }
  let content;
  try {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
    const value = JSON.parse(source);
    if (!value || typeof value !== 'object') throw new Error();
    content = source.trim();
  } catch {
    throw new Error('请选择包含对象或数组的 UTF-8 JSON 设定文件');
  }
  return { name: field(file.name, 'JSON 文件名', 255), content };
}

async function saveText(filename, text) {
  const result = await dialog.showSaveDialog(window, {
    defaultPath: filename,
    filters: [{ name: '文本文档', extensions: ['txt'] }]
  });
  if (result.canceled) return false;
  await fs.promises.writeFile(result.filePath, text, 'utf8');
  return true;
}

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

function modelRequest(payload, timeout) {
  const process = spawn('java', ['-Dfile.encoding=UTF-8', '-cp', path.join(__dirname, '../.build'), 'com.dzmm.workbench.ModelEngine'], {
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true
  });
  const lines = createInterface({ input: process.stdout });
  let finish;
  let complete = false;
  const result = new Promise((resolve, reject) => {
    finish = (error, value) => {
      if (complete) return;
      complete = true;
      clearTimeout(timer);
      lines.close();
      process.kill();
      if (error) reject(new Error(error));
      else resolve(value);
    };
    const timer = setTimeout(() => finish('请求超时'), timeout);
    process.once('error', () => finish('无法启动 Java 引擎，请检查 Java 安装'));
    process.once('close', () => finish('Java 引擎已退出'));
    process.stdin.on('error', () => finish('无法向 Java 引擎发送请求'));
    lines.on('line', line => {
      try {
        const event = JSON.parse(line);
        if (event.type === 'done') finish(null, event.text || '');
        else if (event.type === 'error') finish(event.message);
      } catch {
        finish('Java 引擎响应无法解析');
      }
    });
    process.stdin.end(JSON.stringify(payload) + '\n', 'utf8');
  });
  return { result, cancel: () => finish('已停止生成') };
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
    fs.mkdirSync(assetDirectory, { recursive: true });
    protocol.handle('role-image', serveRoleImage);
    const store = createStore(path.join(directory, 'workspace.json'), safeStorage);
    importBundledRoles(store, assetDirectory);
    workspace = createWorkspace({ store, modelRequest, saveImage, saveAttachment, saveText, notify });
    workspace.register(handle);
    window = new BrowserWindow({
      title: 'MNJS（模拟角色）',
      icon: path.join(__dirname, 'mnjs-icon.png'),
      width: 1220, height: 830, minWidth: 740, minHeight: 560,
      backgroundColor: '#16191a',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false
      }
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.loadFile(path.join(__dirname, 'index.html'));
  }).catch(() => {
    dialog.showErrorBox('启动失败', '无法读取本地工作台数据。请检查应用数据目录中的 workspace.json。');
    app.quit();
  });
}

app.on('before-quit', () => workspace?.close());
app.on('window-all-closed', () => app.quit());
