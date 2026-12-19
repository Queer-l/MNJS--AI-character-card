import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';
import { buildRequest, modelRequest } from '../../desktop/src/model-client.cjs';

const profile = { format:'chat', name:'日常', model:'test', address:'https://example.invalid/v1', key:'dummy' };
const defaults = { reasoningEffort:'low', replyFormat:'text', showStats:'on' };
const done = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  let saved = null;
  const open = () => createStoreWithStorage({read:()=>saved, write:s=>{saved=s;}},
    {isEncryptionAvailable:()=>true, encrypt:k=>k, decrypt:k=>k}, randomUUID);
  const store = open(), calls = [], events = [], api = {};
  const outputs = [];
  createWorkspace({store, notify:event=>events.push(event), modelRequest(config, timeout, delta) {
    calls.push(config);
    const raw = outputs.shift() ?? (config.plainReply ? '纯文本' : '{"reply":"结构化"}');
    delta?.('开始');
    return { result:Promise.resolve(raw), usage:{outputTokens:calls.length*10} };
  }}).register((name,fn)=>{api[name]=fn;});
  api.saveProfile({...profile, chatOptions:defaults});
  api.saveProfile({...profile, name:'旧版'});
  const [a,b] = api.load().profiles;
  api.activateProfile(a.id);
  return { store, open, api, calls, events, outputs, a, b };
}

test('同模型下对话逐项覆盖和恢复，分支与重启保留设置，旧版继续用 JSON', async () => {
  const {store,open,api,calls,a,b} = fixture();
  const id = api.newSession(), other = api.newSession();
  api.setSessionProfile(id, null, {reasoningEffort:'medium',showStats:'off'});
  api.send(id,'你好');
  assert.throws(()=>api.setSessionProfile(id,null,{}), /生成结束/);
  await done();
  assert.equal(calls[0].reasoningEffort,'medium');
  assert.equal(calls[0].schemaType,'none');
  assert.equal(calls[0].includeUsage,false);
  assert.doesNotMatch(calls[0].system,/只返回一个 JSON/);
  const branch = api.branchSession(id,1);
  assert.deepEqual(open().getSession(branch).chatOptions,{reasoningEffort:'medium',showStats:'off'});
  api.send(other,'早');
  await done();
  assert.equal(calls[1].reasoningEffort,'low');
  assert.equal(calls[1].includeUsage,true);
  api.setSessionProfile(id, null, {reasoningEffort:'',replyFormat:'json'});
  api.regenerate(id,1);
  await done();
  assert.equal(calls[2].schemaType,'conversation');
  assert.equal(calls[2].reasoningEffort,'low');
  const answer = store.getSession(id).messages[1];
  assert.equal(answer.stats.outputTokens,30);
  assert.ok(answer.stats.totalMs >= answer.stats.firstMs);
  api.selectReply(id,1,0);
  assert.equal(store.getSession(id).messages[1].stats.outputTokens,10);
  assert.equal(store.getSession(id).messages[1].text,'纯文本');
  api.setSessionProfile(id,b.id,{});
  api.send(id,'旧配置');
  await done();
  assert.equal(calls[3].schemaType,'conversation');
  assert.equal(calls[3].reasoningEffort,undefined);
  assert.ok(!JSON.stringify(calls[3].messages).includes('outputTokens'));
  assert.throws(()=>api.setSessionProfile(id,a.id,{replyFormat:'bad'}),/无效/);
  assert.throws(()=>api.saveProfile({...profile,chatOptions:{reasoningEffort:'bad'}}),/无效/);
  assert.equal(store.sessionProfileId(id),b.id);
});

test('纯文本遵守字数约束但不发修复请求，结构化修复累计 Token', async () => {
  const {api, calls, store, outputs, events} = fixture();
  const id=api.newSession();
  api.saveGeneral({maxReply:4});
  outputs.push('超过字数的回复');
  api.send(id,'你好');
  await done();
  assert.equal(calls.length,1);
  assert.ok(events.some(e=>e.type==='error' && /超出/.test(e.message)));
  assert.equal(store.getSession(id).messages.length,0);
  api.setSessionProfile(id,null,{replyFormat:'json'});
  outputs.push('格式错误','{"reply":"修复"}');
  api.send(id,'你好');
  await done();
  const {stats} = store.getSession(id).messages[1];
  assert.equal(stats.outputTokens,50);
  assert.equal(stats.repaired,true);
});

test('三种协议的推理参数与结构化输出并存，自动档不附加推理参数', () => {
  const body = (format,reasoningEffort) => JSON.parse(buildRequest({format,reasoningEffort}).body);
  assert.equal(body('chat','low').reasoning_effort,'low');
  assert.deepEqual(body('responses','none').reasoning,{effort:'none'});
  assert.equal(body('anthropic','medium').output_config.effort,'medium');
  assert.equal(body('anthropic','medium').output_config.format.type,'json_schema');
  assert.equal(body('anthropic','none').thinking.type,'disabled');
  for (const format of ['chat','responses','anthropic']) assert.deepEqual(body(format,'auto'),body(format));
});

test('流式纯文本立即预览正文，过滤开头思考段，并读取实际用量', async t => {
  const deltas = [];
  const chunks = [
    {choices:[{delta:{content:'<think>思考'}}]},
    {choices:[{delta:{content:'</think>你好'}}]},
    {choices:[{delta:{content:'！'},finish_reason:'stop'}]},
    {choices:[],usage:{completion_tokens:42}}
  ];
  t.mock.method(globalThis,'fetch',async (_,init)=>{
    const body=JSON.parse(init.body);
    assert.equal(body.response_format,undefined);
    assert.equal(body.stream_options.include_usage,true);
    return new Response(chunks.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')+'data: [DONE]\n\n',
      {headers:{'content-type':'text/event-stream'}});
  });
  const req=modelRequest({...profile,plainReply:true,schemaType:'none',includeUsage:true},2000,s=>deltas.push(s));
  await req.result;
  assert.equal(deltas[0],'你好');
  assert.equal(req.usage.outputTokens,42);
});

test('中转站拒绝流式用量时仅移除统计参数重试一次，保留推理强度和回复格式', async t => {
  const sent = [];
  t.mock.method(globalThis,'fetch',async (_,init)=>{
    sent.push(JSON.parse(init.body));
    if (sent.length === 1) return new Response('unsupported stream_options',{status:400});
    return new Response(JSON.stringify({choices:[{message:{content:'好'}}]}));
  });
  const req = modelRequest({...profile,reasoningEffort:'low',plainReply:true,schemaType:'none',includeUsage:true},2000);
  assert.equal(await req.result,'好');
  assert.equal(sent.length,2);
  const {stream_options,...rest} = sent[0];
  assert.deepEqual(stream_options,{include_usage:true});
  assert.deepEqual(sent[1],rest);
  assert.equal(req.usage.outputTokens,undefined);
});

test('Responses 和 Anthropic 的流式用量来自服务商，正文正常结束', async t => {
  const events = {
    responses:[{type:'response.output_text.delta',delta:'好'},{type:'response.completed',response:{usage:{output_tokens:23}}}],
    anthropic:[{type:'content_block_delta',delta:{text:'好'}},{type:'message_delta',usage:{output_tokens:23}},{type:'message_stop'}]
  };
  t.mock.method(globalThis,'fetch',async url=>new Response(events[url].map(x=>'data: '+JSON.stringify(x)+'\n\n').join(''),
    {headers:{'content-type':'text/event-stream'}}));
  for (const format of Object.keys(events)) {
    const req = modelRequest({format,url:format,plainReply:true,schemaType:'none'},2000);
    assert.equal(await req.result,'好');
    assert.equal(req.usage.outputTokens,23);
  }
});
