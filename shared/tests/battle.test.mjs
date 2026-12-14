import test from 'node:test';
import assert from 'node:assert/strict';
import { registerBattle, playRound } from '../core/battle.mjs';

function setup(combo = [[1,120],[10,25]]) {
  const actions = {}, requests = [];
  const stats = {hp:250,attack:60,defense:45,speed:65};
  const skills = [0,2,1,3].map((cooldown,i) => ({
    name:'技能'+i, cooldown, effects:i === 1 ? combo : [[1,100]]
  }));
  registerBattle((key,fn) => actions[key] = fn,{
    store:{
      newId:() => 'game', getRole:id => ({id,name:id,prompt:'故事',cover:'hidden'}),
      roleProfileId:id => id, requestProfile:id => ({model:id})
    },
    modelRequest:request => {
      requests.push(request);
      return {result:Promise.resolve(JSON.stringify({player:{stats,skills},cpu:{stats,skills}}))};
    }
  });
  return {...actions,requests};
}

test('开局只请求一次，技能使用后跳过两个完整回合', async () => {
  const api = setup();
  let game = await api.startBattle('a','b');
  assert.equal(api.requests[0].model,'a');
  assert.equal(JSON.parse(api.requests[0].messages[0].text).cpu.prompt,'故事');
  assert.ok(!api.requests[0].messages[0].text.includes('hidden'));
  const play = i => api.playBattle(game.token,game.round,i);
  game = play(1);
  assert.equal(game.team[0].skills[1].ready,4);
  for (let i=0;i<2;i++) {
    assert.throws(() => play(1),/不可用/);
    game = play(0);
  }
  game = play(1);
  assert.equal(game.team[0].skills[1].ready,7);
  assert.equal(api.requests.length,1);
});

test('护盾抵消伤害后按实际扣血吸血，先手击倒立即结束',async () => {
  const game = await setup([[9,50],[10,50]]).startBattle('a','b');
  const [a,b] = game.team;
  a.speed++;
  a.hp = 100;
  b.hp = 20;
  b.shield = 25;
  playRound(game,1);
  assert.equal(a.hp,110);
  assert.equal(b.shield,0);
  assert.equal(game.end,'胜利');
  assert.equal(game.actions.length,1);
  assert.deepEqual(game.actions[0].steps,[
    {kind:'true-hit',target:1,amount:20,blocked:25,hp:0,shield:0},
    {kind:'drain',target:0,amount:10,hp:110}
  ]);
  assert.throws(() => playRound(game,0));
});

test('人机先出招，等量治疗不能抵消伤害演出，下一回合替换旧事件',async () => {
  const game = await setup([[2,41],[11,30],[4,8]]).startBattle('a','b');
  const [player,cpu] = game.team;
  cpu.speed++;
  cpu.skills = [cpu.skills[0]];
  playRound(game,1);
  assert.deepEqual(game.actions.map(a=>[a.side,a.skill]),[[1,'技能0'],[0,'技能1']]);
  assert.deepEqual(game.actions[0].steps,[{kind:'hit',target:0,amount:41,blocked:0,hp:209,shield:0}]);
  assert.deepEqual(game.actions[1].steps,[
    {kind:'heal',target:0,amount:41,hp:250},
    {kind:'shield',target:0,amount:30,shield:30},
    {kind:'buff',target:0,stat:'attack',amount:8,value:68}
  ]);
  assert.equal(player.hp,250);
  playRound(game,0);
  assert.equal(game.actions.length,2);
  assert.equal(game.actions[0].steps[0].blocked,30);
  assert.equal(game.actions[0].steps[0].amount,11);
});

test('先削弱后攻击，完全格挡保留护盾数值',async () => {
  const game = await setup([[6,15],[1,100]]).startBattle('a','b');
  game.team[0].speed++;
  game.team[1].shield=100;
  playRound(game,1);
  assert.deepEqual(game.actions[0].steps,[
    {kind:'debuff',target:1,stat:'defense',amount:-15,value:30},
    {kind:'hit',target:1,amount:0,blocked:46,hp:250,shield:54}
  ]);
});

test('拒绝未知效果和无伤害来源的吸血',async () => {
  for (const pairs of [[[12,3]],[[10,30],[1,90]],[[2,'十']]]) {
    await assert.rejects(setup(pairs).startBattle('a','b'),/格式/);
  }
});
