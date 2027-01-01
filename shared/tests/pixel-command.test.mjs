import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import map from '../web/town-map.js';
import game from '../web/pixel-match.js';
import { createStoreWithStorage } from '../core/store.mjs';
import { registerTown } from '../core/town.mjs';
import { pixelRequest } from '../core/pixel-tactics.mjs';

const {createMatch,gear,point,visible,ray,sight,walls}=game;
function rng(seed) {
  return ()=> (seed=seed*16807%2147483647)/2147483647;
}
test('战术小屋位于旧镇东侧，各门可达，读档后坐标保持不变',()=>{
  assert.ok(map.commandDoor.x>=64);
  assert.equal(map.buildingAt(map.commandDoor),map.commandDoor);
  for(const door of map.doors) assert.ok(map.route(map.spawn,door),door.name);
  assert.ok(map.route({x:45,y:22},map.commandDoor));
  const api={};
  let saved=null;
  const open=()=>createStoreWithStorage({read:()=>saved,write:v=>{saved=v;}},
    {isEncryptionAvailable:()=>true,encrypt:s=>s,decrypt:s=>s},randomUUID);
  registerTown((k,f)=>api[k]=f,{store:open(),townMap:map});
  api.saveTown({name:'溪木镇',id:randomUUID(),player:map.commandDoor});
  assert.deepEqual(open().snapshot().towns[0].player,point(71,19));
});

test('共享视野受距离、墙体、浓烟和观察者存活限制，射线在首个障碍处结束',()=>{
  const a={x:120,y:160,hp:100},b={x:296,y:160,hp:100},target=point(260,160);
  assert.ok(!visible([a],target,[])); // 木箱
  assert.ok(visible([a,b],target,[]));
  assert.ok(!visible([a,b],target,[{x:280,y:160,r:9}]));
  b.hp=0;
  assert.ok(!visible([a,b],target,[]));
  assert.equal(ray(a,1,0,sight),72);
  assert.equal(ray(a,1,0,sight,[{x:160,y:160,r:8}]),32);
  assert.ok(!visible([{x:300,y:580,hp:100}],point(300+sight+1,580),[]));
});

test('重度 AI 仅接收本人视野，回复只能改变本人行动',()=>{
  const match=createMatch('CT',false,rng(7));
  match.begin(3,1,'A','heavy');
  const r=match.round,cards=r.allies.map(u=>({id:String(u.i),name:'队员'+u.i}));
  Object.assign(r.allies[0],point(120,160));
  Object.assign(r.allies[1],point(296,160));
  Object.assign(r.foes[0],point(260,160));
  const request=slot=>pixelRequest(game.situation(r,cards,'开局',slot),cards);
  const a=request(1),b=request(2);
  assert.equal(a.payload.team,undefined);
  assert.equal(a.payload.self.name,cards[0].name);
  assert.equal(a.payload.site,'未知');
  assert.equal(a.payload.visible.length,0);
  assert.equal(b.payload.visible.length,1);
  const action={action:'架枪',zone:'原位',say:'我来守！'};
  assert.throws(()=>a.strategy.validate({...action,slot:2}));
  const plan=b.strategy.validate(action);
  match.applyTactics(plan,'开局',1);
  assert.ok(r.allies.every(u=>!u.mission));
  match.applyTactics(plan,'开局',2);
  assert.deepEqual(r.allies.filter(u=>u.mission).map(u=>u.i),[1]);
});

test('手枪局、购买、连败重置、换边与先到五胜',()=>{
  const match=createMatch('T',false,rng(5));
  assert.equal(match.begin(2,1,'A'),false);
  const wins=[false,false,false,true,true,true,true,false,true];
  let balance=0;
  for(const [i,won] of wins.entries()) {
    const side=i<3?'T':'CT',buy=gear.findIndex(g=>g.cost<=balance);
    assert.equal(match.side(),side);
    assert.equal(match.begin(buy,i%3,'B'),true);
    assert.equal(match.begin(3,1,'A'),false);
    const r=match.round;
    assert.equal(r.number,i+1);
    assert.equal(r.units.length,10);
    assert.ok(r.allies.every(u=>u.kit===gear[buy]&&u.team===side));
    if(!i) assert.ok(r.units.every(u=>u.kit.cost===0));
    assert.equal(match.player.money,balance-gear[buy].cost);
    for(const u of (won?r.foes:r.allies)) u.hp=0;
    match.tick();
    const expected=won?3400:i===1?3000:i===2?4000:2000;
    assert.equal(r.result.base,expected);
    const refund=won?gear[buy].cost:0;
    assert.equal(r.result.saveBonus,refund);
    assert.equal(r.result.reward,expected+refund);
    balance+=expected+refund-gear[buy].cost;
    assert.equal(match.player.money,balance);
    assert.equal(match.over(),i===8);
  }
  assert.equal(match.begin(3,0,'B'),false);
});

test('双方按存活比例返还起装花费，输赢都可保枪',()=>{
  const match=createMatch('T',false,rng(12));
  match.player.money=5000;
  match.cpu.money=3000;
  assert.equal(match.begin(0,1,'A'),true);
  const r=match.round;
  for(const u of r.allies.slice(2)) u.hp=0;
  r.foes[0].hp=0;
  r.remaining=.01;
  match.tick();
  assert.equal(r.result.reason,'进攻超时');
  assert.equal(r.result.survivors,2);
  assert.equal(r.result.saveBonus,2000);
  assert.equal(match.player.money,4000);
  assert.equal(match.cpu.money,5800);
});

test('交火击杀只给开枪方结算一次奖励',()=>{
  for(const first of ['T','CT']) {
    const match=createMatch(first,false,()=>0);
    match.begin(3,1,'A');
    const r=match.round;
    const [attacker]=r.units.filter(u=>u.team==='T');
    const defenders=r.units.filter(u=>u.team==='CT');
    for(const u of r.units) u.cool=60;
    Object.assign(attacker,point(400,568),{cool:0});
    Object.assign(defenders[0],point(440,568),{hp:1});
    for(const u of defenders.slice(1)) u.hp=0;
    match.tick();
    match.tick();
    assert.equal(r.result.reason,'防守方全灭');
    assert.equal(r.result.kills,first==='T'?1:0);
    assert.equal(r.result.killBonus,first==='T'?60:0);
    assert.equal(match.player.money,first==='T'?3460:2000);
    assert.equal(match.cpu.money,first==='T'?2000:3460);
  }
});

test('下包后进攻方全灭不结束，拆弹或引爆决定胜负，超时未下包防守方胜',()=>{
  for(const mode of ['defuse','explode','timeout']) {
    const match=createMatch('T',false,rng(21));
    match.begin(3,1,'A');
    const r=match.round;
    if(mode==='timeout') r.remaining=.01;
    else {
      r.bomb=point(808,136);
      r.carrier=null;
      for(const u of r.allies) u.hp=0;
      r.remaining=mode==='explode'?.2:10;
      Object.assign(r.foes[0],r.bomb);
      match.tick();
      assert.equal(r.result,null);
    }
    for(let j=0;j<100&&!r.result;j++) match.tick();
    assert.equal(r.result.reason,{defuse:'炸弹已拆除',explode:'A 点爆破成功',timeout:'进攻超时'}[mode]);
    assert.equal(r.result.plantBonus,mode==='timeout'?0:800);
    assert.equal(match.player.money,{defuse:2800,explode:4200,timeout:2000}[mode]);
    assert.equal(match.cpu.money,mode==='explode'?2000:3400);
  }
});

test('守包时在掩体间巡逻，接敌停止，临时任务结束后恢复',()=>{
  for(const site of ['A','B']) {
    const match=createMatch('T',false,rng(11));
    match.begin(3,1,site,'heavy');
    const r=match.round,u=r.carrier,enemy=r.foes[0];
    for(const v of r.units) if(v!==u&&v!==enemy) v.hp=0;
    Object.assign(u,game.sites[site],{path:[],cool:60});
    Object.assign(enemy,{path:[],cool:60});
    for(let i=0;i<42;i++) match.tick();
    assert.equal(u.mission.action,'巡逻');
    const start=point(u.x,u.y);
    Object.assign(enemy,{x:u.x,y:u.y-32});
    match.tick();
    assert.equal(u.mission.state,'交火');
    assert.equal(game.dist(u,start),0);
    Object.assign(enemy,point(456,72),{path:[]});
    match.tick();
    assert.ok(u.moving);
    match.applyTactics({orders:[{slot:3,action:'架枪',zone:'原位'}]},'已下包',3);
    assert.equal(u.mission.action,'架枪');
    const visited=new Set();
    let covered=false;
    for(let i=0;i<360;i++) {
      match.tick();
      if(u.mission.spot) visited.add(u.mission.spot);
      if(u.mission.state==='隐蔽') covered=true;
      assert.ok(game.dist(u,r.bomb)<=120);
    }
    assert.ok(covered&&visited.size>=2);
  }
});

test('掉包后最近队友接应，使用实际掉落位置继续推进',()=>{
  const match=createMatch('T',true,rng(27));
  match.begin(3,0,'A');
  const r=match.round;
  r.carrier.hp=0;
  match.tick();
  assert.ok(r.drop);
  const next=r.recovery;
  assert.ok(next.hp>0);
  for(let j=0;j<100&&r.drop;j++) match.tick();
  assert.equal(r.drop,null);
  assert.equal(r.carrier,next);
});

test('攻守六种指令与两种执行模式均可完成整场，所有小人不穿墙',()=>{
  const random=rng(37);
  let planted=0,smoked=0,shots=0;
  for(const side of ['T','CT']) for(const ai of [true,false]) for(let k=0;k<3;k++) {
    const m=createMatch(side,ai,random);
    while(!m.over()) {
      assert.ok(m.number()<=9);
      assert.ok(m.begin(gear.findIndex(g=>g.cost<=m.player.money),k,random()<.5?'A':'B'));
      const r=m.round;
      for(let i=0;i<1750&&!r.result;i++) {
        m.tick();
        if(r.shots.length) shots++;
        if(r.smokes.length) smoked++;
        if(i%5===0) for(const u of r.units) {
          assert.ok(!walls.some(([x,y,w,h])=>u.x>=x&&u.x<=x+w&&u.y>=y&&u.y<=y+h));
        }
      }
      if(r.bomb) planted++;
      assert.ok(r.result);
    }
    assert.equal(Math.max(m.player.wins,m.cpu.wins),5);
  }
  assert.ok(planted&&smoked&&shots);
});
