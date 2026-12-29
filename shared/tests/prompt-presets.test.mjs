import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';
import { BUILTIN_SKILLS } from '../core/skills.mjs';

function setup(prompt = '') {
  let saved = JSON.stringify({ general: { prompt }, profiles: [], activeId: null, sessions: [] });
  const storage = { read: () => saved, write: text => { saved = text; } };
  const open = () => createStoreWithStorage(storage, {
    isEncryptionAvailable: () => true, encrypt: key => key, decrypt: key => key
  }, randomUUID);
  const store = open();
  const api = {}, calls = [];
  createWorkspace({ store, notify() {}, modelRequest(payload) {
    calls.push(payload);
    return { result: Promise.resolve('{"reply":"你好"}') };
  }}).register((name, fn) => { api[name] = fn; });
  return { store, open, api, calls, general: () => api.load().general };
}

test('旧提示词自动保留，另存备用、切换、编辑、停用、删除与重启', () => {
  const { api, general, open } = setup('原有文风\n第二行');
  assert.equal(general().promptPresets.length, BUILTIN_SKILLS.length + 1);
  const [builtin, ...rest] = general().promptPresets;
  assert.equal(builtin.builtin, true);
  assert.equal(builtin.name, '角色本色');
  const original = rest.find(p => !p.builtin);
  assert.equal(original.text, general().prompt);
  const id = api.savePromptPreset({name:'日常', text:'自然对话'});
  assert.equal(general().prompt, original.text);
  api.activatePromptPreset(id);
  api.saveGeneral({summaryRounds:0});
  assert.equal(open().snapshot().general.prompt, '自然对话');
  api.savePromptPreset({id, name:'朋友', text:'朋友聊天'});
  assert.equal(general().prompt, '朋友聊天');
  api.deletePromptPreset(original.id);
  assert.equal(general().prompt, '朋友聊天');
  api.activatePromptPreset(null);
  assert.equal(open().snapshot().general.prompt, '');
  assert.equal(general().promptPresets.length, BUILTIN_SKILLS.length + 1);
  api.activatePromptPreset(id);
  api.deletePromptPreset(id);
  assert.equal(general().prompt, '');
  assert.equal(general().promptPresets.length, BUILTIN_SKILLS.length);
  assert.throws(() => api.deletePromptPreset(builtin.id), /内置 Skill 不可删除/);
});

test('只发送当前启用的通用提示词，切换不覆盖对话前置提示词', async () => {
  const { api, calls } = setup();
  api.saveProfile({format:'chat',name:'测试',model:'M',address:'https://example.invalid',key:'dummy'});
  api.activateProfile(api.load().profiles[0].id);
  const id = api.newSession();
  api.saveContext(id,'prePrompt','独立前置内容');
  api.savePromptPreset({name:'甲',text:'规则甲',activate:true});
  const b = api.savePromptPreset({name:'乙',text:'规则乙'});
  for (const selected of [undefined, b, null]) {
    if (selected !== undefined) api.activatePromptPreset(selected);
    api.send(id, '测试');
    await new Promise(resolve => setImmediate(resolve));
    const payload = calls.at(-1);
    assert.match(payload.system, /独立前置内容/);
    assert.equal(payload.system.includes('规则甲'), selected === undefined);
    assert.equal(payload.system.includes('规则乙'), selected === b);
  }
});

test('通用设置另存新文本，预设随备份合并或替换，非法操作不改变当前设置', () => {
  const { store, api, general } = setup('原文');
  api.saveGeneral({prompt:'改写版'});
  const backup = store.exportBackupData();
  const third = api.savePromptPreset({name:'第三套', text:'其他内容'});
  store.importBackupData(backup);
  assert.equal(general().promptPresets.length, BUILTIN_SKILLS.length + 3);
  store.importBackupData(backup, 'replace');
  assert.equal(general().promptPresets.length, BUILTIN_SKILLS.length + 2);
  assert.throws(() => api.activatePromptPreset(third), /不存在/);
  assert.throws(() => api.savePromptPreset({name:'新建',text:'原文'}), /已保存/);
  assert.throws(() => api.savePromptPreset({name:'空白',text:'  '}), /必填/);
  assert.throws(() => api.savePromptPreset({name:'超长',text:'a'.repeat(24001)}), /24000/);
  assert.equal(general().prompt,'改写版');
  api.saveGeneral({prompt:'改写版\n增加一句'});
  assert.equal(general().promptPresets.at(-1).name, '改写版 (2)');
});

test('同一角色的对话独立选用提示词，停用和跟随全局互不影响，重新生成读取最新正文', async () => {
  const { api, calls, store, open, general } = setup('全局文风');
  api.saveProfile({format:'chat', name:'测试', model:'M', address:'https://example.invalid', key:'dummy'});
  api.activateProfile(api.load().profiles[0].id);
  const preset = api.savePromptPreset({name:'叙事', text:'本段文风'});
  const role = api.saveRole({name:'角色', prompt:'角色设定'});
  const first = api.newSession(role), other = api.newSession(role);
  api.saveContext(first, 'prePrompt', '独立前置');
  api.setSessionPrompt(first, preset);
  assert.equal(general().prompt, '全局文风');
  assert.throws(() => api.setSessionPrompt(first, 'invalid'), /不存在/);
  const done = () => new Promise(resolve => setImmediate(resolve));
  api.send(first, '第一轮');
  assert.throws(() => api.setSessionPrompt(first, null), /生成结束/);
  await done();
  assert.match(calls.at(-1).system, /本段文风/);
  assert.match(calls.at(-1).system, /独立前置/);
  assert.doesNotMatch(calls.at(-1).system, /全局文风/);
  api.send(other, '另一段');
  await done();
  assert.match(calls.at(-1).system, /全局文风/);
  assert.doesNotMatch(calls.at(-1).system, /本段文风/);
  const branch = api.branchSession(first, 1);
  api.setSessionPrompt(other, '');
  api.savePromptPreset({id:preset, name:'更新', text:'修订文风'});
  api.saveGeneral({prompt:'新的全局'});
  api.regenerate(first, 1);
  await done();
  assert.match(calls.at(-1).system, /修订文风/);
  assert.doesNotMatch(calls.at(-1).system, /新的全局/);
  api.send(other, '下一轮');
  await done();
  assert.doesNotMatch(calls.at(-1).system, /通用提示词：|新的全局|修订文风/);
  assert.equal(open().getSession(other).promptPresetId, '');
  assert.equal(open().getSession(branch).promptPresetId, preset);
  api.setSessionPrompt(first, null);
  api.send(first, '跟随全局');
  await done();
  assert.match(calls.at(-1).system, /新的全局/);
  api.deletePromptPreset(preset);
  assert.equal(store.getSession(branch).promptPresetId, null);
  assert.equal(store.getSession(other).promptPresetId, '');
});

test('提示词绑定随备份迁移，合并同正文的不同编号，旧对话和缺失预设跟随全局', () => {
  const source = setup();
  const custom = source.api.newSession(), off = source.api.newSession();
  const legacy = source.api.newSession(), missing = source.api.newSession();
  const preset = source.api.savePromptPreset({name:'预设', text:'同一段文字'});
  source.api.setSessionPrompt(custom, preset);
  source.api.setSessionPrompt(off, '');
  const backup = source.store.exportBackupData();
  delete backup.sessions.find(s => s.id === legacy).promptPresetId;
  backup.sessions.find(s => s.id === missing).promptPresetId = 'gone';
  const { api, store, open } = setup();
  const local = api.savePromptPreset({name:'本地', text:'同一段文字'});
  store.importBackupData(backup, 'merge');
  assert.equal(open().getSession(custom).promptPresetId, local);
  assert.equal(store.getSession(off).promptPresetId, '');
  assert.equal(store.getSession(legacy).promptPresetId, null);
  assert.equal(store.getSession(missing).promptPresetId, null);
  store.importBackupData(backup, 'replace');
  assert.equal(open().getSession(custom).promptPresetId, preset);
});
