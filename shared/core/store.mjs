/**
 * @file 跨平台共享工作区状态存储（桌面端与 Android 共用）。
 * 管理模型配置、通用设置（含主题/采样/TTS/阅读器）、用户人设、角色卡（含世界书/多开场白/专属主题/音乐）、
 * 会话记录、书架小说，以及工作区备份导入导出与资源引用追踪。
 */
import { readRouletteBackup, readRouletteLibrary } from './roulette-data.mjs';
import { readTown, pixelSetting } from './town.mjs';
import { narrativeFields, numericFields } from './narrative.mjs';
import { addUsage } from './model-usage.mjs';
import { BUILTIN_SKILLS, parseSkillFile, isBuiltinSkillId } from './skills.mjs';

const formats = Object.freeze({ chat: '/chat/completions', responses: '/responses', anthropic: '/messages' });
const supportedProfile = profile => Object.hasOwn(formats, profile.format);
const bubbleStyles = ['classic', 'rounded', 'outline', 'plain', 'glass', 'soft'];
const defaultMusicChoices = ['mist', 'piano', 'rain', 'none'];
const fontSizes = ['small', 'default', 'large', 'extra-large'];
const fontFamilies = ['default', 'sans', 'serif', 'mono'];
const readerThemes = ['dark', 'sepia', 'paper'];
const readerFonts = ['sans', 'serif'];
const appThemes = ['emerald', 'midnight', 'paper'];
const builtinCss = [
  { id:'builtin-tide', name:'深海微光', css:`.assistant { background: linear-gradient(125deg, #182c42, #26465d); color: #e5f6ff; border: 1px solid #577596; border-radius: 4px 18px 18px 18px; }
.user { background: #413652; color: #fff2fa; border: 1px solid #80668d; border-radius: 18px 4px 18px 18px; }
.semantic-speech { color: #ffdc97; }
.semantic-action { color: #95d8da; }` },
  { id:'builtin-letter', name:'暖纸信笺', css:`.message-content { font-family: serif; line-height: 1.85; padding: 12px 18px; border-radius: 5px; }
.assistant { background: #fff6df; color: #493829; border: 1px solid #d9ba87; }
.user { background: #f2dfce; color: #512e29; border: 1px solid #c99f88; }
.semantic-speech { color: #9a4727; }
.semantic-action { color: #48614b; }
.semantic-thought { color: #725376; }` },
  { id:'builtin-moss', name:'雨后青苔', css:`.assistant { background: #173530; color: #d6f8e7; border: 1px solid #406b60; border-left: 4px solid #88d9b4; }
.user { background: #334533; color: #edffce; border: 1px solid #66835b; }
.semantic-speech { color: #bbf3cc; }
.semantic-action { color: #98cbc1; }` }
].map(item=>({...item,builtin:true}));

// 内置样式由应用提供，备份中只保存自定义样式和当前选择。
function readCssPresets(items) {
  const presets = new Map();
  for (const p of Array.isArray(items) ? items : []) {
    if (typeof p?.id !== 'string' || !/^[\w-]{1,80}$/.test(p.id) || p.id.startsWith('builtin-')) continue;
    const name = typeof p.name === 'string' && p.name.trim();
    const css = typeof p.css === 'string' && p.css.trim();
    if (name && name.length <= 40 && css && css.length <= 8000) presets.set(p.id,{id:p.id,name,css});
  }
  return [...presets.values()];
}
const cssChoices = general => [...builtinCss, ...general.cssPresets];
function normalizeCss(general) {
  general.cssPresets = readCssPresets(general.cssPresets);
  if (!cssChoices(general).some(p=>p.id===general.activeCssId)) general.activeCssId = '';
}
const defaultReader = { fontSize: 16, lineHeight: 1.85, theme: 'dark', font: 'sans' };
const defaultGeneral = {
  prompt: '', minReply: null, maxReply: null, assistantBubble: 'classic', userBubble: 'classic',
  fontSize: 'default', fontFamily: 'default', appTheme: 'emerald', semanticRendering: true,
  recentRounds: 4, contextWindow: 1000000, autoCompact: true, historyChars: null, temperature: null, topP: null, maxTokens: null,
  ttsMode: 'system', ttsUrl: '', ttsModel: 'tts-1', ttsVoice: 'alloy', ttsSecret: '',
  reader: defaultReader,
  welcomeDismissed: false, welcomeLastShownAt: 0
};
const BUILTIN_GUIDE_ID = 'builtin-guide';
const builtinGuideTemplate = Object.freeze({
  id: BUILTIN_GUIDE_ID,
  builtin: true,
  favorite: true,
  name: 'MNJS 使用教程手册',
  author: 'MNJS 官方指南',
  summary: '配置模型、创作角色卡、管理对话和记忆、生成小说与备份。第六章介绍如何邀请角色卡参加狼人杀。',
  cover: null,
  originalCover: null,
  chapters: [
    {
      title: '第一章 · 快速上手与模型配置',
      text: [
        '打开「应用广场 → 书架」即可找到默认收藏的本手册，也可以在「搜索书名」中输入「教程」查找。',
        '',
        '1. 添加模型配置',
        '打开「设置 → 模型配置」，点击「新增配置」。可先打开「配置说明」，再按供应商文档填写以下项目。',
        '• 配置名称：便于区分的名称（如 DeepSeek、Claude、GPT-4o）。',
        '• 接口格式：根据供应商接口选择「OpenAI 兼容」「OpenAI Responses」或「Anthropic」。',
        '• 供应商地址：填入接口根地址，例如 https://api.openai.com/v1。手上已有完整请求地址时，勾选「使用完整接口地址（不加后缀）」，并核对表单里的地址预览。',
        '• 模型名称：填写供应商文档或控制台提供的模型 ID。API Key 填供应商发放的密钥。',
        '',
        '2. 启用与连通性测试',
        '保存配置后，点击「测试连接」验证接口连通性。点「启用」可将它设为全局配置。每段对话也能单独指定已保存的配置，无需切换全局配置。',
        '',
        '3. 左侧栏与主题切换',
        '可通过左上角按钮展开或收起侧栏。在「设置 → 外观与通用」可以切换应用主题。点「编辑通用设置」可调节界面字号、字体和默认聊天气泡。',
        '在「通用提示词」中可新增多套提示词。「保存」保留备用，「保存并使用」或列表中的「使用」会切换全局提示词。「停用」保留已保存的内容。',
        '在对话输入框下方点击「＋ → 通用提示词」，可跟随全局、单独选择一套预设或仅在这段对话中停用。保存后从下一次发送或重新生成起生效。'
      ].join('\n')
    },
    {
      title: '第二章 · 应用广场与角色卡',
      text: [
        '在「应用广场」可以创建、导入和导出角色卡，也可以邀请角色参加「狼人杀」，玩法见第六章。在「角色卡」页面可按名称、标签或正文搜索，也可以编辑、收藏和置顶角色。',
        '',
        '1. 新建与编辑角色卡',
        '在「应用广场」点「创建角色卡」，填写必填的角色名称和角色设定后即可保存。可通过顶部步骤切换到对话、图片、气泡和声音，选填开场白、世界书等内容。角色图片和聊天背景都可以上传或分别用 AI 绘图生成，聊天背景还可选用预设。',
        '',
        '2. AI 抽卡与 AI 补全',
        '启用模型后，新建时可点「AI 随机抽卡」，自动填写名称、简介、设定和开场白。已有部分内容时，点「AI 补全」填充空白项。程序会自动尝试修复模型回复的 JSON 格式，也可以按提示请求修复。确认内容后可手动修改并保存。',
        '',
        '3. 导入和导出',
        '在「应用广场」点「导入角色卡」可选用兼容的 PNG 或 JSON 文件，例如 SillyTavern Character Card V2。导出时点「导出角色卡」，输入角色名筛选，选中角色后点「保存 PNG」。',
        '',
        '4. 为对话选择 AI 配置',
        '在「设置 → 模型配置」中保存配置。进入对话，点击输入框下方的「＋ → AI 配置」，可为这段对话单独选择模型。发送、重新生成和记忆整理都会使用它。同一角色的其他对话不受影响。',
        '新对话默认跟随全局，分出的对话会继承原选择。未启用全局配置时仍可使用单独指定的模型。删除指定配置后，相关对话改为跟随全局。抽卡、补全和小说润色使用全局配置。',
        '展开「叙事风格与长度」「智能防重复」「开场白与世界书」「采样参数」可调整模型默认值，或在对话的 AI 配置中覆盖单项。防重复在本地分析近期回复，通过提示词建议模型变换表达。'
      ].join('\n')
    },
    {
      title: '第三章 · 对话技巧、混合记忆与世界书',
      text: [
        '打开角色卡后可发起新对话，也可在角色详情或「最近」中找回已有对话。「最近」支持按角色、标签或对话正文搜索。',
        '',
        '1. 混合记忆机制',
        '在「＋ → 记忆管理」可查看总结进度，编辑长短期总结、场景、关系、待办与伏笔、开场事实和前置提示词。模型整理出开场事实后，对话默认引用这份摘要。要保留原文，请在 AI 配置的「开场白与世界书」中选择「始终保留原文」。',
        '',
        '2. 用户人设与世界书（Lorebook）',
        '在「设置 → 用户人设」中可维护多个身份并切换当前生效的人设；角色卡中配置的世界书条目会在对话命中关键词时自动注入上下文，无需占用常驻提示词长度。',
        '',
        '3. 常用操作技巧',
        '• 长按消息或在电脑上右键点击，可打开「消息操作」。对最近一轮可选择「重新生成」，也可对用户消息选择「编辑并重试」。',
        '• 「定向重新生成」可换表达、换剧情、缩写、扩写、强化角色或填写本次要求。改写会把上一版正文交给当前对话的模型。',
        '• 同一轮有多个回复时，可通过回复下方的版本按钮查看候选并选用其中一个。',
        '• 点击输入框下方的「续写」，角色会接着末条回复往下写。可以连续续写，也可以在版本按钮中选回原文。',
        '• 「删除末轮」会移除最后一组问答。长按或右键较早的回复，选择「回退到这里」可保留该回复并删除之后的所有轮次。确认后无法撤销。',
        '• 选择「分出新对话」可从消息所在位置开启另一条剧情。对较早的回复重新生成时，也会另开一条对话。'
      ].join('\n')
    },
    {
      title: '第四章 · 气泡主题、背景音乐与语音朗读',
      text: [
        '为了让每次对话更有沉浸感，MNJS 提供了丰富的视觉与听觉定制选项：',
        '',
        '1. 角色专属气泡与配色',
        '除了全局气泡样式外，你还可以为单个角色单独指定气泡风格（经典、圆润、描边、简约、玻璃、柔和）以及助手/用户气泡底色与文字颜色。',
        '',
        '2. 背景音乐（BGM）',
        '可在角色卡中选用「雾港星夜」「暖光钢琴」「雨夜书房」，或上传本地音频。在对话页可以播放、暂停并调节音量。',
        '',
        '3. 语音朗读（TTS）',
        '在「设置 → 模型配置 → 语音模型（TTS）」中，可使用系统语音或配置支持 OpenAI /audio/speech 的接口。点击回复下方的朗读按钮即可收听。'
      ].join('\n')
    },
    {
      title: '第五章 · 书架阅读、AI 润色与数据备份',
      text: [
        '在「应用广场」打开「书架」，输入书名可筛选作品。收藏的作品会优先显示。',
        '',
        '1. 对话转小说与同步续更',
        '在对话页点「导出小说」，可修改默认书名和封面，默认使用角色卡名称和图片。首章收录角色设定与开场白，之后默认每 10 轮一章，一轮包含一条用户消息和一条 AI 回复。保存后作品自动进入书架。',
        '原对话有新增内容后，在书架点「续更」即可更新作品。没有关联来源的作品可先点「关联续更」选定原对话。',
        '',
        '2. 沉浸阅读器与导出',
        '点「阅读」或「继续阅读」打开作品，阅读器会记住上次读到的章节。可以使用「上一章」「下一章」切换章节，用「章内搜索」查找正文，并调整字号、行距、字体和配色。',
        '自己的作品可在书架点「编辑」修改书名或封面，在阅读页点「修改章名」或「AI 润色本章」。书架和阅读页均支持导出整本 TXT、Markdown 或 EPUB。',
        '',
        '3. 工作区备份与冗余清理',
        '在「设置 → 数据备份」可以导出工作区 JSON，备份角色卡、对话、书架、人设和通用设置。恢复时可按 ID「合并」，也可用备份「替换」对应的工作区数据。本机模型密钥需单独配置。'
      ].join('\n')
    },
    {
      title: '第六章 · 邀请角色卡玩狼人杀',
      text: [
        '1. 组一桌六人局',
        '打开「应用广场 → 狼人杀」。你坐在 1 号位。搜索名称或标签，点选 1 至 5 张不同的角色卡，或者点「随机邀请」。点已选名字可取消邀请。点击「开始游戏」，空位会由村庄居民补齐。',
        '',
        '2. 查看身份，完成夜间行动',
        '每局随机分配 2 名狼人、1 名预言家、1 名守卫和 2 名平民。请查看自己的身份和行动提示。',
        '• 狼人能看到队友，由你替狼队选择一名好人。若目标受到守护，天亮时就无人出局。',
        '• 预言家每晚查验一人的阵营。标有「仅你可见」的记录不会自动公开，是否在发言时说出结果由你决定。',
        '• 守卫每晚守护一人，可以守自己，不能连续两晚守同一人。',
        '• 平民直接点「进入白天」，结合发言和票型寻找狼人。',
        '',
        '3. 发言与投票',
        '天亮后先看对局记录。输入你的推理，或留空跳过。可在下拉框标记怀疑对象，影响其他人的判断。听完讨论再选择投票对象，也可以弃票。最高票者出局，最高票相同则无人出局。',
        '例如，若你查出 3 号是狼人，可以在发言中说明查验结果并指认 3 号。指认不等于投票，仍需在下一阶段确认投票。',
        '',
        '4. 选择 AI 模式',
        '启用全局模型或邀请已指定配置的角色后，组局时默认勾选「AI 角色发言」。首次默认使用经济模式，重新组局时可以换模式。取消勾选或没有可用配置时，全程离线，不消耗模型用量。',
        '• 经济模式：每轮讨论按 AI 配置分组，每组请求一次。模型会收到本组的角色名、部分设定、发言意向和近期公开记录。夜间行动和选票由本机决定。',
        '• 沉浸模式：按座位分别请求，每个角色只拿到自己的设定、身份与私有线索，以及公开座位、记录和此前的发言。夜间由相应角色独立行动。两名狼人均为电脑角色时，一名提议，另一名决定。你是存活狼人时，仍由你决定狼队目标。',
        '投票时，沉浸模式下的角色同时独立提交选票，全部提交后才公布。比如 5 名电脑角色都在场时，讨论和投票各需 5 次请求，夜间行动还会额外请求，用量和等待时间都会增加。',
        '两种模式都沿用旧版角色卡已指定的 AI 配置，其他角色和补位居民使用全局配置。对话中的模型选择不影响游戏。格式异常时先在本机校正，仍不符合要求时每次请求最多追加一次模型修复。没有可用配置或回复失败时由本机补齐。公开发言可被同桌其他角色使用的模型看到。每局模式会随进度保存。',
        '',
        '5. 观战、结算与续局',
        '出局后可继续观战。狼人全部出局则好人获胜，狼人人数达到在场人数的一半则狼人获胜。第十轮投票后仍未分胜负则平局。结算时会公开全部身份。',
        '每次行动后自动保存在本机。再次打开「狼人杀」即可续局。点「重新组局」可以调整邀请名单，点「返回对局」可取消。开始新局会替换上一局。对局不包含在工作区备份中，使用备份替换工作区会清除对局。'
      ].join('\n')
    }
  ]
});

function ensureBuiltinGuide(books) {
  const index = books.findIndex(book => book?.id === BUILTIN_GUIDE_ID);
  const existing = index >= 0 ? books[index] : null;
  const maxChapter = builtinGuideTemplate.chapters.length - 1;
  const lastReadChapter = Number.isInteger(existing?.lastReadChapter)
    ? Math.max(0, Math.min(existing.lastReadChapter, maxChapter))
    : 0;
  const guide = {
    ...structuredClone(builtinGuideTemplate),
    favorite: existing?.favorite !== undefined ? existing.favorite === true : true,
    lastReadChapter,
    updatedAt: existing?.updatedAt ?? 0
  };
  if (index >= 0) books[index] = guide;
  else books.unshift(guide);
}
// Store the actual summary only at a checkpoint. Branches inherit the closest earlier one.
export function latestMemory(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant' && messages[i].summary) return messages[i].summary;
  }
}

export const memoryFields = {
  shortSummary:'短期总结', longSummary:'长期总结', sceneSummary:'当前场景',
  relationshipSummary:'人物关系', pendingSummary:'待办与伏笔', openingSummary:'开场事实'
};

export function memorySnapshot(source) {
  return {
    ...Object.fromEntries(Object.keys(memoryFields).map(k => [k, source?.[k] ?? ''])),
    summaryCoveredMessages: source?.summaryCoveredMessages ?? 0
  };
}

export function saveMemoryCheckpoint(session, index = session.messages.length - 1) {
  const last = session.messages[index];
  if (last?.role !== 'assistant') return;
  last.summary = memorySnapshot(session);
  if (last.variants?.[last.activeVariant]) last.variants[last.activeVariant].summary = last.summary;
}

const contextFields = { ...memoryFields, prePrompt: '前置提示词' };

function readTags(input) {
  return [...new Set(field(input, '标签', 400, false).split(/[,，、\n]/).map(tag => tag.trim()).filter(Boolean))];
}

/**
 * 校验并裁剪文本字段。
 * @param {unknown} value 输入值
 * @param {string} label 字段中文名称（用于报错提示）
 * @param {number} limit 最大字符数
 * @param {boolean} [required=true] 是否必填
 * @returns {string}
 */
function field(value, label, limit, required = true) {
  if (typeof value !== 'string') throw new Error(`${label}格式有误`);
  const result = value.trim();
  if ((required && !result) || result.length > limit) throw new Error(`${label}${required ? '必填，' : ''}最多 ${limit} 字符`);
  return result;
}

/**
 * 根据接口格式与基础地址构造最终请求 URL，禁止包含凭据、查询串与片段。
 * @param {'chat'|'responses'|'anthropic'} format 接口格式
 * @param {string} address 供应商地址
 * @param {boolean} full 是否将其作为完整接口地址（不自动拼接后缀）
 * @returns {string}
 */
function endpoint(format, address, full) {
  if (!Object.hasOwn(formats, format)) throw new Error('请选择有效的接口格式');
  address = field(address, '供应商地址', 2048);
  const authority = address.match(/^https?:\/\/([^/?#]+)/i)?.[1];
  let url;
  try { url = new URL(address); } catch { throw new Error('请输入有效的 HTTP 或 HTTPS 地址'); }
  if (!authority || !url.hostname || authority.includes('@') || /[?#\\\s]/.test(address)) {
    throw new Error('地址须使用 HTTP 或 HTTPS，且不能含凭据、查询参数或片段');
  }
  if (full) return address;
  const path = url.pathname.replace(/\/+$/, '');
  return url.origin + (path.endsWith(formats[format]) ? path : path + formats[format]);
}

const chatOptionValues = {
  ...Object.fromEntries(Object.entries(narrativeFields).map(([key,[,choices]]) => [key, Object.keys(choices)])),
  reasoningEffort: ['auto', 'none', 'low', 'medium', 'high'],
  showStats: ['off', 'on']
};

// 按接口域名或模型 ID 识别，避免把用户自取的配置名称当成模型。
function isDeepSeek(profile) {
  return /^https?:\/\/api\.deepseek\.com(?::\d+)?(?:\/|$)/i.test(profile?.url ?? profile?.address ?? '') ||
    /(?:^|[/:._-])deepseek(?:$|[/:._-])/i.test(profile?.model ?? '');
}

// 缺省项在对话中继承所选模型的设置。
export function readChatOptions(input = {}) {
  const options = {};
  for (const [key, allowed] of Object.entries(chatOptionValues)) {
    const value = input?.[key];
    if (value == null || value === '') continue;
    if (!allowed.includes(value)) throw new Error('无效的对话生成设置');
    options[key] = value;
  }
  for (const [key,[label,min,max]] of Object.entries(numericFields)) {
    const value = input?.[key];
    if (value == null || value === '') continue;
    if (!['number','string'].includes(typeof value) || !String(value).trim()) throw new Error(label+'格式有误');
    options[key] = ['maxTokens','loreCooldown','loreBudget'].includes(key)
      ? intInRange(value,label,min,max,false) : floatInRange(value,label,min,max);
  }
  if (options.lengthMode === 'manual') {
    options.minReply = replyLimit(input.minReply,'最小回复字数');
    options.maxReply = replyLimit(input.maxReply,'最大回复字数');
    if (options.minReply != null && options.maxReply != null && options.minReply > options.maxReply) throw new Error('最小回复字数不能大于最大回复字数');
  }
  return options;
}

// 以启用或修改频次时的轮数为起点，保存其他对话选项不重置进度。
export function readStoryBackground(session, input) {
  if (!input) return null;
  const every = intInRange(input.every, '剧情背景间隔', 1, 999, false);
  const { profileId } = input;
  if (typeof profileId !== 'string' || !profileId) throw new Error('请选择绘图模型');
  const previous = session.storyBackground;
  if (previous?.profileId === profileId && previous.every === every) return previous;
  return { profileId, every, from: Math.floor(session.messages.length / 2) };
}

// 旧会话没有 profileId。显式 null 表示跟随全局，重启或恢复备份时不能重新绑定。
function normalizeProfiles({ profiles, roles, sessions, artProfiles }) {
  // 旧版把回复格式存进模型配置。现在由各业务入口选择，保留其余配置和历史统计。
  for (const profile of profiles) {
    if (profile.chatOptions) delete profile.chatOptions.replyFormat;
  }
  const valid = new Set(profiles.map(profile => profile.id));
  const legacy = new Map();
  for (const role of roles) {
    if (role.chatTheme) role.chatTheme = readChatTheme(role.chatTheme);
    if (valid.has(role.profileId)) legacy.set(role.id, role.profileId);
    else delete role.profileId;
  }
  for (const session of sessions) {
    if (session.chatOptions) session.chatOptions = readChatOptions(session.chatOptions);
    const bg = session.storyBackground;
    // 备份不含绘图配置，不能把剧情自动发往另一台设备的默认服务。
    if (bg && (!artProfiles.some(p => p.id === bg.profileId) || !Number.isInteger(bg.every) ||
        bg.every < 1 || bg.every > 999 || !Number.isInteger(bg.from) || bg.from < 0)) delete session.storyBackground;
    const id = Object.hasOwn(session, 'profileId') ? session.profileId : legacy.get(session.character?.id);
    session.profileId = valid.has(id) ? id : null;
    if (session.character) {
      delete session.character.profileId;
      if (session.character.chatTheme) session.character.chatTheme = readChatTheme(session.character.chatTheme);
    }
  }
}

/**
 * 基于平台无关的读写与加解密适配器创建工作区 Store。
 * @param {{ read: () => string|null, write: (content: string) => void }} storage 持久化读写适配器
 * @param {{ isEncryptionAvailable: () => boolean, encrypt: (plain: string) => string, decrypt: (cipher: string) => string }} encryption 密钥加解密适配器
 * @param {() => string} randomUUID UUID 生成函数
 */
function createStoreWithStorage(storage, encryption, randomUUID) {
  const saved = storage.read();
  let data = saved === null ? { profiles: [], activeId: null, sessions: [] } : JSON.parse(saved);
  data.roles ??= [];
  data.artProfiles ??= [];
  data.gallery ??= [];
  normalizeProfiles(data);
  // 保留已停用格式的本地记录和对话绑定，避免把历史消息自动转给其他模型。
  if (data.activeId && !data.profiles.some(p => p.id === data.activeId && supportedProfile(p))) data.activeId = null;
  data.deletedRoleSources ??= [];
  data.books ??= [];
  data.roulette = { ...readRouletteLibrary(data.roulette), simulations: data.roulette?.simulations ?? [] };
  data.personas ??= [];
  data.towns = (data.towns ?? []).map(w=>readTown(w,data.roles));
  data.plugins = {
    android: Array.isArray(data.plugins?.android) ? data.plugins.android : [],
    pc: Array.isArray(data.plugins?.pc) ? data.plugins.pc : []
  };
  data.removedBundledPlugins = {
    android: Array.isArray(data.removedBundledPlugins?.android) ? data.removedBundledPlugins.android : [],
    pc: Array.isArray(data.removedBundledPlugins?.pc) ? data.removedBundledPlugins.pc : []
  };
  data.activePersonaId ??= null;
  const hadContextWindow = data.general?.contextWindow !== undefined;
  data.general = { ...defaultGeneral, ...data.general, reader: { ...defaultReader, ...data.general?.reader } };
  if (!hadContextWindow) {
    if (data.general.summaryRounds === 0) data.general.autoCompact = false;
    if (data.general.historyChars === 32000) data.general.historyChars = null;
  }
  delete data.general.summaryRounds;
  normalizeCss(data.general);
  normalizePrompts(data.general, data.sessions);
  ensureBuiltinGuide(data.books);

  // 草稿和最近打开时间走独立日志。先提交工作区新版本，再清理旧日志，
  // 即使两次原子写入之间退出，也不会恢复已发送或已删除的草稿。
  const drafts = new Map();
  let journal;
  try { journal = JSON.parse(storage.readDrafts?.() || 'null'); }
  catch { /* 日志损坏时仍可打开上次完整提交的工作区 */ }
  if (journal?.epoch === data.draftEpoch && journal?.entries) {
    for (const session of data.sessions) {
      const saved = journal.entries[session.id];
      if (!saved) continue;
      const patch = {};
      if (typeof saved.draft === 'string' && saved.draft.length <= 16000) patch.draft = saved.draft;
      if (Number.isSafeInteger(saved.updatedAt)) patch.updatedAt = saved.updatedAt;
      Object.assign(session, patch);
      drafts.set(session.id, patch);
    }
  }

  function saveActivity(id, patch) {
    const session = getSession(id);
    if (!storage.writeDrafts) return editSession(id, s => { Object.assign(s, patch); });
    const entry = { ...drafts.get(id), ...patch };
    const entries = { ...Object.fromEntries(drafts), [id]: entry };
    storage.writeDrafts(JSON.stringify({ epoch: data.draftEpoch, entries }));
    drafts.set(id, entry);
    Object.assign(session, patch);
  }

  function openSession(id) {
    const updatedAt = Date.now();
    saveActivity(id, { updatedAt });
    return updatedAt;
  }

  function saveDraft(id, text) {
    if (getSession(id).draft !== text) saveActivity(id, { draft: text });
  }

  // 用量跟随下一次业务提交落盘。无后续写入的调用（如连接测试）合并单独保存。
  let usageTimer;
  function recordProfileUsage(id, sample) {
    const profile = data.profiles.find(p => p.id === id);
    if (!profile) return;
    profile.usage = addUsage(profile.usage, sample);
    usageTimer ??= setTimeout(() => {
      try { flushUsage(); } catch { usageTimer = undefined; } // 下一次工作区写入仍会携带计数
    }, 250);
    return profile.usage;
  }
  function flushUsage() {
    if (usageTimer != null) commit({ ...data });
  }
  function commit(next) {
    if (drafts.size) next.draftEpoch = randomUUID();
    storage.write(JSON.stringify(next));
    clearTimeout(usageTimer);
    usageTimer = undefined;
    data = next;
    if (drafts.size) {
      drafts.clear();
      try { storage.writeDrafts('{}'); } catch { /* 过期日志已失效 */ }
    }
  }

  function update(change) {
    const next = structuredClone(data);
    const result = change(next);
    commit(next);
    return result;
  }

  function getProfile(id) {
    const profile = data.profiles.find(item => item.id === id);
    if (!profile) throw new Error('配置不存在');
    if (!supportedProfile(profile)) throw new Error('原模型接口已停用，请在对话工具栏中重新选择 AI 配置');
    return profile;
  }

  function snapshot() {
    const { ttsSecret, ...generalPublic } = data.general;
    const { roulette, werewolf, undercover, townGames, townPlots, plugins, removedBundledPlugins, ...workspace } = data;
    return {
      ...workspace,
      artProfiles: data.artProfiles.map(({ secret, ...profile }) => profile),
      general: { ...generalPublic, cssPresets:cssChoices(data.general), hasTtsKey: Boolean(ttsSecret) },
      books: data.books.map(({ chapters, ...book }) => ({ ...book, chapterCount: chapters.length })),
      profiles: data.profiles.filter(supportedProfile).map(({ secret, ...profile }) => ({ ...profile, hasApiKey: Boolean(secret) }))
    };
  }

  function setArtProfile(input) {
    const previous = input.id && data.artProfiles.find(p => p.id === input.id);
    if (input.id && !previous) throw new Error('绘图配置不存在');
    const address = endpoint('chat', input.address, true).replace(/\/+$/, '').replace(/\/images\/(generations|edits)$/, '');
    const key = field(input.key ?? '', '绘图 API Key', 4096, false);
    if (/[\u0000-\u001f\u007f]/.test(key)) throw new Error('密钥格式错误');
    if (!key && (!previous?.secret || previous.address !== address)) throw new Error('请为该地址填写绘图 API Key');
    if (key && !encryption.isEncryptionAvailable()) throw new Error('系统密钥存储不可用');
    const profile = {
      id: previous?.id || randomUUID(), name: field(input.name, '配置名称', 60), address,
      model: field(input.model, '绘图模型', 160),
      secret: key ? encryption.encrypt(key) : previous.secret,
      size: ['1024x1024','1024x1536','1536x1024'].includes(input.size) ? input.size : 'auto',
      quality: ['low','medium','high'].includes(input.quality) ? input.quality : 'auto',
      style: field(input.style ?? '', '默认画风', 300, false),
      timeout: intInRange(input.timeout ?? 180, '超时秒数', 30, 600, false)
    };
    update(next => {
      if (previous) next.artProfiles[next.artProfiles.findIndex(p => p.id === profile.id)] = profile;
      else next.artProfiles.push(profile);
      next.activeArtId ??= profile.id;
    });
    return profile.id;
  }

  function artProfile(id = data.activeArtId) {
    const profile = data.artProfiles.find(p => p.id === id);
    if (!profile) throw new Error('请先在设置 → 模型配置中添加绘图模型');
    const { secret, ...config } = profile;
    try { return { ...config, key: encryption.decrypt(secret) }; }
    catch { throw new Error('无法读取绘图密钥，请重新填写'); }
  }

  function saveProfile(input) {
    const previous = input.id ? getProfile(input.id) : null;
    const { format } = input;
    const full = input.full === true;
    const name = field(input.name, '配置名称', 80);
    const model = field(input.model, '模型名称', 200);
    const address = field(input.address, '供应商地址', 2048);
    const url = endpoint(format, address, full);
    const chatOptions = readChatOptions(input.chatOptions ?? previous?.chatOptions);
    const key = field(input.key ?? '', 'API Key', 4096, false);
    if (/[\u0000-\u001f\u007f]/.test(key)) throw new Error('API Key 不能包含控制字符');
    if (!key && (!previous?.secret || previous.format !== format || previous.address !== address || previous.url !== url)) {
      throw new Error('请填写 API Key。修改接口格式或地址时需要重新填写。');
    }
    if (key && !encryption.isEncryptionAvailable()) {
      throw new Error('系统密钥存储不可用，无法保存 API Key');
    }
    const secret = key ? encryption.encrypt(key) : previous.secret;
    const profile = { id: previous?.id ?? randomUUID(), name, model, format, address, full, url, secret, chatOptions };
    if (previous?.usage) profile.usage = previous.usage;
    update(next => {
      if (previous) next.profiles[next.profiles.findIndex(item => item.id === profile.id)] = profile;
      else next.profiles.push(profile);
    });
  }

  function requestProfile(id = data.activeId) {
    if (!id) throw new Error('当前处于离线模式，请先启用模型配置');
    const { format, model, url, secret } = getProfile(id);
    let key;
    try { key = encryption.decrypt(secret); }
    catch { throw new Error('无法读取 API Key，请编辑配置并重新填写'); }
    const preferJsonObject = format === 'chat' && isDeepSeek({ model, url });
    return { format, model, url, key, profileId:id, preferJsonObject };
  }

  function roleProfileId(roleId) {
    const role = roleId && data.roles.find(item => item.id === roleId);
    return role?.profileId || data.activeId;
  }

  function sessionProfileId(id) {
    return getSession(id).profileId ?? data.activeId;
  }

  // 通用设置仍以 prompt 为生效文本，预设正文唯一，旧版工作区也能按正文恢复选中项。
  function normalizePrompts(general, sessions = []) {
    const prompts = [];
    const ids = new Map();
    const texts = new Map();
    const names = new Set();
    function uniqueName(base) {
      let name = base;
      for (let n = 2; names.has(name); n++) {
        const suffix = ` (${n})`;
        name = base.slice(0, 80 - suffix.length) + suffix;
      }
      names.add(name);
      return name;
    }
    const existingList = Array.isArray(general.promptPresets) ? general.promptPresets : [];
    // 内置 Skill 始终保留在最前；用户对内置 Skill 的正文修改按编号恢复。
    const savedBuiltins = new Map(existingList.filter(item => item && isBuiltinSkillId(item.id)).map(item => [item.id, item]));
    let defaultSkill;
    const retiredTexts = new Map();
    for (const skill of BUILTIN_SKILLS) {
      const saved = savedBuiltins.get(skill.id);
      // 内置 Skill 的 SKILL.md 更新后提升版本号，旧正文自动换成新版；同版本保留用户编辑。
      const keepSaved = saved?.builtinVersion === skill.version && saved?.text;
      if (!keepSaved && saved?.text) retiredTexts.set(saved.text, skill.text);
      const text = keepSaved ? field(saved.text, '系统 Skill', 24000) : skill.text;
      const builtin = {
        id: skill.id,
        name: uniqueName(skill.name),
        description: skill.description,
        builtin: true,
        builtinVersion: skill.version,
        text
      };
      if (!defaultSkill) defaultSkill = builtin;
      prompts.push(builtin);
      ids.set(builtin.id, builtin.id);
      texts.set(builtin.text, builtin.id);
    }

    for (const item of existingList) {
      if (item && isBuiltinSkillId(item.id)) continue;
      const text = field(item?.text, '通用提示词', 24000);
      const id = field(item.id, '提示词编号', 80);
      if (ids.has(id)) throw new Error('提示词编号重复');
      // 合并备份时，相同正文可能来自不同的预设编号。
      ids.set(id, texts.get(text) ?? id);
      if (texts.has(text)) continue;
      const description = field(item?.description ?? '', 'Skill 简介', 200, false);
      prompts.push({ id, name: uniqueName(field(item.name, '提示词名称', 80)), description, text });
      texts.set(text, id);
    }
    general.prompt = field(general.prompt ?? '', '通用提示词', 24000, false);
    if (retiredTexts.has(general.prompt)) general.prompt = retiredTexts.get(general.prompt);
    if (!general.defaultSkillInitialized) {
      if (!general.prompt) general.prompt = defaultSkill.text;
      general.defaultSkillInitialized = true;
    }
    if (general.prompt && !texts.has(general.prompt)) {
      const name = uniqueName(general.prompt.split(/[\r\n]/, 1)[0].slice(0, 32).trim());
      prompts.push({ id: randomUUID(), name, description: '', text: general.prompt });
    }
    general.promptPresets = prompts;
    for (const session of sessions) {
      const id = session.promptPresetId;
      session.promptPresetId = id === '' ? '' : ids.get(id) ?? null;
    }
  }

  // null 跟随全局，空字符串仅在当前对话停用，其他值引用已保存的预设。
  function setSessionPrompt(id, presetId) {
    if (presetId !== null && presetId !== '' && !data.general.promptPresets.some(p => p.id === presetId)) {
      throw new Error('Skill 不存在，请重新选择');
    }
    editSession(id, session => { session.promptPresetId = presetId; });
  }

  function savePromptPreset(input) {
    const name = field(input.name, 'Skill 名称', 80);
    const description = field(input.description ?? '', 'Skill 简介', 200, false);
    const text = field(input.text, 'Skill 内容', 24000);
    const id = input.id || randomUUID();
    update(({ general }) => {
      const presets = general.promptPresets;
      const previous = presets.find(p => p.id === id);
      if (input.id && !previous) throw new Error('Skill 不存在');
      if (presets.some(p => p.id !== id && p.name === name)) throw new Error('Skill 名称已存在，请换个名称');
      if (presets.some(p => p.id !== id && p.text === text)) throw new Error('相同的 Skill 已保存，请直接使用');
      if (input.activate === true || previous?.text === general.prompt) general.prompt = text;
      if (previous) Object.assign(previous, previous.builtin ? { text } : { name, description, text });
      else presets.push({ id, name, description, text });
    });
    return id;
  }

  function importSkill(input) {
    const parsed = parseSkillFile(input);
    const activate = input?.activate !== false;
    let outcome;
    update(({ general }) => {
      const presets = general.promptPresets;
      const existing = presets.find(p => p.text === parsed.text);
      if (existing) {
        if (activate) general.prompt = existing.text;
        outcome = { id: existing.id, name: existing.name, existed: true };
        return;
      }
      const names = new Set(presets.map(p => p.name));
      let name = parsed.name;
      for (let n = 2; names.has(name); n++) {
        const suffix = ` (${n})`;
        name = parsed.name.slice(0, 80 - suffix.length) + suffix;
      }
      const id = randomUUID();
      presets.push({ id, name, description: parsed.description, text: parsed.text });
      if (activate) general.prompt = parsed.text;
      outcome = { id, name, existed: false };
    });
    return outcome;
  }

  function activatePromptPreset(id) {
    update(({ general }) => {
      const preset = general.promptPresets.find(p => p.id === id);
      if (id !== null && !preset) throw new Error('Skill 不存在');
      general.prompt = preset?.text ?? '';
      general.defaultSkillInitialized = true;
    });
  }

  function deletePromptPreset(id) {
    update(({ general, sessions }) => {
      const index = general.promptPresets.findIndex(p => p.id === id);
      if (index < 0) throw new Error('Skill 不存在');
      if (general.promptPresets[index].builtin) throw new Error('内置 Skill 不可删除');
      const [deleted] = general.promptPresets.splice(index, 1);
      if (general.prompt === deleted.text) general.prompt = '';
      for (const session of sessions) {
        if (session.promptPresetId === id) session.promptPresetId = null;
      }
    });
  }

  function saveGeneral(changes) {
    const input = { ...data.general, ...changes };
    const ttsMode = input.ttsMode === 'api' ? 'api' : 'system';
    const ttsUrl = field(input.ttsUrl ?? '', 'TTS 接口地址', 2048, false);
    if (ttsUrl && !/^https?:\/\/[^/?#]+/i.test(ttsUrl)) throw new Error('TTS 接口地址须为有效的 HTTP 或 HTTPS 地址');
    const ttsModel = field(input.ttsModel ?? 'tts-1', 'TTS 模型', 120, false) || 'tts-1';
    const ttsVoice = field(input.ttsVoice ?? 'alloy', '默认音色', 100, false) || 'alloy';
    const ttsKey = field(changes.ttsKey ?? '', 'TTS API Key', 4096, false);
    let ttsSecret = data.general.ttsSecret || '';
    if (changes.clearTtsKey) {
      ttsSecret = '';
    } else if (ttsKey) {
      if (!encryption.isEncryptionAvailable()) throw new Error('系统密钥存储不可用，无法保存 TTS API Key');
      ttsSecret = encryption.encrypt(ttsKey);
    }

    const settings = {
      prompt: input.prompt ?? data.general.prompt,
      promptPresets: data.general.promptPresets,
      cssPresets: data.general.cssPresets, activeCssId: data.general.activeCssId,
      defaultSkillInitialized: true,
      minReply: replyLimit(input.minReply, '最小回复字数'),
      maxReply: replyLimit(input.maxReply, '最大回复字数'),
      replyLimitMode: (input.replyLimitMode ?? data.general.replyLimitMode) === 'soft' ? 'soft' : 'strict',
      assistantBubble: input.assistantBubble ?? data.general.assistantBubble,
      userBubble: input.userBubble ?? data.general.userBubble,
      semanticRendering: input.semanticRendering !== false && input.semanticRendering !== 'false',
      fontSize: input.fontSize ?? data.general.fontSize,
      fontFamily: input.fontFamily ?? data.general.fontFamily,
      appTheme: appThemes.includes(input.appTheme) ? input.appTheme : (data.general.appTheme ?? 'emerald'),
      recentRounds: intInRange(input.recentRounds ?? data.general.recentRounds, '保留最近原文轮数', 0, 20, false),
      contextWindow: intInRange(input.contextWindow ?? data.general.contextWindow ?? defaultGeneral.contextWindow, '上下文窗口上限', 4000, 2000000, false),
      autoCompact: input.autoCompact !== undefined
        ? input.autoCompact === true || input.autoCompact === 'true' || input.autoCompact === 'on'
        : input.summaryRounds !== undefined
          ? Number(input.summaryRounds) > 0
          : data.general.autoCompact !== false,
      historyChars: input.historyChars === '' || input.historyChars === null
        ? null
        : input.historyChars !== undefined
          ? intInRange(input.historyChars, '历史原文字数预算', 2000, 2000000, true)
          : (data.general.historyChars ?? null),
      temperature: floatInRange(input.temperature, 'Temperature', 0, 2),
      topP: floatInRange(input.topP, 'Top-P', 0, 1),
      maxTokens: intInRange(input.maxTokens, '最大输出 Token', 64, 32768, true),
      ttsMode, ttsUrl, ttsModel, ttsVoice, ttsSecret,
      reader: data.general.reader,
      welcomeDismissed: data.general.welcomeDismissed === true,
      welcomeLastShownAt: Number(data.general.welcomeLastShownAt || 0)
    };
    if (!fontSizes.includes(settings.fontSize) || !fontFamilies.includes(settings.fontFamily)) {
      throw new Error('请选择有效的字号和字体');
    }
    if (![settings.assistantBubble, settings.userBubble].every(style => bubbleStyles.includes(style))) {
      throw new Error('请选择有效的聊天气泡样式');
    }
    if (settings.minReply !== null && settings.maxReply !== null && settings.minReply > settings.maxReply) {
      throw new Error('最小回复字数不能大于最大回复字数');
    }
    normalizePrompts(settings);
    update(next => { next.general = settings; });
  }

  function saveAppTheme(theme) {
    if (!appThemes.includes(theme)) throw new Error('请选择有效的应用主题');
    update(next => { next.general.appTheme = theme; });
  }

  function saveCssPreset(input) {
    const name = field(input.name,'样式名称',40);
    const css = field(input.css,'对话 CSS',8000);
    const id = input.id || randomUUID();
    update(({general})=>{
      const existing = general.cssPresets.find(p=>p.id===id);
      if (input.id && !existing) throw new Error('请选择可编辑的自定义样式');
      if (cssChoices(general).some(p=>p.id!==id && p.name===name)) throw new Error('已有同名样式，请换个名称');
      if (existing) Object.assign(existing,{name,css});
      else general.cssPresets.push({id,name,css});
      if (input.activate===true) general.activeCssId=id;
    });
    return id;
  }
  function activateCssPreset(id) {
    update(({general})=>{
      if (id!=='' && !cssChoices(general).some(p=>p.id===id)) throw new Error('样式不存在');
      general.activeCssId=id;
    });
  }
  function deleteCssPreset(id) {
    update(({general})=>{
      const index=general.cssPresets.findIndex(p=>p.id===id);
      if (index<0) throw new Error('只能删除已保存的自定义样式');
      general.cssPresets.splice(index,1);
      if (general.activeCssId===id) general.activeCssId='';
    });
  }

  function saveWelcomeState(input = {}) {
    update(next => {
      if (typeof input.dismissed === 'boolean') next.general.welcomeDismissed = input.dismissed;
      if (typeof input.lastShownAt === 'number' && Number.isFinite(input.lastShownAt)) {
        next.general.welcomeLastShownAt = input.lastShownAt;
      }
    });
  }

  function saveReaderSettings(input) {
    const fontSize = intInRange(input.fontSize ?? data.general.reader.fontSize, '字号', 13, 28, false);
    const lineHeight = floatInRange(input.lineHeight ?? data.general.reader.lineHeight, '行距', 1.3, 2.6) ?? 1.85;
    const theme = readerThemes.includes(input.theme) ? input.theme : data.general.reader.theme;
    const font = readerFonts.includes(input.font) ? input.font : data.general.reader.font;
    update(next => { next.general.reader = { fontSize, lineHeight, theme, font }; });
  }

  function requestTtsConfig() {
    const g = data.general;
    let key = '';
    if (g.ttsSecret) {
      try { key = encryption.decrypt(g.ttsSecret); } catch { throw new Error('无法读取 TTS API Key，请重新填写'); }
    } else if (data.activeId) {
      try { key = requestProfile(data.activeId).key; } catch {}
    }
    let url = g.ttsUrl;
    if (!url && data.activeId) {
      const active = getProfile(data.activeId);
      if (active.format === 'chat' || active.format === 'responses') {
        try {
          const parsed = new URL(active.address);
          const base = parsed.pathname.replace(/\/+$/, '');
          url = parsed.origin + (base.endsWith('/audio/speech') ? base : base + '/audio/speech');
        } catch {}
      }
    }
    if (!url) throw new Error('请先在「设置 → 模型配置 → 语音模型（TTS）」中填写 TTS 接口地址');
    return { url, key, model: g.ttsModel || 'tts-1', voice: g.ttsVoice || 'alloy' };
  }

  function savePersona(input) {
    const previous = input.id ? data.personas.find(item => item.id === input.id) : null;
    if (input.id && !previous) throw new Error('用户人设不存在');
    const persona = {
      id: previous?.id ?? randomUUID(),
      name: field(input.name, '人设名称', 60),
      pixel: pixelSetting(input.pixel ?? previous?.pixel),
      description: field(input.description, '人设设定', 6000)
    };
    update(next => {
      if (previous) next.personas[next.personas.findIndex(item => item.id === persona.id)] = persona;
      else next.personas.push(persona);
      if (!next.activePersonaId) next.activePersonaId = persona.id;
    });
    return persona.id;
  }

  function deletePersona(id) {
    update(next => {
      next.personas = next.personas.filter(item => item.id !== id);
      if (next.activePersonaId === id) next.activePersonaId = next.personas[0]?.id ?? null;
    });
  }

  function activatePersona(id) {
    if (id !== null && !data.personas.some(item => item.id === id)) throw new Error('用户人设不存在');
    update(next => { next.activePersonaId = id; });
  }

  function saveContext(id, key, input) {
    if (!Object.hasOwn(contextFields, key)) throw new Error('未知的对话设置');
    const value = field(input, contextFields[key], 24000, false);
    editSession(id, session => {
      session[key] = value;
      if (key !== 'prePrompt') saveMemoryCheckpoint(session);
    });
  }

  function getRole(id) {
    const role = data.roles.find(item => item.id === id);
    if (!role) throw new Error('角色卡不存在');
    return role;
  }

  function saveRole(input) {
    const previous = input.id ? getRole(input.id) : null;
    const alternateGreetings = input.alternateGreetings === undefined
      ? previous?.alternateGreetings ?? []
      : readGreetings(input.alternateGreetings);
    const lorebook = input.lorebook === undefined
      ? previous?.lorebook ?? []
      : readLorebook(input.lorebook, randomUUID);
    const chatTheme = input.chatTheme === undefined
      ? previous?.chatTheme ?? null
      : readChatTheme(input.chatTheme);
    const defaultMusic = input.defaultMusic === undefined
      ? (previous?.defaultMusic ?? 'mist')
      : (defaultMusicChoices.includes(input.defaultMusic) ? input.defaultMusic : 'mist');
    const role = {
      id: previous?.id ?? randomUUID(),
      name: field(input.name, '角色名称', 60),
      pixel: pixelSetting(input.pixel ?? previous?.pixel),
      // 仅旧版游戏仍需读取原有绑定。
      ...(previous?.profileId ? { profileId: previous.profileId } : {}),
      description: field(input.description ?? '', '角色简介', 500, false),
      prompt: field(input.prompt, '角色设定', 24000),
      greeting: field(input.greeting ?? '', '开场白', 4000, false),
      alternateGreetings,
      lorebook,
      voice: input.voice === undefined ? previous?.voice ?? '' : field(input.voice ?? '', '朗读音色', 100, false),
      appearance: field(input.appearance ?? previous?.appearance ?? '', '绘画外貌', 1500, false),
      chatTheme,
      defaultMusic,
      music: input.music === undefined ? previous?.music ?? null : input.music,
      tags: input.tags === undefined ? previous?.tags ?? [] : readTags(input.tags),
      favorite: previous?.favorite === true,
      pinned: previous?.pinned === true,
      cover: input.cover === undefined ? previous?.cover ?? null : input.cover,
      background: input.background === undefined ? previous?.background ?? null : input.background,
      attachment: input.attachment === undefined ? previous?.attachment ?? null : input.attachment
    };
    if (previous?.source || input.source) role.source = previous?.source ?? input.source;
    update(next => {
      if (previous) next.roles[next.roles.findIndex(item => item.id === role.id)] = role;
      else next.roles.unshift(role);
    });
    return role.id;
  }

  function deleteRole(id) {
    const role = data.roles.find(item => item.id === id);
    if (!role) return;
    update(next => {
      next.roles = next.roles.filter(item => item.id !== id);
      next.towns = next.towns.map(w=>readTown(w,next.roles));
      if (next.townGames) next.townGames = next.townGames.filter(t=>!t.game.players.some(p=>p.cardId===id));
      if (role.source?.id && !next.deletedRoleSources.includes(role.source.id)) {
        next.deletedRoleSources.push(role.source.id);
      }
    });
  }

  function setListingFlag(type, id, key) {
    if (!['roles', 'sessions', 'books'].includes(type) || !['favorite', 'pinned'].includes(key)) {
      throw new Error('无效的列表操作');
    }
    if (type === 'books' && key !== 'favorite') throw new Error('无效的列表操作');
    const item = type === 'roles' ? getRole(id) : type === 'sessions' ? getSession(id) : getBook(id);
    update(next => { next[type].find(entry => entry.id === id)[key] = !item[key]; });
  }

  function saveSessionDetails(id, input) {
    const title = field(input.title, '对话名称', 80, false);
    const tags = readTags(input.tags);
    editSession(id, session => { Object.assign(session, { title, tags }); });
  }

  function newSession(roleId, options = {}) {
    const now = Date.now();
    const session = { id: randomUUID(), profileId: null, promptPresetId: null, messages: [], draft: '', updatedAt: now };
    if (roleId !== undefined && roleId !== null) {
      const role = getRole(roleId);
      const character = structuredClone(role);
      delete character.profileId;
      delete character.pixel;
      const gIndex = Number(options?.greetingIndex ?? 0);
      if (Number.isInteger(gIndex) && gIndex > 0 && character.alternateGreetings?.[gIndex - 1]) {
        character.greeting = character.alternateGreetings[gIndex - 1];
      }
      session.character = character;
    }
    const personaId = options?.personaId !== undefined ? options.personaId : data.activePersonaId;
    if (personaId) {
      const persona = data.personas.find(item => item.id === personaId);
      if (persona) {
        session.persona = structuredClone(persona);
        delete session.persona.pixel;
      }
    }
    update(next => next.sessions.unshift(session));
    return session.id;
  }

  function referencedAudioKeys() {
    const keys = new Set();
    for (const role of data.roles) if (role.music?.key) keys.add(role.music.key);
    for (const session of data.sessions) if (session.character?.music?.key) keys.add(session.character.music.key);
    return keys;
  }

  function referencedImageKeys() {
    const keys = new Set();
    const add = asset => { if (asset?.key) keys.add(asset.key); };
    for (const role of data.roles) { add(role.cover); add(role.background); }
    for (const session of data.sessions) { add(session.character?.cover); add(session.character?.background); }
    for (const book of data.books) { add(book.cover); add(book.originalCover); }
    for (const item of data.gallery) add(item.image);
    return keys;
  }

  function exportBackupData() {
    const { ttsSecret, ...generalPublic } = data.general;
    return {
      format: 'mnjs-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      general: generalPublic,
      personas: structuredClone(data.personas),
      towns: structuredClone(data.towns),
      activePersonaId: data.activePersonaId,
      roles: structuredClone(data.roles),
      gallery: structuredClone(data.gallery),
      sessions: structuredClone(data.sessions),
      books: structuredClone(data.books),
      roulette: structuredClone(data.roulette)
    };
  }

  function importBackupData(backup, mode = 'merge') {
    if (!backup || backup.format !== 'mnjs-backup') throw new Error('无效的 MNJS 备份文件');
    const mergeById = (existing, incoming) => {
      if (mode === 'replace') return structuredClone(incoming);
      const map = new Map(existing.map(item => [item.id, item]));
      for (const item of incoming) if (item?.id) map.set(item.id, structuredClone(item));
      return [...map.values()];
    };
    update(next => {
      if (mode === 'replace') {
        delete next.werewolf;
        delete next.undercover;
        delete next.townGames;
        delete next.townPlots;
      }
      if (Array.isArray(backup.roles)) next.roles = mergeById(next.roles, backup.roles);
      if (mode === 'replace') next.towns = [];
      if (Array.isArray(backup.towns)) {
        const worlds = backup.towns.map(w=>readTown(w,next.roles));
        // 恢复存档后由玩家重新开启联网，避免自动将剧情发送到另一台设备的模型。
        for (const w of worlds) w.mode = 'local';
        next.towns = mergeById(next.towns,worlds);
        if (next.townGames) next.townGames = next.townGames.filter(t=>!worlds.some(w=>w.id===t.worldId));
        if (next.townPlots) next.townPlots = next.townPlots.filter(t=>!worlds.some(w=>w.id===t.worldId));
      }
      if (Array.isArray(backup.gallery) || mode === 'replace') {
        const images = Array.isArray(backup.gallery) ? backup.gallery : [];
        next.gallery = mergeById(next.gallery, images.filter(g => typeof g?.id === 'string' &&
          /^[a-f0-9]{64}\.(png|jpg)$/.test(g.image?.key) && typeof g.prompt === 'string'));
      }
      if (Array.isArray(backup.sessions)) next.sessions = mergeById(next.sessions, backup.sessions);
      normalizeProfiles(next);
      if (Array.isArray(backup.books)) next.books = mergeById(next.books, backup.books);
      if (backup.roulette !== undefined) {
        const roulette = readRouletteBackup(backup.roulette);
        next.roulette = {
          templates: mergeById(next.roulette.templates, roulette.templates),
          activeTemplateId: mode === 'merge' && !roulette.templates.length
            ? next.roulette.activeTemplateId : roulette.activeTemplateId,
          simulations: mergeById(next.roulette.simulations, roulette.simulations)
        };
      }
      ensureBuiltinGuide(next.books);
      if (Array.isArray(backup.personas)) next.personas = mergeById(next.personas, backup.personas);
      if (mode === 'replace' && backup.activePersonaId !== undefined) next.activePersonaId = backup.activePersonaId;
      if (backup.general && typeof backup.general === 'object') {
        const { ttsSecret: _ignored, ...incomingGeneral } = backup.general;
        const incomingPrompts = Array.isArray(incomingGeneral.promptPresets) ? incomingGeneral.promptPresets : [];
        next.general = {
          ...next.general,
          ...incomingGeneral,
          promptPresets: mergeById(next.general.promptPresets, incomingPrompts),
          cssPresets: mergeById(next.general.cssPresets, readCssPresets(incomingGeneral.cssPresets)),
          activeCssId: incomingGeneral.activeCssId ?? (mode==='replace' ? '' : next.general.activeCssId),
          ttsSecret: next.general.ttsSecret,
          reader: { ...defaultReader, ...next.general.reader, ...incomingGeneral.reader }
        };
      }
      normalizeCss(next.general);
      normalizePrompts(next.general, next.sessions);
    });
  }

  function getSession(id) {
    const session = data.sessions.find(item => item.id === id);
    if (!session) throw new Error('会话不存在');
    return session;
  }

  function historyThrough(source, end) {
    const messages = source.messages.slice(0, end);
    const context = messages.length && messages.length === source.messages.length
      ? source : latestMemory(messages);
    const scene = source.storyBackground;
    return {
      messages, ...memorySnapshot(context),
      illustrations: source.illustrations?.filter(link => link.index < end),
      ...(scene && { storyBackground: { ...scene, from: Math.min(scene.from, Math.floor(end / 2)) } })
    };
  }

  function rewindSession(id, end) {
    editSession(id, session => {
      Object.assign(session, historyThrough(session, end));
      session.updatedAt = Date.now();
    });
  }

  function branchSession(id, index, change) {
    const source = getSession(id);
    const selected = source.messages[index];
    if (!Number.isInteger(index) || (!selected && !(index === -1 && source.character?.greeting))) {
      throw new Error('消息不存在');
    }
    const end = Math.max(0, index + (selected?.role === 'assistant' ? 1 : 0));
    const session = {
      id: randomUUID(), draft: selected?.role === 'user' ? selected.text : '', updatedAt: Date.now(),
      character: source.character, persona: source.persona, prePrompt: source.prePrompt, profileId: source.profileId,
      promptPresetId: source.promptPresetId, chatOptions: source.chatOptions,
      ...historyThrough(source, end)
    };
    const branch = structuredClone(session);
    change?.(branch);
    update(next => next.sessions.unshift(branch));
    return session.id;
  }

  function editSession(id, change) {
    const index = data.sessions.findIndex(item => item.id === id);
    if (index < 0) throw new Error('会话不存在');
    const sessions = data.sessions.slice();
    sessions[index] = structuredClone(sessions[index]);
    change(sessions[index]);
    commit({ ...data, sessions });
  }

  function getBook(id) {
    const book = data.books.find(item => item.id === id);
    if (!book) throw new Error('小说不存在');
    return book;
  }

  function addBook(book) {
    const id = randomUUID();
    update(next => { next.books.unshift({ ...book, id }); });
    return id;
  }

  function editBook(id, metadata) {
    getBook(id);
    update(next => { Object.assign(next.books.find(book => book.id === id), metadata); });
  }

  function deleteBook(id) {
    const book = getBook(id);
    if (book.builtin) throw new Error('内置教程手册不可删除');
    update(next => { next.books = next.books.filter(book => book.id !== id); });
  }

  return {
    snapshot, update, saveDraft, openSession, getProfile, saveProfile, requestProfile, recordProfileUsage, flushUsage,
    saveGeneral, saveAppTheme, saveWelcomeState, saveReaderSettings, requestTtsConfig,
    saveCssPreset, activateCssPreset, deleteCssPreset,
    artProfile, setArtProfile, getArt: id => data.gallery.find(item => item.id === id),
    getRoulette: () => data.roulette, getWerewolf: () => data.werewolf,
    getTownGame: (worldId,type) => data.townGames?.find(t=>t.worldId===worldId && t.type===type)?.game,
    getTownPlot: worldId => data.townPlots?.find(t=>t.worldId===worldId),
    getPlugins: platform => data.plugins[platform],
    getRemovedBundledPlugins: platform => data.removedBundledPlugins[platform],
    getUndercover: () => data.undercover, roleProfileId, sessionProfileId, newId: randomUUID,
    savePersona, deletePersona, activatePersona, savePromptPreset, importSkill, activatePromptPreset, deletePromptPreset, setSessionPrompt,
    saveContext, getRole, saveRole, deleteRole, newSession, getSession, branchSession, rewindSession, editSession,
    getBook, addBook, editBook, deleteBook, setListingFlag, saveSessionDetails,
    referencedImageKeys, referencedAudioKeys, exportBackupData, importBackupData
  };
}

function readHexColor(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : '';
}

function readChatTheme(input) {
  if (!input || typeof input !== 'object') return null;
  const theme = {
    assistantBubble: bubbleStyles.includes(input.assistantBubble) ? input.assistantBubble : '',
    userBubble: bubbleStyles.includes(input.userBubble) ? input.userBubble : '',
    assistantColor: readHexColor(input.assistantColor),
    userColor: readHexColor(input.userColor),
    assistantTextColor: readHexColor(input.assistantTextColor),
    userTextColor: readHexColor(input.userTextColor)
  };
  const css = typeof input.customCss === 'string' ? input.customCss.trim() : '';
  if (css && css.length <= 8000) {
    theme.customCss = css;
    theme.cssEnabled = input.cssEnabled !== false;
  }
  return Object.values(theme).some(Boolean) ? theme : null;
}

function readGreetings(input) {
  const list = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/\n-{3,}\n/) : [];
  return list.map(item => field(String(item ?? ''), '备用开场白', 4000, false)).filter(Boolean).slice(0, 12);
}

function readLorebook(input, randomUUID) {
  if (!Array.isArray(input)) return [];
  const entries = [];
  for (const item of input.slice(0, 64)) {
    if (!item || typeof item !== 'object') continue;
    const rawKeys = Array.isArray(item.keys) ? item.keys.join(',') : String(item.keys ?? '');
    const keys = [...new Set(rawKeys.split(/[,，、\n]/).map(k => k.trim()).filter(Boolean))].slice(0, 20);
    const content = field(String(item.content ?? ''), '世界书内容', 4000, false);
    if (!keys.length || !content) continue;
    const priority = intInRange(item.priority ?? 0, '词条优先级', 0, 100, false);
    entries.push({ id: item.id || randomUUID(), keys, content, enabled: item.enabled !== false, priority });
  }
  return entries;
}

function intInRange(input, label, min, max, nullable) {
  if (input === '' || input === null || input === undefined) {
    if (nullable) return null;
    throw new Error(`${label}必须是 ${min} 至 ${max} 的整数`);
  }
  if ((typeof input === 'string' && !/^\d+$/.test(input.trim())) || !['string', 'number'].includes(typeof input)) {
    throw new Error(`${label}必须是 ${min} 至 ${max} 的整数`);
  }
  const value = Number(input);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${label}必须是 ${min} 至 ${max} 的整数`);
  return value;
}

function floatInRange(input, label, min, max) {
  if (input === '' || input === null || input === undefined) return null;
  const value = Number(input);
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`${label}必须是 ${min} 至 ${max} 之间的数字`);
  return Math.round(value * 100) / 100;
}

function replyLimit(input, label) {
  if (input === '' || input === null || input === undefined) return null;
  if ((typeof input === 'string' && !/^\d+$/.test(input)) || !['string', 'number'].includes(typeof input)) {
    throw new Error(`${label}必须是 1 至 16000 的整数`);
  }
  const value = Number(input);
  if (!Number.isInteger(value) || value < 1 || value > 16000) throw new Error(`${label}必须是 1 至 16000 的整数`);
  return value;
}

export { endpoint, field, createStoreWithStorage };
