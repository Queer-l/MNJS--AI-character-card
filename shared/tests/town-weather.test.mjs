import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import map from '../web/town-map.js';
import { createStoreWithStorage } from '../core/store.mjs';
import { registerTown } from '../core/town.mjs';

test('自动天气完整周期和固定天气选项均只包含晴天和雨天',()=>{
  assert.deepEqual(Array.from(map.climates),['自动','晴','小雨','大雨']);
  for(let minutes=0;minutes<14*1440;minutes+=60){
    assert.ok(['晴','小雨','大雨'].includes(map.weatherAt({climate:'自动',minutes})));
  }
});

test('自动天气跟随游戏日期切换，固定天气跨夜保持',()=>{
  const w={climate:'自动',minutes:480};
  assert.equal(map.weatherAt(w),'晴');
  assert.equal(map.weatherAt(w,719.99),'晴');
  assert.equal(map.weatherAt(w,720),'小雨');
  assert.equal(map.weatherAt(w,1080),'晴');
  assert.equal(map.weatherAt(w,1440+420),'大雨');
  for(const climate of map.climates.slice(1)) {
    assert.equal(map.weatherAt({climate,minutes:1440+420}),climate);
  }
});

test('自动和固定雨天的活动在室内举行，保留剧情场次和领奖标识',()=>{
  const w={climate:'自动',minutes:480};
  const morning=map.calendar(w);
  assert.equal(morning[1].place,'青叶咖啡馆');
  assert.deepEqual(map.calendar({...w,minutes:720})[1],{...morning[1],active:true});
  for(const climate of ['小雨','大雨']) {
    const rainy=map.calendar({...w,climate});
    assert.ok(rainy.every(f=>f.indoor));
    assert.deepEqual(rainy.map(f=>f.key),morning.map(f=>f.key));
    assert.equal(map.calendar({...w,climate},'湖畔野餐')[1].title,'湖畔野餐');
  }
});

test('切换天气时用当前游戏时刻校正旧值，重新读档保留大雨，见闻只记一次',()=>{
  let saved=null;
  const open=()=>createStoreWithStorage({read:()=>saved,write:value=>{saved=value}},
    {isEncryptionAvailable:()=>true,encrypt:s=>s,decrypt:s=>s},randomUUID);
  const store=open(),api={};
  registerTown((name,fn)=>{api[name]=fn;},{store,townMap:map});
  const town={name:'溪木镇',id:randomUUID(),climate:'自动',weather:'晴',minutes:480};
  api.saveTown(town);
  api.saveTown({...town,minutes:720});
  assert.equal(store.snapshot().towns[0].weather,'小雨');
  for(let i=0;i<2;i++) api.saveTown({...town,minutes:720,climate:'大雨'});
  const w=open().snapshot().towns[0];
  assert.equal(w.climate,'大雨');
  assert.equal(w.weather,'大雨');
  assert.deepEqual(w.journal.entries.filter(e=>e.kind==='天气').map(e=>e.line),
    ['天气从晴转为小雨。','天气从小雨转为大雨。']);
});

test('空闲居民大雨时避雨，雨停后恢复日程，不打断已有计划',()=>{
  const window={townMap:map};
  runInNewContext(readFileSync(new URL('../web/town-activities.js',import.meta.url),'utf8'),{window});
  const world={minutes:1440+1020,weather:'大雨',mode:'local'};
  const a={id:'guest',walker:{cell:map.spawn},r:{id:'guest',plan:[],shifts:[],wait:0}};
  let destination;
  const routine=window.createTownRoutine({world,members:new Map([[a.id,a]]),board:()=>({}),
    place:name=>map.places.find(p=>p.name===name),move:(_,p)=>{destination=p.name;}});
  a.r.plan.push({action:'talk'});
  assert.equal(routine.act(a),false);
  a.r.plan=[];
  assert.equal(routine.act(a),true);
  assert.equal(destination,'钟楼书屋');
  world.weather='晴';
  assert.equal(routine.act(a),false);
});
