import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { parseModelJson, requestStructuredOutput } from '../core/model-output.mjs';
import { chapterStrategy, roleStrategy } from '../core/text-strategies.mjs';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';
import { buildRequest, fallbackLevel } from '../../desktop/src/model-client.cjs';

const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(...outputs) {
  const store = createStoreWithStorage({ read:()=>null, write:()=>{} },
    { isEncryptionAvailable:()=>true, encrypt:key=>key, decrypt:key=>key }, randomUUID);
  const api = {}, calls = [], events = [];
  const modelRequest = config => {
    calls.push(config);
    const next = outputs.shift();
    if (typeof next === 'function') return next();
    return { result: Promise.resolve(typeof next === 'string' ? next : JSON.stringify(next)) };
  };
  createWorkspace({ store, modelRequest, notify: e=>events.push(e) }).register((key,fn)=>{ api[key]=fn; });
  api.saveProfile({name:'测试',model:'M',key:'test',address:'https://example.invalid',format:'chat'});
  api.activateProfile(api.load().profiles[0].id);
  return { api, store, calls, events };
}

test('提取完整 JSON，保留字符串内的括号、逗号和转义，拒绝歧义和截断', () => {
  const text = '保留 ,}、,] 和 "引号"、{符号}、\\';
  const raw = '<think>{"草稿":1}</think>说明\n```json\n{"text":'+JSON.stringify(text)+',"list":[2,3,],}\n```完成';
  assert.deepEqual(parseModelJson(raw), {text,list:[2,3]});
  assert.throws(()=>parseModelJson('{"one":1} {"two":2}'));
  assert.throws(()=>parseModelJson('{"outer":{"inner":1}'));
});

test('同一入口采用业务策略，角色和章节使用各自的结构，三种协议均可降级',async () => {
  for (const strategy of [roleStrategy(), chapterStrategy()]) {
    const expected = Object.fromEntries(strategy.schema.required.map(k=>[k,'值']));
    let config;
    await requestStructuredOutput({strategy,payload:{system:'JSON',messages:[{role:'user',text:'测试'}]},
      modelRequest: input => {config=input; return {result:Promise.resolve(JSON.stringify(expected))};}});
    for (const format of ['chat','responses','anthropic']) {
      const payload = {...config,format};
      const req = buildRequest(payload);
      const body = JSON.parse(req.body);
      const schema = body.response_format?.json_schema.schema ?? body.text?.format.schema ?? body.output_config.format.schema;
      assert.deepEqual(schema,strategy.schema);
      assert.equal(fallbackLevel(req,0,400,'unsupported json_schema'),format==='anthropic'?2:1);
      const plain = JSON.parse(buildRequest(payload,2).body);
      assert.ok(!plain.response_format && !plain.output_config && !plain.text);
    }
  }
});

const character = {
  属性:{生命值:'250',速度:65,攻击:'60',防御:45},
  技能:Array.from({length:5},(_,i)=>({名称:'技能'+i,效果:[[99,1],['1','100'],[10,99]]}))
};
test('对战中文别名、数字字符串、缺失冷却、额外技能与无效效果在本地修正', async () => {
  const {api,calls} = fixture({玩家:character,人机:character});
  const id = api.saveRole({name:'甲',prompt:'设定'});
  const game = await api.startBattle(id,id);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].outputSchema.required,['player','cpu']);
  assert.deepEqual(game.team[0].skills.map(s=>s.cooldown),[0,1,2,3]);
  assert.deepEqual(game.team[0].skills[1].effects,[[1,100],[10,50]]);
});

test('修复只补缺失一方，复用同一结构并携带具体原因', async () => {
  const {api,calls,events} = fixture({player:character},{cpu:character});
  const id = api.saveRole({name:'甲',prompt:'设定'});
  assert.equal((await api.startBattle(id,id)).team.length,2);
  assert.equal(calls.length,2);
  assert.equal(events[0].type,'battle-repair');
  assert.deepEqual(calls[0].outputSchema,calls[1].outputSchema);
  assert.match(JSON.parse(calls[1].messages[0].text).validationError,/cpu.stats.hp/);
});

test('连续无效输出停止修复，用户选择本地开局后不再调用模型', async () => {
  const {api,calls} = fixture('不完整','仍无效');
  const id = api.saveRole({name:'甲',prompt:'设定'});
  await assert.rejects(api.startBattle(id,id),/修复失败/);
  api.activateProfile(null);
  const game = await api.startBattle(id,id,true);
  assert.equal(api.playBattle(game.token,1,0).round,2);
  assert.equal(calls.length,2);
});

test('角色补全优先保留草稿，失败时保留原始回复和两次响应中的有效字段', async () => {
  const {api,calls} = fixture({name:'模型名',prompt:'设定'},{description:'简介'});
  const result = await api.completeRole({name:'原名'});
  assert.deepEqual(result.partial,{name:'原名',prompt:'设定',description:'简介'});
  assert.equal(JSON.parse(result.originalOutput).name,'模型名');
  assert.equal(calls.length,2);
});

test('对话修复失败保留草稿、旧记忆和原始输出',async () => {
  const {api,store,events,calls} = fixture({reply:'回答'},'坏回复','仍无效');
  const id = api.newSession();
  api.send(id,'第一轮');
  await tick();
  api.saveContext(id,'longSummary','长');
  api.send(id,'第二轮');
  await tick();
  const chat=store.getSession(id);
  assert.equal(chat.messages.length,2);
  assert.equal(chat.longSummary,'长');
  assert.equal(chat.draft,'第二轮');
  assert.equal(events.find(e=>e.type==='error').originalOutput,'坏回复');
  assert.equal(calls.length,3);
});

test('取消正在进行的修复不会写入迟到的结果',async () => {
  let stopped = false;
  const {api,store,events} = fixture('bad',()=> {
    let finish;
    return {result:new Promise(resolve=>{finish=resolve;}),cancel() {
      stopped = true;
      finish('{"shortSummary":"短","longSummary":"长","reply":"答"}');
    }};
  });
  const id=api.newSession();
  api.send(id,'提问');
  await tick();
  api.stop();
  await tick();
  assert.ok(stopped);
  assert.equal(store.getSession(id).messages.length,0);
  assert.deepEqual(events.map(e=>e.type),['repair','done']);
});

test('网络失败直接返回，不把传输问题当作格式错误',async () => {
  const {api,calls}=fixture(()=>({result:Promise.reject(new Error('网络中断'))}));
  await assert.rejects(api.drawRole(),/网络中断/);
  assert.equal(calls.length,1);
});

test('转生扩写与小说润色共用章节策略，修复失败不覆盖存档和书架',async () => {
  const {api,store,calls} = fixture({标题:'新章节',正文:'原文'},'bad','bad','bad','bad');
  let sim = api.startRoulette('旅人');
  sim = api.playRoulette(sim.id,0,'confirm',{result:sim.template.stages[0].options[0]});
  if (!sim.finished) sim = api.playRoulette(sim.id,1,'finish');
  sim = api.publishRouletteBook(sim.id,'旅行');
  await api.expandRouletteChapter(sim.id,0);
  const before = structuredClone(store.getRoulette());
  await assert.rejects(api.expandRouletteChapter(sim.id,0),/修复失败/);
  await assert.rejects(api.polishNovelChapter(sim.bookId,0),/修复失败/);
  assert.deepEqual(store.getRoulette(),before);
  assert.deepEqual(store.getBook(sim.bookId).chapters[0],{title:'新章节',text:'原文'});
  assert.equal(calls.length,5);
  for (const c of calls) assert.deepEqual(c.outputSchema.required,['title','text']);
});

test('狼人杀只补缺失席位，保留首次有效发言',async () => {
  const {api,store,calls} = fixture({'2':'原发言'},{'2':'不可覆盖','3':'补充','4':'补充','5':'补充','6':'补充'});
  const role = api.saveRole({name:'测试',prompt:'语气平和'});
  const game = api.startWerewolf([role],true,null,'economy');
  store.update(next=>{next.werewolf.phase='speak';});
  const result = await api.playWerewolf(game.token,0,'我听听');
  assert.equal(result.fallback,false);
  assert.equal(calls.length,2);
  assert.equal(result.log.find(item=>item.speaker===2).text,'原发言');
  assert.equal(result.log.find(item=>item.speaker===3).text,'补充');
});
