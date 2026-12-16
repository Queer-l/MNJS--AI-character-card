import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { embedJsonInPng } from '../core/formats.mjs';
import { registerRoulette } from '../core/roulette.mjs';
import { createStoreWithStorage } from '../core/store.mjs';

function workspace() {
  const storage = { read: () => null, write() {} };
  const store = createStoreWithStorage(storage, {}, randomUUID);
  const actions = {};
  const files = new Map();
  registerRoulette((name, action) => { actions[name] = action; }, {
    store,
    saveText: (name, text) => files.set(name, new TextEncoder().encode(text).buffer),
    savePng: (name, bytes) => files.set(name, Uint8Array.from(bytes).buffer),
    sanitizeFilename: name => name
  });
  return { actions, files, store };
}

const template = {
  name: '远行',
  stages: [
    { name: '启程', options: ['去海边', '留下'], next: [1, null], position: { left: 120, top: 80 } },
    { name: '海边', options: ['上船', '散步'] }
  ]
};

test('分享 JSON 和 PNG 时保留轮盘树，预览后可导入并开始模拟', () => {
  const sender = workspace();
  sender.actions.saveRouletteTemplate(template);
  sender.actions.startRoulette('作者的角色');
  sender.actions.exportRouletteJson();
  sender.actions.exportRoulettePng();
  const json = JSON.parse(new TextDecoder().decode(sender.files.get('远行.json')));
  assert.deepEqual(json, { format: 'mnjs-roulette', version: 1, template });

  const receiver = workspace();
  for (const extension of ['json', 'png']) {
    const bytes = sender.files.get('远行.' + extension);
    assert.deepEqual(receiver.actions.previewRouletteTemplate({ bytes }), template);
  }
  assert.deepEqual(receiver.store.getRoulette().templates, []);
  const copy = receiver.actions.saveRouletteTemplate(
    receiver.actions.previewRouletteTemplate({ bytes: sender.files.get('远行.json') })
  );
  assert.equal(receiver.actions.loadRoulette().template.id, copy.id);
  assert.deepEqual(receiver.actions.loadRoulette().simulations, []);
  assert.deepEqual(receiver.actions.startRoulette('接收者的角色').template, template);
});

test('预览兼容旧 PNG，并拒绝错误格式、未知版本和循环分支', () => {
  const { actions, store } = workspace();
  const legacy = embedJsonInPng(null, 'mnjs-roulette', {
    version: 1, template: { id: 'old', ...template }
  });
  assert.deepEqual(actions.previewRouletteTemplate({ bytes: Uint8Array.from(legacy).buffer }), template);

  const preview = data => actions.previewRouletteTemplate({
    bytes: new TextEncoder().encode(JSON.stringify(data)).buffer
  });
  const payload = { format: 'mnjs-roulette', version: 1, template };
  assert.throws(() => preview({ ...payload, format: 'other' }), /不是 MNJS 轮盘模板/);
  assert.throws(() => preview({ ...payload, version: 2 }), /不支持此轮盘文件版本/);
  const cycle = { ...template, stages: [{ ...template.stages[0], next: [0, null] }] };
  assert.throws(() => preview({ ...payload, template: cycle }), /循环分支/);
  assert.deepEqual(store.getRoulette().templates, []);
});
