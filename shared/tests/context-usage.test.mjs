import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { addUsage, normalizeUsage } from '../core/model-usage.mjs';
import { planContext } from '../core/context.mjs';

test('命中数、未命中数、未报告和非法值可区分，缓存写入只算输入', () => {
  assert.deepEqual(normalizeUsage({prompt_cache_hit_tokens:40,prompt_cache_miss_tokens:60}),
    {inputTokens:100,cachedTokens:40});
  assert.deepEqual(normalizeUsage({input_tokens:30,cache_creation_input_tokens:70,cache_read_input_tokens:0}),
    {inputTokens:100,cachedTokens:0});
  assert.deepEqual(normalizeUsage({prompt_tokens:80}),{inputTokens:80});
  assert.deepEqual(normalizeUsage({prompt_tokens:80,prompt_cache_hit_tokens:81,completion_tokens:-1}),{inputTokens:80});
});

test('回复和记忆面板区分真实用量、估算、零命中与未报告，按当时窗口计占比', () => {
  const source = readFileSync(new URL('../web/ui.js', import.meta.url), 'utf8');
  const data = { general: {}, contextUsage: { chat: { tokens: 321, ratio: 0.1, limit: 8000 } } };
  const view = runInNewContext(source.slice(source.indexOf('function memoryProgress('),
    source.indexOf('function chatArticle(')) + '\n({memoryProgress, replyStats})',
    { data, generation: null, chatProfile: () => true });
  for (const raw of [
    { prompt_tokens: 200, cached_tokens: 100 },
    { prompt_tokens: 200, prompt_tokens_details: { cached_tokens: 100 } },
    { input_tokens: 80, cache_creation_input_tokens: 20, cache_read_input_tokens: 100 },
    { input_tokens: 200, input_tokens_details: { cached_tokens: 100 } }
  ]) {
    const stats = addUsage({ context: { limit: 4000 }, firstMs: 12, totalMs: 45 },
      normalizeUsage({ ...raw, output_tokens: 22 }));
    const drawer = view.memoryProgress({ id: 'chat', messages: [{role:'user'}, {role:'assistant', stats}] });
    assert.match(drawer, /本地估算 · 当前上下文 321/);
    for (const html of [drawer, view.replyStats(stats)]) {
      assert.match(html, /输入 200 Token（占当时窗口 5.0%）/);
      assert.match(html, /输出 22 Token · 缓存命中 100 Token · 命中率 50.0%/);
    }
    assert.match(view.replyStats({...stats, cachedTokens:0}), /命中率 0.0%/);
    assert.match(view.replyStats({...stats, cachedTokens:undefined}), /缓存命中率 —/);
    assert.doesNotMatch(view.replyStats({...stats, requests:2}), /占当时窗口/);
  }
});

test('同名配置按 ID 累计，缓存命中率按 Token 加权，历史切换不会重复计费，重启保留统计', async () => {
  let saved=null;
  const open=()=>createStoreWithStorage({read:()=>saved,write:text=>{saved=text;}},
    {isEncryptionAvailable:()=>true,encrypt:x=>x,decrypt:x=>x},randomUUID);
  const store=open(), api={}, events=[];
  const samples=[
    ['答',{inputTokens:900,cachedTokens:810,outputTokens:12}],
    ['重写',{inputTokens:100,cachedTokens:0,outputTokens:8}],
    ['再写',{inputTokens:500,outputTokens:15}],
    ['新答',{inputTokens:10,cachedTokens:5,outputTokens:3}]
  ];
  createWorkspace({store,notify:e=>events.push(e), modelRequest:config=>{
    assert.equal(config.includeUsage,true);
    assert.ok(!('profileId' in config));
    const [raw,usage]=samples.shift();
    return {result:Promise.resolve(raw),usage};
  }}).register((name,fn)=>{api[name]=fn;});
  const config={name:'同名',format:'chat',model:'a',address:'https://example.invalid',key:'test',chatOptions:{showStats:'off'}};
  api.saveProfile(config);api.saveProfile(config);
  const [a,b]=api.load().profiles;
  api.activateProfile(a.id);
  const id=api.newSession(), tick=()=>new Promise(resolve=>setImmediate(resolve));
  api.send(id,'问题');await tick();
  const stats=store.getSession(id).messages[1].stats;
  assert.equal(stats.cacheInputTokens,900);
  assert.equal(stats.cachedTokens,810);
  assert.equal(stats.outputTokens,12);
  api.regenerate(id,1);await tick();
  api.regenerate(id,1);await tick();
  api.selectReply(id,1,0);api.branchSession(id,1);
  api.setSessionProfile(id,b.id);
  api.send(id,'继续');await tick();
  api.saveProfile({...config,id:a.id,name:'改名'});
  const [first,second]=open().snapshot().profiles.map(p=>p.usage);
  assert.equal(first.requests,3);
  assert.equal(first.inputTokens,1500);
  assert.equal(first.outputTokens,35);
  assert.equal(first.cachedTokens/first.cacheInputTokens,.81);
  assert.equal(first.cacheReports,2);
  assert.equal(second.requests,1);
  assert.equal(second.cachedTokens,5);
  assert.equal(events.filter(e=>e.type==='profile-usage').length,4);
  assert.ok(events.filter(e=>e.type==='done').every(e=>e.contextUsage.history>0));
});

test('预留输出与本轮输入，历史只取连续完整轮次，超预算的记忆和世界书不注入', () => {
  const messages=Array.from({length:12},(_,i)=>({role:i%2?'assistant':'user',text:i+'段'.repeat(280),stats:{}}));
  const general={contextWindow:4000,prompt:'规则',maxTokens:800};
  const session={messages,longSummary:'大'.repeat(4000),sceneSummary:'有效场景',
    character:{prompt:'角色',lorebook:[{keys:['灯'],content:'大'.repeat(4000)},{keys:['灯'],content:'小条目'}]}};
  const plan=planContext(session,general,{},[{role:'user',text:'灯'.repeat(500)}]);
  assert.ok(plan.usage.tokens+plan.usage.reserve<=general.contextWindow);
  assert.equal(plan.usage.reserve,800);
  assert.equal(plan.usage.skippedLore,1);
  assert.equal(plan.usage.skippedMemory,1);
  assert.deepEqual(plan.loreIndices,[1]);
  assert.ok(plan.usage.rounds>0 && plan.usage.rounds<6);
  assert.deepEqual(plan.messages.slice(0,-1),messages.slice(-2*plan.usage.rounds).map(({role,text})=>({role,text})));
  assert.match(plan.messages.at(-1).text,/有效场景/);
  assert.doesNotMatch(plan.system,/有效场景|长期总结/);
  assert.throws(()=>planContext(session,general,{},[{role:'user',text:'长'.repeat(5000)}]),/上下文窗口/);
});

test('续写保留完整前缀，动态参考只发送一次', () => {
  const messages=[{role:'user',text:'上轮'},{role:'assistant',text:'上轮回答'}];
  const turn=[{role:'user',text:'本轮'},{role:'assistant',text:'半段正文'},{role:'user',text:'续写'}];
  const plan=planContext({messages},{},{},turn,'本次改写要求');
  assert.deepEqual(plan.messages.slice(0,2),messages);
  assert.match(plan.messages[2].text,/本次改写要求.*【用户原文】\n本轮$/s);
  assert.deepEqual(plan.messages.slice(-2),turn.slice(1));
  assert.equal(turn[0].text,'本轮');
  assert.equal(JSON.stringify(plan.messages).split('本次改写要求').length,2);
});
