import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage, readChatOptions } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';
import { matchLorebook, repetitionHints, narrativePrompt, rewritePrompt } from '../core/narrative.mjs';
import { roleToCardV2, parseCharacterCard } from '../core/formats.mjs';
import { buildRequest } from '../../desktop/src/model-client.cjs';

const tick = () => new Promise(resolve=>setImmediate(resolve));
const sample = '她微微一愣，拨弄了一下头发。\n\n“嗯。”\n\n她歪了歪头看向你。\n\n“你觉得呢？”';
const profile = { format:'chat', name:'A', model:'a', address:'https://example.invalid/v1', key:'test' };
const lorebook = [
  {keys:['灯塔'], content:'七点亮灯',priority:2},
  {keys:['书信'], content:'未拆封信',priority:8}
];
function fixture(options={},general={summaryRounds:0}) {
  let saved=null;
  const open=()=>createStoreWithStorage({read:()=>saved,write:v=>{saved=v;}},
    {isEncryptionAvailable:()=>true,encrypt:k=>k,decrypt:k=>k}, randomUUID);
  const store=open(), calls=[], api={}, responses=[], events=[];
  createWorkspace({store,notify:e=>events.push(e),modelRequest:p=>{
    calls.push(p);
    const next=responses.shift() ?? sample;
    return { result:Promise.resolve(typeof next==='string'?next:JSON.stringify(next)) };
  }}).register((k,f)=>{api[k]=f;});
  api.saveProfile({...profile,chatOptions:options});
  api.activateProfile(api.load().profiles[0].id);
  api.saveGeneral(general);
  const role=api.saveRole({name:'测试',prompt:'角色私有设定',greeting:'最初在海岸相遇的开场原文',lorebook});
  const id=api.newSession(role);
  async function send(text='继续') {api.send(id,text); await tick();}
  return {open,store,calls,api,responses,events,id,send,role};
}

test('防重复聚焦助手，识别首尾、布局、问句和动作；轻度需三轮，关闭时无提醒',()=>{
  const h=['a','b'].flatMap(t=>[{role:'user',text:t},{role:'assistant',text:sample}]);
  const result=repetitionHints(h).join(' ');
  for(const feature of ['开头','结尾','段落','问句','歪头']) assert.ok(result.includes(feature),result);
  assert.deepEqual(repetitionHints(h,{variety:'light'}),[]);
  assert.deepEqual(repetitionHints(h,{variety:'off'}),[]);
  assert.deepEqual(repetitionHints(h.map(m=>({...m,role:'user'}))),[]);
  const flags={openings:'off',endings:'off',paragraphs:'off',questions:'off'};
  assert.doesNotMatch(repetitionHints(h,flags).join(' '),/开头|结尾|段落|问句/);
  assert.match(repetitionHints([...h,...h],{variety:'light'}).join(' '),/段落/);
  assert.match(repetitionHints(h,{variety:'strong'}).join(' '),/新信息/);
  assert.deepEqual(repetitionHints([{role:'assistant',text:'【好感度：20】'},{role:'assistant',text:'【好感度：20】'}]),[]);
});

test('剧情防重复按近几轮的行为识别不同措辞，已换场或关闭时不作提示',()=>{
  const rows = (...texts)=>texts.map(text=>({role:'assistant',text}));
  const wait = rows('她在门前等着你的回答。','他在窗边静候答复。');
  assert.match(repetitionHints(wait).join(' '),/等待答复/);
  assert.doesNotMatch(repetitionHints(wait,{variety:'light'}).join(' '),/等待答复/);
  assert.doesNotMatch(repetitionHints([...wait,...rows('列车已经开走了。')]).join(' '),/等待答复/);
  const trip = rows('他收拾好行李。','她正在打点行囊。');
  assert.match(repetitionHints(trip).join(' '),/准备出发/);
  assert.deepEqual(repetitionHints(trip,{variety:'off'}),[]);
  assert.match(repetitionHints(rows('明天要不要一起去喝茶？','周五愿意跟我逛书店吗？')).join(' '),/重复邀约/);
  assert.match(repetitionHints(rows('你确定吗？','真的要走？')).join(' '),/反复确认/);
});

test('日常短句与小说区分，篇幅提示仅随当前输入发送，定向改写及手动长度优先',async()=>{
  const {api,send,calls,store,id}=fixture({style:'daily'});
  await send('晚安');
  await send('今天好累');
  await send('场景描写：桥上的人群');
  assert.match(calls[0].system,/角色设定：测试\n角色私有设定/);
  assert.match(calls[0].system,/优先于文风/);
  assert.match(calls[0].system,/简短对白/);
  assert.match(calls[0].system,/避免反问/);
  assert.equal(calls[0].system,calls[2].system);
  assert.match(calls[0].messages.at(-1).text,/本轮简短接话/);
  assert.match(calls[1].messages.at(-1).text,/回应对方的感受/);
  assert.match(calls[2].messages.at(-1).text,/展开关键变化/);
  assert.equal(calls[1].messages[0].text,'晚安');
  assert.equal(store.getSession(id).messages[0].text,'晚安');
  api.regenerate(id,5,'晚安',{mode:'detail'});await tick();
  assert.doesNotMatch(calls[3].messages.at(-1).text,/本轮简短接话/);
  api.setSessionProfile(id,null,{style:'novel',inner:'high',scenery:'low'});
  await send('晚安');
  assert.match(calls[4].system,/沿用当前视角/);
  assert.match(calls[4].system,/心理描写采用「丰富」/);
  assert.doesNotMatch(calls[4].messages.at(-1).text,/本轮简短接话/);
  api.setSessionProfile(id,null,{lengthMode:'manual',minReply:5});
  await send('晚安');
  assert.doesNotMatch(calls[5].system,/只写一句/);
  assert.doesNotMatch(calls[5].messages.at(-1).text,/本轮简短接话/);
});

test('角色主动性和代写权限独立生效，覆盖、分支与恢复模型默认值互不干扰',async()=>{
  const {api,id,open,calls,send}=fixture({pace:'slow',agency:'minor',style:'fast'});
  await send();
  assert.match(calls[0].system,/放慢节奏/);
  assert.match(calls[0].system,/仅可补足/);
  api.setSessionProfile(id,null,{pace:'fast',agency:'on'});
  await send();
  assert.match(calls[1].system,/主动带动剧情/);
  assert.match(calls[1].system,/不要替用户说话/);
  const branch = api.branchSession(id,3);
  api.setSessionProfile(id,null,{pace:'wait',agency:'coauthor'});
  await send();
  assert.match(calls[2].system,/只回应当前话题/);
  assert.match(calls[2].system,/简短对白.*必须留给用户/);
  assert.doesNotMatch(calls[2].system,/尽快推进|主动带动剧情/);
  assert.deepEqual(open().getSession(branch).chatOptions,{pace:'fast',agency:'on'});
  api.setSessionProfile(id,null,{pace:'',agency:''});
  await send();
  assert.equal(calls[3].system,calls[0].system);
  assert.match(narrativePrompt([],{},true),/不要替用户说话/);
  assert.doesNotMatch(narrativePrompt([],{agency:'off'},true),/不要替用户说话/);
  assert.throws(()=>readChatOptions({agency:'invalid'}));
  assert.throws(()=>readChatOptions({pace:'invalid'}));
});

test('普通发送不会多发请求，防重复提示只随本轮发送，不写入会话',async()=>{
  const {send,calls,store,id}=fixture();
  await send();await send();await send();
  assert.equal(calls.length,3);
  assert.equal(calls[1].system,calls[2].system);
  assert.deepEqual(calls[1].messages.at(-1),{role:'user',text:'继续'});
  assert.match(calls[2].messages.at(-1).text,/近期重复特征.*\n\n【用户原文】\n继续$/);
  assert.deepEqual(store.getSession(id).messages[4],{role:'user',text:'继续'});
  assert.equal(store.getSession(id).messages.length,6);
});

test('不同文风、篇幅及自定义设置按用户选择组装',()=>{
  for(const style of ['natural','daily','novel','fast','emotion','group']) {
    assert.ok(narrativePrompt([],{style,pace:'slow',inner:'low',scenery:'high'},true,{}).includes('放慢'));
  }
  assert.equal(narrativePrompt([],{style:'custom',variety:'off',lengthMode:'manual'},true,{}),'');
  assert.match(narrativePrompt([],{lengthMode:'short'},true,{}),/80～200/);
  assert.doesNotMatch(narrativePrompt([],{lengthMode:'short'},true,{minReply:500}),/80～200/);
  assert.match(narrativePrompt([],{},true,{}),/只写一句/);
  for(const o of [{variety:'unknown'},{temperature:2.1},{topP:-1},{loreBudget:-1},{lengthMode:'manual',minReply:121,maxReply:120}]) {
    assert.throws(()=>readChatOptions(o));
  }
});

test('采样逐项继承，分支、重启、恢复备份不丢失，额外惩罚限定 chat 格式',async()=>{
  const {api,id,calls,send,store,open}=fixture({temperature:0.72,maxTokens:510,style:'daily',frequencyPenalty:0.35},
    {temperature:0.6,topP:0.93,maxTokens:4096,summaryRounds:0});
  api.setSessionProfile(id,null,{temperature:0,style:'fast',presencePenalty:0,repetitionPenalty:1.06});
  await send();
  const config=calls[0];
  assert.equal(config.temperature,0);assert.equal(config.topP,0.93);assert.equal(config.maxTokens,510);
  assert.match(config.system,/尽快推进/);
  const body=format=>JSON.parse(buildRequest({...config,format}).body);
  assert.equal(body('chat').frequency_penalty,0.35);assert.equal(body('chat').presence_penalty,0);
  assert.equal(body('chat').repetition_penalty,1.06);
  for(const format of ['responses','anthropic']) assert.ok(!/penalty/.test(JSON.stringify(body(format))));
  const branch=api.branchSession(id,1);
  assert.equal(open().getSession(branch).chatOptions.style,'fast');
  const backup=store.exportBackupData();
  api.setSessionProfile(id,null,{});
  await send();
  assert.equal(calls[1].temperature,0.72);assert.match(calls[1].system,/简短对白/);
  store.importBackupData(backup,'replace');
  assert.equal(store.getSession(id).chatOptions.temperature,0);
});

test('自定义长度覆盖模型与全局限制，并实际校验纯文本',async()=>{
  const {api,id,calls,send,responses,events}=fixture({lengthMode:'manual',minReply:100},{minReply:50});
  api.setSessionProfile(id,null,{lengthMode:'manual',maxReply:3});
  responses.push('成功','超出长度限制');
  await send();await send();
  assert.doesNotMatch(calls[0].system,/正文最少/);
  assert.match(calls[0].system,/正文最多 3/);
  assert.ok(events.some(e=>e.type==='error' && /超出/.test(e.message)));
});

test('世界书优先级、直接命中、预算、冷却、用户模式与角色卡往返',async()=>{
  const card={name:'测试',lorebook};
  const history=[{role:'user',text:'灯塔'},{role:'assistant',text:'书信',loreIndices:[0,1]}];
  const match=(s,o={})=>matchLorebook(card,history,s,o).map(m=>m.index);
  assert.deepEqual(match('继续'),[1,0]);
  assert.deepEqual(match('灯塔'),[0,1]);
  assert.deepEqual(match('继续',{loreCooldown:1}),[]);
  assert.deepEqual(match('灯塔',{loreCooldown:1}),[0]);
  assert.deepEqual(match('继续',{loreMode:'user'}),[]);
  assert.deepEqual(match('书信',{loreBudget:12}),[1]);
  assert.deepEqual(match('书信',{loreBudget:0}),[]);
  assert.equal(parseCharacterCard(roleToCardV2(card)).lorebook[1].priority,8);
  const {api,id,calls,send,store}=fixture({loreCooldown:1});
  await send('灯塔');await send();
  assert.equal(calls[0].system,calls[1].system);
  assert.match(calls[0].messages[0].text,/七点亮灯/);
  assert.doesNotMatch(JSON.stringify(calls[1].messages),/七点亮灯/);
  assert.deepEqual(store.getSession(id).messages[1].loreIndices,[0]);
  assert.ok(!JSON.stringify(calls[1].messages).includes('loreIndices'));
  api.regenerate(id,3,'书信');await tick();
  api.selectReply(id,3,0);assert.equal(store.getSession(id).messages[3].loreIndices,undefined);
});

test('首次整理提取开场与分层记忆，分支和切换候选保留各自的事实',async()=>{
  const {api,id,calls,send,store,responses}=fixture({}, {contextWindow:4000});
  const summary={shortSummary:'刚到码头',longSummary:'彼此相识',openingSummary:'海边初遇',sceneSummary:'码头',relationshipSummary:'朋友',pendingSummary:'找船'};
  responses.push('好',summary,'继续',{...summary,sceneSummary:'船上',pendingSummary:'暂无'});
  await send('进'.repeat(2500));
  assert.equal(calls.length,2);
  const first=JSON.parse(calls[1].messages[0].text);
  assert.match(first.greeting,/开场原文/);
  assert.ok(!JSON.stringify(first).includes('角色私有设定'));
  await send('续'.repeat(2500));
  assert.match(calls[2].system,/海边初遇/);
  for(const key of ['shortSummary','longSummary','sceneSummary','relationshipSummary','pendingSummary']) {
    assert.ok(calls[2].messages.at(-1).text.includes(summary[key]),key);
  }
  assert.doesNotMatch(calls[2].system,/开场原文/);
  assert.equal(JSON.parse(calls[3].messages[0].text).greeting,undefined);
  assert.equal(store.getSession(api.branchSession(id,1)).sceneSummary,'码头');
  api.saveContext(id,'relationshipSummary','挚友');
  api.setSessionProfile(id,null,{greetingMode:'full'});
  responses.push('另一条线',{...summary,sceneSummary:'岸边'});
  api.regenerate(id,3);await tick();
  assert.match(calls[4].system,/开场原文/);
  assert.doesNotMatch(calls[4].messages.at(-1).text,/船上|挚友/);
  api.selectReply(id,3,0);
  assert.equal(store.getSession(id).relationshipSummary,'挚友');
  api.selectReply(id,3,1);
  assert.equal(store.getSession(id).sceneSummary,'岸边');
});

test('三种协议按变化频率由低到高排列上下文，触发词变化不改固定前缀', async () => {
  const { api, id, calls, send } = fixture({}, { autoCompact: false });
  api.saveContext(id, 'longSummary', '长期记忆内容');
  api.saveContext(id, 'relationshipSummary', '关系记忆内容');
  api.saveContext(id, 'pendingSummary', '待办记忆内容');
  api.saveContext(id, 'shortSummary', '短期记忆内容');
  api.saveContext(id, 'prePrompt', '会话前置指令');
  api.saveContext(id, 'sceneSummary', '码头见面');
  await send('出门');
  await send('灯塔');
  await send('打开书信');
  const sys = calls[2].system;
  const iRole = sys.indexOf('角色设定：');
  const iFormat = sys.indexOf('直接输出本轮对话正文');
  const iPre = sys.indexOf('前置提示词：');
  assert.ok(iRole >= 0 && iRole < iFormat && iFormat < iPre, sys);
  assert.doesNotMatch(sys,/长期记忆内容|关系记忆内容|待办记忆内容|短期记忆内容|码头见面|七点亮灯|未拆封信|近期重复特征/);
  assert.equal(calls[0].system,sys);
  assert.equal(calls[1].system,sys);
  for (const format of ['chat','responses','anthropic']) {
    const body=JSON.parse(buildRequest({...calls[2],format}).body);
    assert.ok(!body.response_format && !body.text?.format && !body.output_config?.format);
    const messages=body.input ?? body.messages;
    assert.equal(body.instructions ?? body.system ?? messages.shift().content,sys);
    assert.deepEqual(messages.map(m=>m.role),['user','assistant','user','assistant','user']);
    assert.deepEqual(messages.slice(0,-1).map(m=>m.content),['出门',sample,'灯塔',sample]);
    const last=messages.at(-1).content;
    const sequence=['长期总结：','人物关系：','待办与伏笔：','短期总结：','当前场景：','触发的世界书设定：','近期重复特征','【用户原文】\n打开书信'];
    const indices=sequence.map(marker=>last.indexOf(marker));
    assert.ok(indices.every(index=>index>=0) && indices.every((index,i)=>i===0 || indices[i-1]<index),last);
    assert.match(last,/长期记忆内容.*关系记忆内容.*待办记忆内容.*短期记忆内容.*码头见面.*七点亮灯.*未拆封信.*近期重复特征.*【用户原文】\n打开书信$/s);
  }
});

test('旧式总结不移除开场，定向重生成仅用一次，原稿与自定义要求不污染后续输入',async()=>{
  const {api,id,calls,send,store,responses}=fixture({}, {contextWindow:4000});
  responses.push('原稿片段',{shortSummary:'旧摘要',longSummary:'旧事实'});
  await send('今晚出发'+'走'.repeat(2500));
  api.saveGeneral({autoCompact:false});
  assert.throws(()=>api.regenerate(id,1,undefined,{mode:'custom',text:'  '}),/改写/);
  api.regenerate(id,1,undefined,{mode:'custom',text:'改成书信体'});await tick();
  assert.equal(calls[2].system,calls[0].system);
  assert.match(calls[2].messages.at(-1).text,/原稿片段.*改成书信体.*【用户原文】\n今晚出发/s);
  assert.equal(store.getSession(id).messages[1].variants.length,2);
  api.selectReply(id,1,0);
  await send();
  assert.match(calls[3].system,/开场原文/);
  assert.doesNotMatch(calls[3].system,/改成书信体/);
  assert.doesNotMatch(JSON.stringify(calls[3].messages),/改成书信体/);
  for(const mode of ['rephrase','plot','detail','concise','character'])assert.match(rewritePrompt({mode},sample),/仅本轮改写/);
  assert.throws(()=>rewritePrompt({mode:'invalid'},sample),/无效/);
});
