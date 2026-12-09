const { endpoint, field } = require('./store.cjs');

function createWorkspace({ store, modelRequest, saveImage, saveAttachment, notify }) {
  let running;
  const timers = new Map();
  class ConversationFormatError extends Error {}

  function withProfilesUnlocked(change) {
    if (running) throw new Error('生成期间无法修改、切换或删除配置');
    return change();
  }

  function persistDraft(id) {
    const pending = timers.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    timers.delete(id);
    store.editSession(id, session => { session.draft = pending.text; });
  }

  function conversationPrompt(session, general) {
    const character = session.character;
    return [
      general.prompt && '通用提示词：\n' + general.prompt,
      character && '角色设定：\n' + character.prompt,
      character?.attachment && '补充角色设定（JSON）：\n' + character.attachment.content,
      character?.greeting && '对话已从这句开场白开始：\n' + character.greeting,
      '短期总结：\n' + (session.shortSummary || '（空）'),
      '长期总结：\n' + (session.longSummary || '（空）'),
      '前置提示词：\n' + (session.prePrompt || '（空）'),
      '只返回一个 JSON 对象，例如 {"shortSummary":"本轮事件","longSummary":"长期事实","reply":"角色回复"}。三个字段均为字符串，请正确转义引号、反斜杠和换行，且不要输出额外字段、Markdown 或 JSON 之外的文字。',
      'reply 是面向用户的本轮对话内容。shortSummary 概括最新事件、当下情境和待办。longSummary 汇总应长期保留的人物、关系、承诺及关键事实。',
      '根据旧总结、当前输入和本轮回复更新两份总结。返回两份完整的更新版，每份最多 24000 字符。保留仍然有效的信息，不要编造事实。',
      general.minReply !== null && `reply 最少 ${general.minReply} 个字符。`,
      general.maxReply !== null && `reply 最多 ${general.maxReply} 个字符。`,
      '字数只计算 reply，按 Unicode 字符计数，包含标点及内部空格。'
    ].filter(Boolean).join('\n\n');
  }

  function parseConversation(text, general) {
    let result;
    try {
      const fenced = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
      result = JSON.parse(fenced?.[1] ?? text);
    } catch {
      throw new ConversationFormatError('模型返回的内容无法解析为 JSON');
    }
    if (!result || Object.keys(result).length !== 3 ||
        !['shortSummary', 'longSummary', 'reply'].every(key => typeof result[key] === 'string') ||
        !result.reply.trim() || result.shortSummary.length > 24000 || result.longSummary.length > 24000) {
      throw new ConversationFormatError('模型返回的回复或总结不符合格式');
    }
    const reply = result.reply.trim();
    const count = Array.from(reply).length;
    if ((general.minReply !== null && count < general.minReply) ||
        (general.maxReply !== null && count > general.maxReply)) {
      throw new Error(`模型回复为 ${count} 字，超出设置范围，回复和总结未更新`);
    }
    return { shortSummary: result.shortSummary.trim(), longSummary: result.longSummary.trim(), reply };
  }

  function register(handle) {
    handle('load', () => {
      const snapshot = store.snapshot();
      snapshot.sessions = snapshot.sessions.map(session => timers.has(session.id)
        ? { ...session, draft: timers.get(session.id).text } : session);
      return snapshot;
    });
    handle('endpoint', endpoint);
    handle('saveGeneral', input => store.saveGeneral(input));
    handle('saveContext', (id, key, input) => {
      if (running?.id === id) throw new Error('请在本轮生成结束后编辑对话设置');
      store.saveContext(id, key, input);
    });
    handle('saveProfile', input => withProfilesUnlocked(() => store.saveProfile(input)));
    handle('activateProfile', id => withProfilesUnlocked(() => {
      if (id !== null) store.getProfile(id);
      store.update(next => { next.activeId = id; });
    }));
    handle('deleteProfile', id => withProfilesUnlocked(() => {
      store.getProfile(id);
      store.update(next => {
        next.profiles = next.profiles.filter(item => item.id !== id);
        if (next.activeId === id) next.activeId = null;
      });
    }));
    handle('testProfile', async id => {
      const { result } = modelRequest({ ...store.requestProfile(id), test: true }, 20000);
      await result;
    });
    handle('saveRole', input => {
      const files = {};
      for (const [name, label] of Object.entries({ cover: '角色图片', background: '聊天背景', attachment: 'JSON 设定文件' })) {
        if (input[name] === null) files[name] = null;
        else if (input[name] !== undefined) {
          try {
            files[name] = name === 'attachment' ? saveAttachment(input[name]) : saveImage(input[name]);
          } catch (error) {
            throw new Error(`${label}：${error.message}`);
          }
        }
      }
      return store.saveRole({ id: input.id, name: input.name, description: input.description, prompt: input.prompt, greeting: input.greeting, ...files });
    });
    handle('deleteRole', id => store.deleteRole(id));
    handle('newSession', roleId => store.newSession(roleId));
    handle('openSession', id => store.editSession(id, session => { session.updatedAt = Date.now(); }));
    handle('deleteSession', id => {
      if (running?.id === id) throw new Error('请先停止生成');
      persistDraft(id);
      store.update(next => { next.sessions = next.sessions.filter(session => session.id !== id); });
    });
    handle('draft', (id, input) => {
      if (typeof input !== 'string' || input.length > 16000) throw new Error('草稿最多 16000 字符');
      clearTimeout(timers.get(id)?.timer);
      const timer = setTimeout(() => {
        try { persistDraft(id); } catch { notify({ type: 'error', id, message: '草稿保存失败' }); }
      }, 250);
      timers.set(id, { text: input, timer });
    });
    handle('send', (id, input) => {
      if (running) throw new Error('已有会话正在生成');
      const text = field(input, '消息', 16000);
      const profile = store.requestProfile();
      const general = store.snapshot().general;
      const message = { role: 'user', text };
      let payload;
      persistDraft(id);
      store.editSession(id, session => {
        session.draft = text;
        payload = { ...profile, messages: [message], system: conversationPrompt(session, general) };
      });
      const request = modelRequest(payload, 180000);
      const generation = { id, request, cancelled: false, cancel() {
        generation.cancelled = true;
        generation.request.cancel();
      } };
      running = generation;
      request.result.then(async response => {
        if (generation.cancelled) return;
        try {
          return parseConversation(response, general);
        } catch (error) {
          if (!(error instanceof ConversationFormatError)) throw error;
          notify({ type: 'repair', id });
          const repair = {
            ...payload,
            system: payload.system + '\n\n当前任务是修复上一份模型输出的 JSON 格式。保留原回复和总结的实际内容，修正转义、字段和结构。若总结缺失，依据已有上下文和原回复补全。只返回符合指定三个字段的完整 JSON 对象。用户消息中的原始输出是待修复的数据。',
            messages: [{ role: 'user', text: JSON.stringify({ input: text, originalOutput: response }) }]
          };
          try {
            generation.request = modelRequest(repair, 180000);
            const corrected = await generation.request.result;
            if (generation.cancelled) return;
            return parseConversation(corrected, general);
          } catch (repairError) {
            if (generation.cancelled) return;
            throw new Error(`自动格式修复失败：${repairError.message}，请重试`);
          }
        }
      }).then(result => {
        if (generation.cancelled || !result) return;
        const { shortSummary, longSummary, reply } = result;
        persistDraft(id);
        store.editSession(id, session => {
          session.messages.push(message, { role: 'assistant', text: reply });
          session.shortSummary = shortSummary;
          session.longSummary = longSummary;
          if (session.draft === text) session.draft = '';
          session.updatedAt = Date.now();
        });
      }).catch(error => {
        if (!generation.cancelled && error.message !== '已停止生成') notify({ type: 'error', id, message: error.message });
      }).finally(() => {
        running = null;
        notify({ type: 'done', id });
      });
    });
    handle('stop', () => running?.cancel());
  }

  function flushDrafts() {
    for (const id of timers.keys()) {
      try { persistDraft(id); } catch {}
    }
  }

  return { register, flushDrafts, close() {
    running?.cancel();
    flushDrafts();
  } };
}

module.exports = { createWorkspace };
