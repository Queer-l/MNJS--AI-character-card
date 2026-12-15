import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';

function setup(reply) {
  let saved = null;
  const storage = { read: () => saved, write: text => { saved = text; } };
  const store = createStoreWithStorage(storage, {}, randomUUID);
  const ids = Array.from({length: 5}, (_, i) => store.saveRole({name: '角色' + i, prompt:'设定' + i, tags:''}));
  const calls = [], actions = {};
  store.requestProfile = () => ({ model: 'test' });
  const modelRequest = payload => {
    const input = JSON.parse(payload.messages[0].text);
    calls.push(input);
    return { result: Promise.resolve(reply?.(input)).then(data => JSON.stringify(data)) };
  };
  createWorkspace({ store, modelRequest }).register((name, fn) => { actions[name] = fn; });
  function setSpy(number) {
    store.update(next => {
      const g = next.undercover;
      g.spy = number;
      g.players.forEach(p => { p.word = g.pair[Number(p.number === number)].word; });
    });
    return actions.loadUndercover();
  }
  return {store, storage, ids, calls, setSpy, ...actions};
}

test('卧底组局、发言约束、存档续玩与重复操作保护', async () => {
  const a = setup();
  assert.equal(a.loadUndercover(), null);
  assert.throws(() => a.startUndercover([...a.ids, 'extra'],false,null));
  assert.throws(() => a.startUndercover([a.ids[0],a.ids[0]],false,null));
  assert.throws(() => a.startUndercover(['unknown'],false,null));
  const g = a.startUndercover(a.ids.slice(0,2),false,null);
  assert.equal(g.players.length,6);
  assert.ok(g.players[0].word && g.players.every(p => !p.job && (p.number === 1 || !p.word)));
  assert.ok(!('spy' in g) && !('pair' in g) && !('undercover' in a.store.snapshot()));
  for (const text of ['', '...', 'a'.repeat(101), g.players[0].word.split('').join(' '), null]) {
    await assert.rejects(a.playUndercover(g.token,0,text));
  }
  const pending = a.playUndercover(g.token,0,'我见过它');
  await assert.rejects(a.playUndercover(g.token,0,'另一个描述'));
  const next = await pending;
  assert.equal(next.phase,'vote');
  assert.equal(next.log.length,6);
  assert.deepEqual(next.targets,[2,3,4,5,6]);
  await assert.rejects(a.playUndercover(next.token,1));
  await assert.rejects(a.playUndercover(g.token,2));
  assert.throws(() => a.startUndercover([],false,g.token));
  assert.deepEqual(a.loadUndercover(), next);
  const restored = createStoreWithStorage(a.storage,{},randomUUID);
  assert.equal(restored.getUndercover().token,next.token);
  assert.equal(a.calls.length,0);
});

test('玩家进入平票名单时不能加投，二次平票只在候选人中抽签', async () => {
  const a = setup(({self,allowed}) => {
    if (!allowed) return {line:'我会想到' + self.number};
    return {target:self.number <= 4 ? 1 : 2};
  });
  a.startUndercover([],true,null);
  let g = a.setSpy(6);
  g = await a.playUndercover(g.token,0,'这很常见');
  g = await a.playUndercover(g.token,2);
  assert.deepEqual(g.runoff,[2,1]);
  assert.deepEqual(g.targets,[]);
  await assert.rejects(a.playUndercover(g.token,2));
  g = await a.playUndercover(g.token,0);
  assert.equal(g.phase,'speak');
  assert.equal(g.round,2);
  assert.equal(g.players.filter(p => !p.alive).length,1);
  assert.ok(g.players.slice(2).every(p => p.alive));
  assert.match(g.log.at(-1).text,/抽签/);
});

test('每个模型只接收自己的词与设定，平票加投后揭晓卧底', async () => {
  const a = setup(({self,allowed}) => {
    if (!allowed) return {line:'我的线索' + self.number};
    if (allowed.length === 2) return {target:3};
    return {target: [0,0,3,2,2,3,3][self.number]};
  });
  a.startUndercover(a.ids,true,null);
  let g = a.setSpy(3);
  g = await a.playUndercover(g.token,0,'先说一句');
  assert.equal(a.calls.length,5);
  assert.equal(g.fallback,false);
  g = await a.playUndercover(g.token,2);
  assert.deepEqual(g.runoff,[2,3]);
  assert.deepEqual(g.targets,[2,3]);
  await assert.rejects(a.playUndercover(g.token,4));
  g = await a.playUndercover(g.token,3);
  assert.equal(g.winner,'平民');
  assert.equal(g.players[2].job,'卧底');
  assert.ok(g.players.every(p => p.job && p.word));
  assert.equal(a.calls.length,13);
  for (const c of a.calls) {
    assert.deepEqual(Object.keys(c.self).sort(),['number','persona','word']);
    assert.equal(c.self.persona,'设定'+(c.self.number-2));
    assert.equal(c.self.word,g.players[c.self.number-1].word);
    assert.ok(c.seats.every(p => !p.word && !p.job && !p.persona));
    assert.ok(!JSON.stringify(c).includes(g.players.find(p => p.word !== c.self.word).word));
    if (c.allowed) assert.ok(!c.allowed.includes(c.self.number));
  }
  await assert.rejects(a.playUndercover(g.token,0));
});

test('玩家出局后只能观战，卧底存活到三人胜利', async () => {
  const a = setup(({self,allowed}) => allowed ? {target:allowed[0]} : {line:'线索'+self.number+'轮'+a.store.getUndercover().round});
  a.startUndercover([],true,null);
  let g = a.setSpy(6);
  for (let i = 1; i <= 3; i++) {
    g = await a.playUndercover(g.token,0,'第一次见');
    if (i > 1) {
      assert.deepEqual(g.targets,[]);
      await assert.rejects(a.playUndercover(g.token,6));
      assert.ok(!g.log.some(entry => entry.round === i && entry.speaker === 1));
    }
    g = await a.playUndercover(g.token,i === 1 ? 2 : 0);
  }
  assert.equal(g.winner,'卧底');
  assert.equal(g.players.filter(p => p.alive).length,3);
});

test('AI 违规泄词、重复线索和非法选票只影响对应座位', async () => {
  const a = setup(({self,allowed,input}) => {
    if (input) return {};
    if (allowed) return {target:self.number};
    return {line:self.number === 2 ? self.word : self.number === 3 ? '说得不错' : '线索'+self.number};
  });
  const first = a.startUndercover([],true,null);
  const g = await a.playUndercover(first.token,0,'说得不错');
  assert.equal(g.fallback,true);
  assert.equal(g.log[3].text,'线索4');
  assert.equal(new Set(g.log.map(e => e.text)).size,6);
  assert.equal(a.calls.length,7);
  assert.equal((await a.playUndercover(g.token,3)).fallback,true);
  assert.equal(a.calls.length,17);
});

test('连续百局离线游戏不泄词、无死局、自动换词', async () => {
  const a = setup();
  let previous = null;
  for (let i=0; i<100; i++) {
    let g = a.startUndercover([],false,previous?.token ?? null);
    const {pair,players} = a.store.getUndercover();
    assert.notEqual(previous?.players[0].word,g.players[0].word);
    assert.deepEqual(pair.map(item => players.filter(p => p.word === item.word).length).sort(),[1,5]);
    for (let n=0; n<9 && !g.winner; n++) {
      g = await a.playUndercover(g.token,g.targets[0] ?? 0,'第'+g.round+'次描述');
    }
    assert.equal(g.phase,'end');
    for (const e of g.log.filter(e => e.speaker > 1)) assert.ok(!pair.some(item => e.text.includes(item.word)),e.text);
    previous = g;
  }
  assert.equal(a.calls.length,0);
});
