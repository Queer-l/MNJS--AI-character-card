import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { registerMoments } from '../core/moments.mjs';

function fixture(count, respond) {
  const roles = Array.from({ length: count }, (_, i) => ({
    id: 'local-id-' + i, name: '角色' + i, description: '简介', prompt: '性格'.repeat(3000),
    greeting: '开场白', lorebook: ['私密'], cover: { key: '私密' }
  }));
  const requests = [];
  const store = {
    snapshot: () => ({ roles, general: { temperature: 0.7, maxTokens: 4096 } }),
    requestProfile: () => ({ model: 'global' })
  };
  let generate;
  registerMoments((_, fn) => { generate = fn; }, {
    store,
    modelRequest(config) {
      requests.push(config);
      const { characters, now } = JSON.parse(config.messages[0].text);
      const posts = Array.from({ length: 20 }, (_, i) => ({
        characterId: characters[i % characters.length].id, content: '动态' + i, time: i % 2 ? now : '00:00'
      }));
      return { result: Promise.resolve(respond ? respond(posts) : JSON.stringify({ posts })) };
    }
  });
  return { generate, roles, requests };
}

test('朋友圈只发送至多五张不同卡片的有限资料，保留重复作者并按本地时间倒序', async () => {
  for (const n of [1, 3, 5, 12]) {
    const { generate, roles, requests } = fixture(n);
    const result = await generate();
    assert.equal(requests.length, 1);
    const config = requests[0];
    assert.equal(config.model, 'global');
    assert.equal(config.maxTokens, 4096);
    assert.equal(config.outputSchema.properties.posts.minItems, 20);
    const input = JSON.parse(config.messages[0].text);
    assert.equal(input.date, result.date);
    assert.doesNotMatch(config.messages[0].text, /私密|local-id/);
    assert.equal(input.characters.length, Math.min(n, 5));
    assert.equal(new Set(result.roleIds).size, input.characters.length);
    input.characters.forEach((c, i) => {
      assert.equal(c.name, roles.find(r => r.id === result.roleIds[i]).name);
      assert.equal(c.setting.length, 2400);
    });
    assert.equal(result.posts.length, 20);
    assert.equal(result.posts[0].time, input.now);
    assert.equal(result.posts.at(-1).time, '00:00');
    for (const post of result.posts) assert.ok(result.roleIds.includes(post.characterId));
  }
});

test('朋友圈拒绝空卡库、并发调用和无效批次，不进行隐式修复请求', async () => {
  const empty = fixture(0);
  await assert.rejects(empty.generate(), /角色卡/);
  assert.equal(empty.requests.length, 0);
  const valid = fixture(2);
  const first = valid.generate();
  await assert.rejects(valid.generate(), /正在生成/);
  await first;
  assert.equal(valid.requests.length, 1);
  for (const change of [
    p => p.pop(), p => p.push(p[0]), p => { p[0].characterId = 'unknown'; },
    p => { p[0].time = '25:00'; }, p => { p[0].content = ' '; }
  ]) {
    const bad = fixture(1, posts => { change(posts); return JSON.stringify({ posts }); });
    await assert.rejects(bad.generate(), /动态/);
    assert.equal(bad.requests.length, 1);
  }
});

test('朋友圈四组依次浏览，重进不重发，请求失败保留末组，重试成功换批', async () => {
  const source = readFileSync(new URL('../web/plugins/games/moments-ui.js', import.meta.url), 'utf8');
  const create = runInNewContext(source + '\ncreateMomentsUI');
  const { roles, generate } = fixture(1);
  let clicks, calls = 0;
  const ui = create({
    view: { querySelector: () => ({ addEventListener: (_, listener) => { clicks = listener; } }) },
    call: async name => {
      assert.equal(name, 'generateMoments');
      if (++calls === 2) throw new Error('连接失败');
      return generate();
    },
    cards: () => roles, profileFor: () => true, escape: String, portrait: () => '',
    pageLayout: (_, body) => body, repaint() {}
  });
  ui.load();
  ui.mount();
  await new Promise(resolve => setImmediate(resolve));
  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    if (i) await clicks();
    ui.load();
    assert.equal(calls, 1);
    const html = ui.render();
    assert.ok(html.includes('第 ' + (i + 1) + ' / 4 组'));
    assert.equal(html.match(/<article>/g).length, 5);
    for (const m of html.matchAll(/<p>动态(\d+)<\/p>/g)) seen.add(m[1]);
  }
  assert.equal(seen.size, 20);
  await clicks();
  assert.match(ui.render(), /连接失败/);
  assert.match(ui.render(), /第 4 \/ 4 组/);
  await clicks();
  assert.equal(calls, 3);
  assert.match(ui.render(), /第 1 \/ 4 组/);
});
