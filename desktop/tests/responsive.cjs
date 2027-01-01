// 在 desktop 下执行 npx electron tests/responsive.cjs，报告写入 .build/responsive-test/results.log。
const { app, BrowserWindow, contextBridge, ipcMain, ipcRenderer } = require('electron');

if (process.type === 'renderer') {
  const methods = ['load', 'loadWerewolf', 'loadUndercover', 'loadRoulette', 'openNovel'];
  const desk = { onGeneration() {} };
  for (const method of methods) desk[method] = (...args) => ipcRenderer.invoke(method, ...args);
  contextBridge.exposeInMainWorld('desk', desk);
} else {
  const path = require('node:path');
  const fs = require('node:fs');
  const { randomUUID } = require('node:crypto');
  const { createStoreWithStorage } = require('../../shared/core/store.mjs');
  const { createWorkspace } = require('../../shared/core/workspace.mjs');
  const store = createStoreWithStorage({ read: () => null, write() {} },
    { isEncryptionAvailable: () => true, encrypt: x => x, decrypt: x => x }, randomUUID);
  const api = {};
  createWorkspace({ store }).register((name, handler) => { api[name] = handler; });
  api.newSession(null);
  const state = api.load();
  state.general.welcomeDismissed = true;
  state.general.appTheme = 'paper';
  state.roles = [{ id: 'sample', name: '测试', prompt: '角色设定', description: '介绍', tags: [] }];
  ipcMain.handle('load', () => ({ value: state }));
  for (const name of ['loadWerewolf', 'loadUndercover', 'loadRoulette', 'openNovel']) {
    ipcMain.handle(name, async (_, ...args) => ({ value: await api[name](...args) }));
  }
  app.setPath('userData', path.resolve(__dirname, '../.build/responsive-test'));
  const report = path.resolve(__dirname, '../.build/responsive-test/results.log');
  fs.mkdirSync(path.dirname(report), { recursive: true });
  fs.writeFileSync(report, '');
  function finish(error) {
    if (error) fs.appendFileSync(report, (error.stack || error) + '\n');
    app.exit(error ? 1 : 0);
  }
  process.on('uncaughtException', finish);
  app.disableHardwareAcceleration();

  async function verify(collapsed, large) {
    const find = selector => document.querySelector(selector);
    while (!view.dataset.view) await new Promise(resolve => requestAnimationFrame(resolve));
    const issues = [];
    function check(selector, fullWidth = false) {
      const node = find(selector);
      if (!node) throw new Error(page + ' missing ' + selector);
      if (node.scrollWidth > node.clientWidth + 1) issues.push([page, selector, 'overflow', node.scrollWidth - node.clientWidth]);
      if (node.clientHeight < 1) issues.push([page, selector, 'no height']);
      if (node.matches('.page-content,.chapter-content') && node.clientHeight < innerHeight * .2) {
        issues.push([page, selector, 'too short', node.clientHeight]);
      }
      if (!fullWidth) return;
      const main = getComputedStyle(view);
      const bounds = node.getBoundingClientRect();
      const content = node.closest('.page-top, .page-content');
      const scrollbar = content ? content.offsetWidth - content.clientWidth : 0;
      const expected = view.clientWidth - parseFloat(main.paddingLeft) - parseFloat(main.paddingRight) - scrollbar;
      if (Math.abs(bounds.width - expected) > 1 || Math.abs(bounds.left - view.getBoundingClientRect().left - parseFloat(main.paddingLeft)) > 1) {
        issues.push([page, selector, bounds.width, expected]);
      }
    }
    data.general.fontSize = large ? 'extra-large' : 'default';
    setSidebarCollapsed(collapsed);
    go('roles');
    await new Promise(resolve => setTimeout(resolve, 260));
    if (!collapsed) {
      check('.sidebar');
      if (find('.brand strong').getBoundingClientRect().right > find('#sidebar-close').getBoundingClientRect().left) {
        issues.push(['sidebar', 'brand overlap']);
      }
    }
    roleId = data.roles[0].id;
    sessionId = data.sessions[0].id;
    readingBook = await call('openNovel', data.books[0].id);
    chapterIndex = 0;
    const pages = {
      roles: '.role-grid', role: '.role-info', recent: '#list-results', mine: '.settings-panel', world: '.town-scene',
      plaza: '.plaza-controls,.plaza-results', plugins: '.empty', studio: '.art-mode,.art-layout',
      gallery: '.art-filters,.empty', werewolf: '.wolf-lobby,.wolf-body', undercover: '.wolf-body',
      moments: '.moments', roulette: '.roulette-content', battle: '.duel', chat: '.conversation',
      novel: '.book-reader', shelf: '#shelf-search,.book-row'
    };
    for (const [name, selectors] of Object.entries(pages)) {
      await openPage(name);
      if (page !== name) throw new Error('Cannot open ' + name + ': ' + notice.textContent);
      if (find('.page-header')) check('.page-header', true);
      if (find('.page-top')) check('.page-top');
      if (find('.page-content')) check('.page-content');
      for (const selector of selectors.split(',')) check(selector, true);
      if (name === 'studio') {
        const stacked = find('.art-preview').offsetTop > find('.art-form').offsetTop;
        if ((innerWidth <= 390 && !stacked) || (innerWidth >= 1440 && stacked)) issues.push([name, 'columns']);
      }
      if (name === 'chat') {
        actions['drawer-toggle']();
        check('.memory-drawer');
      }
      if (name === 'novel') {
        setReaderSettingsOpen(true);
        check('.reader-nav');
        check('.chapter-content');
      }
      if (name === 'mine') {
        for (const tab of settingsTabs) {
          settingsTab = tab.id;
          render();
          check('.settings-panel', true);
          check('.page-content');
        }
        settingsTab = 'appearance';
      }
    }
    const shelf = find('.book-row').offsetWidth;
    const original = data.books;
    data.books = Array.from({ length: 12 }, () => ({ ...original[0], name: 'A'.repeat(140), builtin: false }));
    render();
    check('.page-content');
    check('.book-row', true);
    if (Math.abs(find('.book-row').offsetWidth - find('#shelf-search').offsetWidth) > 1) {
      issues.push(['shelf', 'search and results misaligned']);
    }
    data.books = original;
    render();
    return { width: innerWidth, height: innerHeight, collapsed, large, shelf, issues };
  }

  app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false, frame: false, width: 960, height: 760,
      webPreferences: { preload: __filename, sandbox: false, offscreen: true, backgroundThrottling: false } });
    await win.loadFile(path.resolve(__dirname, '../../shared/web/index.html'));
    const web = win.webContents;
    let failed = false;
    for (const [width, height, collapsed, large = false] of [
      [2284, 1440, false], [1523, 963, false], [1440, 900, false], [960, 760, false], [960, 760, true],
      [768, 360, false], [390, 844, true], [320, 640, true],
      [320, 568, true, true], [667, 320, false, true], [1024, 768, false, true]
    ]) {
      web.enableDeviceEmulation({ screenPosition: 'desktop', screenSize: { width, height },
        viewPosition: { x: 0, y: 0 }, viewSize: { width, height }, deviceScaleFactor: 1, scale: 1 });
      const result = await web.executeJavaScript('(' + verify.toString() + ')(' + collapsed + ',' + large + ')');
      fs.appendFileSync(report, JSON.stringify(result) + '\n');
      failed ||= result.width !== width || result.height !== height || result.issues.length > 0;
    }
    finish(failed ? 'Layout checks failed' : null);
  }).catch(finish);
  setTimeout(() => finish('Timed out'), 30000);
}
