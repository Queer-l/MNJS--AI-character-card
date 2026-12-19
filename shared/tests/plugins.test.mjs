import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';

function workspace(platform, storage, bundled) {
  const store = createStoreWithStorage(storage, {}, randomUUID);
  const actions = {};
  const launched = [];
  createWorkspace({ store, plugins: { platform, bundled, launch: plugin => launched.push(plugin) } })
    .register((name, action) => { actions[name] = action; });
  return { actions, launched, store };
}

const image = 'data:image/png;base64,' +
  readFileSync(new URL('../web/plugins/images/battle.png', import.meta.url), 'base64');
const manifest = {
  format: 'mnjs-plugin', apiVersion: 1, id: 'sample.counter', name: '计数器',
  version: '1.0', description: '一个插件', html: '<button>计数</button>', image
};
const pkg = (platform, changes) => ({
  bytes: new TextEncoder().encode(JSON.stringify({ ...manifest, platform, ...changes })).buffer
});

test('插件的预览、安装、启动和卸载均以当前平台为准', () => {
  let saved = null;
  const storage = { read: () => saved, write: content => { saved = content; } };
  const pc = workspace('pc', storage);
  assert.throws(() => pc.actions.previewPlugin(pkg('android')), /只能在 Android/);
  assert.throws(() => pc.actions.installPlugin(pkg('android')), /只能在 Android/);
  const preview = pc.actions.previewPlugin(pkg('pc'));
  assert.equal(preview.name, '计数器');
  assert.equal(preview.image, image);
  assert.equal(saved, null);
  pc.actions.installPlugin(pkg('pc'));
  assert.throws(() => pc.actions.installPlugin(pkg('pc')), /已安装/);

  const android = workspace('android', storage);
  assert.throws(() => android.actions.previewPlugin(pkg('pc')), /只能在 Windows/);
  assert.throws(() => android.actions.installPlugin(pkg('pc')), /只能在 Windows/);
  assert.throws(() => android.actions.openPlugin(manifest.id), /未安装/);
  assert.throws(() => android.actions.uninstallPlugin(manifest.id), /未安装/);
  android.actions.installPlugin(pkg('android', { name: '移动端计数器' }));
  assert.deepEqual(android.actions.listPlugins().map(entry => entry.name), ['移动端计数器']);
  android.actions.openPlugin(manifest.id);
  assert.match(android.launched[0].document, /default-src 'none'/);
  assert.match(android.launched[0].document, /<button>计数<\/button>/);
  android.actions.uninstallPlugin(manifest.id);
  assert.equal(workspace('android', storage).actions.listPlugins().length, 0);
  const restored = workspace('pc', storage);
  assert.deepEqual(restored.actions.listPlugins().map(entry => entry.name), ['计数器']);
  assert.equal(restored.actions.listPlugins()[0].image, preview.image);
  assert.equal('html' in restored.actions.listPlugins()[0], false);
  assert.equal('plugins' in restored.actions.load(), false);
  assert.equal('plugins' in restored.store.exportBackupData(), false);
});

test('单卡选择器只交付已选卡的公开字段，未声明选择器时不传卡', async () => {
  const { actions, launched } = workspace('pc', { read: () => null, write() {} });
  const malicious = '</script><script>untrusted()</script>';
  const id = actions.saveRole({ name: '甲', prompt: malicious + '字'.repeat(3000), greeting: '开场白不外发' });
  actions.saveRole({ name: '乙', prompt: '未选角色内容' });
  const request = pkg('pc', { rolePicker: 'single' });
  assert.equal(actions.previewPlugin(request).rolePicker, 'single');
  const plugin = actions.installPlugin(request);
  assert.equal(actions.listPlugins()[0].rolePicker, 'single');
  await assert.rejects(actions.openPlugin(plugin.id), /请选择/);
  await assert.rejects(actions.openPlugin(plugin.id, 'missing'), /不存在/);
  assert.equal(launched.length, 0);
  await actions.openPlugin(plugin.id, id);
  const doc = launched[0].document;
  assert.ok(!doc.includes(malicious));
  assert.doesNotMatch(doc, /开场白不外发|未选角色内容/);
  const card = JSON.parse(doc.match(/id="mnjs-role">(.+?)<\/script>/)[1]);
  assert.deepEqual(Object.keys(card).sort(), ['description', 'name', 'portrait', 'prompt', 'tags']);
  assert.equal(card.name, '甲');
  assert.equal(card.prompt.length, 2400);
  assert.ok(card.prompt.startsWith(malicious));
  actions.uninstallPlugin(plugin.id);
  assert.throws(() => actions.previewPlugin(pkg('pc', { rolePicker: 'all' })), /选择器/);
  actions.installPlugin(pkg('pc'));
  actions.openPlugin(plugin.id, id);
  assert.doesNotMatch(launched[1].document, /mnjs-role/);
});

test('不兼容的包和工作区备份不能写入插件库', () => {
  const { actions, store } = workspace('pc', { read: () => null, write() {} });
  assert.throws(() => actions.installPlugin(pkg('web')), /必须指定/);
  assert.throws(() => actions.installPlugin(pkg('pc', { apiVersion: 2 })), /接口版本/);
  assert.throws(() => actions.installPlugin(pkg('pc', { id: 'invalid/id' })), /插件 ID/);
  assert.throws(() => actions.installPlugin({ bytes: new ArrayBuffer(256 * 1024 + 1) }), /256 KB/);
  store.importBackupData({ format: 'mnjs-backup', plugins: { pc: [{ ...manifest, platform: 'pc' }] } });
  assert.deepEqual(actions.listPlugins(), []);
});

test('两端各能从官方清单打开五个插件，导入文件不能获得官方页面权限', () => {
  const manifests = platform => {
    const directory = new URL(`../web/plugins/${platform}/`, import.meta.url);
    return readdirSync(directory).map(name => JSON.parse(readFileSync(new URL(name, directory), 'utf8')));
  };
  const bundled = [...manifests('pc'), ...manifests('android')];
  const expected = ['battle', 'werewolf', 'undercover', 'roulette', 'moments'];
  for (const platform of ['pc', 'android']) {
    const { actions, launched } = workspace(platform, { read: () => null, write() {} }, bundled);
    const plugins = actions.listPlugins();
    assert.deepEqual(plugins.map(plugin => plugin.page), expected);
    assert.ok(plugins.every(plugin => plugin.platform === platform));
    for (const plugin of plugins) {
      assert.deepEqual(actions.openPlugin(plugin.id), { page: plugin.page });
      assert.equal(plugin.image, 'plugins/images/' + plugin.page + '.png');
      assert.equal(readFileSync(new URL('../web/' + plugin.image, import.meta.url)).subarray(1, 4).toString(), 'PNG');
    }
    assert.throws(() => actions.installPlugin(pkg(platform, { id: 'mnjs.battle' })), /随 MNJS 安装包提供/);
    const external = actions.installPlugin(pkg(platform, { page: 'battle' }));
    assert.equal('page' in external, false);
    actions.openPlugin(external.id);
    assert.equal(launched.length, 1);
  }
});

test('新插件需要内嵌 PNG，已安装的旧插件仍显示默认图片', () => {
  const legacy = { ...manifest, platform: 'pc', image: undefined };
  const { actions } = workspace('pc', {
    read: () => JSON.stringify({ profiles: [], sessions: [], plugins: { pc: [legacy] } }),
    write() {}
  });
  const id = 'sample.new';
  assert.throws(() => actions.previewPlugin(pkg('pc', { id, image: undefined })), /必须包含图片/);
  assert.throws(() => actions.installPlugin(pkg('pc', { id, image: 'https://example.invalid/icon.png' })), /内嵌/);
  assert.throws(() => actions.installPlugin(pkg('pc', { id, image: 'data:image/png;base64,YQ==' })), /PNG 图片无效/);
  assert.equal(actions.listPlugins()[0].image, 'mnjs-icon.svg');
});

test('卸载预装插件后无法启动，状态跨重启且按平台保存', () => {
  const bundled = ['pc', 'android'].map(platform => ({
    format: 'mnjs-plugin', apiVersion: 1, platform, id: 'mnjs.roulette', page: 'roulette',
    name: '随机转生', version: '1.0.0', order: 0
  }));
  let saved = null;
  const storage = { read: () => saved, write: content => { saved = content; } };
  const pc = workspace('pc', storage, bundled);
  const { id } = pc.actions.startRoulette('已有角色');
  pc.actions.uninstallPlugin('mnjs.roulette');
  assert.throws(() => pc.actions.openPlugin('mnjs.roulette'), /未安装/);
  assert.throws(() => pc.actions.uninstallPlugin('mnjs.roulette'), /未安装/);
  const restored = workspace('pc', storage, bundled);
  assert.deepEqual(restored.actions.listPlugins(), []);
  assert.throws(() => restored.actions.openPlugin('mnjs.roulette'), /未安装/);
  assert.equal(restored.actions.openRoulette(id).name, '已有角色');
  assert.equal('removedBundledPlugins' in restored.actions.load(), false);
  const android = workspace('android', storage, bundled);
  assert.deepEqual(android.actions.openPlugin('mnjs.roulette'), { page: 'roulette' });
});
