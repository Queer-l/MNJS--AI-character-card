const { BrowserWindow, session } = require('electron');
const { randomUUID } = require('node:crypto');

let pluginSession;
let embeddedPlugin;

function embedPlugin({ name, document }) {
  const url = 'mnjs-plugin://ball-arena/' + randomUUID();
  embeddedPlugin = { url, document };
  return { embeddedPlugin: { name, url } };
}

function isEmbeddedPluginURL(url) {
  return typeof url === 'string' && embeddedPlugin?.url === url;
}

function serveEmbeddedPlugin(request) {
  if (request.method !== 'GET' || !isEmbeddedPluginURL(request.url)) {
    return new Response(null, { status: 404 });
  }
  return new Response(embeddedPlugin.document, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), display-capture=()'
    }
  });
}

function getSession() {
  if (pluginSession) return pluginSession;
  pluginSession = session.fromPartition('mnjs-plugins', { cache: false });
  pluginSession.setPermissionCheckHandler(() => false);
  pluginSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  pluginSession.on('will-download', event => event.preventDefault());
  pluginSession.webRequest.onBeforeRequest(({ url }, callback) => {
    callback({ cancel: !url.startsWith('data:') });
  });
  return pluginSession;
}

async function openPluginWindow(parent, plugin) {
  const window = new BrowserWindow({
    parent,
    modal: true,
    title: '插件 · ' + plugin.name,
    width: 860,
    height: 680,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      session: getSession(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: false
    }
  });
  const contents = window.webContents;
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-frame-navigate', event => event.preventDefault());
  contents.on('page-title-updated', event => event.preventDefault());
  try {
    await window.loadURL('data:text/html;base64,' + Buffer.from(plugin.document, 'utf8').toString('base64'));
    if (!window.isDestroyed()) window.show();
  } catch (error) {
    if (!window.isDestroyed()) window.destroy();
    throw error;
  }
}

module.exports = { embedPlugin, isEmbeddedPluginURL, openPluginWindow, serveEmbeddedPlugin };
