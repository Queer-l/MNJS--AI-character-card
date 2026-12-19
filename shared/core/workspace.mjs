/**
 * @file 跨平台共享工作区业务编排层（桌面端与 Android 共用）。
 * 负责系统提示词组装（通用提示词 + 用户人设 + 角色设定 + 触发世界书 + 长短期总结）、
 * 流式对话生成与 JSON 自动修复、AI 抽卡/补全、PNG/JSON 角色卡导入导出、
 * 工作区备份迁移、AI 小说润色与多格式导出，并统一注册所有 IPC / 桥接动作。
 */
import { endpoint, field, latestMemory, readChatOptions } from './store.mjs';
import { plainReplyText } from './stream-reply.mjs';
import { createMemoryManager, historyWindow } from './memory.mjs';
import { registerRoulette } from './roulette.mjs';
import { registerPlugins } from './plugins.mjs';
import { registerMoments } from './moments.mjs';
import { registerWerewolf } from './werewolf.mjs';
import { registerUndercover } from './undercover.mjs';
import { registerBattle } from './battle.mjs';
import { requestStructuredOutput, OutputError } from './model-output.mjs';
import { conversationStrategy, chapterStrategy, roleStrategy } from './text-strategies.mjs';
import {
  isPng, toBase64, fromBase64,
  embedRoleInPng, extractCharaFromPng, parseCharacterCard,
  novelToMarkdown, novelToEpub
} from './formats.mjs';

const maxJsonBytes = 128 * 1024;

function saveAttachment(file) {
  if (!(file.bytes instanceof ArrayBuffer) || file.bytes.byteLength > maxJsonBytes) {
    throw new Error('JSON 设定文件须在 128 KB 以内');
  }
  let content;
  try {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
    const value = JSON.parse(source);
    if (!value || typeof value !== 'object') throw new Error();
    content = source.trim();
  } catch {
    throw new Error('请选择包含对象或数组的 UTF-8 JSON 设定文件');
  }
  return { name: field(file.name, 'JSON 文件名', 255), content };
}

/**
 * 创建工作区服务实例。
 * @param {object} deps 平台注入依赖（store、modelRequest、媒体读写/清理、ttsRequest、notify）
 * @returns {{ register: (handle: Function) => void, flushDrafts: () => void, close: () => void }}
 */
function createWorkspace({
  store, modelRequest, saveImage, saveAudio, saveText, saveBinary, saveRolePng = saveBinary,
  readImageBytes, writeImageBytes, cleanupUnusedImages, cleanupUnusedAudio, ttsRequest, notify, plugins
}) {
  let running;
  const memory = createMemoryManager({ store, modelRequest, notify, sessionProfile });
  const timers = new Map();

  function withProfilesUnlocked(change, editedId) {
    if (running) throw new Error('生成期间无法修改、切换或删除配置');
    const before = store.snapshot();
    const result = change();
    for (const session of before.sessions) {
      if (memory.status(session.id) === 'idle') continue;
      const previous = session.profileId ?? before.activeId;
      if (previous === editedId || previous !== store.sessionProfileId(session.id)) memory.cancel(session.id);
    }
    return result;
  }

  function persistDraft(id) {
    const pending = timers.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    timers.delete(id);
    store.editSession(id, session => { session.draft = pending.text; });
  }

  /**
   * 扫描最近 6 条历史消息与当前用户输入，匹配并返回角色世界书中被关键词触发的词条。
   * @param {object} character 当前会话角色快照
   * @param {Array<{ role: string, text: string }>} priorMessages 历史消息列表
   * @param {string} currentText 本轮用户输入
   * @returns {Array<{ keys: string[], content: string }>}
   */
  function matchLorebook(character, priorMessages, currentText) {
    const entries = character?.lorebook;
    if (!Array.isArray(entries) || !entries.length) return [];
    const haystack = [
      ...priorMessages.slice(-6).map(m => m.text || ''),
      currentText || ''
    ].join('\n').toLowerCase();
    return entries.filter(entry =>
      entry.enabled !== false &&
      Array.isArray(entry.keys) &&
      entry.keys.some(k => k && haystack.includes(k.toLowerCase()))
    );
  }

  function conversationPrompt(session, general, triggeredLore, plain) {
    const character = session.character;
    const persona = session.persona;
    const prompt = session.promptPresetId == null ? general.prompt
      : general.promptPresets.find(p => p.id === session.promptPresetId)?.text;
    return [
      prompt && '通用提示词：\n' + prompt,
      persona && `用户人设（${persona.name}）：\n${persona.description}`,
      character && '角色设定：\n' + character.prompt,
      character?.attachment && '补充角色设定（JSON）：\n' + character.attachment.content,
      triggeredLore.length && '触发的世界书设定：\n' + triggeredLore.map(e => `[${e.keys.join(' / ')}]\n${e.content}`).join('\n\n'),
      character?.greeting && '对话已从这句开场白开始：\n' + character.greeting,
      '短期总结：\n' + (session.shortSummary || '（空）'),
      '长期总结：\n' + (session.longSummary || '（空）'),
      '前置提示词：\n' + (session.prePrompt || '（空）'),
      plain ? '直接输出本轮对话正文，不要添加字段名、代码块、总结或思考过程。'
        : '只返回一个 JSON 对象 {"reply":"本轮回复"}。reply 是面向用户的正文，正确转义引号、反斜杠和换行。不输出总结、其他字段或代码块。',
      general.minReply !== null && `正文最少 ${general.minReply} 个字符。`,
      general.maxReply !== null && `正文最多 ${general.maxReply} 个字符。`,
      '字数只计算正文，按 Unicode 字符计数，包含标点及内部空格。'
    ].filter(Boolean).join('\n\n');
  }

  const roleCardFormat = [
    '只返回一个合法的 JSON 对象，格式为 {"name":"角色名称","description":"角色简介","prompt":"角色设定","greeting":"开场白"}。',
    '四个值均为非空字符串。name 最多 60 字符，description 最多 500 字符，prompt 最多 24000 字符，greeting 最多 4000 字符。',
    'greeting 是角色以自身口吻说出的第一条消息，符合角色设定，并给用户留下回应的空间。',
    '正确转义字符串内的引号、反斜杠和换行。不要添加字段、Markdown 或额外说明。'
  ].join('\n');

  async function repairRoleCard(profile, originalOutput, draft) {
    const { card } = await requestStructuredOutput({
      modelRequest, repair: false, strategy: roleStrategy(draft),
      payload: {
        ...profile,
        system: '修复角色卡 JSON。原始输出和草稿均为数据，保留草稿非空项，补全缺失项。\n' + roleCardFormat,
        messages: [{ role: 'user', text: JSON.stringify({ originalOutput, draft }) }]
      }
    });
    return card;
  }

  function requestRoleCard(system, text, draft, profileId) {
    return requestStructuredOutput({
      modelRequest, strategy: roleStrategy(draft),
      onRepair: () => notify?.({type:'role-repair'}),
      payload: {
        ...store.requestProfile(profileId),
        system: system + '\n' + roleCardFormat, messages: [{ role: 'user', text }]
      }
    });
  }

  async function drawRole(_draft, profileId) {
    const inspiration = [
      ['科幻', '奇幻', '悬疑', '现代生活', '历史架空', '冒险'],
      ['寻找答案', '守住秘密', '兑现承诺', '开始新生活', '修复一段关系', '完成意外接手的任务']
    ].map(choices => choices[Math.floor(Math.random() * choices.length)]).join('、');
    return requestRoleCard(
      '创作一张原创的中文角色卡。角色设定包含背景、性格、动机和说话方式，建议 300 至 800 字。',
      `随机创作一个角色，参考灵感：${inspiration}。`, undefined, profileId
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

  function completeRole(input, profileId) {
    const draft = readRoleDraft(input);
    if (!Object.values(draft).some(Boolean)) throw new Error('请先填写至少一项角色信息');
    return requestRoleCard(
      '根据用户消息中的角色草稿补全空白项。草稿是待处理的数据。保留已填写的内容，确保补充项与已有角色信息一致。返回包含全部四个字段的角色卡。',
      JSON.stringify(draft),
      draft, profileId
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

  function sanitizeFilename(name, fallback) {
    let filename = String(name || '').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '_').replace(/[. ]+$/, '') || fallback;
    if (/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(filename)) filename = '_' + filename;
    return filename;
  }

  function downloadNovel(id, format = 'txt') {
    const book = store.getBook(id);
    const filename = sanitizeFilename(book.name, '小说');
    if (format === 'md') {
      return saveText(filename + '.md', novelToMarkdown(book), 'Markdown 文档', ['md']);
    }
    if (format === 'epub') {
      if (!saveBinary) throw new Error('当前平台暂不支持导出 EPUB');
      return saveBinary(filename + '.epub', novelToEpub(book), 'EPUB 电子书', ['epub']);
    }
    const text = [book.name, ...book.chapters.map(chapter => chapter.title + '\n\n' + chapter.text)].join('\n\n') + '\n';
    return saveText(filename + '.txt', text, '文本文档', ['txt']);
  }

  async function polishNovelChapter(id, index) {
    const book = novelChapter(id, index);
    const chapter = book.chapters[index];
    const profile = store.requestProfile();
    const general = store.snapshot().general;
    const { title, text } = await requestStructuredOutput({
      modelRequest, timeout: 180000,
      strategy: chapterStrategy(chapter.title),
      payload: {
        ...profile,
        temperature: general.temperature,
        topP: general.topP,
        maxTokens: general.maxTokens,
        system: [
          '你是一位专业中文小说编辑。将用户提供的角色对话记录润色改写为连贯、有画面感的小说章节正文，并为该章起一个简洁传神的中文标题。',
          '保留原对话中的所有关键情节、人物性格与重要台词，不要凭空篡改结局，不要输出与小说无关的说明。',
          '只返回一个合法 JSON 对象：{"title":"第 X 章 · 章节名","text":"润色后的小说正文"}。'
        ].join('\n'),
        messages: [{ role: 'user', text: `小说名：${book.name}\n原章节名：${chapter.title}\n\n原始内容：\n${chapter.text}` }]
      }
    });
    const latest = novelChapter(id, index);
    if (latest.chapters[index].text !== chapter.text || latest.chapters[index].title !== chapter.title) {
      throw new Error('本章已修改，未覆盖新内容，请重试');
    }
    const chapters = latest.chapters.map((ch, pos) => pos === index ? { ...ch, title, text } : ch);
    store.editBook(id, { chapters });
    return { title, text };
  }

  async function exportRolePng(id) {
    if (!saveRolePng) throw new Error('当前平台暂不支持导出 PNG 角色卡');
    const role = store.getRole(id);
    let coverBytes = null;
    if (role.cover?.key && readImageBytes) {
      try { coverBytes = readImageBytes(role.cover.key); } catch {}
    }
    const pngBytes = embedRoleInPng(coverBytes, role);
    const filename = sanitizeFilename(role.name, '角色卡') + '.png';
    return saveRolePng(filename, pngBytes, 'PNG 角色卡', ['png']);
  }

  function importRoleCard(file) {
    if (!(file?.bytes instanceof ArrayBuffer) || !file.bytes.byteLength || file.bytes.byteLength > 8 * 1024 * 1024) {
      throw new Error('角色卡文件须在 8 MB 以内');
    }
    const bytes = new Uint8Array(file.bytes);
    let rawCard;
    let cover;
    if (isPng(bytes)) {
      rawCard = extractCharaFromPng(bytes);
      cover = saveImage({ name: file.name || 'card.png', bytes: file.bytes });
    } else {
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        rawCard = JSON.parse(text);
      } catch {
        throw new Error('请选择有效的 PNG 角色卡或 UTF-8 JSON 角色卡文件');
      }
    }
    const parsed = parseCharacterCard(rawCard);
    return store.saveRole({ ...parsed, ...(cover ? { cover } : {}) });
  }

  async function exportBackup() {
    const backup = store.exportBackupData();
    const images = {};
    if (readImageBytes) {
      for (const key of store.referencedImageKeys()) {
        try {
          const bytes = readImageBytes(key);
          if (bytes) images[key] = toBase64(bytes);
        } catch {}
      }
    }
    backup.images = images;
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return saveText(`MNJS-backup-${stamp}.json`, JSON.stringify(backup), 'MNJS 备份文件', ['json']);
  }

  function importBackup(file, mode = 'merge') {
    if (!(file?.bytes instanceof ArrayBuffer) || !file.bytes.byteLength || file.bytes.byteLength > 64 * 1024 * 1024) {
      throw new Error('备份文件须在 64 MB 以内');
    }
    let backup;
    try {
      backup = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(file.bytes));
    } catch {
      throw new Error('无法解析备份 JSON 文件');
    }
    if (backup?.format !== 'mnjs-backup') throw new Error('无效的 MNJS 备份文件');
    if (backup.images && typeof backup.images === 'object' && writeImageBytes) {
      for (const [key, b64] of Object.entries(backup.images)) {
        if (/^[a-f0-9]{64}\.(png|jpg)$/.test(key) && typeof b64 === 'string') {
          try { writeImageBytes(key, fromBase64(b64)); } catch {}
        }
      }
    }
    if (running) throw new Error('请先停止对话生成');
    memory.clear();
    store.importBackupData(backup, mode === 'replace' ? 'replace' : 'merge');
    return {
      roles: backup.roles?.length || 0,
      sessions: backup.sessions?.length || 0,
      books: backup.books?.length || 0
    };
  }

  function sessionProfile(id) {
    return store.requestProfile(store.sessionProfileId(id));
  }

  /**
   * 发起一轮流式对话生成：组装混合上下文、推送 delta 打字机事件、校验并自动修复 JSON，
   * 先保存正文，再按需异步整理记忆。
   */
  function generateReply(id, message, profile, replyIndex) {
    const general = store.snapshot().general;
    const session = store.getSession(id);
    const profileId = store.sessionProfileId(id);
    const options = { ...store.getProfile(profileId).chatOptions, ...session.chatOptions };
    const plain = options.replyFormat === 'text';
    const prior = replyIndex === undefined ? session.messages : session.messages.slice(0, replyIndex - 1);
    const context = replyIndex === undefined ? session : {
      ...session, messages: prior, shortSummary: '', longSummary: '', summaryCoveredMessages: 0, ...latestMemory(prior)
    };
    const { offset, omitted } = historyWindow(context, general);
    if (omitted) notify({ type: 'history-limit', id });
    const history = prior.slice(offset).map(({ role, text }) => ({ role, text }));
    const triggeredLore = matchLorebook(context.character, prior, message.text);
    const payload = {
      ...profile,
      reasoningEffort: options.reasoningEffort,
      plainReply: plain,
      includeUsage: options.showStats === 'on',
      temperature: general.temperature,
      topP: general.topP,
      maxTokens: general.maxTokens,
      messages: [...history, message],
      system: conversationPrompt(context, general, triggeredLore, plain) +
        (omitted ? '\n有部分早期原文未纳入本轮上下文，无法确认的细节请向用户询问。' : '')
    };
    const text = message.text;
    const started = performance.now();
    const elapsed = () => Math.round(performance.now() - started);
    let firstMs;
    const onDelta = streamText => {
      if (streamText.trim()) firstMs ??= elapsed();
      if (!generation.cancelled) notify({ type: 'delta', id, text: streamText });
    };
    const generation = { id, request: null, cancelled: false, cancel() {
      generation.cancelled = true;
      generation.request?.cancel();
    } };
    if (replyIndex !== undefined) memory.cancel(id);
    running = generation;
    let committed = false;
    const strategy = conversationStrategy(general);
    const requests = [];
    const onRequest = request => {
      generation.request = request;
      requests.push(request);
    };
    async function requestReply() {
      if (plain) {
        const request = modelRequest({ ...payload, schemaType: 'none' }, 180000, onDelta);
        onRequest(request);
        const raw = await request.result;
        return strategy.validate({ reply: plainReplyText(raw) });
      }
      return requestStructuredOutput({
        modelRequest, payload, timeout: 180000, onDelta, strategy, onRequest,
        cancelled: () => generation.cancelled,
        onRepair: () => notify({ type: 'repair', id })
      });
    }
    requestReply().then(result => {
      if (generation.cancelled || !result) return;
      const { reply } = result;
      const totalMs = elapsed();
      const stats = { firstMs: firstMs ?? totalMs, totalMs };
      if (requests.every(r => Number.isSafeInteger(r.usage?.outputTokens))) {
        stats.outputTokens = requests.reduce((sum, r) => sum + r.usage.outputTokens, 0);
      }
      if (requests.length > 1) stats.repaired = true;
      persistDraft(id);
      store.editSession(id, session => {
        const answer = { role: 'assistant', text: reply, stats };
        if (replyIndex === undefined) {
          session.messages.push(message, answer);
        } else {
          const previous = session.messages[replyIndex];
          const userText = session.messages[replyIndex - 1].text;
          const variants = previous.variants?.map(variant => ({ userText, ...variant })) ?? [{
            userText, text: previous.text, stats: previous.stats, summary: {
              shortSummary: session.shortSummary, longSummary: session.longSummary,
              summaryCoveredMessages: session.summaryCoveredMessages ?? 0
            }
          }];
          answer.variants = [...variants, { userText: text, text: reply, stats }];
          answer.activeVariant = variants.length;
          session.messages[replyIndex - 1] = message;
          session.messages[replyIndex] = answer;
          session.shortSummary = context.shortSummary;
          session.longSummary = context.longSummary;
          session.summaryCoveredMessages = context.summaryCoveredMessages;
        }
        if (replyIndex === undefined && session.draft === text) session.draft = '';
        session.updatedAt = Date.now();
      });
      committed = true;
    }).catch(error => {
      if (!generation.cancelled && error.message !== '已停止生成') {
        notify({ type: 'error', id, message: error.message,
          originalOutput: error instanceof OutputError ? error.originalOutput : undefined });
      }
    }).finally(() => {
      running = null;
      notify({ type: 'done', id });
      if (committed && !generation.cancelled && store.sessionProfileId(id) === profileId) {
        memory.automatic(id);
      }
    });
  }

  function register(handle) {
    handle('load', () => {
      const snapshot = store.snapshot();
      snapshot.sessions = snapshot.sessions.map(session => timers.has(session.id)
        ? { ...session, draft: timers.get(session.id).text } : session);
      snapshot.memoryStatus = Object.fromEntries(snapshot.sessions.map(s => [s.id, memory.status(s.id)]));
      return snapshot;
    });
    handle('endpoint', endpoint);
    handle('saveGeneral', input => {
      store.saveGeneral(input);
      if (!store.snapshot().general.summaryRounds) memory.clear();
    });
    handle('summarizeNow', id => {
      if (running?.id === id) throw new Error('请等本轮回复完成');
      memory.manual(id);
    });
    handle('saveAppTheme', theme => store.saveAppTheme(theme));
    handle('savePromptPreset', input => store.savePromptPreset(input));
    handle('activatePromptPreset', id => store.activatePromptPreset(id));
    handle('deletePromptPreset', id => store.deletePromptPreset(id));
    handle('saveWelcomeState', input => store.saveWelcomeState(input));
    handle('saveReaderSettings', input => store.saveReaderSettings(input));
    handle('savePersona', input => store.savePersona(input));
    handle('deletePersona', id => store.deletePersona(id));
    handle('activatePersona', id => store.activatePersona(id));
    handle('exportBackup', exportBackup);
    handle('importBackup', importBackup);
    handle('cleanupImages', () => {
      if (!cleanupUnusedImages) throw new Error('当前平台暂不支持清理冗余图片');
      const img = cleanupUnusedImages(store.referencedImageKeys());
      const aud = cleanupUnusedAudio ? cleanupUnusedAudio(store.referencedAudioKeys()) : { removed: 0, freedBytes: 0 };
      return {
        removed: img.removed + aud.removed,
        freedBytes: img.freedBytes + aud.freedBytes
      };
    });
    handle('exportRolePng', exportRolePng);
    handle('importRoleCard', importRoleCard);
    handle('polishNovelChapter', polishNovelChapter);
    registerRoulette(handle, { store, modelRequest, savePng: saveRolePng, saveText, sanitizeFilename });
    if (plugins) registerPlugins(handle, { store, ...plugins });
    registerWerewolf(handle, { store, modelRequest });
    registerUndercover(handle, { store, modelRequest });
    registerMoments(handle, { store, modelRequest });
    registerBattle(handle, { store, modelRequest, notify });
    handle('ttsSpeak', async (inputText, voiceOverride) => {
      if (!ttsRequest) throw new Error('当前平台暂不支持 API 语音合成');
      const text = field(inputText, '朗读文本', 4096);
      const cfg = store.requestTtsConfig();
      return ttsRequest({ ...cfg, voice: voiceOverride || cfg.voice, input: text });
    });
    handle('saveContext', (id, key, input) => {
      if (running?.id === id) throw new Error('请在本轮生成结束后编辑对话设置');
      if (key !== 'prePrompt') memory.cancel(id);
      store.saveContext(id, key, input);
    });
    handle('setSessionPrompt', (id, presetId) => {
      if (running?.id === id) throw new Error('请在本轮生成结束后切换通用提示词');
      store.setSessionPrompt(id, presetId);
    });
    handle('setSessionProfile', (id, profileId, input) => {
      if (running?.id === id) throw new Error('请在本轮生成结束后切换模型');
      if (profileId !== null) store.getProfile(profileId);
      const session = store.getSession(id);
      if (session.profileId === profileId && input === undefined) return;
      const options = readChatOptions(input ?? session.chatOptions);
      const previous = store.sessionProfileId(id);
      store.editSession(id, current => {
        current.profileId = profileId;
        current.chatOptions = options;
      });
      if (previous !== store.sessionProfileId(id)) memory.cancel(id);
    });
    handle('saveProfile', input => withProfilesUnlocked(() => store.saveProfile(input), input.id));
    handle('activateProfile', id => withProfilesUnlocked(() => {
      if (id !== null) store.getProfile(id);
      store.update(next => { next.activeId = id; });
    }));
    handle('deleteProfile', id => withProfilesUnlocked(() => {
      store.getProfile(id);
      store.update(next => {
        next.profiles = next.profiles.filter(item => item.id !== id);
        for (const role of next.roles) {
          if (role.profileId === id) delete role.profileId;
        }
        for (const session of next.sessions) {
          if (session.profileId === id) session.profileId = null;
        }
        if (next.activeId === id) next.activeId = null;
      });
    }));
    handle('testProfile', async id => {
      const { result } = modelRequest({ ...store.requestProfile(id), test: true }, 20000);
      await result;
    });
    handle('drawRole', drawRole);
    handle('completeRole', completeRole);
    handle('repairRole', (originalOutput, input, profileId) => {
      if (typeof originalOutput !== 'string') throw new Error('没有可修复的角色卡回复');
      const profile = store.requestProfile(profileId);
      return repairRoleCard(profile, originalOutput, input === undefined ? undefined : readRoleDraft(input));
    });
    handle('saveRole', input => {
      const files = {};
      for (const [name, label] of Object.entries({ cover: '角色图片', background: '聊天背景', attachment: 'JSON 设定文件', music: '背景音乐' })) {
        if (input[name] === null) files[name] = null;
        else if (input[name] !== undefined) {
          try {
            if (name === 'attachment') files[name] = saveAttachment(input[name]);
            else if (name === 'music') {
              if (!saveAudio) throw new Error('当前平台暂不支持上传音频');
              files[name] = saveAudio(input[name]);
            } else if (typeof input[name]?.preset === 'string') {
              if (!/^(avatars|backgrounds)\/[a-z0-9-]+\.svg$/.test(input[name].preset)) {
                throw new Error('无效的内置预设图片');
              }
              files[name] = {
                key: 'preset:' + input[name].preset,
                name: field(input[name].name || input[name].preset, label, 120)
              };
            } else files[name] = saveImage(input[name]);
          } catch (error) {
            throw new Error(`${label}：${error.message}`);
          }
        }
      }
      return store.saveRole({
        id: input.id, name: input.name, description: input.description,
        prompt: input.prompt, greeting: input.greeting, tags: input.tags,
        alternateGreetings: input.alternateGreetings, lorebook: input.lorebook, voice: input.voice,
        chatTheme: input.chatTheme, defaultMusic: input.defaultMusic,
        ...files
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
      if (book.builtin) throw new Error('内置教程手册不可修改');
      const title = field(input, '章节名称', 80);
      const chapters = book.chapters.map((chapter, position) => position === index ? { ...chapter, title } : chapter);
      store.editBook(id, { chapters });
      return title;
    });
    handle('downloadNovel', downloadNovel);
    handle('editNovel', (id, input) => {
      const book = store.getBook(id);
      if (book.builtin) throw new Error('内置教程手册不可修改');
      const name = field(input.name, '小说名称', 80);
      const cover = input.cover ? saveImage(input.cover) : input.cover === null ? book.originalCover : book.cover;
      store.editBook(id, { name, cover });
    });
    handle('deleteNovel', id => store.deleteBook(id));
    handle('newSession', (roleId, options) => store.newSession(roleId, options));
    handle('openSession', id => store.editSession(id, session => { session.updatedAt = Date.now(); }));
    handle('deleteSession', id => {
      if (running?.id === id) throw new Error('请先停止生成');
      memory.cancel(id);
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
      const profile = sessionProfile(id);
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
      generateReply(id, { role: 'user', text }, sessionProfile(id), replyIndex);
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
        Object.assign(reply, { text: variant.text, stats: variant.stats, summary: variant.summary, activeVariant: variantIndex });
        const checkpoint = latestMemory(session.messages);
        session.shortSummary = checkpoint?.shortSummary ?? '';
        session.longSummary = checkpoint?.longSummary ?? '';
        session.summaryCoveredMessages = checkpoint?.summaryCoveredMessages ?? 0;
        session.updatedAt = Date.now();
      };
      if (replyIndex < messages.length - 1) return store.branchSession(id, replyIndex, select);
      memory.cancel(id);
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
    memory.clear();
    flushDrafts();
  } };
}

export { createWorkspace };
