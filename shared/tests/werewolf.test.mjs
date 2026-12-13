import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';

function setup(respond) {
  let saved = null;
  const storage = { read: () => saved, write: text => { saved = text; } };
  const store = createStoreWithStorage(storage, {}, randomUUID);
  const ids = ['雾', '灯', '山', '海', '雨'].map(name => store.saveRole({ name, prompt: '语气温和，设定-' + name, tags: '' }));
  const actions = {};
  const calls = [];
  store.requestProfile = () => ({ model: 'test' });
  const modelRequest = payload => {
    calls.push(JSON.parse(payload.messages[0].text));
    if (respond) return { result: Promise.resolve(respond(calls.at(-1))).then(JSON.stringify) };
    return { result: Promise.resolve(calls.length === 1 ? '{"2":"等一下。","3":"等一下。","4":"等一下。","5":"等一下。","6":"等一下。"}' : 'bad') };
  };
  createWorkspace({ store, modelRequest }).register((key, fn) => { actions[key] = fn; });
  function deal(jobs) {
    store.update(next => {
      next.werewolf.players.forEach((p,i) => { p.job = jobs[i]; });
    });
    return actions.loadWerewolf();
  }
  return { store, actions, calls, ids, deal, storage };
}

test('邀请去重、快照保密、重启续局与手册更新', async () => {
  const { store, actions, ids, storage } = setup();
  assert.throws(() => actions.startWerewolf([],false,null));
  assert.throws(() => actions.startWerewolf([ids[0],ids[0]],false,null));
  const game = actions.startWerewolf([ids[0]], false, null);
  assert.equal(game.players.length, 6);
  assert.equal(game.players[1].cardId, ids[0]);
  assert.ok(game.players.every(p => p.name));
  assert.equal(game.players.filter(p => p.job).length, game.players[0].job === '狼人' ? 2 : 1);
  assert.equal('werewolf' in store.snapshot(), false);
  assert.equal('votes' in game, false);
  await assert.rejects(actions.playWerewolf(game.token, 99));
  assert.deepEqual(actions.loadWerewolf(), game);
  const next = await actions.playWerewolf(game.token, game.targets[0] ?? 0);
  await assert.rejects(actions.playWerewolf(game.token, 0));
  store.update(data => {
    const guide = data.books.find(book => book.builtin);
    guide.chapters = guide.chapters.slice(0, 5);
    guide.lastReadChapter = 3;
  });
  const restored = createStoreWithStorage(storage, {}, randomUUID);
  assert.equal(restored.getWerewolf().token, next.token);
  const guide = restored.getBook('builtin-guide');
  assert.equal(guide.lastReadChapter, 3);
  assert.match(guide.chapters[5].title, /狼人杀/);
});

test('守卫限制、平票及失效模型回退', async () => {
  const { actions, store, ids, deal, calls } = setup();
  actions.startWerewolf(ids, true, null);
  let g = deal(['守卫','狼人','狼人','预言家','平民','平民']);
  g = await actions.playWerewolf(g.token, 1);
  assert.ok(g.players[0].alive);
  g = await actions.playWerewolf(g.token, 2, '解释一下');
  assert.ok(g.log.some(line => line.text === '等一下。'));
  assert.ok(calls[0].speakers.every(s => s.persona.includes('语气温和')));
  assert.ok(calls[0].history.every(line => !line.privateNote));
  assert.ok(!JSON.stringify(calls).includes('你守护了'));
  store.update(data => { data.werewolf.votes = {2:3,3:2,4:2,5:3}; });
  const count = g.players.filter(p => p.alive).length;
  g = await actions.playWerewolf(g.token, 0);
  assert.equal(g.players.filter(p => p.alive).length, count);
  assert.equal(g.phase, 'night');
  assert.ok(!g.targets.includes(1));
  await assert.rejects(actions.playWerewolf(g.token, 1));
  store.update(data => { data.werewolf.phase = 'speak'; });
  g = await actions.playWerewolf(g.token, 0);
  assert.equal(g.fallback, true);
  assert.equal(g.phase, 'vote');
});

test('预言家查验、狼队不能互选、出局观战与双方胜利判定', async () => {
  const { actions, store, ids, deal } = setup();
  actions.startWerewolf(ids, false, null);
  let g = deal(['预言家','狼人','狼人','守卫','平民','平民']);
  g = await actions.playWerewolf(g.token, 2);
  assert.ok(g.log.some(line => line.privateNote && line.text.includes('狼人')));
  g = actions.startWerewolf(ids, false, g.token);
  g = deal(['狼人','狼人','预言家','守卫','平民','平民']);
  assert.deepEqual(g.targets, [3,4,5,6]);
  await assert.rejects(actions.playWerewolf(g.token, 2));
  store.update(data => { data.werewolf.players[3].alive = false; });
  g = await actions.playWerewolf(g.token, 3);
  assert.equal(g.winner, '狼人');
  assert.ok(g.players.every(p => p.job));
  g = actions.startWerewolf(ids, false, g.token);
  g = deal(['平民','狼人','狼人','守卫','预言家','平民']);
  store.update(data => {
    const game=data.werewolf;
    game.players[0].alive = game.players[1].alive = false;
    game.phase = 'vote';
    game.votes = {3:4,4:3,5:3,6:3};
  });
  await assert.rejects(actions.playWerewolf(g.token,3));
  g = await actions.playWerewolf(g.token,0);
  assert.equal(g.winner, '好人');
});

test('连续 100 局离线推演均可结算', async () => {
  const { ids, actions } = setup();
  let token = null;
  for (let i=0; i<100; i++) {
    let g = actions.startWerewolf(ids.slice(0, 1 + i%5), false, token);
    for (let n=0; n<30 && !g.winner; n++) {
      assert.equal(g.players.length,6);
      assert.ok(!g.players[0].alive ? !g.targets.length : true);
      g = await actions.playWerewolf(g.token, g.targets[0] ?? 0);
    }
    assert.equal(g.phase,'end');
    assert.ok(g.players.every(p => p.job));
    token = g.token;
  }
});

test('经济模式兼容旧存档，只有讨论阶段请求一次', async () => {
  const { actions, store, ids, deal, calls } = setup();
  assert.throws(() => actions.startWerewolf(ids, true, null, 'other'));
  assert.equal(actions.startWerewolf(ids, true, null).mode, 'economy');
  store.update(data => { delete data.werewolf.mode; });
  let g = deal(['守卫','狼人','狼人','预言家','平民','平民']);
  assert.equal(g.mode, 'economy');
  g = await actions.playWerewolf(g.token, 1);
  assert.equal(calls.length, 0);
  g = await actions.playWerewolf(g.token, 0, '请发言');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].speakers.length, g.players.filter(p => p.alive).length - 1);
  await actions.playWerewolf(g.token, 0);
  assert.equal(calls.length, 1);
});

test('沉浸模式隔离身份、设定与夜间信息，顺序发言、并行投票', async () => {
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  const { actions, ids, deal, calls } = setup(async ({ self, task, allowed }) => {
    if (!allowed) return { line: '公开观点-' + self.number };
    if (allowed.includes(0)) {
      await waiting;
      return { target: self.number === 2 ? 0 : 2 };
    }
    return { target: self.job === '预言家' ? 2 : 6 };
  });
  actions.startWerewolf(ids, true, null, 'immersive');
  let g = deal(['平民','狼人','狼人','预言家','守卫','平民']);
  g = await actions.playWerewolf(g.token, 0);
  assert.equal(g.mode, 'immersive');
  assert.equal(actions.loadWerewolf().mode, 'immersive');
  assert.equal(g.players.filter(p => p.alive).length, 6);
  assert.equal(calls.length, 4);
  assert.equal(calls.find(c => c.self.number === 3).suggestion, 6);
  assert.equal(g.fallback, false);
  g = await actions.playWerewolf(g.token, 2, '我先发言');
  const discussion = calls.slice(4);
  assert.equal(discussion.length, 5);
  for (const [i, c] of discussion.entries()) {
    assert.equal(c.self.number, i + 2);
    assert.equal(c.history.at(-1).speaker, i + 1);
    assert.equal(c.history.filter(h => h.speaker).length, i + 1);
    assert.ok(c.history.some(h => h.text.includes('我先发言')));
  }
  assert.deepEqual(discussion[0].self.teammates, [3]);
  assert.deepEqual(discussion[2].self.checks, [{number: 2, camp: '狼人'}]);
  assert.deepEqual(discussion[3].self.guards, [6]);
  const settling = actions.playWerewolf(g.token, 3);
  await new Promise(resolve => setImmediate(resolve));
  const ballots = calls.slice(9);
  release();
  g = await settling;
  assert.equal(ballots.length, 5);
  assert.ok(ballots.every(b => b.history.at(-1).speaker === 6 && !b.history.some(h => h.text.includes('投票 ·'))));
  assert.equal(g.players[1].alive, false);
  assert.equal(g.fallback, false);
  for (const c of calls) {
    assert.ok(c.seats.every(s => Object.keys(s).sort().join() === 'alive,name,number'));
    assert.ok(c.history.every(h => !h.privateNote));
    assert.equal('votes' in c, false);
    assert.equal('guards' in c.self, c.self.job === '守卫');
    assert.equal('checks' in c.self, c.self.job === '预言家');
    assert.equal('teammates' in c.self, c.self.job === '狼人');
    assert.equal('wolfTargets' in c.self, c.self.job === '狼人');
    assert.equal(JSON.stringify(c).match(/设定-/g).length, 1);
  }
});

test('沉浸模式尊重玩家行动，私密记录不外发，单人失败只补该座位', async () => {
  const { actions, ids, deal, calls } = setup(({ self, allowed }) => {
    if (allowed) return {target: 99};
    if (self.number === 2) throw new Error('模型超时');
    return { line: '我相信自己的判断' };
  });
  actions.startWerewolf(ids, true, null, 'immersive');
  let g = deal(['狼人','狼人','守卫','预言家','平民','平民']);
  g = await actions.playWerewolf(g.token, 6);
  assert.equal(calls.length, 2);
  assert.equal(g.fallback, true);
  assert.ok(g.log.some(h => h.privateNote && h.text.includes('6 号')));
  g = await actions.playWerewolf(g.token, 0);
  assert.equal(g.fallback, true);
  assert.ok(calls.every(c => !c.history.some(h => h.privateNote)));
  assert.ok(g.log.some(h => h.speaker === 2 && h.text !== '我相信自己的判断'));
  assert.ok(g.log.filter(h => h.speaker > 2).every(h => h.text === '我相信自己的判断'));
  g = await actions.playWerewolf(g.token, 0);
  assert.equal(g.fallback, true);
  assert.ok(!g.log.some(h => h.text.includes('99')));
});
