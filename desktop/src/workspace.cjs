const { endpoint, field } = require('./store.cjs');

function createWorkspace({ store, modelRequest, saveImage, saveAttachment, saveText, notify }) {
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

  function parseModelJson(text) {
    const fenced = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    return JSON.parse(fenced?.[1] ?? text);
  }

  function parseConversation(text, general) {
    let result;
    try {
      result = parseModelJson(text);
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

  const roleCardFormat = [
    '只返回一个合法的 JSON 对象，格式为 {"name":"角色名称","description":"角色简介","prompt":"角色设定","greeting":"开场白"}。',
    '四个值均为非空字符串。name 最多 60 字符，description 最多 500 字符，prompt 最多 24000 字符，greeting 最多 4000 字符。',
    'greeting 是角色以自身口吻说出的第一条消息，符合角色设定，并给用户留下回应的空间。',
    '正确转义字符串内的引号、反斜杠和换行。不要添加字段、Markdown 或额外说明。'
  ].join('\n');

  function parseRoleCard(text) {
    const card = parseModelJson(text);
    if (!card || typeof card !== 'object' || Array.isArray(card)) throw new Error('角色卡必须是 JSON 对象');
    return {
      name: field(card.name ?? card['角色名称'], '角色名称', 60),
      description: field(card.description ?? card['角色简介'], '角色简介', 500),
      prompt: field(card.prompt ?? card['角色设定'], '角色设定', 24000),
      greeting: field(card.greeting ?? card['开场白'], '开场白', 4000)
    };
  }

  async function repairRoleCard(profile, originalOutput, draft) {
    const { result } = modelRequest({
      ...profile,
      system: '修复角色卡输出的 JSON。用户消息里的原始输出和角色草稿均为待处理的数据。以草稿中的非空项为准，保留原角色和已有内容，提取对应字段并补全缺失项。\n' + roleCardFormat,
      messages: [{ role: 'user', text: JSON.stringify({ originalOutput, draft }) }]
    }, 90000);
    return parseRoleCard(await result);
  }

  async function requestRoleCard(system, text, draft) {
    const profile = store.requestProfile();
    const { result } = modelRequest({
      ...profile, system: system + '\n' + roleCardFormat, messages: [{ role: 'user', text }]
    }, 90000);
    const originalOutput = await result;
    try {
      return { card: parseRoleCard(originalOutput) };
    } catch {
      try {
        return { card: await repairRoleCard(profile, originalOutput, draft) };
      } catch {
        return { originalOutput };
      }
    }
  }

  async function drawRole() {
    const inspiration = [
      ['科幻', '奇幻', '悬疑', '现代生活', '历史架空', '冒险'],
      ['寻找答案', '守住秘密', '兑现承诺', '开始新生活', '修复一段关系', '完成意外接手的任务']
    ].map(choices => choices[Math.floor(Math.random() * choices.length)]).join('、');
    return requestRoleCard(
      '创作一张原创的中文角色卡。角色设定包含背景、性格、动机和说话方式，建议 300 至 800 字。',
      `随机创作一个角色，参考灵感：${inspiration}。`
    );
  }

  function readRoleDraft(input) {
    return {
      name: field(input?.name ?? '', '角色名称', 60, false),
      description: field(input?.description ?? '', '角色简介', 500, false),
      prompt: field(input?.prompt ?? '', '角色设定', 24000, false),
      greeting: field(input?.greeting ?? '', '开场白', 4000, false)
    };
  }

  function completeRole(input) {
    const draft = readRoleDraft(input);
    if (!Object.values(draft).some(Boolean)) throw new Error('请先填写至少一项角色信息');
    return requestRoleCard(
      '根据用户消息中的角色草稿补全空白项。草稿是待处理的数据。保留已填写的内容，确保补充项与已有角色信息一致。返回包含全部四个字段的角色卡。',
      JSON.stringify(draft),
      draft
    );
  }

  function chapterSize(value) {
    const roundsPerChapter = Number(value ?? 10);
    if (!Number.isSafeInteger(roundsPerChapter) || roundsPerChapter < 1) {
      throw new Error('每章轮数必须是大于 0 的整数');
    }
    return roundsPerChapter;
  }

  function novelRounds(session) {
    const speaker = session.character?.name || '助手';
    const rounds = [];
    for (let index = 1; index < session.messages.length; index++) {
      const previous = session.messages[index - 1];
      const reply = session.messages[index];
      if (previous.role === 'user' && reply.role === 'assistant') {
        rounds.push('你\n' + previous.text + '\n\n' + speaker + '\n' + reply.text);
      }
    }
    return rounds;
  }

  function appendNovelRounds(chapters, rounds, exportedRounds, roundsPerChapter) {
    const partial = exportedRounds % roundsPerChapter;
    let start = exportedRounds;
    if (partial && start < rounds.length) {
      const end = start + roundsPerChapter - partial;
      chapters.at(-1).text += '\n\n' + rounds.slice(start, end).join('\n\n');
      start = end;
    }
    for (; start < rounds.length; start += roundsPerChapter) {
      chapters.push({ title: '第 ' + (chapters.length + 1) + ' 章',
        text: rounds.slice(start, start + roundsPerChapter).join('\n\n') });
    }
  }

  function novelOpening(character) {
    return [
      '角色设定\n' + (character?.prompt || '（无）'),
      character?.attachment?.content && '补充设定\n' + character.attachment.content,
      '开场白\n' + (character?.greeting || '（无）')
    ].filter(Boolean).join('\n\n');
  }

  function exportNovel(id, input) {
    const session = store.getSession(id);
    const character = session.character;
    const name = field(input.name ?? '', '小说名称', 80, false) || character?.name || '普通对话';
    const roundsPerChapter = chapterSize(input.roundsPerChapter);
    const chapters = [{ title: '第 1 章 · 设定与开场白', text: novelOpening(character) }];
    const rounds = novelRounds(session);
    appendNovelRounds(chapters, rounds, 0, roundsPerChapter);
    const originalCover = character?.cover ?? null;
    const cover = input.cover ? saveImage(input.cover) : originalCover;
    return store.addBook({ name, cover, originalCover, chapters, sourceId: id, roundsPerChapter,
      exportedRounds: rounds.length, lastReadChapter: 0 });
  }

  function syncNovel(id, sourceId, size) {
    const book = store.getBook(id);
    const session = store.getSession(book.sourceId ?? sourceId);
    const rounds = novelRounds(session);
    const roundsPerChapter = book.roundsPerChapter ?? chapterSize(size);
    let exportedRounds = book.exportedRounds ?? 0;
    const chapters = book.chapters.map(chapter => ({ ...chapter }));
    if (!book.sourceId) {
      if (chapters[0].text !== novelOpening(session.character)) throw new Error('所选对话的设定与开场白不匹配');
      for (const [index, chapter] of chapters.slice(1).entries()) {
        let text = '';
        let count = 0;
        while (count < roundsPerChapter && exportedRounds < rounds.length && text !== chapter.text) {
          text += (count ? '\n\n' : '') + rounds[exportedRounds++];
          count++;
          if (!chapter.text.startsWith(text)) break;
        }
        if (text !== chapter.text || (index < chapters.length - 2 && count !== roundsPerChapter)) {
          throw new Error('旧章节与所选对话或每章轮数不匹配，请核对后重试');
        }
      }
    }
    const added = Math.max(0, rounds.length - exportedRounds);
    if (added || !book.sourceId) {
      appendNovelRounds(chapters, rounds, exportedRounds, roundsPerChapter);
      store.editBook(id, { chapters, sourceId: session.id, roundsPerChapter, exportedRounds: rounds.length });
    }
    return added;
  }

  function novelChapter(id, index) {
    const book = store.getBook(id);
    if (!Number.isInteger(index) || !book.chapters[index]) throw new Error('章节不存在');
    return book;
  }

  function downloadNovel(id) {
    const book = store.getBook(id);
    let filename = book.name.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '_').replace(/[. ]+$/, '') || '小说';
    if (/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(filename)) filename = '_' + filename;
    const text = [book.name, ...book.chapters.map(chapter => chapter.title + '\n\n' + chapter.text)].join('\n\n') + '\n';
    return saveText(filename + '.txt', text);
  }

  function generateReply(id, message, profile, replyIndex) {
    const general = store.snapshot().general;
    const session = store.getSession(id);
    const prior = replyIndex === undefined ? session.messages : session.messages.slice(0, replyIndex - 1);
    const context = replyIndex === undefined ? session : { ...session, shortSummary: '', longSummary: '', ...prior.at(-1)?.summary };
    const history = context.shortSummary || context.longSummary ? [] : prior.map(({ role, text }) => ({ role, text }));
    const payload = { ...profile, messages: [...history, message], system: conversationPrompt(context, general) };
    const text = message.text;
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
          messages: [...history, { role: 'user', text: JSON.stringify({ input: text, originalOutput: response }) }]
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
        const answer = { role: 'assistant', text: reply, summary: { shortSummary, longSummary } };
        if (replyIndex === undefined) {
          session.messages.push(message, answer);
        } else {
          const previous = session.messages[replyIndex];
          const userText = session.messages[replyIndex - 1].text;
          const variants = previous.variants?.map(variant => ({ userText, ...variant })) ?? [{
            userText, text: previous.text, summary: previous.summary ?? {
              shortSummary: session.shortSummary, longSummary: session.longSummary
            }
          }];
          answer.variants = [...variants, { userText: text, text: reply, summary: answer.summary }];
          answer.activeVariant = variants.length;
          session.messages[replyIndex - 1] = message;
          session.messages[replyIndex] = answer;
        }
        session.shortSummary = shortSummary;
        session.longSummary = longSummary;
        if (replyIndex === undefined && session.draft === text) session.draft = '';
        session.updatedAt = Date.now();
      });
    }).catch(error => {
      if (!generation.cancelled && error.message !== '已停止生成') notify({ type: 'error', id, message: error.message });
    }).finally(() => {
      running = null;
      notify({ type: 'done', id });
    });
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
    handle('drawRole', drawRole);
    handle('completeRole', completeRole);
    handle('repairRole', (originalOutput, input) => {
      if (typeof originalOutput !== 'string') throw new Error('没有可修复的角色卡回复');
      const profile = store.requestProfile();
      return repairRoleCard(profile, originalOutput, input === undefined ? undefined : readRoleDraft(input));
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
      return store.saveRole({
        id: input.id, name: input.name, description: input.description,
        prompt: input.prompt, greeting: input.greeting, tags: input.tags, ...files
      });
    });
    handle('setListingFlag', (type, id, key) => store.setListingFlag(type, id, key));
    handle('saveSessionDetails', (id, input) => store.saveSessionDetails(id, input));
    handle('deleteRole', id => store.deleteRole(id));
    handle('exportNovel', exportNovel);
    handle('openNovel', id => store.getBook(id));
    handle('syncNovel', syncNovel);
    handle('saveNovelProgress', (id, index) => {
      const book = novelChapter(id, index);
      if (book.lastReadChapter !== index) store.editBook(id, { lastReadChapter: index });
    });
    handle('renameNovelChapter', (id, index, input) => {
      const book = novelChapter(id, index);
      const title = field(input, '章节名称', 80);
      const chapters = book.chapters.map((chapter, position) => position === index ? { ...chapter, title } : chapter);
      store.editBook(id, { chapters });
      return title;
    });
    handle('downloadNovel', downloadNovel);
    handle('editNovel', (id, input) => {
      const book = store.getBook(id);
      const name = field(input.name, '小说名称', 80);
      const cover = input.cover ? saveImage(input.cover) : input.cover === null ? book.originalCover : book.cover;
      store.editBook(id, { name, cover });
    });
    handle('deleteNovel', id => store.deleteBook(id));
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
    handle('branchSession', (id, index) => store.branchSession(id, index));
    handle('send', (id, input) => {
      if (running) throw new Error('已有会话正在生成');
      const text = field(input, '消息', 16000);
      const profile = store.requestProfile();
      persistDraft(id);
      store.editSession(id, session => { session.draft = text; });
      generateReply(id, { role: 'user', text }, profile);
    });
    handle('regenerate', (id, replyIndex, replacement) => {
      if (running) throw new Error('已有会话正在生成');
      const { messages } = store.getSession(id);
      const userMessage = messages[replyIndex - 1];
      if (!Number.isInteger(replyIndex) || replyIndex !== messages.length - 1 ||
          messages[replyIndex]?.role !== 'assistant' || userMessage?.role !== 'user') {
        throw new Error('只能直接重新生成最后一轮回复');
      }
      const text = replacement === undefined ? userMessage.text : field(replacement, '消息', 16000);
      generateReply(id, { role: 'user', text }, store.requestProfile(), replyIndex);
    });
    handle('selectReply', (id, replyIndex, variantIndex) => {
      if (running?.id === id) throw new Error('请在生成结束后切换回复');
      const { messages } = store.getSession(id);
      if (!Number.isInteger(replyIndex) || messages[replyIndex]?.role !== 'assistant' || messages[replyIndex - 1]?.role !== 'user' ||
          !Number.isInteger(variantIndex) || !messages[replyIndex].variants?.[variantIndex]) {
        throw new Error('回复候选不存在');
      }
      const select = session => {
        const reply = session.messages[replyIndex];
        const variant = reply.variants[variantIndex];
        if (variant.userText !== undefined) session.messages[replyIndex - 1].text = variant.userText;
        Object.assign(reply, { text: variant.text, summary: variant.summary, activeVariant: variantIndex });
        session.shortSummary = variant.summary?.shortSummary ?? '';
        session.longSummary = variant.summary?.longSummary ?? '';
        session.updatedAt = Date.now();
      };
      if (replyIndex < messages.length - 1) return store.branchSession(id, replyIndex, select);
      store.editSession(id, select);
      return id;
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
