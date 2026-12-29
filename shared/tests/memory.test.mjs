import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';
import { buildRequest, extractStreamingReply } from '../../desktop/src/model-client.cjs';

const tick = () => new Promise(resolve => setImmediate(resolve));
function setup(options = {}) {
  const store = createStoreWithStorage({read:()=>null, write:()=>{}},
    {isEncryptionAvailable:()=>true, encrypt:x=>x, decrypt:x=>x}, randomUUID);
  const api = {}, calls = [], events = [], jobs = [];
  const workspace = createWorkspace({store, notify:event=>events.push(event),
    modelRequest(config, timeout, delta) {
      calls.push(config);
      if (config.schemaType === 'memory') {
        const job = Promise.withResolvers();
        jobs.push(job);
        return {result:job.promise, cancel:()=>{job.cancelled=true;}};
      }
      delta?.('正');
      return {result:Promise.resolve('正文'+calls.length)};
    }
  });
  workspace.register((name, fn)=>{api[name]=fn;});
  api.saveProfile({name:'本地测试',model:'M',key:'test',address:'https://example.invalid',format:'chat'});
  api.activateProfile(api.load().profiles[0].id);
  // 清空可编辑的系统提示词，避免默认 Skill 正文长度影响 Token 阈值用例。
  api.saveGeneral({ ...options, prompt: '' });
  const id = api.newSession();
  const send = async text => { api.send(id,text); await tick(); };
  const finish = async (i=0) => {
    jobs[i].resolve(JSON.stringify({shortSummary:'短'+i,longSummary:'长'+i}));
    await tick();
  };
  return {id,api,store,events,calls,jobs,send,finish,workspace,chat:()=>store.getSession(id)};
}

test('回退取消未完成的总结，迟到结果不会覆盖保留轮次的记忆', async () => {
  const { api, id, send, chat, jobs, finish } = setup();
  await send('保留');
  api.summarizeNow(id);
  await finish();
  await send('删除');
  api.summarizeNow(id);
  api.rewindSession(id, 2, 4);
  assert.equal(jobs[1].cancelled, true);
  await finish(1);
  assert.equal(chat().summaryCoveredMessages, 2);
  assert.equal(chat().longSummary, '长0');
  assert.equal(api.load().memoryStatus[id], 'idle');
});

test('前台只请求正文，上下文达到 70% 阈值后独立压缩，忙时继续聊天且覆盖点准确', async ()=>{
  // contextWindow=4000 => 70% 阈值 = 2800 tokens；每轮约 600 中文字符 ≈ 720 tokens，4 轮后超过 2800 触发自动压缩
  const {api,id,send,chat,jobs,calls,events,finish}=setup({recentRounds:1,contextWindow:4000});
  for(let i=1;i<=4;i++) await send('第'+i+'轮'+'测'.repeat(600));
  assert.equal(calls[0].schemaType,'none');
  assert.equal(calls[0].plainReply,true);
  assert.equal(calls[0].outputSchema,undefined);
  assert.equal(calls[3].messages.length,7);
  assert.deepEqual(events.slice(-3).map(e=>e.type),['delta','done','memory']);
  assert.equal(calls[4].stream,false);
  assert.deepEqual(calls[4].outputSchema.required,['shortSummary','longSummary','sceneSummary','relationshipSummary','pendingSummary','openingSummary']);
  assert.equal(JSON.parse(calls[4].messages[0].text).turns.length,4);
  assert.equal(chat().messages.length,8);
  api.summarizeNow(id);
  await send('第五轮');
  assert.equal(jobs.length,1);
  await finish();
  assert.equal(chat().summaryCoveredMessages,8);
  assert.equal(chat().messages[7].summary.longSummary,'长0');
  assert.equal(chat().messages.length,10);
  await send('第六轮');
  // 阶梯窗口锚定在 covered - 2*recentRounds = 6：保留第 4 轮（2 条）+ 第 5 轮（2 条）+ 第 6 轮输入（1 条）= 5 条
  assert.equal(calls.at(-1).messages.length,5);
  assert.match(calls.at(-1).messages.at(-1).text,/长0/);
  const branch=api.branchSession(id,9);
  assert.equal(api.load().sessions.find(s=>s.id===branch).longSummary,'长0');
  api.summarizeNow(id);
  assert.deepEqual(JSON.parse(calls.at(-1).messages[0].text).turns.map(t=>t.user),['第五轮','第六轮']);
  await finish(1);
});

test('默认 1M 上下文在未达 70% 阈值前不会频繁压缩，且压缩后窗口不逐轮滑动以保持缓存前缀', async () => {
  const { api, id, send, jobs, calls, finish } = setup({ recentRounds: 2 });
  for (let i = 1; i <= 6; i++) await send('短消息' + i);
  assert.equal(jobs.length, 0);
  const usage = api.load().contextUsage[id];
  assert.equal(usage.limit, 1_000_000);
  assert.equal(usage.threshold, 700_000);
  assert.equal(usage.shouldCompact, false);
  // 手动压缩一次覆盖前 6 轮（12 条），保留 recentRounds=2 => 锚点固定在第 8 条
  api.summarizeNow(id);
  await finish(0);
  await send('第七轮');
  const firstAfter = calls.at(-1).messages.map(m => m.text);
  const firstSystem = calls.at(-1).system;
  await send('第八轮');
  const secondAfter = calls.at(-1).messages.map(m => m.text);
  // 记忆只出现在末尾本轮参考。系统提示词和已保存历史仍保持相同前缀（追加而非滑动踢出头部）。
  assert.equal(calls.at(-1).system, firstSystem);
  assert.equal(secondAfter.length, firstAfter.length + 2);
  assert.deepEqual(secondAfter.slice(0, firstAfter.length - 1), firstAfter.slice(0, -1));
  assert.match(firstAfter.at(-1), /长0/);
  assert.match(secondAfter.at(-1), /长0/);
});

test('切换模型只取消当前对话的旧总结，迟到的结果不会写入', async () => {
  const { api, id, send, jobs, finish, chat, store, calls } = setup({ contextWindow: 4000 });
  api.saveProfile({ name: '备用', model: 'N', key: 'test', address: 'https://example.invalid', format: 'chat' });
  const other = api.newSession();
  const [a, b] = api.load().profiles;
  await send('甲'.repeat(2500));
  api.send(other, '乙'.repeat(2500));
  await tick();
  api.setSessionProfile(id, a.id);
  assert.ok(!jobs[0].cancelled);
  api.setSessionProfile(id, b.id);
  assert.ok(jobs[0].cancelled);
  assert.ok(!jobs[1].cancelled);
  await finish(0);
  await finish(1);
  assert.equal(chat().shortSummary, undefined);
  assert.equal(store.getSession(other).shortSummary, '短1');
  api.summarizeNow(id);
  assert.equal(calls.at(-1).model, 'N');
  await finish(2);
  assert.equal(chat().shortSummary, '短2');
});

test('切换全局配置时，固定使用原模型的对话继续整理记忆', async () => {
  const { api, id, send, jobs, finish, chat } = setup({ contextWindow: 4000 });
  api.saveProfile({ name: '备用', model: 'N', key: 'test', address: 'https://example.invalid', format: 'chat' });
  const [a, b] = api.load().profiles;
  api.setSessionProfile(id, a.id);
  await send('定'.repeat(2500));
  api.send(api.newSession(), '跟'.repeat(2500));
  await tick();
  api.activateProfile(b.id);
  assert.ok(!jobs[0].cancelled);
  assert.ok(jobs[1].cancelled);
  await finish(0);
  await finish(1);
  assert.equal(chat().shortSummary, '短0');
});

test('关闭自动总结、零保留轮次、失败重试和手动编辑',async()=>{
  const {api,id,send,chat,jobs,calls,finish}=setup({summaryRounds:0,recentRounds:0});
  await send('第一轮');
  await send('第二轮');
  assert.equal(jobs.length,0);
  assert.equal(calls[1].messages.length,3);
  api.summarizeNow(id);
  jobs[0].resolve('错误输出');
  await tick();
  assert.equal(api.load().memoryStatus[id],'failed');
  assert.equal(chat().messages.length,4);
  api.summarizeNow(id);
  await finish(1);
  api.saveContext(id,'longSummary','用户更正');
  await send('第三轮');
  assert.equal(calls.at(-1).messages.length,1);
  assert.match(calls.at(-1).messages.at(-1).text,/用户更正/);
  api.summarizeNow(id);
  api.saveContext(id,'shortSummary','手动保存');
  await finish(2);
  assert.equal(jobs[2].cancelled,true);
  assert.equal(chat().shortSummary,'手动保存');
  assert.equal(chat().summaryCoveredMessages,4);
});

test('重生成和切换候选不会混入另一条剧情的异步总结',async()=>{
  const {api,id,send,chat,jobs,calls,finish}=setup({contextWindow:4000});
  const firstText = '甲'.repeat(2500);
  await send(firstText); await finish();
  api.regenerate(id,1,'乙'.repeat(2500)); await tick();
  assert.doesNotMatch(calls[2].messages.at(-1).text,/长0/);
  await finish(1);
  api.selectReply(id,1,0);
  assert.equal(chat().longSummary,'长0');
  api.selectReply(id,1,1);
  assert.equal(chat().longSummary,'长1');
  api.regenerate(id,1,'丙'.repeat(2500)); await tick();
  api.selectReply(id,1,0); await finish(2);
  assert.equal(jobs[2].cancelled,true);
  assert.equal(chat().longSummary,'长0');
  assert.equal(chat().messages[0].text,firstText);
});

test('原文超预算只裁完整轮次；删除会话和退出时忽略迟到结果',async()=>{
  for(const mode of ['delete','close']){
    const {api,id,send,chat,jobs,calls,finish,events,workspace}=setup({historyChars:2000});
    await send('甲'.repeat(1100)); await send('乙'.repeat(1100));
    assert.equal(jobs.length,1);
    await send('丙');
    assert.equal(calls.at(-1).messages.length,3);
    assert.ok(events.some(e=>e.type==='history-limit'));
    if(mode==='close')workspace.close();else api.deleteSession(id);
    await finish();
    assert.equal(jobs[0].cancelled,true);
    if(mode==='close')assert.equal(chat().longSummary,undefined);
    else assert.throws(chat);
  }
});

test('三协议前台流式、后台非流式，支持跨片段转义',()=>{
  for(const format of ['chat','responses','anthropic']){
    for(const stream of [true,false]){
      const request=buildRequest({format,model:'m',messages:[],stream});
      assert.equal(JSON.parse(request.body).stream,stream);
    }
  }
  assert.equal(extractStreamingReply('{"reply":"早安'), '早安');
  assert.equal(extractStreamingReply('{"回复":"早安\\u4f'), '早安');
  assert.equal(extractStreamingReply('{"回复":"早安\\u4f60"}'), '早安你');
});

test('真实桌面协议解析在 SSE 结束前发出正文，后台请求只接收两份总结',async t=>{
  const {modelRequest}=await import('../../desktop/src/model-client.cjs');
  let writer;
  const stream=new ReadableStream({start(controller){writer=controller;}});
  t.mock.method(globalThis,'fetch',async (_url,options)=>{
    const body=JSON.parse(options.body);
    if(body.stream){
      assert.equal(body.response_format,undefined);
      return new Response(stream,{headers:{'content-type':'text/event-stream'}});
    }
    assert.deepEqual(body.response_format.json_schema.schema.required,['shortSummary','longSummary']);
    return Response.json({choices:[{message:{content:'{"shortSummary":"短","longSummary":"长"}'}}]});
  });
  const config={format:'chat',url:'https://example.invalid',model:'test',messages:[]};
  const seen=[];
  const req=modelRequest({...config,plainReply:true,schemaType:'none'},5000,value=>seen.push(value));
  const emit=content=>writer.enqueue(new TextEncoder().encode('data: '+JSON.stringify({choices:[{delta:{content}}]})+'\n\n'));
  emit('早');
  await tick();
  assert.deepEqual(seen,['早']);
  emit('安');
  writer.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
  writer.close();
  assert.equal(await req.result,'早安');
  const raw=await modelRequest({...config,schemaType:'memory',stream:false},5000).result;
  assert.equal(JSON.parse(raw).longSummary,'长');
});

test('旧版总结兼容，已整理轮次不再次发送，关闭自动压缩可取消已发出的任务',async()=>{
  const {api,id,store,send,calls,jobs,finish,chat}=setup({contextWindow:4000,recentRounds:0});
  const summary={shortSummary:'旧摘要',longSummary:'旧事实',summaryCoveredMessages:2};
  store.editSession(id,s=>{
    s.messages.push({role:'user',text:'旧问题'},{role:'assistant',text:'旧回答',summary});
    Object.assign(s,summary);
  });
  await send('新'.repeat(2500));
  assert.equal(calls[0].messages.length,1);
  assert.match(calls[0].messages.at(-1).text,/旧事实/);
  assert.equal(JSON.parse(calls[1].messages[0].text).turns.length,1);
  api.saveGeneral({autoCompact:false});
  await finish();
  assert.ok(jobs[0].cancelled);
  assert.equal(chat().longSummary,'旧事实');
});
