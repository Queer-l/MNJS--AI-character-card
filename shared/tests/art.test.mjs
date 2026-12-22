import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';
import { imageRequest } from '../../desktop/src/image-client.cjs';

const image = {key:'a'.repeat(64)+'.png',name:'测试图片'};
const config = {name:'画笔',address:'https://test.invalid/v1/images/generations',model:'example',key:'dummyKey'};
function fixture(draw) {
  let disk = null;
  const open = () => createStoreWithStorage({read:()=>disk,write:v=>{disk=v}},
    {isEncryptionAvailable:()=>true,encrypt:v=>'sealed:'+v,decrypt:v=>v.slice(7)}, randomUUID);
  const store = open(), api = {}, calls = [];
  createWorkspace({store, notify:()=>{},readImageBytes:()=>new Uint8Array([1,2,3]),
    imageRequest:(request,timeout)=>{
      calls.push({request,timeout});
      return draw ? draw() : {result:Promise.resolve(image)};
    }
  }).register((name,fn)=>{api[name]=fn;});
  const profileId = api.saveArtProfile(config);
  return {store,open,api,calls,profileId};
}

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
