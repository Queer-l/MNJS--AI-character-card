import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage } from '../core/store.mjs';
import dialogue from '../web/dialogue.js';

const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const render = (text,options) => dialogue.render(text,escape,options);
const kinds = html => [...html.matchAll(/class="semantic-(\w+)"/g)].map(m=>m[1]);

test('同一段中分别显示环境、动作、台词和心声，并保留标点、空行和原文',()=>{
  const raw = '【场景】咖啡馆\n窗外的雨渐渐大了。她放下咖啡，抬头看向你。“今晚还回去吗？”（其实，她还想多坐一会儿。）\n\n【系统提示】即将打烊。';
  const html = render(raw);
  assert.deepEqual(kinds(html),['scene','scenery','action','speech','thought','event']);
  assert.equal(html.replace(/<[^>]+>/g,''),raw);
});

test('显式标签、心理活动与大世界的括号动作优先于引号推断',()=>{
  assert.deepEqual(kinds(render('【心声】“好想回家。”\n【动作】喝茶\n[环境]安静。\n翌日清晨')),['thought','action','scenery','scene']);
  assert.deepEqual(kinds(render('她心想：“别让他看见。”')),['thought','thought']);
  assert.deepEqual(kinds(render('（递过雨伞）「借你。」（心想：她会喜欢吗？）',{town:true})),['action','speech','thought']);
  assert.deepEqual(kinds(render('她看向门口。*点头*',{infer:false})),['action']);
});

test('平常聊天、函数、数字和未闭合台词保留原样，补齐后按流式最终文本识别',()=>{
  for(const text of ['今天吃什么？','窗外在下雨吗？','笑死我了','sqrt(x) = 2 （100%）','“你还要']) {
    assert.equal(render(text),text);
  }
  assert.deepEqual(kinds(render('“你还要回去吗？”')),['speech']);
  assert.deepEqual(kinds(render('「你好」 『晚安』 "Good night"')),['speech','speech','speech']);
});

test('保留加粗、代码、引用、分隔线，嵌套和流式片段都不执行消息中的 HTML',()=>{
  const raw = '“**等一下**”\n`*保留代码*`\n> *拿起杯子*\n---\n【系统】<img src=x onerror=alert(1)>\n*<script>hello</script>*';
  const html = render(raw);
  assert.match(html,/<strong>等一下<\/strong>/);
  assert.match(html,/<code class="md-code">\*保留代码\*<\/code>/);
  assert.deepEqual(kinds(html),['speech','quote','action','rule','event','action']);
  assert.match(html,/&lt;img/);
  for(let i=0;i<=raw.length;i++) assert.doesNotMatch(render(raw.slice(0,i)),/<\/?(?:img|script)/);
});

test('语义渲染默认开启，关闭偏好跨重启、修改其他设置后仍保留',()=>{
  let saved=null;
  const open=()=>createStoreWithStorage({read:()=>saved,write:value=>{saved=value}},
    {isEncryptionAvailable:()=>true,encrypt:s=>s,decrypt:s=>s},randomUUID);
  const store=open();
  assert.equal(store.snapshot().general.semanticRendering,true);
  store.saveGeneral({semanticRendering:'false'});
  store.saveGeneral({assistantBubble:'rounded'});
  const reopened=open();
  assert.equal(reopened.snapshot().general.semanticRendering,false);
  reopened.saveGeneral({semanticRendering:'true'});
  assert.equal(open().snapshot().general.semanticRendering,true);
});
