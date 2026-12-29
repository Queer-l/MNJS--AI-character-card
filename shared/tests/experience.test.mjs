import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createStoreWithStorage } from '../core/store.mjs';
import { createWorkspace } from '../core/workspace.mjs';
import { modelRequest } from '../../desktop/src/model-client.cjs';

const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture(format = 'text', send) {
  let main = null, journal = null, writes = 0;
  const open = () => createStoreWithStorage({
    read: () => main, write: text => { main = text; writes++; },
    readDrafts: () => journal, writeDrafts: text => { journal = text; }
  }, { isEncryptionAvailable: () => true, encrypt: s => s, decrypt: s => s }, randomUUID);
  const store = open(), calls = [], events = [], results = [];
  function attach(store) {
    const api = {};
    const workspace = createWorkspace({ store, notify: event => events.push(event),
      modelRequest: send ?? ((config, _timeout, delta) => {
        calls.push(config);
        const next = results.shift();
        return typeof next === 'function' ? next(delta) : { result: Promise.resolve(next) };
      })
    });
    workspace.register((action, fn) => { api[action] = fn; });
    return { ...api, flush: workspace.flushDrafts };
  }
  const api = attach(store);
  api.saveProfile({ name: '测试', format: 'chat', address: 'https://example.invalid', model: 'm', key: 'x',
    chatOptions: { replyFormat: format } });
  api.activateProfile(api.load().profiles[0].id);
  api.saveGeneral({ summaryRounds: 0 });
  const id = api.newSession();
  return { api, store, id, calls, events, results, open, attach,
    writes: () => writes, log: () => journal, restoreLog: value => { journal = value; } };
}

test('语音模型和通用设置独立保存，切换朗读方式后保留原接口与密钥', () => {
  const { api, open } = fixture();
  const limits = { minReply: 20, maxReply: 300, temperature: 0.8, topP: 0.9, maxTokens: 1024 };
  const voice = { ttsUrl: 'https://example.invalid/audio/speech', ttsModel: 'tts-1-hd', ttsVoice: 'nova' };
  api.saveGeneral({ ...limits, ...voice, ttsMode: 'api', ttsKey: 'test-key' });
  api.saveGeneral({ fontSize: 'large' });
  assert.equal(api.load().general.ttsMode, 'api');
  api.saveGeneral({ ttsMode: 'system' });
  api.saveGeneral({ ttsMode: 'api', ttsVoice: 'echo', ttsKey: '' });
  const reopened = open();
  const { general } = reopened.snapshot();
  for (const [key, value] of Object.entries(limits)) assert.equal(general[key], value);
  assert.equal(general.fontSize, 'large');
  assert.equal(general.hasTtsKey, true);
  assert.deepEqual(reopened.requestTtsConfig(), {
    url: voice.ttsUrl, model: voice.ttsModel, voice: 'echo', key: 'test-key'
  });
});

test('长对话输入草稿只写小日志，重启后仍在，提交后旧日志不会复活', async () => {
  const f = fixture();
  const { api, id, store } = f;
  const other = api.newSession();
  store.editSession(id, s => {
    s.messages = Array.from({ length: 3000 }, () => [{ role: 'user', text: '问' },
      { role: 'assistant', text: '答'.repeat(400) }]).flat();
  });
  const before = f.writes();
  api.load().sessions.find(s => s.id === id).draft = '本地修改';
  assert.equal(store.getSession(id).draft, '');
  const opened = api.openSession(id);
  api.draft(id, '发出'); api.draft(other, '保留');
  api.flush();
  assert.equal(f.writes(), before);
  const log = f.log();
  assert.ok(log.length < 300);
  assert.equal(f.open().getSession(id).draft, '发出');
  assert.equal(f.open().getSession(id).updatedAt, opened);
  f.results.push('收到');
  api.send(id, '发出'); await tick();
  f.restoreLog(log);
  const reopened = f.open();
  assert.equal(reopened.getSession(id).draft, '');
  assert.equal(reopened.getSession(other).draft, '保留');
  const done = f.events.find(e => e.type === 'done');
  assert.equal(done.count, 6002);
  assert.equal(done.tail.length, 2);
  assert.ok(JSON.stringify(done).length < 1000);
});

for (const format of ['text','json']) {
  test(format + ' 超长一字只暂存，重启后接受并保留新草稿，宽松模式直接接受', async () => {
    const { api, id, results, open, calls, attach } = fixture(format);
    api.saveGeneral({ maxReply: 4 });
    const text = '春风又绿了';
    const raw = '<think>内部</think>' + text;
    results.push(raw, raw);
    api.send(id, '问'); await tick();
    const store = open(), next = attach(store);
    const session = store.getSession(id);
    assert.equal(session.messages.length, 0);
    assert.equal(session.recovery.text, text);
    assert.equal(calls.length, 1);
    next.draft(id, '新的草稿');
    next.recoverReply(id, 'keep');
    assert.equal(store.getSession(id).draft, '新的草稿');
    assert.equal(store.getSession(id).messages[1].text, text);
    assert.throws(() => next.recoverReply(id, 'keep'), /没有暂存/);
    next.saveGeneral({ maxReply: 4, replyLimitMode: 'soft' });
    next.send(id, '继续'); await tick();
    assert.equal(store.getSession(id).messages.length, 4);
    assert.match(calls[1].system, /最多 4/);
  });
}

test('停止后忽略迟到内容，接续中断仍保留两段，最终只写入一轮原提问和合并正文', async () => {
  const { api, store, id, results, calls } = fixture();
  results.push(delta => {
    delta('甲');
    let finish;
    return { result: new Promise(r => { finish = r; }), cancel() { delta('迟到'); finish('迟到'); } };
  }, delta => { delta('乙'); return { result: Promise.reject(new Error('断线')) }; }, '丙');
  api.send(id, '原提问'); api.stop(); await tick();
  assert.equal(store.getSession(id).recovery.text, '甲');
  api.recoverReply(id, 'continue'); await tick();
  assert.equal(store.getSession(id).recovery.text, '甲乙');
  assert.equal(store.getSession(id).messages.length, 0);
  api.recoverReply(id, 'continue'); await tick();
  assert.equal(calls[2].messages.at(-2).text, '甲乙');
  assert.deepEqual(store.getSession(id).messages.map(m => m.text), ['原提问','甲乙丙']);
});

test('连续续写只校验新增正文，保留草稿、原候选与单轮历史', async () => {
  const { api, id, store, calls, results, open } = fixture();
  assert.throws(() => api.continueReply(id), /暂无/);
  results.push('原文', '后文', '结尾', '另一段');
  api.send(id, '问题'); await tick();
  api.saveGeneral({ maxReply: 3 });
  api.draft(id, '不发送');
  api.continueReply(id);
  assert.throws(() => api.continueReply(id), /生成/);
  assert.throws(() => api.rewindSession(id, 0, 2), /生成/);
  await tick();
  api.continueReply(id); await tick();
  assert.deepEqual(calls[2].messages.map(message => message.role), ['user', 'assistant', 'user']);
  assert.equal(calls[2].messages[1].text, '原文\n\n后文');
  assert.match(calls[2].messages[2].text, /只输出新增正文/);
  const saved = open().getSession(id);
  assert.deepEqual(saved.messages.map(message => message.text), ['问题', '原文\n\n后文\n\n结尾']);
  assert.equal(saved.messages[1].variants.length, 3);
  assert.equal(saved.draft, '不发送');
  api.selectReply(id, 1, 0);
  api.continueReply(id); await tick();
  assert.equal(store.getSession(id).messages[1].text, '原文\n\n另一段');
});

test('续写中断后可以重试或接续，合并时不重复原文', async () => {
  const { api, id, store, calls, results, open, attach, events } = fixture();
  const interrupt = delta => { delta('半段'); return { result: Promise.reject(new Error('断线')) }; };
  results.push('原文', interrupt, interrupt, '结尾');
  api.send(id, '提问'); await tick();
  api.continueReply(id); await tick();
  assert.equal(store.getSession(id).messages[1].text, '原文');
  assert.equal(store.getSession(id).recovery.text, '原文\n\n半段');
  assert.equal(events.find(event => event.type === 'delta').text, '半段');
  assert.throws(() => api.rewindSession(id, 0, 2), /暂存/);
  assert.throws(() => api.continueReply(id), /暂存/);
  const restored = open(), next = attach(restored);
  next.recoverReply(id, 'retry'); await tick();
  assert.equal(calls.at(-1).messages.at(-2).text, '原文');
  next.recoverReply(id, 'continue'); await tick();
  assert.equal(calls.at(-1).messages.at(-2).text, '原文\n\n半段');
  assert.deepEqual(restored.getSession(id).messages.map(message => message.text), ['提问', '原文\n\n半段结尾']);
  assert.equal(restored.getSession(id).recovery, undefined);
});

test('原地回退只删除完整轮次，保留草稿和设置，恢复此前记忆，拒绝陈旧确认', async () => {
  const { api, id, store, results, open, calls } = fixture();
  results.push('第一答', '第二答', '第三答', '新回复');
  api.send(id, '第一问'); await tick();
  api.saveContext(id, 'sceneSummary', '家中');
  api.saveContext(id, 'prePrompt', '固定设定');
  api.send(id, '第二问'); await tick();
  api.send(id, '第三问'); await tick();
  api.saveContext(id, 'sceneSummary', '远方');
  api.draft(id, '未发送');
  for (const end of [-2, 1, 2.5, 6, 8]) assert.throws(() => api.rewindSession(id, end, 6), /回退/);
  assert.throws(() => api.rewindSession(id, 2, 4), /已改变/);
  api.rewindSession(id, 2, 6);
  const session = open().getSession(id);
  assert.equal(api.load().sessions.length, 1);
  assert.equal(session.sceneSummary, '家中');
  assert.equal(session.draft, '未发送');
  assert.equal(session.prePrompt, '固定设定');
  assert.deepEqual(session.messages.map(message => message.text), ['第一问', '第一答']);
  api.continueReply(id); await tick();
  assert.doesNotMatch(JSON.stringify(calls.at(-1)), /远方|第二问|第三答/);
  api.rewindSession(id, 0, 2);
  assert.deepEqual(store.getSession(id).messages, []);
  assert.equal(store.getSession(id).sceneSummary, '');
  assert.equal(store.getSession(id).draft, '未发送');
  assert.throws(() => api.rewindSession(id, 0, 0), /回退/);
});

test('改写失败保留原回复，重试使用改写提问，接受后可切回原候选', async () => {
  const { api, store, id, results, calls } = fixture();
  const interrupted = delta => { delta('新片段'); return { result: Promise.reject(new Error('网络错误')) }; };
  results.push('原回答', interrupted, interrupted);
  api.send(id, '原问题'); await tick();
  api.regenerate(id, 1, '新问题'); await tick();
  assert.equal(store.getSession(id).messages[1].text, '原回答');
  api.recoverReply(id, 'retry'); await tick();
  assert.equal(calls.at(-1).messages.at(-1).text, '新问题');
  api.recoverReply(id, 'keep');
  assert.deepEqual(store.getSession(id).messages.map(m => m.text), ['新问题','新片段']);
  api.selectReply(id, 1, 0);
  assert.deepEqual(store.getSession(id).messages.map(m => m.text), ['原问题','原回答']);
});

test('丢弃中断的回复不写入记忆，保留原草稿', async () => {
  const { api, store, id, results } = fixture();
  results.push(delta => { delta('未完成'); return {result:Promise.reject(new Error('断线'))}; });
  api.send(id, '输入'); await tick();
  assert.equal(store.getSession(id).recovery.text, '未完成');
  api.recoverReply(id, 'discard');
  assert.equal(store.getSession(id).draft, '输入');
  assert.equal(store.getSession(id).messages.length, 0);
  assert.equal(store.getSession(id).recovery, undefined);
});

test('桌面流式连接提前结束时保留刷新间隔内的最后一段', async t => {
  const chunks = ['第一段','第二段'].map(content =>
    'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n').join('');
  t.mock.method(globalThis, 'fetch', async () => new Response(chunks, { headers: { 'content-type': 'text/event-stream' } }));
  const { api, store, id } = fixture('text', modelRequest);
  api.send(id, '输入'); await tick();
  assert.equal(store.getSession(id).recovery.text, '第一段第二段');
});
