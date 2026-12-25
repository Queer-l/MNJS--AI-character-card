import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';

function setup() {
  let saved = null;
  const storage = { read: () => saved, write: text => { saved = text; } };
  const encryption = { isEncryptionAvailable: () => true, encrypt: key => 'secret-' + key, decrypt: value => value.slice(7) };
  const open = () => createStoreWithStorage(storage, encryption, randomUUID);
  const store = open();
  const api = {}, calls = [];
  function modelRequest(payload) {
    calls.push(payload);
    let response;
    if (payload.schemaType?.startsWith('wolf_')) {
      const { speakers, allowed } = JSON.parse(payload.messages[0].text);
      response = speakers ? Object.fromEntries(speakers.map(p => [p.seat, '发言']))
        : allowed ? {target: allowed[0]} : {line:'发言'};
    } else response = {reply:'答复',shortSummary:'短',longSummary:'长',name:'甲',description:'简介',prompt:'设定',greeting:'你好'};
    if (payload.system.includes('shortSummary')) response = {reply:'答复',shortSummary:'短',longSummary:'长'};
    return { result: Promise.resolve(JSON.stringify(response)) };
  }
  createWorkspace({store, modelRequest, notify:()=>{}}).register((name, fn) => {api[name]=fn;});
  for (const model of ['A','B']) {
    api.saveProfile({name:model, model, address:'https://example.invalid', format:'chat', key:'key-'+model});
  }
  const [a,b] = api.load().profiles.map(p=>p.id);
  api.activateProfile(a);
  const role = name => api.saveRole({name,prompt:'设定-'+name});
  return {api,open,store,calls,a,b,role};
}

const done = () => new Promise(resolve=>setImmediate(resolve));

test('已停用的接口从配置列表移除，原对话保留记录且不会自动转发给全局模型', () => {
  const { api, open, store, a, b, role } = setup();
  const id = api.newSession(role('甲'));
  api.setSessionProfile(id, a);
  store.update(data => {
    data.profiles.find(p => p.id === a).format = 'retired';
    data.sessions.find(s => s.id === id).draft = '保留草稿';
  });
  const restored = open();
  assert.equal(restored.snapshot().activeId, null);
  assert.deepEqual(restored.snapshot().profiles.map(p => p.id), [b]);
  assert.equal(restored.getSession(id).draft, '保留草稿');
  restored.update(data => { data.activeId = b; });
  assert.equal(restored.requestProfile().model, 'B');
  assert.throws(() => restored.requestProfile(restored.sessionProfileId(id)), /已停用/);
  assert.throws(() => restored.saveProfile({name:'旧',model:'M',address:'https://example.invalid',format:'retired',key:'test'}), /接口格式/);
  restored.editSession(id, session => { session.profileId = null; });
  assert.equal(open().sessionProfileId(id), b);
});

test('同一角色的对话独立选择配置，分支继承，配置随对话保存', async () => {
  const { api, open, calls, a, b, role, store } = setup();
  const id = role('甲');
  const chat = api.newSession(id);
  const other = api.newSession(id);
  api.setSessionProfile(chat, b);
  assert.equal(open().getSession(chat).profileId, b);
  assert.equal(open().getSession(other).profileId, null);
  assert.equal(store.getRole(id).profileId, undefined);
  assert.equal(api.load().activeId, a);
  assert.ok(!JSON.stringify(api.load()).includes('key-B'));
  api.send(chat,'第一轮');
  assert.throws(() => api.setSessionProfile(chat, a), /生成结束/);
  api.setSessionProfile(other, a);
  await done();
  assert.equal(calls.at(-1).model,'B');
  assert.equal(calls.at(-1).key,'key-B');
  api.send(other, '另一个故事');
  await done();
  assert.equal(calls.at(-1).model, 'A');
  const branch = api.branchSession(chat, 1);
  assert.equal(store.getSession(branch).profileId, b);
  api.setSessionProfile(branch, null);
  assert.equal(store.sessionProfileId(branch), a);
  assert.equal(store.sessionProfileId(chat), b);
  api.saveRole({ id, name: '甲', prompt: '新设定' });
  api.activateProfile(null);
  api.regenerate(chat,1);
  await done();
  assert.equal(calls.at(-1).model,'B');
  assert.throws(() => api.send(branch, '继续'), /离线/);
  const plain = api.newSession();
  assert.throws(() => api.send(plain,'普通'), /离线/);
  api.setSessionProfile(plain, b);
  api.send(plain, '普通');
  await done();
  assert.equal(calls.at(-1).model, 'B');
  api.activateProfile(a);
  api.setSessionProfile(chat, null);
  api.regenerate(chat,1);
  await done();
  assert.equal(calls.at(-1).model,'A');
});

test('旧版工作区和备份迁移已有对话，显式跟随全局不会再次继承角色配置', () => {
  const { api, open, store, a, b, role } = setup();
  const id = role('甲');
  const first = api.newSession(id);
  const second = api.newSession(id);
  store.update(data => {
    data.roles[0].profileId = b;
    for (const session of data.sessions) delete session.profileId;
  });
  const legacy = store.exportBackupData();
  assert.equal(open().getSession(first).profileId, b);
  store.importBackupData(legacy, 'replace');
  assert.equal(store.getSession(first).profileId, b);
  assert.equal(store.getSession(second).profileId, b);
  api.setSessionProfile(second, null);
  const third = api.newSession(id);
  assert.equal(open().sessionProfileId(second), a);
  assert.equal(open().sessionProfileId(third), a);
  const backup = store.exportBackupData();
  assert.ok(!JSON.stringify(backup).includes('key-B'));
  store.importBackupData(backup);
  assert.equal(store.getSession(second).profileId, null);
  assert.equal(store.getSession(first).profileId, b);
  assert.throws(() => api.setSessionProfile(first, 'missing'), /配置不存在/);
  assert.equal(store.getSession(first).profileId, b);
  api.deleteProfile(b);
  assert.equal(store.getSession(first).profileId, null);
  assert.equal(store.roleProfileId(id), a);
  for (const file of [backup, legacy]) {
    store.importBackupData(file, 'replace');
    assert.equal(store.getSession(first).profileId, null);
    assert.equal(store.sessionProfileId(first), a);
  }
});

test('自动与手动记忆整理使用当前对话配置，角色创作仍使用全局配置', async () => {
  const { api, calls, b, role } = setup();
  const id = role('甲');
  const chat = api.newSession(id);
  api.saveGeneral({ contextWindow: 4000 });
  api.setSessionProfile(chat, b);
  api.send(chat, '第'.repeat(2500));
  await done();
  assert.equal(calls.at(-1).schemaType, 'memory');
  assert.equal(calls.at(-1).model, 'B');
  api.saveGeneral({ autoCompact: false });
  api.send(chat, '第二轮');
  await done();
  api.setSessionProfile(chat, null);
  api.summarizeNow(chat);
  await done();
  assert.equal(calls.at(-1).schemaType, 'memory');
  assert.equal(calls.at(-1).model, 'A');
  api.setSessionProfile(chat, b);
  await api.drawRole();
  await api.completeRole({name:'测试'});
  await api.repairRole('原文');
  assert.deepEqual(calls.slice(-3).map(c => c.model), ['A', 'A', 'A']);
});

test('狼人杀按配置合并或逐席请求，角色设定不会串到另一配置',async()=>{
  const {api,store,calls,b,role}=setup();
  const ids = ['甲','乙','丙'].map(role);
  const legacy = store.exportBackupData();
  for (const card of legacy.roles) if (card.id !== ids[2]) card.profileId = b;
  store.importBackupData(legacy);
  api.saveRole({ id: ids[0], name: '甲', prompt: '设定-甲' });
  const chat = api.newSession(ids[2]);
  api.setSessionProfile(chat, b);
  for (const mode of ['economy','immersive']) {
    const game=api.startWerewolf(ids,true,api.loadWerewolf()?.token ?? null,mode);
    store.update(d=>{d.werewolf.phase='speak';});
    calls.length=0;
    const g=await api.playWerewolf(game.token,0,'讨论');
    assert.equal(g.fallback,false);
    assert.deepEqual(calls.map(c=>c.model),mode==='economy'?['B','A']:['B','B','A','A','A']);
    for(const c of calls){
      const text=c.messages[0].text;
      assert.ok(!text.includes(c.model==='A'?'设定-甲':'设定-丙'));
    }
    if(mode==='immersive'){
      calls.length=0;
      await api.playWerewolf(g.token,0);
      assert.deepEqual(calls.map(c=>c.model),['B','B','A','A','A']);
    }
  }
  api.activateProfile(null);
  const game=api.startWerewolf(ids,true,api.loadWerewolf().token,'economy');
  store.update(d=>{d.werewolf.phase='speak';});
  calls.length=0;
  const g=await api.playWerewolf(game.token,0,'讨论');
  assert.deepEqual(calls.map(c=>c.model),['B']);
  assert.equal(g.log.filter(entry=>entry.speaker>1).length,5);
});
