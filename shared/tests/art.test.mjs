import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';
import { imageRequest } from '../../desktop/src/image-client.cjs';

const image = {key:'a'.repeat(64)+'.png',name:'测试图片'};
const config = {name:'画笔',address:'https://test.invalid/v1/images/generations',model:'example',key:'dummyKey'};
function fixture(draw) {
  let disk = null;
  const open = () => createStoreWithStorage({read:()=>disk,write:v=>{disk=v}},
    {isEncryptionAvailable:()=>true,encrypt:v=>'sealed:'+v,decrypt:v=>v.slice(7)}, randomUUID);
  const store = open(), api = {}, calls = [], events = [];
  createWorkspace({store, notify:event=>events.push(event), readImageBytes:()=>new Uint8Array([1,2,3]),
    modelRequest:()=>({result:Promise.resolve('两人走进了月光下的森林。')}),
    imageRequest:(request,timeout)=>{
      calls.push({request,timeout});
      return draw ? draw() : {result:Promise.resolve(image)};
    }
  }).register((name,fn)=>{api[name]=fn;});
  const profileId = api.saveArtProfile(config);
  return {store,open,api,calls,profileId,events};
}

const done = () => new Promise(resolve => setImmediate(resolve));
function sceneFixture(draw) {
  const f = fixture(draw);
  const { api, profileId } = f;
  api.saveProfile({format:'chat', name:'对话', address:'https://chat.invalid', model:'chat', key:'key'});
  api.activateProfile(api.load().profiles[0].id);
  const role = api.saveRole({name:'向导', appearance:'银发', prompt:'不发送给绘图模型的设定'});
  const id = api.newSession(role);
  const configure = every => api.setSessionProfile(id, null, {}, every === null ? null : { profileId, every });
  const send = async (text, target = id) => { api.send(target, text); await done(); };
  const source = readFileSync(new URL('../web/art-ui.js', import.meta.url), 'utf8');
  const document = { createElement:()=>({addEventListener(){}}), body:{append(){}}, addEventListener(){} };
  const create = runInNewContext(source, {window:{}, document});
  const ui = create({state:api.load, escape:String, url:key=>key});
  return { ...f, role, id, configure, send, ui };
}

test('删除末轮清除插画关联并恢复旧背景，图片留在画廊', async () => {
  let sequence = 0;
  const { api, store, id, configure, send, ui } = sceneFixture(() => ({
    result: Promise.resolve({ ...image, key: String(++sequence).repeat(64) + '.png' })
  }));
  configure(1);
  await send('第一轮');
  const first = ui.background(store.getSession(id));
  await send('第二轮');
  assert.notEqual(ui.background(store.getSession(id)).key, first.key);
  api.rewindSession(id, 2, 4);
  const session = store.getSession(id);
  assert.deepEqual(session.illustrations.map(link => link.index), [1]);
  assert.equal(ui.background(session).key, first.key);
  assert.equal(api.load().gallery.length, 2);
});

test('剧情背景按启用后的新增轮次绘制，保留插画、画廊和分支，手动画图不替换背景', async()=>{
  const { api, store, open, id, role, configure, send, calls, ui, events } = sceneFixture();
  const other = api.newSession(role);
  await send('开启之前');
  for (const value of [0, -1, 1.5, 1000, '']) assert.throws(()=>configure(value), /整数/);
  assert.throws(()=>api.setSessionProfile(id,null,{}, {every:1,profileId:'missing'}), /绘图模型/);
  configure('2');
  await send('第一轮');
  await send('另一段对话', other);
  configure(2);
  assert.equal(calls.length,0);
  await send('去哪里？');
  assert.equal(calls.length,1);
  const prompt = calls[0].request.params.prompt;
  assert.match(prompt,/银发[\s\S]*去哪里？[\s\S]*月光下的森林/);
  assert.doesNotMatch(prompt,/不发送给绘图模型/);
  const [item] = api.load().gallery;
  assert.equal(item.kind,'story');
  assert.deepEqual(item.target,{sessionId:id,index:5,variant:0});
  assert.equal(events.find(e=>e.type==='story-art' && e.item)?.item.id,item.id);
  const saved = open().getSession(id);
  assert.deepEqual(ui.background(saved),image);
  assert.match(ui.illustrations(saved,5),/查看剧情插画/);
  assert.equal(ui.background(store.getSession(other)),undefined);
  assert.equal(store.getRole(role).background,null);
  const branch = api.branchSession(id,5);
  assert.deepEqual(ui.background(store.getSession(branch)),image);
  assert.equal(ui.background(store.getSession(api.branchSession(id,3))),undefined);
  api.regenerate(id,5);
  await done();
  assert.equal(calls.length,1);
  assert.equal(ui.background(store.getSession(id)),undefined);
  api.selectReply(id,5,0);
  const manual = await api.drawImage({prompt:'手动',target:item.target});
  assert.equal(ui.background(store.getSession(id)),store.getArt(item.id).image);
  assert.match(ui.illustrations(store.getSession(id),5),new RegExp(manual.id));
  configure(null);
  assert.equal(ui.background(store.getSession(id)),undefined);
  assert.equal(store.getSession(id).illustrations.length,2);
  api.artAction('delete',item.id);
  assert.equal(ui.background(store.getSession(branch)),undefined);
});

test('剧情图异步排队，取消、绘图失败和关闭功能均不破坏正文或已有插画', async()=>{
  const requests=[];
  const {api,store,id,configure,send,calls,events,ui} = sceneFixture(()=>{
    let finish, fail;
    const result = new Promise((resolve,reject)=>{finish=resolve;fail=reject;});
    requests.push({finish,fail});
    return {result,cancel:()=>finish(image)};
  });
  configure(1);
  const manual=api.drawImage({prompt:'手动'});
  await send('第一轮');
  await send('第二轮');
  assert.equal(calls.length,1);
  requests[0].finish(image);
  await manual;
  requests[1].finish(image);
  await done();
  assert.equal(calls.length,3);
  requests[2].fail(new Error('绘图服务不可用'));
  await done();
  assert.match(events.find(e=>e.type==='story-art' && e.error).error,/不可用/);
  assert.deepEqual(ui.background(store.getSession(id)),image);
  await send('第三轮');
  await send('第四轮');
  configure(null);
  api.cancelImage();
  await done();
  assert.equal(calls.length,4);
  assert.equal(store.getSession(id).messages.length,8);
  assert.equal(store.getSession(id).illustrations.length,1);
  assert.equal(api.load().gallery.length,2);
});

test('后续剧情图成功才替换背景，删除最新作品回退到上一张，同角色的对话互不影响', async()=>{
  const second = {key:'b'.repeat(64)+'.png'};
  const images = [image, second];
  const {api,id,role,configure,send,store,ui,profileId} = sceneFixture(()=>({result:Promise.resolve(images.shift())}));
  const other = api.newSession(role);
  api.setSessionProfile(other,null,{}, {profileId,every:1});
  configure(1);
  await send('进入树林');
  await send('来到海边');
  assert.deepEqual(ui.background(store.getSession(id)),second);
  assert.equal(ui.background(store.getSession(other)),undefined);
  api.artAction('delete',api.load().gallery[0].id);
  assert.deepEqual(ui.background(store.getSession(id)),image);
  const backup=store.exportBackupData();
  api.removeArtProfile(profileId);
  api.saveArtProfile({...config,name:'新设备绘图'});
  store.importBackupData(backup,'replace');
  assert.equal(store.getSession(id).storyBackground,undefined);
  assert.match(ui.illustrations(store.getSession(id),1),/查看剧情插画/);
});

test('只有保留暂存回复才计轮，删除绘图配置不改用其他服务', async()=>{
  const {api,store,id,configure,send,calls,profileId}=sceneFixture();
  configure(1);
  store.editSession(id,s=>{s.recovery={count:0,input:'出发',text:'抵达'};});
  api.recoverReply(id,'keep');
  await done();
  assert.equal(calls.length,1);
  api.saveArtProfile({...config,name:'另一套'});
  api.removeArtProfile(profileId);
  await send('继续');
  assert.equal(calls.length,1);
  assert.equal(store.getSession(id).storyBackground,undefined);
});

test('绘图配置独立加密，换地址须重新输入密钥，快照和备份不含密钥', async()=>{
  const {api,open,store,profileId,calls}=fixture();
  assert.equal(api.load().activeArtId,profileId);
  assert.equal(api.load().profiles.length,0);
  assert.equal(open().artProfile().key,config.key);
  assert.ok(!JSON.stringify(api.load()).includes(config.key));
  assert.ok(!JSON.stringify(store.exportBackupData()).includes(config.key));
  assert.throws(()=>api.saveArtProfile({...config,id:profileId,address:'https://other.invalid/v1',key:''}),/密钥|API Key/);
  assert.throws(()=>api.saveArtProfile({...config,address:'https://test.invalid/v1?secret=1'}));
  const id=api.saveArtProfile({...config,name:'第二套',timeout:'90',style:'国画'});
  api.useArtProfile(id);
  await api.drawImage({prompt:'雪山'});
  assert.equal(calls[0].timeout,90000);
  assert.equal(calls[0].request.url,config.address);
  assert.match(calls[0].request.params.prompt,/国画/);
  api.removeArtProfile(id);
  assert.equal(open().artProfile().id,profileId);
});

test('生成时切换候选，图片保留在原候选，分支继承引用，删除画廊作品保留角色封面', async()=>{
  let finish;
  const {store,open,api,calls}=fixture(()=>({result:new Promise(resolve=>{finish=resolve;})}));
  const rid=api.saveRole({name:'阿青',prompt:'寻路者',appearance:'银发'});
  assert.equal(store.getRole(rid).appearance,'银发');
  const id=api.newSession(rid);
  store.editSession(id,s=>s.messages=[{role:'user',text:'去哪'},{role:'assistant',text:'北',
    activeVariant:0,variants:[{text:'北'},{text:'南'}]}]);
  const target={sessionId:id,index:1,variant:0};
  const job=api.drawImage({prompt:'山林',target,reference:'/9j/AAAA'});
  assert.equal(calls[0].request.url,'https://test.invalid/v1/images/edits');
  api.selectReply(id,1,1);
  finish(image);
  const item=await job;
  assert.equal(store.getSession(id).messages[1].text,'南');
  assert.equal(store.getSession(id).illustrations[0].variant,0);
  await assert.rejects(api.drawImage({prompt:'山林',target}),/版本/);
  const branch=api.branchSession(id,1);
  assert.equal(open().getSession(branch).illustrations[0].id,item.id);
  const early=api.branchSession(id,0);
  assert.deepEqual(store.getSession(early).illustrations,[]);
  api.artAction('favorite',item.id);
  assert.equal(open().getArt(item.id).favorite,true);
  const backup=store.exportBackupData();
  assert.equal(backup.gallery.length,1);
  assert.equal(store.referencedImageKeys().has(image.key),true);
  assert.ok(!JSON.stringify(backup).includes('/9j/'));
  api.artAction('cover',item.id,rid);
  api.artAction('delete',item.id);
  assert.equal(store.getRole(rid).cover.key,image.key);
  assert.equal(store.getSession(branch).illustrations.length,0);
  assert.equal(store.getSession(id).illustrations.length,0);
  assert.equal(store.referencedImageKeys().has(image.key),true);
  store.importBackupData(backup,'replace');
  assert.equal(open().getArt(item.id).image.key,image.key);
});

test('立绘可应用到未保存的新角色，开场白可插画，消息正文不包含图片',async()=>{
  const {store,api}=fixture();
  const item=await api.drawImage({kind:'portrait',prompt:'蓝发'});
  const role=api.saveRole({name:'云',prompt:'向导',greeting:'你好',cover:{artId:item.id}});
  const sessionId=api.newSession(role);
  assert.equal(store.getRole(role).cover.key,image.key);
  await api.drawImage({prompt:'月下',target:{sessionId,index:-1,variant:0}});
  assert.equal(store.getSession(sessionId).illustrations.length,1);
  assert.equal(store.getSession(sessionId).messages.length,0);
});

test('角色图片和聊天背景可分别使用画廊图片，替换背景时保留立绘', async () => {
  const scene = { key: 'b'.repeat(64) + '.png', name: '背景' };
  const images = [image, scene];
  const { api, open } = fixture(() => ({ result: Promise.resolve(images.shift()) }));
  const cover = await api.drawImage({ kind: 'portrait', prompt: '向导' });
  const background = await api.drawImage({ kind: 'background', prompt: '海岸' });
  assert.equal(background.kind, 'background');
  const role = { name: '云', prompt: '向导' };
  const id = api.saveRole({ ...role, cover: { artId: cover.id }, background: { artId: background.id } });
  const saved = open().getRole(id);
  assert.deepEqual(saved.cover, image);
  assert.deepEqual(saved.background, scene);
  api.saveRole({ ...role, id, background: { preset: 'backgrounds/study.svg', name: '书房' } });
  const updated = open().getRole(id);
  assert.deepEqual(updated.cover, image);
  assert.equal(updated.background.key, 'preset:backgrounds/study.svg');
});

test('禁止重复提交，取消后忽略迟到结果，失败可重新发起',async()=>{
  const {api}=fixture(()=>{
    let finish;
    return {result:new Promise(r=>{finish=r;}),cancel:()=>finish(image)};
  });
  for (let i=0;i<2;i++) {
    const drawing=api.drawImage({prompt:'画面'});
    await assert.rejects(api.drawImage({prompt:'另一个'}),/正在生成/);
    api.cancelImage();
    await assert.rejects(drawing,/取消/);
  }
  assert.equal(api.load().gallery.length,0);
});

test('桌面端文生图发 JSON，参考图用 multipart，拒绝缺图和错误响应', async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    requests.push(init);
    if(requests.length===3) return new Response('{"data":[]}');
    if(requests.length===4) return new Response('failed',{status:401});
    return new Response('{"data":[{"b64_json":"AQID"}]}');
  });
  const save=file=>{assert.deepEqual([...new Uint8Array(file.bytes)],[1,2,3]);return image;};
  const request=reference=>imageRequest({url:config.address,key:config.key,params:{prompt:'雨天',n:1},reference},2000,save).result;
  await request();
  await request('/9j/AAAA');
  assert.equal(JSON.parse(requests[0].body).prompt,'雨天');
  assert.equal(requests[1].body.get('image').type,'image/jpeg');
  assert.equal(requests[1].body.get('prompt'),'雨天');
  assert.equal(requests[1].headers.Authorization,'Bearer dummyKey');
  assert.equal(requests[1].redirect,'error');
  await assert.rejects(request(),/b64_json/);
  await assert.rejects(request(),/401/);
});
