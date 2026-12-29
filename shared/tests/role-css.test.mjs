import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import css from '../web/role-css.js';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';
import { embedRoleInPng, extractCharaFromPng, parseCharacterCard, roleToCardV2 } from '../core/formats.mjs';

const compile = source => css.compile(source,()=>true);

test('预览、对话和镇上交谈分别限定选择器范围',()=>{
  const rules=compile(css.example+'\n/* 字体 */ .assistant small, .user small { font-family: "微软雅黑", sans-serif; } .story-line {color: #ffaabb}');
  const chat=css.scoped(rules,'chat');
  assert.match(chat,/#messages \.message\.assistant > \.message-content\{background:linear-gradient/);
  assert.match(chat,/#messages \.message\.assistant > small,#messages \.message\.user > small/);
  assert.doesNotMatch(chat,/story-line|role-bubble-preview/);
  assert.match(css.scoped(rules,'preview'),/\.role-bubble-preview \.message\.user > \.message-content/);
  const town=css.scoped(rules,'town');
  assert.match(town,/\.town-story \.story-line \.semantic-speech/);
  assert.match(town,/\.town-story \.story-line\{color:#ffaabb/);
  assert.doesNotMatch(town,/\.message|#messages/);
});

test('选择器简写和全称一致，支持角色单独设置语义样式',()=>{
  const render=s=>css.scoped(compile(s+' {color: white !important}'),'chat');
  assert.equal(render('.assistant'),render('.message.assistant > .message-content'));
  assert.equal(render('.user .semantic-action'),render('.user .message-content .semantic-action'));
  assert.doesNotMatch(render('.assistant .semantic-thought'),/\.user|!important !important/);
});

test('不允许样式影响其他页面、加载外部资源或引入额外规则',()=>{
  for (const raw of [
    'body {color:red}', '.assistant, .sidebar {color:blue}', '.assistant:has(input) {color:red}',
    '.user {position:fixed}', '.assistant {background:url(https://example.invalid/a)}',
    '.story-line {background-image:image-set("a" 1x)}', '.assistant {background:var(--external)}',
    '.message-content {color:red}</style><script>test</script>', '@import "theme.css";',
    '.assistant {color:blue', '.assistant { color: blue; } trailing', ' '.repeat(css.limit+1)
  ]) assert.throws(()=>compile(raw));
  assert.throws(()=>css.compile('.user { color: not-a-color }',()=>false),/color/);
});

test('CSS 和开关随角色卡、旧对话快照、JSON、PNG 和本地存档保留',()=>{
  let saved=null;
  const open=()=>createStoreWithStorage({read:()=>saved,write:v=>{saved=v}},
    {isEncryptionAvailable:()=>true,encrypt:s=>s,decrypt:s=>s},randomUUID);
  const store=open();
  const id=store.saveRole({name:'清禾',prompt:'经营咖啡馆',chatTheme:{customCss:css.example,assistantColor:'#123456'}});
  const sid=store.newSession(id);
  const role=store.snapshot().roles[0];
  assert.equal(role.chatTheme.cssEnabled,true);
  for(const card of [roleToCardV2(role),extractCharaFromPng(embedRoleInPng(null,role))]) {
    const copy=store.saveRole(parseCharacterCard(card));
    assert.deepEqual(store.getRole(copy).chatTheme,role.chatTheme);
  }
  const edit={id,name:role.name,prompt:role.prompt};
  store.saveRole({...edit,chatTheme:{...role.chatTheme,cssEnabled:false}});
  const loaded=open();
  assert.equal(loaded.getRole(id).chatTheme.cssEnabled,false);
  assert.equal(loaded.getRole(id).chatTheme.customCss,css.example);
  assert.equal(loaded.getSession(sid).character.chatTheme.customCss,css.example);
  loaded.saveRole({...edit,chatTheme:{customCss:'  '}});
  assert.equal(loaded.getRole(id).chatTheme,null);
});

function library() {
  let saved=null;
  function open() {
    const store=createStoreWithStorage({read:()=>saved,write:v=>{saved=v}},
      {isEncryptionAvailable:()=>true,encrypt:s=>s,decrypt:s=>s},randomUUID);
    const api={};
    createWorkspace({store}).register((name,fn)=>{api[name]=fn;});
    return {store,api,general:()=>store.snapshot().general,open};
  }
  return open();
}

test('样式库支持预览内置样式、保存副本、设为默认、编辑、停用和删除',()=>{
  const {api,general,open}=library();
  assert.equal(general().activeCssId,'');
  const builtins=general().cssPresets.filter(p=>p.builtin);
  assert.ok(builtins.length>=3);
  for(const p of builtins) assert.ok(css.scoped(compile(p.css),'library').includes('.css-library-preview'));
  const first=builtins[0];
  api.activateCssPreset(first.id);
  assert.equal(css.resolve(null,general()).customCss,first.css);
  const copy={name:'星夜',css:first.css};
  const id=api.saveCssPreset(copy);
  assert.equal(general().activeCssId,first.id);
  assert.throws(()=>api.saveCssPreset(copy),/同名/);
  assert.throws(()=>api.saveCssPreset({...copy,id:first.id}));
  assert.throws(()=>api.deleteCssPreset(first.id));
  assert.throws(()=>api.activateCssPreset('missing'));
  assert.throws(()=>api.saveCssPreset({name:'空样式',css:' '}));
  assert.throws(()=>api.saveCssPreset({name:'过长',css:'x'.repeat(css.limit+1)}));
  api.saveCssPreset({id,name:'星夜修改',css:css.example,activate:true});
  api.saveGeneral({assistantBubble:'glass'});
  const restarted=open();
  assert.equal(restarted.general().activeCssId,id);
  assert.equal(css.resolve(null,restarted.general()).customCss,css.example);
  restarted.api.activateCssPreset('');
  assert.equal(css.resolve(null,restarted.general()),null);
  restarted.api.activateCssPreset(id);
  restarted.api.deleteCssPreset(id);
  assert.equal(restarted.general().activeCssId,'');
  assert.equal(restarted.general().cssPresets.length,builtins.length);
});

test('角色专属样式独立于全局，停用后回到全局，备份可恢复选择和自定义内容',()=>{
  const a=library(),b=library();
  const id=a.api.saveCssPreset({name:'全局',css:css.example,activate:true});
  const only={customCss:'.user {color: teal;}'};
  assert.equal(css.resolve(only,a.general()),only);
  assert.equal(css.resolve({...only,cssEnabled:false},a.general()).customCss,css.example);
  const backup=a.store.exportBackupData();
  assert.equal(backup.general.cssPresets.length,1);
  b.api.saveCssPreset({name:'已有',css:'.assistant {color: brown;}'});
  b.store.importBackupData(backup,'merge');
  assert.equal(b.general().activeCssId,id);
  assert.equal(b.general().cssPresets.filter(p=>!p.builtin).length,2);
  assert.equal(css.resolve(null,b.general()).customCss,css.example);
  delete backup.general.cssPresets;
  delete backup.general.activeCssId;
  b.store.importBackupData(backup,'replace');
  assert.equal(b.general().activeCssId,'');
  assert.ok(b.general().cssPresets.every(p=>p.builtin));
});
