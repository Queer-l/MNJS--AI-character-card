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
  const role = (name, profileId, id) => api.saveRole({id,name,profileId,prompt:'设定-'+name});
  return {api,open,store,calls,a,b,role};
}

const done = () => new Promise(resolve=>setImmediate(resolve));

test('角色配置可持久化，旧会话及重新生成读取最新选择，普通对话跟随全局', async () => {
  const { api,open,calls,a,b,role } = setup();
  const id=role('甲','');
  const chat=api.newSession(id);
  role('甲',b,id);
  assert.equal(open().getRole(id).profileId,b);
  assert.equal(api.load().activeId,a);
  assert.ok(!JSON.stringify(api.load()).includes('key-B'));
  api.send(chat,'第一轮');
  await done();
  assert.equal(calls.at(-1).model,'B');
  assert.equal(calls.at(-1).key,'key-B');
  api.activateProfile(null);
  api.regenerate(chat,1);
  await done();
  assert.equal(calls.at(-1).model,'B');
  assert.throws(()=>api.send(api.newSession(),'普通'),/离线/);
  api.activateProfile(a);
  api.send(api.newSession(),'普通');
  await done();
  assert.equal(calls.at(-1).model,'A');
  role('甲','',id);
  api.regenerate(chat,1);
  await done();
  assert.equal(calls.at(-1).model,'A');
});

test('角色生成使用选中配置，删除和备份恢复清理无效配置',async()=>{
  const {api,store,calls,a,b,role}=setup();
  assert.throws(()=>role('甲','missing'),/配置不存在/);
  const id=role('甲',b);
  role('甲',undefined,id);
  assert.equal(store.roleProfileId(id),b);
  await api.drawRole(undefined,b);
  await api.completeRole({name:'测试'},b);
  await api.repairRole('原文',undefined,b);
  assert.deepEqual(calls.map(c=>c.model),['B','B','B']);
  const backup=store.exportBackupData();
  assert.ok(!JSON.stringify(backup).includes('key-B'));
  api.deleteProfile(b);
  assert.equal(store.getRole(id).profileId,null);
  assert.equal(store.roleProfileId(id),a);
  store.importBackupData(backup,'replace');
  assert.equal(store.getRole(id).profileId,null);
});

test('狼人杀按配置合并或逐席请求，角色设定不会串到另一配置',async()=>{
  const {api,store,calls,b,role}=setup();
  const ids=[role('甲',b),role('乙',b),role('丙','')];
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
