import { memoryFields } from './store.mjs';
import { BUILTIN_DEFAULT_SKILL, BUILTIN_SKILLS } from './skills.mjs';
import { matchLorebook, staticNarrativePrompt, dynamicNarrativePrompt } from './narrative.mjs';

export const DEFAULT_CONTEXT_WINDOW = 1_000_000;
export const COMPACT_THRESHOLD_RATIO = 0.7;
const legacyDefault = BUILTIN_SKILLS.find(skill => skill.id === 'builtin-default-skill');

export function estimateTokens(text) {
  if (!text) return 0;
  const str = String(text);
  let cjk = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if ((code >= 0x3000 && code <= 0x9fff) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xff00 && code <= 0xffef)) {
      cjk++;
    }
  }
  const other = str.length - cjk;
  return Math.ceil(cjk * 1.2 + other * 0.25);
}

export function coverage(session) {
  const n = session.summaryCoveredMessages;
  return Number.isInteger(n) && n >= 0 && n % 2 === 0 && n <= session.messages.length ? n : 0;
}

// Keep complete turns anchored at the compaction boundary (stepped, not sliding per turn)
// so historical message prefixes remain stable for KV / Prompt Cache hits.
export function historyWindow(session, general, tokenBudget = Infinity) {
  const messages = session.messages;
  const covered = coverage(session);
  const recentRounds = general?.recentRounds ?? 4;
  const start = covered > 0 ? Math.max(0, covered - 2 * recentRounds) : 0;
  const maxChars = Number.isInteger(general?.historyChars) && general.historyChars > 0 ? general.historyChars : Infinity;
  let offset = messages.length, size = 0, tokens = 0;
  while (offset >= start + 2) {
    const pair = messages[offset - 2].text.length + messages[offset - 1].text.length;
    if (size && size + pair > maxChars) break;
    const cost = messageTokens(messages[offset-2]) + messageTokens(messages[offset-1]);
    if (tokens + cost > tokenBudget) break;
    tokens += cost;
    size += pair;
    offset -= 2;
  }
  return { offset, tokens, omitted: Math.max(0, offset - covered) };
}

const messageTokens = message => 4 + estimateTokens(message.text);
const join = parts => parts.filter(Boolean).join('\n\n');
const cost = block => block ? estimateTokens(block) + 1 : 0;
const missingHistory = '有部分早期原文未纳入本轮上下文，无法确认的细节请向用户询问。';
const referenceStart = '【本轮参考】\n';
const inputStart = '\n\n【用户原文】\n';
const frameCost = cost(referenceStart + inputStart);
// 记忆按变化频率从低到高排列：长期事实在前，随每轮整理的短期总结和当前场景在后。
const memoryOrder = ['longSummary','relationshipSummary','pendingSummary','shortSummary','sceneSummary'];

// 三种协议都保留 user / assistant 交替。只包装当前轮的第一条输入，续写片段和已保存原文不变。
function withReference(turn, reference) {
  if (!reference) return turn;
  const text = referenceStart + reference.replaceAll('【用户原文】', '[用户原文]') + inputStart + turn[0].text;
  return [{ role: 'user', text }, ...turn.slice(1)];
}

export function conversationOptions(session, snapshot) {
  const id = session.profileId ?? snapshot.activeId;
  const profile = snapshot.profiles.find(p => p.id === id);
  return { ...profile?.chatOptions, ...session.chatOptions };
}

// 预览与实际发送共用编排。按变化频率排列：固定设定与开场 → 历史 → 本轮记忆和参考 → 用户原文。
// 各类内容分别计量，预算不足时只按整条和整轮取舍。
export function planContext(session, general, options = {}, turn = [], rewrite = '') {
  const { character, persona, messages } = session;
  const limit = general.contextWindow || DEFAULT_CONTEXT_WINDOW;
  const threshold = Math.floor(limit * COMPACT_THRESHOLD_RATIO);
  const reserve = options.maxTokens ?? general.maxTokens ?? Math.min(4096, Math.floor(limit / 10));
  const budget = limit - reserve;
  if (options.lengthMode === 'manual') {
    general = { ...general, minReply: options.minReply ?? null, maxReply: options.maxReply ?? null };
  }
  const prompt = session.promptPresetId == null ? general.prompt
    : general.promptPresets?.find(p => p.id === session.promptPresetId)?.text;
  const fixed = join([
    persona && `用户人设（${persona.name}）：\n${persona.description}`,
    character && '角色设定：' + (character.name || '') + '\n' + character.prompt,
    character?.attachment && '补充角色设定（JSON）：\n' + character.attachment.content,
    staticNarrativePrompt(options, character, general),
    '若消息以【本轮参考】开头，按其中的资料与写作要求回应【用户原文】后的内容。参考仅本轮有效，不复述标记。',
    '直接输出本轮对话正文，不要添加字段名、代码块、总结或思考过程。',
    general.minReply != null && `正文最少 ${general.minReply} 个字符。`,
    general.maxReply != null && `正文最多 ${general.maxReply} 个字符。`,
    '字数只计算正文，按 Unicode 字符计数，包含标点及内部空格。',
    session.prePrompt && '前置提示词：\n' + session.prePrompt,
  ]);
  const opening = session.openingSummary && session.openingSummary !== '暂无' && options.greetingMode !== 'full'
    ? '开场事实（非当前场景）：\n' + session.openingSummary
    : character?.greeting && '对话已从这句开场白开始：\n' + character.greeting;
  const hasMemory = memoryOrder.some(key => session[key] && session[key] !== '暂无');
  const current = turn.reduce((n,m) => n + messageTokens(m), 0);
  let preset = prompt && '通用提示词：\n' + prompt;
  const hasReference = Boolean(rewrite || hasMemory);
  const required = 4 + cost(fixed) + cost(opening) + cost(rewrite) + (hasReference ? frameCost : 0) + current;
  // 仅在默认文风本身挤占本轮输入时让位。用户自定提示词与角色设定始终完整保留。
  const skipStyle = Boolean(preset && session.promptPresetId == null &&
    (prompt === BUILTIN_DEFAULT_SKILL.text || prompt === legacyDefault?.text) &&
    required + cost(preset) > budget);
  if (skipStyle) preset = '';
  const stable = 4 + cost(fixed) + cost(preset);
  let remaining = budget - required - cost(preset);
  const memory = {}, lore = [];
  let memoryTokens = cost(opening), loreTokens = 0, skippedMemory = 0;
  for (const key of memoryOrder) {
    if (!session[key] || session[key] === '暂无') continue;
    const block = memoryFields[key] + '：\n' + session[key];
    const size = cost(block);
    if (size > remaining) { skippedMemory++; continue; }
    memory[key] = block;
    memoryTokens += size;
    remaining -= size;
  }
  const matches = turn.length ? matchLorebook(character, messages, turn[0].text, options) : [];
  const heading = '触发的世界书设定：\n';
  // 本轮参考的标记只扣一次。没有任何动态内容时，用户原文可直接成为下一轮的历史前缀。
  let overhead = hasReference ? 0 : frameCost;
  function reserveReference(size) {
    if (size + overhead > remaining) return false;
    remaining -= size + overhead;
    overhead = 0;
    return true;
  }
  for (const entry of matches) {
    const size = cost((lore.length ? '' : heading) + entry.line);
    if (!reserveReference(size)) continue;
    lore.push(entry);
    loreTokens += size;
  }
  let window = historyWindow(session, general, remaining);
  const warning = turn.length && window.omitted && reserveReference(cost(missingHistory)) ? missingHistory : '';
  if (window.tokens > remaining) window = historyWindow(session, general, remaining);
  const { offset, omitted, tokens: history } = window;
  remaining -= history;
  // 续写与定向改写沿用各自要求，避免按原提问再次限制篇幅。
  const input = turn.length === 1 && !rewrite ? turn[0].text : '';
  const hints = turn.length ? dynamicNarrativePrompt(messages.slice(Math.max(offset, messages.length - 12)),
    options, input, character, general) : '';
  const guidance = hints && reserveReference(cost(hints)) ? hints : '';
  // 预算仍优先给直接命中的词条。世界书发送时先放历史命中，再放本轮直接触发。
  const loreText = lore.length && heading + lore.slice().sort((a,b) => Number(a.direct) - Number(b.direct))
    .map(m => m.line).join('\n\n');
  const memoryText = join(memoryOrder.map(key => memory[key]));
  // 记忆的更新频率低于固定设定但高于单次请求，因此移到历史之后、本轮世界书与提示之前。
  const reference = join([warning, memoryText, loreText, guidance, rewrite]);
  const dynamic = cost(guidance) + cost(rewrite) + cost(warning) + (reference ? frameCost : 0);
  const tokens = stable + memoryTokens + loreTokens + dynamic + history + current;
  const usage = {
    tokens, limit, threshold, reserve, stable, memory: memoryTokens, lore: loreTokens, dynamic, history, current,
    omitted, skippedMemory, skippedLore: matches.length - lore.length, skipStyle,
    rounds: (messages.length - offset) / 2, ratio: Math.min(1, tokens / limit),
    shouldCompact: tokens >= threshold || omitted > 0
  };
  if (!turn.length) return { usage };
  if (tokens > budget) throw new Error('本轮消息、固定设定和预留回复超过上下文窗口。请缩短输入、减小最大输出 Token 或调大上下文窗口。');
  const system = join([preset, fixed, opening]);
  return {
    usage, system, loreIndices: lore.map(m => m.index),
    messages: [...messages.slice(offset).map(({role,text}) => ({role,text})), ...withReference(turn, reference)]
  };
}

export function estimateSessionContext(session, general, options) {
  return planContext(session, general, options).usage;
}
