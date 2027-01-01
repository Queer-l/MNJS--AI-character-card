/**
 * @file MNJS 单页应用前端控制器（桌面端 Electron 与 Android WebView 共用）。
 * 通过 window.desk 桥接对象与底层工作区通信，负责：
 * - 角色卡 3:4 海报画廊、标签筛选、详情与编辑（含专属气泡配色/预设头像背景/音乐/世界书）
 * - 沉浸式对话页（流式打字机、Markdown 戏剧排版、右侧可折叠记忆抽屉、BGM 播放器、TTS 朗读）
 * - 书架阅读器（主题/字号/字体/章内搜索/AI 润色/多格式导出）
 * - 分页「设置」中心（全局三主题、模型配置、用户人设、备份与清理）
 */
const desktop = window.desk;
const reading = window.mnjsReading;
const view = document.querySelector('#view');
const editor = document.querySelector('#editor');
const notice = document.querySelector('#notice');
const statusButton = document.querySelector('#model-status');
const formats = { chat: 'OpenAI 兼容', responses: 'OpenAI Responses', anthropic: 'Anthropic' };
const bubbleLabels = { classic: '经典', rounded: '圆角', outline: '描边', plain: '纯文本', glass: '毛玻璃', soft: '柔和卡片' };
const defaultMusicLabels = { mist: '默认 · 雾港星夜', piano: '暖光钢琴', rain: '雨夜书房', none: '关闭背景音乐' };
const backgroundPresets = [
  { preset: 'backgrounds/study.svg', label: '暖灯书房' },
  { preset: 'backgrounds/night-city.svg', label: '霓虹都市' },
  { preset: 'backgrounds/forest.svg', label: '静谧森野' },
  { preset: 'backgrounds/coast.svg', label: '雾港海岸' },
  { preset: 'backgrounds/ancient.svg', label: '古风庭院' },
  { preset: 'backgrounds/cyber.svg', label: '星空科幻' }
];
const themePresets = [
  { id: 'reset', label: '恢复默认', assistantColor: '', assistantTextColor: '', userColor: '', userTextColor: '' },
  { id: 'forest', label: '森野绿', assistantColor: '#213328', assistantTextColor: '#e9f4ec', userColor: '#31523c', userTextColor: '#f1faf4' },
  { id: 'ocean', label: '深海蓝', assistantColor: '#1d2d3e', assistantTextColor: '#e5f1fb', userColor: '#254463', userTextColor: '#eef6ff' },
  { id: 'crimson', label: '绯红夜', assistantColor: '#362028', assistantTextColor: '#fbe9ee', userColor: '#562936', userTextColor: '#fff1f5' },
  { id: 'violet', label: '紫罗兰', assistantColor: '#2a223b', assistantTextColor: '#efe9fc', userColor: '#433163', userTextColor: '#f6f2ff' },
  { id: 'amber', label: '暖琥珀', assistantColor: '#362a1d', assistantTextColor: '#fbf1e4', userColor: '#574026', userTextColor: '#fff7ec' }
];
const appThemeMeta = [
  { id: 'emerald', name: '森野深绿', desc: 'MNJS 经典暗绿工作台，柔和护眼', swatches: ['#111613', '#1b231e', '#7ce8ae'] },
  { id: 'midnight', name: '暗夜微光', desc: '深蓝夜幕与星光点缀，适合深夜沉浸阅读', swatches: ['#0f131c', '#192130', '#82b4ff'] },
  { id: 'paper', name: '暖纸浅色', desc: '清爽米白纸感浅色界面，日间阅读清晰舒适', swatches: ['#f5f3ee', '#ffffff', '#2f7d57'] }
];
const settingsTabs = [
  { id: 'appearance', label: '外观与通用' },
  { id: 'models', label: '模型配置' },
  { id: 'personas', label: '用户人设' },
  { id: 'data', label: '数据与维护' }
];
let settingsTab = 'appearance';
const selectedRoleTags = new Set();
let roleTagsCollapsed = localStorage.getItem('mnjs-role-tags-collapsed') === '1';
let promptSkillsCollapsed = localStorage.getItem('mnjs-prompt-skills-collapsed') === '1';
let chatDrawerOpen = false;
let sidebarCollapsed = typeof window !== 'undefined' ? window.innerWidth <= 640 : false;
const WELCOME_INTERVAL_MS = 24 * 60 * 60 * 1000;
const BUILTIN_GUIDE_ID = 'builtin-guide';
let welcomeChecked = false;
const fontSizeLabels = { small: '小', default: '标准', large: '大', 'extra-large': '特大' };
const fontFamilyLabels = { default: '默认', sans: '黑体', serif: '宋体', mono: '等宽' };
let data = { roles: [], sessions: [], profiles: [], books: [], plugins: [], activeId: null };
const pluginPlatformName = { android: 'Android', pc: 'Windows' }[desktop.pluginPlatform];
const pluginPackages = new WeakMap();
let embeddedPlugin;
let page = 'roles';
let navigationVersion = 0;
let readingBook;
let chapterIndex = 0;
let readerSettingsOpen = false;
let novelSearchQuery = '';
let shelfSearchQuery = '';
let activeAudio = null;
let speakingIndex = null;
const bgmAudio = new Audio();
bgmAudio.loop = true;
let bgmVolume = Math.max(0, Math.min(1, Number(localStorage.getItem('mnjs-bgm-volume') ?? 0.35)));
bgmAudio.volume = bgmVolume;
let bgmState = { url: '', playing: false };
let previewAudio = null;
let roleId = null;
let sessionId = null;
let generation = null;
let failedReply = null;
let stateVersion = 0;
let noticeTimer;
let messagePress;
const tests = new Map();
const invalidRoleReplies = new WeakMap();
const listFilters = { roles: { query: '', favorites: false }, role: { query: '', favorites: false }, recent: { query: '', favorites: false } };
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
const imageAccept = desktop.roleImageAccept ?? '.png,.jpg,.jpeg';
const art = window.createArtUI({
  state: () => data, currentPage: () => page, escape, call, refresh, render, flash, pageLayout, go, selectRoleImage,
  url: key => desktop.roleImageUrl?.(key) ?? 'role-image://local/' + encodeURIComponent(key)
});
const roleFiles = [
  { key: 'cover', label: '角色图片', accept: imageAccept, limit: 8 * 1024 * 1024, drawable: true },
  { key: 'background', label: '聊天背景', accept: imageAccept, limit: 8 * 1024 * 1024, drawable: true },
  { key: 'music', label: '自定义背景音乐', accept: '.mp3,.wav,.ogg,.m4a,.flac,audio/*', limit: 20 * 1024 * 1024 },
  { key: 'attachment', label: 'JSON 设定文件', accept: '.json', limit: 128 * 1024 }
];

function escape(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

/**
 * 将纯文本安全渲染为轻量 Markdown / 角色扮演戏剧排版 HTML（先整体转义防 XSS）。
 * 支持分隔线、引用块、行内代码、加粗、*动作旁白斜体* 以及可选的搜索词高亮。
 * @param {string} [raw=''] 原始文本
 * @param {string} [highlight=''] 可选高亮关键词
 * @returns {string} 安全 HTML 字符串
 */
function renderRichText(raw = '', highlight = '') {
  const lines = escape(raw).split('\n');
  const htmlLines = lines.map(line => {
    if (/^\s*-{3,}\s*$/.test(line)) return '<hr class="md-hr">';
    const isQuote = line.startsWith('&gt; ') || line === '&gt;';
    let text = isQuote ? line.replace(/^&gt;\s?/, '') : line;
    text = text
      .replace(/`([^`\n]+)`/g, '<code class="md-code">$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em class="md-action">$2</em>');
    if (highlight) {
      const escapedTerm = escape(highlight).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      text = text.replace(new RegExp(escapedTerm, 'gi'), m => `<mark class="md-mark">${m}</mark>`);
    }
    return isQuote ? `<blockquote class="md-quote">${text}</blockquote>` : text;
  });
  return htmlLines.join('\n').replace(/<\/blockquote>\n<blockquote class="md-quote">/g, '\n');
}

function dialogueText(text, role='assistant', enabled=data.general?.semanticRendering !== false) {
  return enabled ? window.mnjsDialogue.render(text, escape, {infer:role==='assistant'}) : renderRichText(text);
}

const dialogueExample = '窗外的雨渐渐大了。\n她放下咖啡，抬头看向你。\n“等雨停了再走吧。”\n（其实，她还想多坐一会儿。）';

function stopSpeech() {
  if (activeAudio) {
    try { activeAudio.pause(); activeAudio.src = ''; } catch {}
    activeAudio = null;
  }
  if (typeof speechSynthesis !== 'undefined') {
    try { speechSynthesis.cancel(); } catch {}
  }
  speakingIndex = null;
}

async function toggleSpeech(index, text, voice) {
  if (speakingIndex === index) {
    stopSpeech();
    render();
    return;
  }
  stopSpeech();
  speakingIndex = index;
  render();
  try {
    if (data.general?.ttsMode === 'api') {
      const { mime, base64 } = await call('ttsSpeak', text, voice || undefined);
      if (speakingIndex !== index) return;
      const audio = new Audio(`data:${mime};base64,${base64}`);
      activeAudio = audio;
      audio.onended = () => { if (speakingIndex === index) { speakingIndex = null; activeAudio = null; render(); } };
      audio.onerror = () => { if (speakingIndex === index) { speakingIndex = null; activeAudio = null; flash('音频播放失败'); render(); } };
      await audio.play();
    } else {
      if (typeof speechSynthesis === 'undefined') throw new Error('当前环境不支持系统语音朗读');
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      if (voice) {
        const match = speechSynthesis.getVoices().find(v => v.name.includes(voice));
        if (match) utter.voice = match;
      }
      utter.onend = () => { if (speakingIndex === index) { speakingIndex = null; render(); } };
      utter.onerror = () => { if (speakingIndex === index) { speakingIndex = null; render(); } };
      speechSynthesis.speak(utter);
    }
  } catch (error) {
    speakingIndex = null;
    render();
    flash(error.message);
  }
}

async function call(action, ...args) {
  const { value, error } = await desktop[action](...args);
  if (error) throw new Error(error);
  return value;
}

function flash(text) {
  notice.textContent = text;
  notice.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove('visible'), 5500);
}

async function refresh() {
  const version = ++stateVersion;
  const [snapshot, plugins] = await Promise.all([
    call('load'), pluginPlatformName ? call('listPlugins') : []
  ]);
  if (version === stateVersion) data = { ...snapshot, plugins };
}

function activeProfile(profileId) {
  return data.profiles.find(profile => profile.id === (profileId || data.activeId));
}

function chatProfile(session) {
  return activeProfile(session?.profileId);
}

function stopPreviewBgm() {
  if (previewAudio) {
    try { previewAudio.pause(); previewAudio.src = ''; } catch {}
    previewAudio = null;
  }
}

function stopBgm() {
  bgmAudio.pause();
  bgmState.playing = false;
}

function resolveRoleBgm(character) {
  const live = character?.id ? data.roles.find(item => item.id === character.id) : null;
  const music = live ? live.music : character?.music;
  const preset = live ? (live.defaultMusic ?? 'mist') : (character?.defaultMusic ?? 'mist');
  if (music?.key) {
    const url = desktop.roleAudioUrl?.(music.key) ?? `role-audio://local/${encodeURIComponent(music.key)}`;
    return { url, label: music.name };
  }
  if (preset && preset !== 'none' && Object.hasOwn(defaultMusicLabels, preset)) {
    return { url: `bgm/${preset}.mp3`, label: defaultMusicLabels[preset] };
  }
  return null;
}

function resolveRoleTheme(character) {
  const live = character?.id ? data.roles.find(item => item.id === character.id) : null;
  return live ? live.chatTheme : character?.chatTheme;
}

function themeInlineStyle(theme) {
  if (!theme) return '';
  const vars = [];
  if (theme.assistantColor) vars.push(`--assistant-bg:${theme.assistantColor}`);
  if (theme.assistantTextColor) vars.push(`--assistant-fg:${theme.assistantTextColor}`);
  if (theme.userColor) vars.push(`--user-bg:${theme.userColor}`);
  if (theme.userTextColor) vars.push(`--user-fg:${theme.userTextColor}`);
  return vars.join(';');
}

async function toggleBgm(bgm) {
  if (!bgm) return;
  if (bgmState.playing && bgmState.url === bgm.url) {
    stopBgm();
    syncMusicButton();
    return;
  }
  stopPreviewBgm();
  if (bgmState.url !== bgm.url) {
    bgmAudio.src = bgm.url;
    bgmState.url = bgm.url;
  }
  bgmAudio.volume = bgmVolume;
  try {
    await bgmAudio.play();
    bgmState.playing = true;
    syncMusicButton();
  } catch {
    bgmState.playing = false;
    flash('无法播放该背景音乐，请检查音频文件');
    syncMusicButton();
  }
}

function syncMusicButton() {
  view.querySelector('[data-action="bgm-toggle"]')?.setAttribute('aria-pressed', String(bgmState.playing));
  view.querySelector('.bgm-bar .eq-bars')?.classList.toggle('playing', bgmState.playing);
}

function applySidebarState() {
  document.body.classList.toggle('sidebar-collapsed', sidebarCollapsed);
  const openBtn = document.querySelector('#sidebar-open');
  const closeBtn = document.querySelector('#sidebar-close');
  if (openBtn) openBtn.setAttribute('aria-expanded', String(!sidebarCollapsed));
  if (closeBtn) closeBtn.setAttribute('aria-expanded', String(!sidebarCollapsed));
}

function setSidebarCollapsed(collapsed) {
  sidebarCollapsed = Boolean(collapsed);
  applySidebarState();
}

const pluginPages = new Map();
const appContext = { view, call, escape, flash, pageLayout };
const cardGameContext = {
  ...appContext, portrait, cards: () => data.roles,
  profileFor: card => activeProfile(card?.profileId)
};

function registerPluginPage(id, createUI, usesLandscape) {
  const repaint = resetScroll => {
    if (page === id) render({ resetScroll });
  };
  pluginPages.set(id, { ui: createUI(repaint), usesLandscape });
}

registerPluginPage('battle', repaint => createBattleUI({ ...cardGameContext, repaint }), ui => ui.inGame());
registerPluginPage('werewolf', repaint => createWerewolfUI({ ...cardGameContext, repaint }));
registerPluginPage('undercover', repaint => createUndercoverUI({ ...cardGameContext, repaint }));
registerPluginPage('moments', repaint => createMomentsUI({ ...cardGameContext, repaint }));
registerPluginPage('roulette', repaint => createRouletteUI({
  ...appContext, openDialog, editor, refresh, repaint,
  canGenerate: () => Boolean(activeProfile()),
  hasBook: id => data.books.some(book => book.id === id),
  openShelf: () => go('shelf')
}));

function go(next) {
  navigationVersion++;
  if (next !== 'novel') {
    readerSettingsOpen = false;
    novelSearchQuery = '';
  }
  if (next !== 'embedded-plugin') embeddedPlugin = undefined;
  if (next !== 'chat') chatDrawerOpen = false;
  if (next !== 'chat' && bgmState.playing) stopBgm();
  page = next;
  render();
}

async function openPage(next) {
  const app = pluginPages.get(next);
  if (app?.ui.load) {
    const version = ++navigationVersion;
    try {
      await app.ui.load();
    } catch (error) {
      if (version === navigationVersion) throw error;
      return;
    }
    if (version !== navigationVersion) return;
  }
  go(next);
}

function pageLayout(header, content, { headerClass = '', tools = '' } = {}) {
  return `<div class="page-top">
      <header class="page-header ${headerClass}">${header}</header>
      ${tools}
    </div>
    <div class="page-content">${content}</div>`;
}

let unmountTown;
function render({ resetScroll = false } = {}) {
  reading.flush();
  applyTypography(document.documentElement, data.general);
  document.documentElement.dataset.appTheme = data.general?.appTheme || 'emerald';
  applySidebarState();
  const app = pluginPages.get(page);
  const landscape = Boolean(app?.usesLandscape?.(app.ui));
  const changedLayout = document.body.classList.contains('duel-playing') !== landscape;
  if (changedLayout) {
    document.body.classList.toggle('duel-playing', landscape);
    desktop.setBattleLandscape?.(landscape);
  }
  const pageScroll = !changedLayout && !resetScroll && view.dataset.view === page ? view.querySelector('.page-content')?.scrollTop : 0;
  const profileScroll = view.querySelector('.profile-list')?.scrollTop ?? 0;
  const active = activeProfile();
  statusButton.innerHTML = `<span class="signal ${active ? 'connected' : ''}"></span><span><strong>${escape(active?.name ?? '未设全局模型')}</strong><small>${active ? '全局模型配置' : '点击前往设置配置模型'}</small></span><span class="arrow">›</span>`;
  const navPage = app ? 'plaza' : ({
    role: 'roles', shelf: 'plaza', novel: 'plaza', studio: 'plaza', gallery: 'plaza', plugins: 'plaza', 'embedded-plugin': 'plaza'
  }[page] ?? page);
  for (const button of document.querySelectorAll('.nav-item')) {
    if (button.dataset.page === navPage) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (page === 'embedded-plugin' && embeddedPlugin.frame?.isConnected) return;
  unmountTown?.();
  unmountTown = null;
  view.dataset.view = page;
  view.innerHTML = app ? app.ui.render() : ({
    world: window.mnjsTown.render,
    roles: rolesPage, role: rolePage, recent: recentPage, chat: chatPage,
    studio: art.studio, gallery: art.gallery,
    shelf: shelfPage, novel: novelPage, plaza: plazaPage, plugins: pluginsPage, mine: minePage,
    'embedded-plugin': embeddedPluginPage
  })[page]();
  if (page === 'embedded-plugin') {
    const frame = view.querySelector('#embedded-plugin');
    embeddedPlugin.frame = frame;
    frame.src = embeddedPlugin.url;
  }
  app?.ui.mount?.();
  if (page === 'world') {
    unmountTown = window.mnjsTown.mount(view, {data, call, flash, escape, render, go, roleImage});
  }
  if (page === 'studio') art.syncBusy();
  if (pageScroll) view.querySelector('.page-content').scrollTop = pageScroll;
  observeRoleCovers();
  const profileList = view.querySelector('.profile-list');
  if (page === 'mine' && profileList) profileList.scrollTop = profileScroll;
  if (page === 'novel') reading.chapter(view.querySelector('.chapter-content'), readingBook.id, chapterIndex);
  if (page === 'chat') mountChat();
  if (page === 'mine' && settingsTab === 'appearance') selectCssPreview();
}

function scrollChat() {
  const messages = document.querySelector('#messages');
  if (messages) messages.scrollTop = messages.scrollHeight;
}

function roleImage(asset, className, lazy = false) {
  if (!asset?.key) return '';
  const url = asset.key.startsWith('preset:')
    ? `presets/${asset.key.slice(7)}`
    : (desktop.roleImageUrl?.(asset.key) ?? `role-image://local/${encodeURIComponent(asset.key)}`);
  const attributes = lazy ? 'loading="lazy" decoding="async"' : '';
  const source = lazy && typeof IntersectionObserver !== 'undefined' ? 'data-src' : 'src';
  return `<img class="${className}" ${attributes} ${source}="${escape(url)}" alt="">`;
}

function portrait(role, lazy = false) {
  return `<span class="portrait">${roleImage(role?.cover, 'portrait-image', lazy) || `<span aria-hidden="true">${escape(Array.from(role?.name || '聊')[0])}</span>`}</span>`;
}

function sessionTitle(session) {
  return session.title || session.messages.find(message => message.role === 'user')?.text || '新对话';
}

function listControls(placeholder, extra = '') {
  const filter = listFilters[page];
  return `<div class="actions list-controls">
    <input type="search" id="list-query" aria-label="${placeholder}" placeholder="${placeholder}" value="${escape(filter.query)}">
    <label class="check"><input type="checkbox" id="list-favorites" ${filter.favorites ? 'checked' : ''}>只看收藏</label>
    ${extra}
  </div>`;
}

function matchesList(item, values) {
  const { query, favorites } = listFilters[page];
  const term = query.trim().toLowerCase();
  return (!favorites || item.favorite) && (!term || values.some(value => value?.toLowerCase().includes(term)));
}

function pinnedFirst(left, right) {
  return Number(Boolean(right.pinned)) - Number(Boolean(left.pinned));
}

function listingMarks(item) {
  return [item.pinned && '置顶', item.favorite && '收藏'].filter(Boolean).join(' · ');
}

function tagText(item) {
  return (item.tags ?? []).join('、');
}

function sessionList(sessions) {
  const term = listFilters[page].query.trim().toLowerCase();
  const matches = sessions.filter(session => {
    if (listFilters[page].favorites && !session.favorite) return false;
    if (!term) return true;
    return matchesList(session, [
      sessionTitle(session), session.character?.name, session.character?.greeting,
      ...(session.tags ?? []), ...(session.character?.tags ?? []), ...roleSearchTerms(session.character?.id)
    ]) || session.messages.some(message => message.text.toLowerCase().includes(term));
  });
  if (!matches.length) return `<div class="empty">${sessions.length ? '没有符合条件的对话' : '还没有对话'}</div>`;
  return `<div class="task-list">${matches.sort((left, right) => pinnedFirst(left, right) || (right.updatedAt || 0) - (left.updatedAt || 0)).map(session => {
    const title = sessionTitle(session);
    const lastMessage = session.messages.at(-1)?.text || session.character?.greeting || '等待第一条消息';
    return `<button class="task-row" data-action="session-open" data-id="${escape(session.id)}">
      ${portrait(session.character)}<span class="task-text"><strong>${escape(title.slice(0, 70))}</strong>
      <small>${escape([session.recovery && '有暂存回复', listingMarks(session), tagText(session), session.character?.name || '模型聊天', session.profileId && chatProfile(session)?.name, lastMessage.slice(0, 100)].filter(Boolean).join(' · '))}</small></span>
      ${session.updatedAt ? `<time>${dateFormat.format(session.updatedAt)}</time>` : ''}<span aria-hidden="true">›</span>
    </button>`;
  }).join('')}</div>`;
}

function roleTagToggleLabel() {
  if (!roleTagsCollapsed) return '收起标签';
  return selectedRoleTags.size ? [...selectedRoleTags].join('、') : '展开标签';
}

function roleTagToggleContent() {
  return `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 5a2 2 0 0 1 2-2h7l9 9a2 2 0 0 1 0 2.8L14.8 21a2 2 0 0 1-2.8 0l-9-9Z"/>
      <circle cx="8.2" cy="8.2" r="1.5"/>
    </svg><span>${escape(roleTagToggleLabel())}</span>
    ${selectedRoleTags.size ? `<b aria-label="已选 ${selectedRoleTags.size} 个标签">${selectedRoleTags.size}</b>` : ''}
    <svg class="tag-chevron" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>`;
}

function tagPressed(tag) {
  return tag ? selectedRoleTags.has(tag) : selectedRoleTags.size === 0;
}

const rolesPerPage = 10;
let rolePageNumber = 1;
let coverObserver;

function observeRoleCovers() {
  coverObserver?.disconnect();
  coverObserver = null;
  if (page !== 'roles') return;
  const images = view.querySelectorAll('.role-grid img[data-src]');
  if (!images.length) return;
  coverObserver = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting || !entry.target.isConnected || !entry.target.dataset.src) continue;
      const image = entry.target;
      observer.unobserve(image);
      image.src = image.dataset.src;
      delete image.dataset.src;
    }
  }, { root: view.querySelector('.page-content'), rootMargin: '160px 0px' });
  for (const image of images) coverObserver.observe(image);
}

function showRolePage(number) {
  if (page !== 'roles' || !Number.isSafeInteger(number)) return;
  rolePageNumber = number;
  view.querySelector('#list-results').innerHTML = roleList();
  view.querySelector('.page-content').scrollTop = 0;
  observeRoleCovers();
}

function rolePager(total, pages) {
  if (pages < 2) return '';
  const link = (label, number) => `<button type="button" data-action="role-page" data-id="${number}"
    ${number === rolePageNumber || number < 1 || number > pages ? 'disabled' : ''}>${label}</button>`;
  return `<nav class="role-pagination" aria-label="角色卡分页">
    <span role="status">共 ${total} 张 · 第 ${rolePageNumber} / ${pages} 页</span>
    <div>${link('首页',1)}${link('上一页',rolePageNumber-1)}${link('下一页',rolePageNumber+1)}${link('尾页',pages)}</div>
    <form class="role-page-jump">
      <input type="number" name="pageNumber" aria-label="跳转页码" inputmode="numeric" required min="1" max="${pages}" value="${rolePageNumber}">
      <button type="submit">跳转</button>
    </form>
  </nav>`;
}

function rolesPage() {
  const tagCounts = new Map();
  for (const role of data.roles) {
    for (const tag of role.tags ?? []) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
  }
  const tags = [...tagCounts.keys()].sort((a, b) => tagCounts.get(b) - tagCounts.get(a));
  for (const tag of selectedRoleTags) if (!tagCounts.has(tag)) selectedRoleTags.delete(tag);
  const toggle = tags.length ? `<button type="button" class="tag-toggle" data-action="role-tags-toggle"
    title="标签筛选 · 同时匹配所有选中标签" aria-controls="role-tags" aria-expanded="${!roleTagsCollapsed}">${roleTagToggleContent()}</button>` : '';
  const tools = `${listControls('搜索角色名称、标签或设定', toggle)}
    ${tags.length ? `<div class="tag-filter-bar" id="role-tags" role="group" aria-label="标签筛选" ${roleTagsCollapsed ? 'hidden' : ''}>
      ${['', ...tags].map(t => `<button class="tag-pill" aria-pressed="${tagPressed(t)}" data-action="role-tag" data-id="${escape(t)}">${escape(t || '全部')}</button>`).join('')}
    </div>` : ''}`;
  return pageLayout(`<div><h1>角色卡</h1><p class="muted">点击角色卡片查看详情或开启沉浸式对话</p></div>
    <img class="roles-logo" src="mnjs-icon.svg" width="56" height="56" alt="MNJS">`,
    `<div id="list-results">${roleList()}</div>`, { headerClass: 'roles-header', tools });
}

function roleList() {
  const requiredTags = [...selectedRoleTags];
  const roles = data.roles.filter(role =>
    requiredTags.every(tag => role.tags?.includes(tag)) &&
    matchesList(role, [role.name, role.description, role.prompt, role.greeting, ...(role.tags ?? [])])
  );
  const pages = Math.ceil(roles.length / rolesPerPage);
  rolePageNumber = Math.max(1, Math.min(rolePageNumber, pages));
  const offset = (rolePageNumber - 1) * rolesPerPage;
  const visible = roles.sort(pinnedFirst).slice(offset, offset + rolesPerPage);
  return roles.length ? `<div class="role-grid">${visible.map(role => {
    const bgmLabel = role.music?.name || (role.defaultMusic !== 'none' ? (defaultMusicLabels[role.defaultMusic ?? 'mist'] || '').replace(/^默认 · /, '') : '');
    const firstTag = role.tags?.[0];
    return `
      <button class="role-card poster-card" data-action="role-open" data-id="${escape(role.id)}">
        ${portrait(role, true)}
        <span class="poster-top">
          ${firstTag ? `<span class="poster-tag">${escape(firstTag)}</span>` : '<span></span>'}
          <span class="poster-marks">${role.pinned ? '<span class="poster-mark pin">置顶</span>' : ''}${role.favorite ? '<span class="poster-mark fav">★</span>' : ''}</span>
        </span>
        <span class="card-caption poster-scrim">
          <span class="poster-title-row"><strong>${escape(role.name)}</strong>${bgmLabel ? `<small class="poster-bgm">♪ ${escape(bgmLabel.slice(0, 8))}</small>` : ''}</span>
          <span>${escape(role.description || '查看角色介绍与开场白')}</span>
        </span>
      </button>`;
  }).join('')}</div>${rolePager(roles.length, pages)}` : `<div class="empty">${data.roles.length ? '没有符合条件的角色卡' : '还没有角色卡。<button data-page="plaza">前往应用广场</button>'}</div>`;
}

function roleSearchTerms(id) {
  const role = id && data.roles.find(item => item.id === id);
  return role ? [role.name, ...(role.tags ?? [])] : [];
}

function rolePage() {
  const role = data.roles.find(item => item.id === roleId);
  if (!role) return rolesPage();
  const sessions = data.sessions.filter(session => session.character?.id === role.id);
  return pageLayout(`<button data-page="roles">‹ 角色卡</button><h1 title="${escape(role.name)}">${escape(role.name)}</h1>`,
    `<section class="role-info">${portrait(role)}<div>
      ${role.description ? `<p>${escape(role.description)}</p>` : ''}
      <div class="actions"><button class="primary" data-action="session-new" data-id="${escape(role.id)}">开始对话</button>
      <button data-action="role-edit" data-id="${escape(role.id)}">编辑角色卡</button>
      ${listingButtons('roles', role)}
      <button class="danger" data-action="role-delete" data-id="${escape(role.id)}">删除角色卡</button></div>
    </div></section>
    ${role.source ? `<details class="character-setting"><summary>来源与适配说明</summary>
    <p>来源 · DZMM · ${escape(role.source.author)}<br>原卡 · ${escape(role.source.originalTitle)}<br>
    ${escape(role.source.list)}第 ${escape(role.source.rank)} 位 · 采集于 ${escape(role.source.observedAt)}<br>
    ${escape(role.source.url)}<br>${escape(role.source.adaptation)}<br>${escape(role.source.coverStatus)}</p></details>` : ''}
    <details class="character-setting"><summary>角色设定</summary><p>${escape(role.prompt)}</p></details>
    ${role.greeting ? `<details class="character-setting"><summary>开场白</summary><p>${escape(role.greeting)}</p></details>` : ''}
    ${role.alternateGreetings?.length ? `<details class="character-setting"><summary>备用开场白（${role.alternateGreetings.length}）</summary>${role.alternateGreetings.map((g, i) => `<p><strong>#${i + 2}</strong> ${escape(g)}</p>`).join('')}</details>` : ''}
    ${role.lorebook?.length ? `<details class="character-setting"><summary>世界书词条（${role.lorebook.length}）</summary>${role.lorebook.map(e => `<p><strong>[${escape(e.keys.join(' / '))}]</strong>${e.enabled === false ? '（已停用）' : ''}<br>${escape(e.content)}</p>`).join('')}</details>` : ''}
    ${role.attachment ? `<details class="character-setting"><summary>JSON 设定文件 · ${escape(role.attachment.name)}</summary><pre>${escape(role.attachment.content)}</pre></details>` : ''}
    ${role.background ? `<details class="character-setting"><summary>聊天背景</summary>${roleImage(role.background, 'background-preview')}</details>` : ''}
    <details class="character-setting"><summary>气泡样式与背景音乐</summary>
      <p>角色气泡：${escape(role.chatTheme?.assistantBubble ? bubbleLabels[role.chatTheme.assistantBubble] : '跟随全局')}${role.chatTheme?.assistantColor ? ` · ${escape(role.chatTheme.assistantColor)}` : ''} ｜ 用户气泡：${escape(role.chatTheme?.userBubble ? bubbleLabels[role.chatTheme.userBubble] : '跟随全局')}${role.chatTheme?.userColor ? ` · ${escape(role.chatTheme.userColor)}` : ''}</p>
      <p>背景音乐：${escape(role.music?.name ? `自定义 · ${role.music.name}` : (defaultMusicLabels[role.defaultMusic ?? 'mist'] || defaultMusicLabels.mist))}</p>
    </details>
    <div class="section-tools"><h2 class="task-heading">角色对话</h2>${listControls('搜索该角色的对话')}</div>
    <div id="list-results">${sessionList(sessions)}</div>`, { headerClass: 'role-header' });
}

function recentPage() {
  return pageLayout(`<h1>最近</h1><button data-action="session-new">＋ 普通对话</button>`,
    `<div id="list-results">${sessionList(data.sessions)}</div>`, { tools: listControls('搜索角色、标签或对话正文') });
}

function listingButtons(type, item) {
  return `<button data-action="listing-flag" data-type="${type}" data-key="favorite" data-id="${escape(item.id)}" aria-pressed="${Boolean(item.favorite)}">${item.favorite ? '取消收藏' : '收藏'}</button>
    <button data-action="listing-flag" data-type="${type}" data-key="pinned" data-id="${escape(item.id)}" aria-pressed="${Boolean(item.pinned)}">${item.pinned ? '取消置顶' : '置顶'}</button>`;
}

function bubbleStyle(value) {
  return Object.hasOwn(bubbleLabels, value) ? value : 'classic';
}

function chatTools(session, bgm) {
  const tools = [
    ['session-profile', 'AI 配置', 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
      generation?.id === session.id ? 'disabled title="请在本轮生成结束后切换模型"' : 'aria-haspopup="dialog"'],
    ['session-progression', '剧情推进', 'M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4',
      generation?.id === session.id ? 'disabled title="请在本轮生成结束后调整剧情"' : 'aria-haspopup="dialog"'],
    ['session-prompt', '提示词 Skill', 'M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h5',
      generation?.id === session.id ? 'disabled title="请在本轮生成结束后切换 Skill"' : 'aria-haspopup="dialog"'],
    ['drawer-toggle', '记忆管理', 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 9h18M10 9v12', `aria-expanded="${chatDrawerOpen}" aria-controls="memory-panel"`],
    ...(bgm ? [['bgm-toggle', '背景音乐', 'M9 18V5l12-2v13M9 18a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M21 16a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0', `aria-pressed="${bgmState.playing}"`]] : []),
    ['novel-export', '导出小说', 'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15'],
    ['session-details', '对话管理', 'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 4v4h4V4ZM14 10v4h4v-4ZM6 16v4h4v-4Z'],
    ['session-delete', '删除对话', 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7']
  ];
  return `<div id="chat-tools" hidden>
    <div class="chat-tool-grid">${tools.map(([action, label, path, attrs = '']) =>
      `<button type="button" data-action="${action}" data-id="${escape(session.id)}" ${attrs}>
        <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></span>${label}
      </button>`).join('')}</div>
    ${bgm ? `<div class="bgm-bar"><span class="eq-bars ${bgmState.playing ? 'playing' : ''}" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="track-name">${escape(bgm.label)}</span>
      <input type="range" id="bgm-volume" min="0" max="100" value="${Math.round(bgmVolume * 100)}" aria-label="音乐音量"></div>` : ''}
  </div>`;
}

function setChatTools(open) {
  const tray = view.querySelector('#chat-tools');
  if (!tray || tray.hidden === !open) return;
  const messages = view.querySelector('#messages');
  const atBottom = reading.following(messages);
  tray.hidden = !open;
  const toggle = view.querySelector('.tools-toggle');
  toggle.setAttribute('aria-expanded', String(open));
  if (!open && tray.contains(document.activeElement)) toggle.focus({ preventScroll: true });
  if (atBottom) scrollChat();
}

function memoryProgress(session) {
  const status = data.memoryStatus?.[session.id];
  const busy = status === 'running';
  const failed = status === 'failed';
  const autoCompact = data.general?.autoCompact !== false;
  const usage = data.contextUsage?.[session.id];
  const pending = Math.max(0, Math.ceil((session.messages.length - (session.summaryCoveredMessages || 0)) / 2));
  const label = busy ? '后台压缩整理中…' : failed ? '整理失败，旧记忆已保留' : pending ? `未压缩 ${pending} 轮` : '暂无待整理对话';
  const usageText = usage
    ? `本地估算 · 当前上下文 ${usage.tokens.toLocaleString('zh-CN')} / ${(usage.limit / 1000).toFixed(0)}K Tokens（${(usage.ratio * 100).toFixed(1)}%）`
    : '';
  return `<div class="drawer-card-head"><span role="status">${label}</span>
    <button data-action="memory-update" ${busy || !pending || generation?.id === session.id || !chatProfile(session) ? 'disabled' : ''}>${failed ? '重试' : '立即整理'}</button></div>
    ${session.messages.length ? `<div class="reported-usage"><strong>末轮回复 · 服务商回传</strong><small>${reportedUsage(session.messages.at(-1).stats)}</small></div>` : ''}
    <small>${usageText ? usageText + ' · ' : ''}${autoCompact ? '达 70% 自动压缩' : '仅手动整理'}</small>
    ${usage ? `<progress class="context-meter" max="1" value="${usage.ratio}" aria-label="估算上下文占比"></progress>
      <small>设定 ${tokenCount(usage.stable)} · 记忆 ${tokenCount(usage.memory)} · 历史 ${tokenCount(usage.history)}（${usage.rounds} 轮）</small>
      <small>预留回复 ${tokenCount(usage.reserve)} Token · 未计入下轮输入和动态提示</small>
      ${usage.omitted ? `<small class="failure">有 ${usage.omitted / 2} 轮未整理原文超出预算</small>` : ''}` : ''}`;
}

function tokenCount(n) {
  return Number.isSafeInteger(n) && n >= 0 ? n.toLocaleString('zh-CN') : '—';
}

function cacheRate(usage) {
  const {cachedTokens, cacheInputTokens} = usage;
  if (!Number.isSafeInteger(cachedTokens) || !Number.isSafeInteger(cacheInputTokens) || cacheInputTokens <= 0) return null;
  if (cachedTokens < 0 || cachedTokens > cacheInputTokens) return null;
  return (cachedTokens / cacheInputTokens * 100).toFixed(1) + '%';
}

function reportedUsage(stats = {}) {
  const input = tokenCount(stats.inputTokens);
  const rate = cacheRate(stats);
  const limit = stats.context?.limit;
  const share = input !== '—' && Number.isSafeInteger(limit) && limit > 0 && stats.requests === 1
    ? `（占当时窗口 ${(stats.inputTokens / limit * 100).toFixed(1)}%）` : '';
  const cache = rate === null ? '缓存命中率 —' :
    `缓存命中 ${tokenCount(stats.cachedTokens)} Token · 命中率 ${rate}`;
  return `输入 ${input} Token${share} · 输出 ${tokenCount(stats.outputTokens)} Token · ${cache}`;
}

function profileUsage(usage = {}) {
  const rate = cacheRate(usage);
  const total = usage.inputReports || usage.outputReports ? (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0) : null;
  const metrics = [
    ['请求', tokenCount(usage.requests ?? 0)], ['累计 Token', tokenCount(total)],
    ['输入', tokenCount(usage.inputTokens)], ['输出', tokenCount(usage.outputTokens)],
    ['缓存读取', tokenCount(usage.cachedTokens)], ['缓存命中率', rate ?? '—']
  ];
  return `<div class="usage-metrics">${metrics.map(([name,value])=>
    `<div><span>${name}</span><strong>${value}</strong></div>`).join('')}</div>
    <small>${!usage.requests?'使用此配置后在本机累计用量。':
      `输入 / 输出回传 ${tokenCount(usage.inputReports ?? 0)} / ${tokenCount(usage.outputReports ?? 0)} 次 · `+
      (rate?`缓存回传 ${tokenCount(usage.cacheReports)} 次，统计基数 ${tokenCount(usage.cacheInputTokens)} 输入 Token`:'暂无可计算的缓存数据')}</small>`;
}

function replyStats(stats) {
  if (!Number.isFinite(stats?.firstMs) || !Number.isFinite(stats.totalMs)) return '';
  const seconds = ms => (ms / 1000).toFixed(2) + ' 秒';
  const rate = cacheRate(stats);
  const details = [reportedUsage(stats), '首字 ' + seconds(stats.firstMs), '总计 ' + seconds(stats.totalMs)];
  if (stats.repaired) details.push('含格式修复');
  const context = stats.context;
  const cache = rate ? `命中 ${tokenCount(stats.cachedTokens)} / ${tokenCount(stats.cacheInputTokens)} 输入 Token · ${tokenCount(stats.cacheReports)} / ${tokenCount(stats.requests)} 次请求回传缓存数据`
    : '服务商未返回可用的缓存统计';
  return `<details class="reply-stats"><summary>${details.join(' · ')}</summary>
    <div>服务商回传 · ${cache}。— 表示无可用数据。</div>
    ${context ? `<div>首个请求预估 ${tokenCount(context.tokens)} Token · 固定设定 ${tokenCount(context.stable)} · 记忆 ${tokenCount(context.memory)} · 历史 ${tokenCount(context.history)}</div>
      <div>本轮内容 · 世界书 ${tokenCount(context.lore)} · 动态提示 ${tokenCount(context.dynamic)} · 输入 ${tokenCount(context.current)}</div>` : ''}
  </details>`;
}

function chatArticle(session, message) {
  const active = chatProfile(session);
  const statsEnabled = (session.chatOptions?.showStats ?? active?.chatOptions?.showStats) === 'on';
  const speaker = escape(session.character?.name || '助手');
  return `<article${message.index === undefined ? '' : ' data-anchor="' + message.index + '"'} class="message ${message.role === 'user' ? 'user' : 'assistant'}"><small>${message.role === 'user' ? escape(session.persona?.name || '你') : speaker}</small><div class="message-content"${message.index === undefined ? '' : ` data-message-index="${message.index}" tabindex="0" aria-haspopup="dialog"`}>${dialogueText(message.text, message.role)}</div>
        <div class="message-meta">${message.role === 'assistant' && message.index !== undefined ? `<button class="reply-speak" data-action="message-speak" data-id="${message.index}">${speakingIndex === message.index ? '停止朗读' : '朗读'}</button>` : ''}${message.variants?.length > 1 ? `<button class="reply-versions" data-action="message-versions" data-id="${message.index}" ${generation?.id === session.id ? 'disabled' : ''}>回复 ${(message.activeVariant ?? 0) + 1} / ${message.variants.length}</button>` : ''}
        ${statsEnabled && message.role === 'assistant' ? replyStats(message.stats) : ''}</div>
        ${art.illustrations(session, message.index)}</article>`;
}

function renderPending(session) {
  const pending = generation?.id === session.id ? generation : null;
  const speaker = escape(session.character?.name || '助手');
  if (pending) {
    const input = pending.text ? chatArticle(session, { role: 'user', text: pending.text }) : '';
    const content = pending.streamText
      ? dialogueText(pending.streamText) : pending.continuation ? '正在续写…' : pending.text ? '正在生成回复…' : '正在重新生成回复…';
    return `${input}<article class="message assistant" role="status"><small>${speaker}</small><div class="message-content" id="streaming-reply">${content}</div></article>`;
  }
  const saved = session.recovery;
  if (!saved) return failedReply?.id === session.id
    ? `<details class="message assistant" open><summary>暂存失败 · 请复制原文</summary><div>${escape(failedReply.text)}</div></details>` : '';
  const button = (action, label) => `<button data-action="recover" data-id="${action}">${label}</button>`;
  return `<section class="recovery" aria-label="暂存回复">
    <strong>${escape(saved.reason)} · 已暂存</strong>
    <small>尚未写入对话和记忆 · ${Array.from(saved.text || saved.raw || '').length} 字</small>
    <details><summary>查看原提问</summary><div>${escape(saved.input)}</div></details>
    ${saved.text ? `<div class="recovery-text">${dialogueText(saved.text)}</div>` : ''}
    ${saved.raw ? `<details ${saved.text ? '' : 'open'}><summary>查看原始输出</summary><div>${escape(saved.raw)}</div></details>` : ''}
    <div class="actions">${saved.text ? button('keep','保留回复') + button('continue','继续生成') : ''}
      ${button('retry','重新生成')}${button('copy','复制')}${button('discard','丢弃')}</div>
  </section>`;
}

function mountChat() {
  const box = view.querySelector('#messages');
  if (!box) return;
  const session = data.sessions.find(s => s.id === sessionId);
  window.mnjsRoleCss.apply(box.parentElement, window.mnjsRoleCss.resolve(resolveRoleTheme(session.character), data.general), 'chat');
  reading.chat(box, session, index => {
    const source = index === -1 ? { role: 'assistant', text: session.character.greeting } : session.messages[index];
    return chatArticle(session, { ...source, index });
  }, () => renderPending(session));
  box.session = session;
}

// 只替换本轮消息、输入控件和记忆面板，保留滚动容器与历史消息节点。
function updateChat(committed = false) {
  const box = view.querySelector('#messages');
  const session = data.sessions.find(s => s.id === sessionId);
  if (!box || session !== box.session) return render();
  const position = reading.locate(box);
  const input = view.querySelector('#composer textarea');
  const selection = input === document.activeElement && !input.readOnly
    ? [input.selectionStart, input.selectionEnd] : null;
  const shell = document.createElement('template');
  shell.innerHTML = chatPage();
  if (committed && session.storyBackground) syncChatBackground(session);
  for (const selector of ['#composer','#memory-panel']) {
    const current = view.querySelector(selector);
    const next = shell.content.querySelector(selector);
    const top = current.scrollTop;
    current.replaceWith(next);
    next.scrollTop = top;
  }
  for (const button of box.querySelectorAll('.reply-versions')) button.disabled = generation?.id === session.id;
  box.updateTail(session, position, committed);
  const nextInput = view.querySelector('#composer textarea');
  if (selection && !nextInput.readOnly) {
    nextInput.focus({ preventScroll: true });
    nextInput.setSelectionRange(...selection);
  }
}

function chapterText(text, query) {
  return text.split('\n').map((line, i) => {
    if (!line.trim()) return '';
    const html = renderRichText(line, query);
    if (html.startsWith('<blockquote ') || html.startsWith('<hr ')) {
      return html.replace(' ', ` data-anchor="${i}" `);
    }
    return `<span data-anchor="${i}">${html}</span>`;
  }).join('\n');
}

const instructionOptions = ['推进事件', '新增人物与设定', '地点转移', '时间变化', '冲突升级', '情绪转折', '埋伏笔', '场景描写'];

function setInstructionMenu(open) {
  const menu = view.querySelector('#instruction-menu');
  const toggle = view.querySelector('.instruction-toggle');
  if (!menu || !toggle || menu.hidden === !open) return;
  menu.hidden = !open;
  menu.scrollTop = 0;
  toggle.setAttribute('aria-expanded', String(open));
}

function insertInstruction(name) {
  const input = view.querySelector('#composer textarea');
  if (!input || input.readOnly || !instructionOptions.includes(name)) return;
  const insert = name + '：';
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  input.value = input.value.slice(0, start) + insert + input.value.slice(end);
  const caret = start + insert.length;
  setInstructionMenu(false);
  input.focus({ preventScroll: true });
  input.setSelectionRange(caret, caret);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function chatBackground(session) {
  const character = session.character;
  const liveRole = character?.id && data.roles.find(item => item.id === character.id);
  return roleImage(art.background(session) ?? (liveRole ? liveRole.background : character?.background), 'chat-background');
}

function syncChatBackground(session) {
  const stage = view.querySelector('.message-stage');
  if (!stage) return;
  const current = stage.querySelector('.chat-background');
  const html = chatBackground(session);
  if ((current?.outerHTML ?? '') === html) return;
  current?.remove();
  stage.insertAdjacentHTML('afterbegin', html);
}

function chatPage() {
  const session = data.sessions.find(item => item.id === sessionId);
  if (!session) return '';
  const active = chatProfile(session);
  const character = session.character;
  const theme = resolveRoleTheme(character);
  const bgm = resolveRoleBgm(character);
  if (bgmState.playing && (!bgm || bgmState.url !== bgm.url)) stopBgm();
  const assistantStyle = bubbleStyle(theme?.assistantBubble || data.general?.assistantBubble);
  const userStyle = bubbleStyle(theme?.userBubble || data.general?.userBubble);
  const themeStyleAttr = themeInlineStyle(theme);
  const pending = generation?.id === session.id ? generation : null;
  const count = session.messages.length;
  const hasTurn = session.messages[count - 1]?.role === 'assistant' && session.messages[count - 2]?.role === 'user';
  const loreEntries = (character?.lorebook ?? []).filter(e => e.enabled !== false);
  const recentRounds = data.general?.recentRounds ?? 4;
  const covered = session.summaryCoveredMessages ?? 0;
  return `<section class="conversation ${chatDrawerOpen ? 'with-drawer' : ''}">
      <div class="chat-main">
        <header class="conversation-header"><div class="actions">
        ${character && data.roles.some(role => role.id === character.id) ? `<button data-action="role-open" data-id="${escape(character.id)}">‹ 角色</button>` : '<button data-page="recent">‹ 最近</button>'}
        ${portrait(character)}<div><h1>${escape(session.title || character?.name || '模型聊天')}</h1><p>${escape([session.profileId ? active?.name : '跟随全局', active?.model ?? '离线模式', session.persona?.name && `人设：${session.persona.name}`].filter(Boolean).join(' · '))}</p></div></div>
        </header>
        <div class="message-stage${data.general?.semanticRendering !== false ? ' semantic-rendering' : ''}">${chatBackground(session)}<div class="messages" id="messages" data-assistant-bubble="${assistantStyle}" data-user-bubble="${userStyle}" ${themeStyleAttr ? `style="${themeStyleAttr}"` : ''}></div>
        <button class="jump-latest" type="button" hidden>↓ 最新消息</button></div>
        <form id="composer" data-id="${session.id}">
          <div class="composer-row">
            <button type="button" class="instruction-toggle" data-action="instruction-toggle" aria-label="插入指令" aria-haspopup="menu" aria-expanded="false" aria-controls="instruction-menu" ${pending?.text ? 'disabled' : ''}>{}</button>
            <textarea rows="1" name="message" placeholder="写下你的下一句…" aria-label="消息" maxlength="16000" ${pending?.text ? 'readonly' : ''}>${escape(pending?.text ? '' : session.draft)}</textarea>
            ${generation ? '<button type="button" data-action="stop">停止生成</button>' : active ? '<button class="primary">发送</button>' : `<button type="button" data-action="session-profile" data-id="${escape(session.id)}">AI 配置</button>`}
          </div>
          <div class="instruction-menu" id="instruction-menu" role="menu" aria-label="指令列表" hidden>
            ${instructionOptions.map(name => `<button type="button" role="menuitem" data-action="instruction-insert" data-id="${escape(name)}">${escape(name)}：</button>`).join('')}
          </div>
          <div class="composer-controls">
            <div class="turn-controls">
              ${hasTurn ? `<button type="button" data-action="message-continue" title="续写末条回复（Continue）" ${!active || generation || session.recovery ? 'disabled' : ''}>续写</button>
                <button type="button" data-action="message-rewind" data-id="${count - 2}" ${pending || session.recovery ? 'disabled' : ''}>删除末轮</button>` : ''}
              <span>${!active ? '草稿保存在本地' : 'Enter 发送 · Shift + Enter 换行'}</span>
            </div>
            <button type="button" class="tools-toggle" data-action="tools-toggle" aria-label="对话工具" aria-expanded="false" aria-controls="chat-tools">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M6.5 12h11M12 6.5v11"/></svg>
            </button>
          </div>
          ${chatTools(session, bgm)}
        </form>
      </div>
      <aside id="memory-panel" class="memory-drawer" aria-label="记忆管理" ${chatDrawerOpen ? '' : 'hidden'}>
        <div class="drawer-head"><strong>记忆管理</strong>
          <button data-action="drawer-toggle" aria-label="关闭记忆管理">收起</button></div>
        <div class="drawer-card" id="memory-progress">${memoryProgress(session)}</div>
        ${Object.entries(data.chatFields.memoryFields).map(([key,label]) => `<div class="drawer-card">
          <div class="drawer-card-head"><span>${label}</span><button data-action="context-edit" data-id="${key}">编辑</button></div>
          <p class="drawer-text" data-memory="${key}">${escape(session[key] || '暂无'+label)}</p>
        </div>`).join('')}
        <div class="drawer-card">
          <div class="drawer-card-head"><span>前置提示词</span><button data-action="context-edit" data-id="prePrompt">编辑</button></div>
          <p class="drawer-text">${escape(session.prePrompt || '未设置本会话专属前置指令。')}</p>
        </div>
        ${loreEntries.length ? `<div class="drawer-card">
          <div class="drawer-card-head"><span>世界书（${loreEntries.length}）</span></div>
          <div class="drawer-tags">${loreEntries.slice(0, 8).map(e => `<span class="tag">${escape(e.keys[0])}</span>`).join('')}</div>
        </div>` : ''}
        <div class="drawer-card">
          <div class="drawer-card-head"><span>混合上下文</span><span class="muted">最近 ${recentRounds} 轮</span></div>
          <p class="drawer-text" id="memory-covered">总结已覆盖前 ${escape(covered)} 条消息</p>
          ${session.persona ? `<p class="drawer-text">当前人设：${escape(session.persona.name)}</p>` : ''}
        </div>
      </aside>
    </section>`;
}

function appIcon({ image, icon }) {
  const content = image
    ? `<img src="${escape(image)}" alt="">`
    : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${escape(icon)}"/></svg>`;
  return `<span class="plaza-tool-icon" aria-hidden="true">${content}</span>`;
}

function plazaPage() {
  const tools = [
    { page: 'studio', group: '创作工具', label: '绘图工作台', icon: 'M3 17 16 4a2.8 2.8 0 0 1 4 4L7 21H3zM13 7l4 4M4 3v6M1 6h6m12 9v6m-3-3h6' },
    { action: 'role-new', group: '创作工具', label: '创建角色卡', icon: 'M14 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5M8 9h8m-8 4h4m6 1v8m-4-4h8' },
    { action: 'role-import', group: '创作工具', label: '导入角色卡', icon: 'M12 3v11m-4-4 4 4 4-4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4' },
    { action: 'role-export', group: '创作工具', label: '导出角色卡', icon: 'M12 14V3m-4 4 4-4 4 4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4', disabled: !data.roles.length },
    { page: 'shelf', group: '阅读空间', label: '书架', icon: 'M3 4h4v16H3zM7 6h4v14H7zM13 5l4-1 4 15-4 1zM3 8h4m0 8h4' },
    { page: 'gallery', group: '阅读空间', label: '画廊', icon: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15 9a1 1 0 1 0 2 0 1 1 0 0 0-2 0' },
    ...data.plugins.map(plugin => ({
      action: 'plugin-open', id: plugin.id,
      group: plugin.page ? '娱乐游戏' : '第三方插件',
      label: plugin.name, image: plugin.image
    }))
  ];
  const groups = [...new Set(tools.map(tool => tool.group))];
  const manage = pluginPlatformName ? '<button type="button" data-page="plugins">插件管理</button>' : '';
  return pageLayout('<h1>应用广场</h1>' + manage,
    `<div class="plaza-results">${groups.map(group => `
      <section data-plaza-group="${group}">
        <h2>${group} <span>${tools.filter(tool => tool.group === group).length}</span></h2>
        <div class="plaza-tools">${tools.filter(tool => tool.group === group).map(tool => `
      <button type="button" class="plaza-tool" ${tool.page ? `data-page="${tool.page}"` : `data-action="${tool.action}"`} ${tool.id ? `data-id="${escape(tool.id)}"` : ''} ${tool.disabled ? 'disabled title="请先创建或导入角色卡"' : ''}>
        ${appIcon(tool)}
        <strong>${escape(tool.label)}</strong>
      </button>`).join('')}
        </div>
      </section>`).join('')}
      <div class="empty" hidden>没有匹配的应用 <button type="button" id="plaza-reset">清除筛选</button></div>
    </div>`, { tools: `<div class="plaza-controls">
      <input type="search" id="plaza-search" aria-label="搜索应用或分类" placeholder="搜索应用或分类">
      <div role="group" aria-label="应用分类">${['全部', ...groups].map(group =>
        `<button type="button" data-plaza-filter="${group}" aria-pressed="${group === '全部'}">${group}</button>`).join('')}</div>
    </div>` });
}


function pluginsPage() {
  const entries = data.plugins.map(plugin => `<article class="section-card">
    <div class="plugin-heading">
      ${appIcon(plugin)}
      <div><h2>${escape(plugin.name)}</h2><p class="muted">${escape(plugin.id)} · ${escape(plugin.version)}</p></div>
    </div>
    ${plugin.description ? `<p>${escape(plugin.description)}</p>` : ''}
    <div class="actions">
      <button class="primary" data-action="plugin-open" data-id="${escape(plugin.id)}">打开</button>
      <button data-action="plugin-remove-confirm" data-id="${escape(plugin.id)}">卸载</button>
      ${plugin.page ? '<span class="muted">官方预装</span>' : ''}
    </div></article>`).join('');
  return pageLayout(`<button data-page="plaza">‹ 应用广场</button><h1>插件管理</h1>
    <button class="primary" data-action="plugin-import">导入插件</button>`,
    `<p class="muted">当前平台为 ${pluginPlatformName}，仅接受该平台的插件包。</p>
    ${entries || '<div class="empty">还没有安装插件</div>'}`);
}

function embeddedPluginPage() {
  const name = escape(embeddedPlugin.name);
  const back = embeddedPlugin.previousPage === 'plugins' ? '插件管理' : '应用广场';
  return pageLayout(`<button type="button" data-action="plugin-back">‹ ${back}</button><h1>${name}</h1>`,
    `<iframe id="embedded-plugin" title="${name}" sandbox="allow-scripts"></iframe>`);
}

function openRolePicker({ title, hint, initial, min, max, confirm }) {
  if (editor.open) return;
  const options = data.roles.map(role => `<label class="plugin-role-row" data-role-name="${escape(role.name.toLowerCase())}">
    <input type="${max === 1 ? 'radio' : 'checkbox'}" name="role" value="${escape(role.id)}" ${initial.includes(role.id) ? 'checked' : ''}>
    ${portrait(role)}<span>${escape(role.name)}</span></label>`).join('');
  openDialog(`<form data-form="plugin-roles"><h2>${escape(title)}</h2>
    <p>${escape(hint)}</p>
    <input type="search" data-role-search autocomplete="off" aria-label="搜索角色卡" placeholder="搜索角色卡">
    <div class="plugin-role-list">${options || '<p class="muted">角色卡库为空，请先创建或导入角色卡。</p>'}</div>
    <p class="muted" data-role-count aria-live="polite"></p>
    <footer><button type="button" data-action="dialog-close">取消</button>
      <button type="submit" class="primary">确认选择</button></footer></form>`);
  const form = editor.querySelector('form');
  const selected = () => form.querySelectorAll('input[name="role"]:checked');
  const updateSelection = () => {
    const count = selected().length;
    form.querySelector('[data-role-count]').textContent = `已选 ${count} / ${max}`;
    form.querySelector('button[type="submit"]').disabled = count < min || count > max;
    for (const option of form.querySelectorAll('input[type="checkbox"]')) option.disabled = count >= max && !option.checked;
  };
  form.addEventListener('change', updateSelection);
  const search = form.querySelector('[data-role-search]');
  search.addEventListener('input', () => {
    const query = search.value.trim().toLowerCase();
    for (const row of form.querySelectorAll('[data-role-name]')) row.hidden = !row.dataset.roleName.includes(query);
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    event.stopPropagation();
    const ids = new Set(Array.from(selected(), input => input.value));
    const cards = data.roles.filter(role => ids.has(role.id));
    if (cards.length < min || cards.length > max) return;
    const button = form.querySelector('button[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    form.removeEventListener('change', updateSelection);
    try {
      await confirm(cards, form);
      if (editor.open && editor.contains(form)) editor.close();
    } catch (error) {
      flash(error.message);
      form.addEventListener('change', updateSelection);
      updateSelection();
    }
  });
  updateSelection();
}

function openPluginRolePicker(plugin) {
  openRolePicker({
    title: '选择参赛角色', initial: plugin.roleIds, min: 3, max: 5,
    hint: `选 3 至 5 张角色卡。确认后，所选角色的名称和设定会交给「${plugin.name}」。`,
    confirm: async (cards, form) => {
      if (embeddedPlugin !== plugin || !plugin.frame.isConnected) return;
      const roleIds = cards.map(role => role.id);
      const portraits = await call('ballArenaPortraits', plugin.url, roleIds).catch(() => []);
      if (embeddedPlugin !== plugin || !plugin.frame.isConnected || !editor.open || !editor.contains(form)) return;
      plugin.roleIds = roleIds;
      plugin.frame.contentWindow.postMessage({
        type: 'mnjs:ball-arena:roles-selected',
        cards: cards.map((role, index) => ({
          name: role.name,
          description: [role.prompt, role.description].filter(Boolean).join('\n').slice(0, 2400),
          portrait: portraits[index] ?? null
        }))
      }, '*');
    }
  });
}

window.addEventListener('message', async event => {
  const plugin = embeddedPlugin;
  if (!plugin?.frame?.isConnected || event.source !== plugin.frame.contentWindow || event.origin !== 'null') return;
  if (event.data === 'mnjs:ball-arena:pick-roles' && !plugin.generating) {
    openPluginRolePicker(plugin);
  }
  if (event.data !== 'mnjs:ball-arena:generate' || plugin.generating || editor.open) return;
  plugin.generating = true;
  const reply = result => {
    if (embeddedPlugin === plugin && plugin.frame.isConnected) {
      plugin.frame.contentWindow.postMessage({ type: 'mnjs:ball-arena:generated', ...result }, '*');
    }
  };
  try {
    reply({ stats: await call('generateBallArenaStats', plugin.url, plugin.roleIds) });
  } catch (error) {
    reply({ error: error.message });
  } finally {
    plugin.generating = false;
  }
});

function filterPlaza(category) {
  const input = view.querySelector('#plaza-search');
  const query = input.value.trim().toLowerCase();
  const filters = view.querySelectorAll('[data-plaza-filter]');
  if (category) {
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.plazaFilter === category));
  }
  const selected = view.querySelector('[data-plaza-filter][aria-pressed="true"]').dataset.plazaFilter;
  let total = 0;
  for (const section of view.querySelectorAll('[data-plaza-group]')) {
    const group = section.dataset.plazaGroup;
    let count = 0;
    for (const tool of section.querySelectorAll('.plaza-tool')) {
      tool.hidden = (selected !== '全部' && selected !== group) ||
        !(group.includes(query) || tool.textContent.trim().toLowerCase().includes(query));
      if (!tool.hidden) count++;
    }
    section.hidden = !count;
    section.querySelector('h2 span').textContent = count;
    total += count;
  }
  view.querySelector('.plaza-results .empty').hidden = total > 0;
  view.querySelector('.page-content').scrollTop = 0;
}

function shelfPage() {
  const tools = `<div class="shelf-content actions list-controls">
      <input type="search" id="shelf-search" aria-label="搜索书名" placeholder="搜索书名" value="${escape(shelfSearchQuery)}">
    </div>`;
  return pageLayout(`<div><h1>书架</h1><p class="muted">自动记住阅读进度，支持 AI 润色章节与 TXT / MD / EPUB 导出</p></div>
    <button type="button" data-page="plaza">‹ 返回应用广场</button>`,
    `<div class="shelf-content" id="shelf-results">${shelfResults()}</div>`, { tools });
}

function shelfResults() {
  const term = shelfSearchQuery.trim().toLowerCase();
  const sortedBooks = data.books.filter(book => book.name.toLowerCase().includes(term))
    .sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)));
  if (!sortedBooks.length) {
    const message = term ? '未找到匹配书名的作品。' : '在对话页选择「导出小说」，作品会出现在这里。';
    return `<div class="empty" role="status">${message}</div>`;
  }
  return `<div class="book-list">${sortedBooks.map(book => {
      const readChap = Math.min(book.chapterCount, (book.lastReadChapter || 0) + 1);
      const pct = book.chapterCount ? Math.round((readChap / book.chapterCount) * 100) : 0;
      return `
      <article class="book-row">
        <div class="book-cover">${roleImage(book.cover, 'portrait-image') || `<span aria-hidden="true">${escape(Array.from(book.name)[0])}</span>`}</div>
        <div class="book-info">
          <div class="book-title-row">
            <h2>${escape(book.name)}</h2>
            ${book.builtin ? '<span class="book-badge builtin">内置教程</span>' : ''}
            ${book.favorite ? '<span class="book-badge fav">★ 收藏</span>' : ''}
          </div>
          ${book.summary ? `<p class="muted">${escape(book.summary)}</p>` : ''}
          <p class="muted">共 ${book.chapterCount} 章 · 读至第 ${readChap} 章（${pct}%）</p>
        <div class="book-progress" aria-hidden="true"><span style="width:${pct}%"></span></div>
        <div class="actions">
          <button class="primary" data-action="novel-open" data-id="${escape(book.id)}">${book.lastReadChapter > 0 ? '继续阅读' : '阅读'}</button>
          <button data-action="listing-flag" data-type="books" data-key="favorite" data-id="${escape(book.id)}" aria-pressed="${Boolean(book.favorite)}">${book.favorite ? '取消收藏' : '收藏'}</button>
          ${book.builtin || book.rouletteId ? '' : `<button data-action="novel-sync" data-id="${escape(book.id)}">${book.sourceId ? '续更' : '关联续更'}</button>`}
          <button data-action="novel-download" data-id="${escape(book.id)}" data-format="txt">TXT</button>
          <button data-action="novel-download" data-id="${escape(book.id)}" data-format="md">MD</button>
          <button data-action="novel-download" data-id="${escape(book.id)}" data-format="epub">EPUB</button>
          ${book.builtin ? '' : `<button data-action="novel-edit" data-id="${escape(book.id)}">编辑</button>
          <button class="danger" data-action="novel-delete" data-id="${escape(book.id)}">删除</button>`}
        </div></div>
      </article>`;
    }).join('')}</div>`;
}

function novelPage() {
  const chapter = readingBook.chapters[chapterIndex];
  const r = data.general?.reader ?? { fontSize: 16, lineHeight: 1.85, theme: 'dark', font: 'sans' };
  const q = novelSearchQuery.trim();
  const matchCount = q ? (chapter.text.toLowerCase().split(q.toLowerCase()).length - 1) : 0;
  return `<header class="page-header"><div class="actions"><button data-page="shelf">‹ 书架</button>
    <h1>${escape(readingBook.name)}</h1></div>
    <div class="actions">
    ${readingBook.builtin ? '' : `<button data-action="novel-polish" ${activeProfile() ? '' : 'disabled'}>AI 润色本章</button>
    <button data-action="novel-chapter-edit">修改章名</button>`}
    <button data-action="novel-download" data-id="${escape(readingBook.id)}" data-format="txt">TXT</button>
    <button data-action="novel-download" data-id="${escape(readingBook.id)}" data-format="md">MD</button>
    <button data-action="novel-download" data-id="${escape(readingBook.id)}" data-format="epub">EPUB</button></div></header>
    <article class="book-reader" data-reader-theme="${escape(r.theme)}" data-reader-font="${escape(r.font)}" style="--reader-size:${r.fontSize}px;--reader-lh:${r.lineHeight}"><nav class="actions reader-nav" aria-label="章节">
      <button data-action="novel-chapter" aria-label="上一章" data-id="${chapterIndex - 1}" ${chapterIndex === 0 ? 'disabled' : ''}><span>上一章</span></button>
      <label>目录 <select id="novel-chapter">${readingBook.chapters.map((item, index) =>
        `<option value="${index}" ${index === chapterIndex ? 'selected' : ''}>${escape(item.title)}</option>`).join('')}</select></label>
      <button data-action="reader-settings" aria-expanded="${readerSettingsOpen}" aria-controls="reader-tools">设置</button>
      <button data-action="novel-chapter" aria-label="下一章" data-id="${chapterIndex + 1}" ${chapterIndex === readingBook.chapters.length - 1 ? 'disabled' : ''}><span>下一章</span></button>
      <div id="reader-tools" class="reader-tools" role="group" aria-label="阅读设置" ${readerSettingsOpen ? '' : 'hidden'}>
        <button data-action="reader-size" data-id="-1" title="缩小字号">A-</button>
        <button data-action="reader-size" data-id="1" title="放大字号">A+</button>
        <select id="reader-theme" aria-label="阅读主题">
          <option value="dark" ${r.theme === 'dark' ? 'selected' : ''}>深色</option>
          <option value="sepia" ${r.theme === 'sepia' ? 'selected' : ''}>护眼</option>
          <option value="paper" ${r.theme === 'paper' ? 'selected' : ''}>纸张</option>
        </select>
        <select id="reader-font" aria-label="阅读字体">
          <option value="sans" ${r.font === 'sans' ? 'selected' : ''}>无衬线</option>
          <option value="serif" ${r.font === 'serif' ? 'selected' : ''}>衬线体</option>
        </select>
        <input type="search" id="novel-search" placeholder="章内搜索" value="${escape(novelSearchQuery)}">
        ${q ? `<span class="muted">${matchCount} 处</span>` : ''}
      </div>
    </nav>
    <section class="chapter-content" aria-labelledby="chapter-title" tabindex="0">
      <h2 id="chapter-title">${escape(chapter.title)}</h2><div class="chapter-text">${chapterText(chapter.text, q)}</div>
    </section></article>`;
}

function cssHelp() {
  return `<details>
  <summary>查看可用选择器和属性</summary>
  <p><code>.assistant</code> 角色气泡　<code>.user</code> 用户气泡　<code>.message-content</code> 双方气泡　<code>.assistant small</code> 角色名　<code>.user small</code> 用户名</p>
  <p><code>.semantic-speech</code> 台词　<code>.semantic-action</code> 动作　<code>.semantic-thought</code> 心声　<code>.semantic-scenery</code> 环境　<code>.semantic-scene</code> 转场　<code>.semantic-event</code> 事件</p>
  <p>使用 <code>.story-box</code> 或 <code>.story-line</code> 时，会同时预览大世界对话框和正文。</p>
  <p>支持颜色、渐变、边框、圆角、阴影、字体、间距和对齐。专属 CSS 优先于预设，不支持外部资源、定位或全局规则。</p>
</details>`;
}

function bubblePreview(previewClass, speaker='角色', theme={}) {
  const previewStyle = themeInlineStyle(theme);
  return `<div class="bubble-preview ${previewClass}" aria-label="对话样式预览" data-assistant-bubble="${bubbleStyle(theme.assistantBubble || data.general?.assistantBubble)}" data-user-bubble="${bubbleStyle(theme.userBubble || data.general?.userBubble)}" ${previewStyle ? `style="${previewStyle}"` : ''}>
  <article class="message assistant"><small>${escape(speaker)}</small><div class="message-content">${dialogueText('次日清晨。\n窗外，雨停了。\n她推开窗。“一起走吧。”\n（终于可以出门了。）\n【事件】收到邀请')}</div></article>
  <article class="message user"><small>你</small><div class="message-content">一起出去走走吧。</div></article>
  <div data-story-preview hidden><small>大世界交谈</small><div class="story-box"><div class="story-line">${dialogueText('“去湖边看看吧。”')}</div></div></div>
</div>`;
}

function cssSources() {
  const roles = data.roles.filter(r=>r.chatTheme?.customCss).map(r=>({
    id:'role:'+r.id,name:r.name,css:r.chatTheme.customCss,fromRole:true
  }));
  return [...data.general.cssPresets,...roles];
}

function cssSourceOptions(includeRoles) {
  const sources = cssSources();
  const group = (name,items)=>items.length ? `<optgroup label="${name}">${items.map(p=>
    `<option value="${escape(p.id)}">${escape(p.name)}</option>`).join('')}</optgroup>` : '';
  return group('内置样式',sources.filter(p=>p.builtin)) +
    group('我的样式',sources.filter(p=>!p.builtin&&!p.fromRole)) +
    (includeRoles ? group('从角色卡另存',sources.filter(p=>p.fromRole)) : '');
}

function cssLibraryPanel() {
  const current = data.general.cssPresets.find(p=>p.id===data.general.activeCssId);
  return `<section class="settings-card css-library">
    <div class="settings-heading"><div><h2>对话 CSS 样式库</h2>
      <p>当前默认 · <strong>${escape(current?.name || '原有气泡')}</strong>。启用专属 CSS 的角色优先使用自己的样式。</p></div>
      <button class="primary" data-action="css-new">＋ 新建样式</button>
    </div>
    <div class="css-library-body">
      <div class="css-picker">
        <label>选择样式预览<select id="css-choice">
          <option value="">原有气泡（不使用全局 CSS）</option>${cssSourceOptions(true)}
        </select></label>
        <div class="actions">
          <button class="primary" data-action="css-activate">设为默认</button>
          <button data-action="css-edit">编辑</button>
          <button data-action="css-copy">另存为</button>
          <button class="danger" data-action="css-delete">删除</button>
        </div>
        <p class="role-css-status" role="status"></p>
      </div>
      ${bubblePreview('css-library-preview')}
    </div>
  </section>`;
}

function selectCssPreview(id=data.general.activeCssId) {
  const panel = view.querySelector('.css-library');
  if (!panel) return;
  const choice = cssSources().find(p=>p.id===id);
  const selected = choice?.id || '';
  panel.querySelector('#css-choice').value = selected;
  const error = window.mnjsRoleCss.apply(panel.querySelector('.css-library-preview'),{customCss:choice?.css},'library');
  const active = selected===data.general.activeCssId;
  const button = action=>panel.querySelector('[data-action="css-'+action+'"]');
  for (const action of ['activate','copy','edit','delete']) button(action).dataset.id = selected;
  const custom = choice && !choice.builtin && !choice.fromRole;
  button('activate').hidden = !!choice?.fromRole;
  button('activate').disabled = active || !!error;
  button('activate').textContent = active ? '当前默认' : choice ? '设为默认' : '停用全局 CSS';
  button('copy').hidden = !choice;
  button('edit').hidden = button('delete').hidden = !custom;
  const status = panel.querySelector('.role-css-status');
  status.classList.toggle('invalid',!!error);
  status.textContent = error || (choice?.fromRole ? '另存为新样式后可全局使用，原角色卡保持不变。'
    : choice?.builtin ? '内置样式可另存为自己的版本。' : active ? '选择其他样式可先预览效果。' : '预览不会改变当前默认样式。');
}

function cssPresetEditor(source,copy=false) {
  const editing = source && !copy;
  const name = editing ? source.name : source ? source.name.slice(0,36)+' 副本' : '';
  openDialog(`<form data-form="css-preset" data-id="${editing ? escape(source.id) : ''}">
    <h2>${editing?'编辑对话样式':copy?'另存为新样式':'新建对话样式'}</h2>
    <label>样式名称<input name="name" required maxlength="40" placeholder="给这套样式起个名字" value="${escape(name)}"></label>
    <div class="css-workspace">
    <div class="role-css-editor">
      <label>对话 CSS<textarea name="css" rows="7" required maxlength="${window.mnjsRoleCss.limit}" spellcheck="false" autocapitalize="off">${escape(source?.css ?? window.mnjsRoleCss.example)}</textarea></label>
      ${cssHelp()}
      <div class="form-error" role="alert"></div>
    </div>
    ${bubblePreview('role-bubble-preview')}
    </div>
    <footer><button type="button" data-action="dialog-close">取消</button>
      <button type="submit" value="save">保存</button><button type="submit" class="primary" value="use">保存并设为默认</button></footer>
  </form>`);
  const form = editor.querySelector('form');
  const input = form.elements.css;
  const update = () => {
    const error = window.mnjsRoleCss.apply(form.querySelector('.role-bubble-preview'),{customCss:input.value},'preview');
    form.querySelector('.form-error').textContent = error ? error + '。预览保留上次有效样式。' : '';
    input.setCustomValidity(error);
  };
  input.addEventListener('input',update);
  update();
  form.elements.name.select();
}

function minePage() {
  const active = activeProfile();
  const general = data.general ?? {};
  const currentTheme = general.appTheme || 'emerald';
  let body = '';

  if (settingsTab === 'appearance') {
    body = `<section class="settings-panel">
      <div class="settings-card">
        <div class="settings-heading"><div><h2>全局应用主题</h2><p>切换整套工作台配色，立即生效并自动保存</p></div></div>
        <div class="app-theme-grid">${appThemeMeta.map(t => `
          <button class="app-theme-card ${currentTheme === t.id ? 'selected' : ''}" data-action="app-theme" data-id="${t.id}" aria-pressed="${currentTheme === t.id}">
            <div class="theme-swatches">${t.swatches.map(c => `<span style="background:${c}"></span>`).join('')}</div>
            <div class="theme-card-title"><strong>${t.name}</strong>${currentTheme === t.id ? '<span class="tag enabled">当前</span>' : ''}</div>
            <p class="muted">${t.desc}</p>
          </button>`).join('')}</div>
      </div>
      ${cssLibraryPanel()}
      <div class="settings-card">
        <div class="settings-heading"><div><h2>通用与对话偏好</h2><p>字号字体、默认气泡、混合记忆轮数与采样参数</p></div>
          <button class="primary" data-action="general-edit">编辑通用设置</button>
        </div>
        <div class="summary-grid">
          <div class="summary-item"><small>界面字体与字号</small><strong>${escape(fontFamilyLabels[general.fontFamily] || '默认')} · ${escape(fontSizeLabels[general.fontSize] || '标准')}</strong></div>
          <div class="summary-item"><small>默认气泡样式</small><strong>角色 ${escape(bubbleLabels[general.assistantBubble] || '经典')} / 用户 ${escape(bubbleLabels[general.userBubble] || '经典')}</strong></div>
          <div class="summary-item"><small>语义渲染</small><strong>${general.semanticRendering !== false ? '开启' : '关闭'}</strong></div>
          <div class="summary-item"><small>混合记忆窗口</small><strong>保留最近 ${general.recentRounds ?? 4} 轮原文</strong></div>
        </div>
      </div>
      <div class="settings-card prompt-card">
        <div class="settings-heading"><div><h2>系统提示词 Skill</h2><p>选择全局生效的 Skill，或导入外部 SKILL.md / TXT / JSON 文件。每段对话也可在「＋ → 提示词 Skill」单独切换。</p></div>
          <div class="actions">
            <button class="prompt-collapse" data-action="prompt-collapse" aria-expanded="${!promptSkillsCollapsed}" aria-controls="prompt-skill-body">${promptSkillsCollapsed ? '展开 Skill 列表' : '收起 Skill 列表'}</button>
            <button data-action="prompt-import">导入 Skill</button>
            <button class="primary" data-action="prompt-new">＋ 新建 Skill</button>
          </div>
        </div>
        <div id="prompt-skill-body" ${promptSkillsCollapsed ? 'hidden' : ''}>
        ${general.promptPresets.length ? `<div class="profile-list prompt-list">${general.promptPresets.map(preset => {
          const active = preset.text === general.prompt;
          const id = escape(preset.id);
          const detail = preset.builtin ? '' : (preset.description || `${preset.text.slice(0, 120)}${preset.text.length > 120 ? '…' : ''}`);
          return `<article class="profile${active ? ' selected' : ''}">
            <div class="profile-title"><h3>${escape(preset.name)}</h3>${active ? '<span class="tag enabled">全局使用中</span>' : ''}</div>
            ${detail ? `<div class="profile-details">${escape(detail)}</div>` : ''}
            <div class="profile-actions">
              <button class="${active ? '' : 'primary'}" data-action="${active ? 'prompt-disable' : 'prompt-use'}" data-id="${id}">${active ? '停用' : '使用'}</button>
              <button data-action="prompt-edit" data-id="${id}">编辑</button>
              ${preset.builtin ? '' : `<button class="danger" data-action="prompt-delete" data-id="${id}">删除</button>`}
            </div></article>`;
        }).join('')}</div>` : '<p class="muted">尚未保存 Skill。可以新建或导入不同的文风、视角或叙事规则。</p>'}
        </div>
      </div>
    </section>`;
  } else if (settingsTab === 'models') {
    body = `<section class="settings-panel">
      <div class="settings-card">
        <div class="settings-heading"><div><h2>对话模型</h2><p>支持 OpenAI 兼容、Responses 与 Anthropic 接口，密钥经系统加密保存</p></div>
          <div class="actions"><button data-action="profile-help">配置说明</button>
          <button class="primary" data-action="profile-new" ${generation ? 'disabled' : ''}>＋ 新增配置</button></div>
        </div>
        <div class="active-bar"><span class="signal ${active ? 'connected' : ''}"></span><span>${active ? '全局配置 · ' + escape(active.name) : '未设全局模型'}</span>
        ${active ? `<button data-action="offline" ${generation ? 'disabled' : ''}>停用全局配置</button>` : ''}</div>
        <p class="muted">在对话工具栏的「＋ → AI 配置」中可单独指定模型，切换全局配置不会影响这些对话。</p>
        <p class="muted">用量按配置在本机累计，包含对话、记忆整理、游戏、格式修复和连接测试。仅统计服务商回传的 Token。缓存命中率按回传缓存数据的请求汇总，用命中 Token 除以对应输入 Token。</p>
        ${generation ? '<p class="muted">生成期间可以测试连接，配置修改将在生成结束后恢复。</p>' : ''}
        <div class="profile-list">${data.profiles.map(profile => {
          const enabled = profile.id === data.activeId;
          const test = tests.get(profile.id);
          const disabled = generation ? 'disabled' : '';
          return `<article class="profile"><div class="profile-title"><h3>${escape(profile.name)}</h3><span class="tag ${enabled ? 'enabled' : ''}">${enabled ? '全局配置' : '已保存'}</span></div>
            <div class="profile-details">${escape(formats[profile.format])} · ${escape(profile.model)} · 密钥${profile.hasApiKey ? '已配置' : '未配置'}</div>
            <div class="profile-url">${escape(profile.url)}</div>
            <div class="profile-usage" data-usage-id="${escape(profile.id)}">${profileUsage(profile.usage)}</div>
            <div class="profile-actions"><button data-action="profile-enable" data-id="${profile.id}" ${enabled || generation ? 'disabled' : ''}>启用</button>
            <button data-action="profile-test" data-id="${profile.id}" ${test?.busy ? 'disabled' : ''}>${test?.busy ? '测试中…' : '测试连接'}</button>
            <button data-action="profile-edit" data-id="${profile.id}" ${disabled}>编辑</button>
            <button class="danger" data-action="profile-delete" data-id="${profile.id}" ${disabled}>删除</button></div>
            ${test && !test.busy ? `<p class="test-result ${test.ok ? 'success' : 'failure'}" role="status">${escape(test.text)}</p>` : ''}</article>`;
        }).join('') || '<div class="empty">还没有模型配置。新增并启用一个模型后即可生成回复。</div>'}</div>
      </div>
      ${art.settings()}
      <div class="settings-card">
        <div class="settings-heading"><div><h2>语音模型（TTS）</h2>
          <p>${general.ttsMode === 'api'
            ? `OpenAI 兼容接口 · ${escape(general.ttsModel)} · 音色 ${escape(general.ttsVoice)}`
            : '系统语音（免配置）'}</p></div>
          <button class="primary" data-action="tts-edit">编辑语音模型</button>
        </div>
      </div>
    </section>`;
  } else if (settingsTab === 'personas') {
    body = `<section class="settings-panel">
      <div class="settings-card">
        <div class="settings-heading"><div><h2>用户人设（Persona）</h2><p>创建「我是谁」的身份设定，开启新对话时可一键带入</p></div>
          <div class="actions"><button class="primary" data-action="persona-new">＋ 新增人设</button></div>
        </div>
        <div class="profile-list">${(data.personas ?? []).map(persona => {
          const isDefault = persona.id === data.activePersonaId;
          return `<article class="profile"><div class="profile-title"><h3>${escape(persona.name)}</h3><span class="tag ${isDefault ? 'enabled' : ''}">${isDefault ? '默认人设' : '备用'}</span></div>
            <div class="profile-details">${escape(persona.description.slice(0, 180))}</div>
            <div class="profile-actions">
              <button data-action="persona-activate" data-id="${escape(persona.id)}" ${isDefault ? 'disabled' : ''}>设为默认</button>
              <button data-action="persona-edit" data-id="${escape(persona.id)}">编辑</button>
              <button class="danger" data-action="persona-delete" data-id="${escape(persona.id)}">删除</button>
            </div></article>`;
        }).join('') || '<div class="empty">还没有用户人设。点击右上角「新增人设」即可创建。</div>'}</div>
      </div>
    </section>`;
  } else {
    body = `<section class="settings-panel">
      <div class="data-cards">
        <article class="settings-card">
          <h3>导出工作区备份</h3>
          <p class="muted">将角色卡、对话、书架、人设与关联图片打包为单个备份文件（自动排除加密 API Key）。</p>
          <div class="actions"><button class="primary" data-action="backup-export">导出备份</button></div>
        </article>
        <article class="settings-card">
          <h3>导入工作区备份</h3>
          <p class="muted">从备份 JSON 恢复数据，支持按 ID 合并或整体替换，不会覆盖本机模型密钥。</p>
          <div class="actions"><button data-action="backup-import">导入备份</button></div>
        </article>
        <article class="settings-card">
          <h3>清理冗余资源</h3>
          <p class="muted">扫描并删除角色卡、会话与书架不再引用的孤儿图片和旧自定义音频，释放空间。</p>
          <div class="actions"><button data-action="images-cleanup">立即清理</button></div>
        </article>
      </div>
    </section>`;
  }

  const tools = `<nav class="settings-tabs" role="tablist" aria-label="设置分类">${settingsTabs.map(t => `
      <button role="tab" aria-selected="${settingsTab === t.id}" class="settings-tab ${settingsTab === t.id ? 'active' : ''}" data-action="settings-tab" data-id="${t.id}">${t.label}</button>`).join('')}</nav>`;
  return pageLayout(`<div><h1>设置</h1><p class="muted">外观主题、模型服务、用户人设与数据维护</p></div>`, body, { tools });
}

function openDialog(content) {
  editor.innerHTML = content;
  if (!editor.open) editor.showModal();
  editor.querySelector('input, textarea, select, button')?.focus();
}

function messageMenu(index) {
  const session = data.sessions.find(item => item.id === sessionId);
  const message = session?.messages[index];
  if (page !== 'chat' || editor.open || (!message && !(index === -1 && session?.character?.greeting))) return;
  const replyIndex = message?.role === 'user' ? index + 1 : index;
  const canRegenerate = session.messages[replyIndex]?.role === 'assistant' && session.messages[replyIndex - 1]?.role === 'user';
  const earlier = replyIndex < session.messages.length - 1;
  const end = earlier ? (message?.role === 'user' ? index : index + 1) : session.messages.length - 2;
  const canRewind = canRegenerate || (index === -1 && session.messages.length > 0);
  const active = chatProfile(session);
  openDialog(`<div><h2>消息操作</h2><div class="actions">
    <button data-action="message-art" data-id="${index}">生成插画</button>
    ${canRegenerate && !earlier ? `<button data-action="message-continue" ${generation || !active || session.recovery ? 'disabled' : ''}>续写</button>` : ''}
    ${canRegenerate ? `<button data-action="message-regenerate" data-id="${replyIndex}" ${generation || !active ? 'disabled' : ''}>${earlier ? '分出新对话并重新生成' : '重新生成'}</button>` : ''}
    ${canRegenerate ? `<button data-action="message-rewrite" data-id="${replyIndex}" ${generation || !active ? 'disabled' : ''}>定向重新生成</button>` : ''}
    ${canRegenerate && message?.role === 'user' ? `<button data-action="message-edit" data-id="${index}" ${generation || !active ? 'disabled' : ''}>编辑并重试</button>` : ''}
    <button data-action="message-branch" data-id="${index}">分出新对话</button>
    ${canRewind ? `<button data-action="message-rewind" data-id="${end}"
      ${generation?.id === session.id || session.recovery ? 'disabled' : ''}>${!earlier ? '删除末轮' : message?.role === 'user' ? '回退到本轮之前' : '回退到这里'}</button>` : ''}</div>
    ${canRegenerate && !active ? '<p class="muted">启用模型后可重新生成回复。</p>' : ''}
    ${message?.role === 'user' ? '<p class="muted">分出新对话时，这条消息将作为新对话的草稿。</p>' : ''}
    <footer><button data-action="dialog-close">取消</button></footer></div>`);
}

const chatOptionLabels = {
  reasoningEffort: ['推理强度', { auto: '自动', none: '关闭', low: '低', medium: '中', high: '高' }],
  showStats: ['回复统计', { off: '隐藏', on: '显示' }]
};

function chatOptionFields(options = {}, inherit = false) {
  const { narrativeFields, numericFields } = data.chatFields;
  const select = key => {
    const [label, choices] = chatOptionLabels[key] ?? narrativeFields[key];
    return `<label>${label}<select name="${key}">
      ${inherit ? '<option value="">跟随模型</option>' : ''}
      ${Object.entries(choices).map(([value,title]) =>
        `<option value="${value}" ${options[key] === value ? 'selected' : ''}>${title}</option>`).join('')}
    </select></label>`;
  };
  const number = key => {
    const [label,min,max] = numericFields[key];
    const step = ['maxTokens','loreBudget','loreCooldown'].includes(key) ? 1 : 0.01;
    return `<label>${label}<input type="number" name="${key}" min="${min}" max="${max}" step="${step}" value="${escape(options[key] ?? '')}"></label>`;
  };
  const group = (name,body) => `<details class="chat-group"><summary>${name}</summary><div class="chat-options">${body}</div></details>`;
  return `<fieldset class="chat-options"><legend>${inherit ? '本次对话设置' : '对话默认设置'}</legend>
    ${Object.keys(chatOptionLabels).map(select).join('')}
    <small class="effort-hint"></small>
    <small>回复统计显示实际输入、输出、缓存命中和耗时。隐藏后仍可在记忆管理查看末轮用量。缺少回传数据时显示「—」。</small>
  </fieldset>
  ${group('叙事风格与长度', `
    ${['style','lengthMode'].map(select).join('')}
    <div class="reply-limits manual-limits" hidden>
      <label>最少字数<input type="number" min="1" max="16000" name="minReply" value="${escape(options.minReply ?? '')}"></label>
      <label>最多字数<input type="number" min="1" max="16000" name="maxReply" value="${escape(options.maxReply ?? '')}"></label>
    </div>
    <small>日常聊天以对白为主，小说叙事侧重动作和因果。自适应根据当前内容调整篇幅。自定义字数可覆盖全局限制，留空即不限制。</small>
    ${['inner','scenery','pace','agency'].map(select).join('')}
    <small>角色可以主动推进剧情，同时把你的台词与行动留给你。对话工具栏「剧情推进」可单独调整这两项。</small>`)}
  ${group('智能防重复', `
    ${select('variety')}
    <small>在本地检查最近几轮回复的措辞与剧情，例如重复邀约、反复确认。只随本轮发送提醒，不自动重试。</small>
    ${['openings','endings','paragraphs','questions','appearance'].map(select).join('')}`)}
  ${group('开场白与世界书', `
    ${select('greetingMode')}${select('loreMode')}${number('loreBudget')}${number('loreCooldown')}
    <small>首次整理时提取开场事实，未得到摘要前保留原文。世界书优先匹配本次输入，再按优先级排序。预算为 0 时不注入。冷却只限制历史命中。</small>`)}
  ${group('采样参数', `
    ${['temperature','topP','maxTokens'].map(number).join('')}
    <small>留空跟随${inherit ? '模型' : '全局'}设置。仅影响对话及重新生成。</small>
    ${['frequencyPenalty','presencePenalty','repetitionPenalty'].map(number).join('')}
    <small class="penalty-note"></small>`)}
  <button type="button" class="reset-chat-options">${inherit?'全部跟随模型':'恢复对话默认值'}</button>`;
}

function bindChatOptions(form) {
  const fields = form.elements;
  const inherit = form.dataset.form === 'session-profile';
  const { narrativeFields, numericFields } = data.chatFields;
  const choices = { ...chatOptionLabels, ...narrativeFields };
  function sync() {
    const profile = inherit ? activeProfile(fields.profileId.value) : null;
    const model = inherit ? profile?.model : fields.model.value.trim();
    const chat = (inherit ? profile?.format : fields.format.value) === 'chat';
    if (inherit) {
      fields.sceneEvery.disabled = !fields.sceneProfileId.value;
      const session = data.sessions.find(s => s.id === form.dataset.id);
      const custom = (fields.style.value || profile?.chatOptions?.style || (session?.character ? 'natural' : 'custom')) === 'custom';
      for (const [key, [, labels]] of Object.entries(choices)) {
        const current = labels[profile?.chatOptions?.[key]] || (key === 'agency' && custom ? labels.off : Object.values(labels)[0]);
        fields.namedItem(key).options[0].textContent = '跟随 · ' + current;
      }
    }
    const limits = form.querySelector('.manual-limits');
    limits.hidden = fields.lengthMode.value !== 'manual';
    for (const input of limits.querySelectorAll('input')) input.disabled = limits.hidden;
    for (const key of Object.keys(numericFields)) {
      const input = fields.namedItem(key);
      input.placeholder = String(profile?.chatOptions?.[key] ?? data.general[key] ?? ({ loreCooldown:0, loreBudget:8000 })[key] ?? '服务商默认');
      if (key.endsWith('Penalty')) input.disabled = !chat;
    }
    form.querySelector('.penalty-note').textContent = chat
      ? '惩罚参数仅在填值时启用。部分中转站不支持，尤其是 repetition_penalty；遇到参数错误请清空。'
      : '惩罚参数仅用于 Chat Completions 兼容接口。';
    const effort = fields.reasoningEffort.value || profile?.chatOptions?.reasoningEffort || 'auto';
    const incompatible = effort === 'none' && /\bgrok-4\.[567](?:\b|$)/i.test(model || '');
    fields.reasoningEffort.setCustomValidity(incompatible ? '此 Grok 型号不支持关闭推理，请选择低或自动。' : '');
    const hint = form.querySelector('.effort-hint');
    hint.classList.toggle('failure', incompatible);
    hint.textContent = incompatible ? '此 Grok 型号不支持关闭推理，请选「低」或「自动」。'
      : '推理强度取决于模型支持。追求速度可尝试「低」，不支持时选「自动」。';
  }
  form.querySelector('.reset-chat-options').addEventListener('click', () => {
    for (const key of Object.keys(choices)) fields.namedItem(key).selectedIndex = 0;
    for (const key of [...Object.keys(numericFields),'minReply','maxReply']) fields.namedItem(key).value = '';
    sync();
  });
  form.addEventListener('change', sync);
  fields.model?.addEventListener('input', sync);
  sync();
}

function collectChatOptions(values) {
  const { narrativeFields, numericFields } = data.chatFields;
  const keys = [...Object.keys(chatOptionLabels),...Object.keys(narrativeFields),...Object.keys(numericFields),'minReply','maxReply'];
  return Object.fromEntries(keys.map(key => [key, values[key]]));
}

function sessionProfileEditor(id) {
  const session = data.sessions.find(item => item.id === id);
  if (!session) return;
  const global = activeProfile();
  const unavailable = session.profileId && !chatProfile(session);
  const scene = session.storyBackground;
  openDialog(`<form data-form="session-profile" data-id="${escape(id)}">
    <h2>AI 配置</h2>
    ${unavailable ? '<p class="muted">原模型接口已停用，请重新选择配置并保存。</p>' : ''}
    <label>本次对话的模型<select name="profileId" aria-describedby="session-profile-help">
      <option value="">跟随全局 · ${global ? escape(global.name + ' · ' + global.model) : '离线'}</option>
      ${data.profiles.map(profile => `<option value="${escape(profile.id)}" ${profile.id === session.profileId ? 'selected' : ''}>${escape(profile.name)} · ${escape(profile.model)}</option>`).join('')}
    </select></label>
    <small id="session-profile-help">${data.profiles.length
      ? '仅影响这段对话的回复、重新生成和记忆整理。切换后，后续请求会将相关上下文发送给所选模型。'
      : '还没有保存的模型，请先到设置中新增模型配置。'}</small>
    <fieldset class="chat-options"><legend>背景图片随剧情切换</legend>
      <label>绘图模型<select name="sceneProfileId" ${data.artProfiles.length ? '' : 'disabled'}>
        <option value="">关闭 · 使用原背景</option>
        ${data.artProfiles.map(p => `<option value="${escape(p.id)}" ${scene?.profileId === p.id ? 'selected' : ''}>${escape(p.name)} · ${escape(p.model)}</option>`).join('')}
      </select></label>
      <label>生成间隔（轮）<input name="sceneEvery" type="number" inputmode="numeric" min="1" max="999" step="1" required value="${scene?.every ?? 3}"></label>
      ${data.artProfiles.length ? `<small>选择绘图模型后，每 1～999 轮生成一张。重新生成回复不计轮数。成功后仅切换本对话背景，插画也会显示在回复下方并保存到画廊。</small>
      <small>角色名、外貌和最近的对话片段会发送给所选绘图服务，每次生成可能收费。</small>`
      : '<small>请先点击「管理模型」，在「绘图模型」中添加配置。</small>'}
    </fieldset>
    ${chatOptionFields(session.chatOptions, true)}
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="model-settings">管理模型</button>
      <button type="button" data-action="dialog-close">取消</button>
      <button class="primary" type="submit" ${data.profiles.length || data.artProfiles.length ? '' : 'disabled'}>保存</button></footer>
  </form>`);
  bindChatOptions(editor.querySelector('form'));
}

function sessionProgressionEditor(id) {
  const session = data.sessions.find(s => s.id === id);
  if (!session) return;
  const model = chatProfile(session)?.chatOptions ?? {};
  const custom = (session.chatOptions?.style ?? model.style ?? (session.character ? 'natural' : 'custom')) === 'custom';
  const descriptions = {
    pace: {
      auto: '由当前情境和叙事模式决定节奏。',
      wait: '角色只回应眼前的事，等你决定下一步，不自行转场。',
      slow: '角色可以提议或透露一点线索，先等你回应。',
      medium: '角色主动做一件事，写出直接结果后轮到你。',
      fast: '角色可以主动引入变化，推进到下一个需要你选择的节点。'
    },
    agency: {
      on: '你的台词、动作和感受都由你写。角色提出邀请后会等你答复。',
      minor: '你写了“我推门进去”，可以补写进门的细节，不能替你决定去找谁。',
      coauthor: '允许顺着你的意图补写日常动作和简短对白。重要承诺、亲密接触和关系变化仍由你决定。',
      off: '不追加代写限制，沿用已有的提示词和角色设定。'
    }
  };
  const defaults = { pace: model.pace ?? 'auto', agency: model.agency ?? (custom ? 'off' : 'on') };
  function group(key) {
    const [label, choices] = data.chatFields.narrativeFields[key];
    const selected = session.chatOptions?.[key] ?? '';
    const entries = [['', '跟随模型 · ' + choices[defaults[key]]], ...Object.entries(choices)];
    return `<fieldset aria-describedby="hint-${key}"><legend>${label}</legend>
      <div class="progression-choices">${entries.map(([value, title]) =>
        `<label><input type="radio" name="${key}" value="${value}" ${selected === value ? 'checked' : ''}>${title}</label>`).join('')}</div>
      <p class="muted" aria-live="polite" id="hint-${key}"></p></fieldset>`;
  }
  openDialog(`<form data-form="session-progression" data-id="${escape(id)}">
    <h2>剧情推进</h2>
    <p class="muted">只对本段对话生效，从下次发送或重新生成开始。不会自动发消息。</p>
    ${group('pace')}${group('agency')}
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button>
      <button class="primary" type="submit">保存</button></footer>
  </form>`);
  const form = editor.querySelector('form');
  function describe() {
    for (const key of ['pace', 'agency']) {
      form.querySelector('#hint-' + key).textContent = descriptions[key][form.elements[key].value || defaults[key]];
    }
  }
  form.addEventListener('change', describe);
  describe();
}

function sessionPromptEditor(id) {
  const session = data.sessions.find(item => item.id === id);
  if (!session) return;
  const { prompt, promptPresets } = data.general;
  const global = promptPresets.find(p => p.text === prompt);
  const selected = session.promptPresetId;
  openDialog(`<form data-form="session-prompt" data-id="${escape(id)}">
    <h2>提示词 Skill</h2>
    <label>本次对话使用<select name="promptPresetId">
      <option value="global">跟随全局 · ${global ? escape(global.name) : '未启用'}</option>
      <option value="off" ${selected === '' ? 'selected' : ''}>仅此对话停用</option>
      ${promptPresets.map(p => `<option value="preset:${escape(p.id)}" ${selected === p.id ? 'selected' : ''}>${escape(p.name)}</option>`).join('')}
    </select></label>
    <div class="session-prompt-preview" aria-live="polite" tabindex="0"></div>
    <p class="muted">单独选择的 Skill 会替代全局 Skill，从下一次发送或重新生成时生效。对话的前置提示词保持不变。</p>
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="prompt-settings">管理 Skill</button>
      <button type="button" data-action="dialog-close">取消</button>
      <button type="submit" class="primary">保存</button></footer>
  </form>`);
  const select = editor.querySelector('[name="promptPresetId"]');
  const preview = editor.querySelector('.session-prompt-preview');
  function showPreview() {
    const preset = select.value === 'global' ? global : promptPresets.find(p => 'preset:' + p.id === select.value);
    if (preset?.builtin) preview.textContent = preset.name;
    else preview.textContent = preset?.text || (select.value === 'off' ? '本次对话不使用系统提示词 Skill。' : '当前全局未启用系统提示词 Skill。');
    preview.scrollTop = 0;
  }
  select.addEventListener('change', showPreview);
  showPreview();
}

function sessionDetails(id) {
  const session = data.sessions.find(item => item.id === id);
  if (!session) return;
  openDialog(`<form data-form="session-details" data-id="${escape(id)}">
    <h2>管理对话</h2>
    <label>对话名称<input name="title" maxlength="80" value="${escape(session.title)}" placeholder="${escape(sessionTitle(session).slice(0, 70))}"></label>
    <label>标签<input name="tags" maxlength="400" value="${escape(tagText(session))}" placeholder="用逗号分隔"></label>
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">保存</button></footer>
  </form><div class="actions session-flags">${listingButtons('sessions', session)}</div>`);
}

function messageEditor(index) {
  const session = data.sessions.find(item => item.id === sessionId);
  const message = session?.messages[index];
  if (message?.role !== 'user') return;
  openDialog(`<form data-form="message-edit" data-id="${index}">
    <h2>编辑消息</h2><label>消息<textarea name="text" rows="6" maxlength="16000" required>${escape(message.text)}</textarea></label>
    ${index + 1 < session.messages.length - 1 ? '<p class="muted">修改后的消息将在新对话中发送。</p>' : ''}
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">重新生成</button></footer>
  </form>`);
}

function messageVersions(index) {
  const session = data.sessions.find(item => item.id === sessionId);
  const reply = session?.messages[index];
  if (!reply?.variants?.length) return;
  const active = reply.activeVariant ?? 0;
  const userText = session.messages[Number(index) - 1]?.text;
  openDialog(`<form data-form="reply-version" data-id="${index}">
    <h2>选择回复</h2><fieldset class="reply-options"><legend>回复候选</legend>
    ${reply.variants.map((variant, version) => `<label class="reply-option"><input type="radio" name="variant" value="${version}" ${version === active ? 'checked' : ''}>
      <span><strong>回复 ${version + 1}${version === active ? '（当前）' : ''}</strong>
      ${variant.userText !== undefined && variant.userText !== userText ? `<span class="muted reply-option-text">原消息 · ${escape(variant.userText)}</span>` : ''}
      <span class="reply-option-text">${escape(variant.text)}</span></span></label>`).join('')}</fieldset>
    ${Number(index) < session.messages.length - 1 ? '<p class="muted">切换早期回复会创建一条新对话。</p>' : ''}
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">使用此回复</button></footer>
  </form>`);
}

function rewriteEditor(index) {
  const session = data.sessions.find(s=>s.id===sessionId);
  const earlier = Number(index) < session.messages.length - 1;
  openDialog(`<form data-form="message-rewrite" data-id="${index}">
    <h2>定向重新生成</h2>
    <label>改写方式<select name="mode">
      <option value="rephrase">换一种表达</option><option value="plot">换一种剧情发展</option>
      <option value="concise">减少冗长描写</option><option value="detail">增加细节</option>
      <option value="character">加强角色性格</option><option value="custom">自定义要求</option>
    </select></label>
    <div class="rewrite-custom" hidden><label>本次要求<textarea name="text" rows="4" maxlength="1000"
      placeholder="例如：直接从对白开始，结尾不要提问。"></textarea></label></div>
    <p class="muted">本次会将原稿（最多 4000 字）交给当前模型。改写要求仅用于本次，原回复保留在候选中。${earlier?'这条消息会先分出新对话。':''}</p>
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button type="submit" class="primary">重新生成</button></footer>
  </form>`);
  const form = editor.querySelector('form');
  form.elements.mode.addEventListener('change', () => {
    const custom = form.elements.mode.value === 'custom';
    form.querySelector('.rewrite-custom').hidden = !custom;
    form.elements.text.required = custom;
    if (custom) form.elements.text.focus();
  });
}

async function regenerateMessage(replyIndex, replacement, rewrite) {
  if (generation) throw new Error('已有会话正在生成');
  const session = data.sessions.find(item => item.id === sessionId);
  if (session.recovery && replyIndex === session.messages.length - 1) throw new Error('请先处理本轮暂存回复');
  const pending = { id: session.id };
  failedReply = null;
  generation = pending;
  try {
    if (replyIndex === session.messages.length - 1) {
      await call('regenerate', session.id, replyIndex, replacement, rewrite);
    } else {
      const id = await call('branchSession', session.id, replyIndex);
      pending.id = id;
      sessionId = id;
      await refresh();
      go('chat');
      await call('regenerate', id, replyIndex, replacement, rewrite);
    }
    if (page === 'chat' && generation === pending) updateChat();
  } catch (error) {
    if (generation === pending) generation = null;
    if (page === 'chat') updateChat();
    throw error;
  }
}

function applyTypography(element, settings) {
  element.dataset.fontSize = settings?.fontSize ?? 'default';
  element.dataset.fontFamily = settings?.fontFamily ?? 'default';
}

function setPromptSkillsCollapsed(collapsed) {
  promptSkillsCollapsed = Boolean(collapsed);
  try { localStorage.setItem('mnjs-prompt-skills-collapsed', promptSkillsCollapsed ? '1' : '0'); } catch {}
  const body = view.querySelector('#prompt-skill-body');
  if (!body) return;
  body.hidden = promptSkillsCollapsed;
  const toggle = view.querySelector('.prompt-collapse');
  if (toggle) {
    toggle.setAttribute('aria-expanded', String(!promptSkillsCollapsed));
    toggle.textContent = promptSkillsCollapsed ? '展开 Skill 列表' : '收起 Skill 列表';
  }
}

function promptEditor(preset = {}) {
  const active = preset.text === data.general.prompt;
  openDialog(`<form data-form="prompt-preset" data-id="${escape(preset.id)}">
    <h2>${preset.id ? '编辑' : '新建'} Skill</h2>
    <label>名称<input name="name" maxlength="80" placeholder="例如：古风权谋 / 日常轻喜剧" value="${escape(preset.name)}" ${preset.builtin ? 'readonly' : ''} required></label>
    ${preset.builtin ? '' : `<label>简介（可选）<input name="description" maxlength="200" placeholder="简短描述这个 Skill 的风格或适用场景" value="${escape(preset.description || '')}"></label>`}
    <label>Skill 内容<textarea name="text" rows="10" maxlength="24000" required>${escape(preset.text)}</textarea></label>
    <p class="muted">${preset.id ? '保存更改会同步更新使用此 Skill 的对话。' : ''}${active ? '当前全局正在使用此 Skill。' : '保存并使用会将此 Skill 设为全局系统提示词。'}</p>
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button>
      ${active ? '' : '<button type="submit">保存</button>'}
      <button class="primary" type="submit" value="use">${active ? '保存更改' : '保存并使用'}</button>
    </footer>
  </form>`);
}

function importSkillPicker() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.md,.txt,.json';
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 256 * 1024) { flash('Skill 文件不能超过 256 KB'); return; }
    try {
      const content = await file.text();
      const result = await call('importSkill', { name: file.name, content, activate: true });
      await refresh();
      render();
      flash(result.existed ? `Skill「${result.name}」已存在，已切换使用` : `已导入并启用 Skill「${result.name}」`);
    } catch (error) {
      flash(`导入 Skill 失败：${error.message}`);
    }
  });
  input.click();
}

function ttsEditor() {
  const general = data.general;
  openDialog(`<form data-form="tts">
    <h2>语音模型（TTS）</h2>
    <label>朗读方式<select name="ttsMode">
      <option value="system">系统语音（免配置）</option>
      <option value="api" ${general.ttsMode === 'api' ? 'selected' : ''}>OpenAI 兼容接口</option>
    </select></label>
    <fieldset>
      <label>TTS 接口地址<input name="ttsUrl" type="url" value="${escape(general.ttsUrl)}" maxlength="2048" placeholder="https://api.openai.com/v1/audio/speech"></label>
      <p class="muted">地址留空时沿用全局模型地址，自动补全 /audio/speech。</p>
      <label>TTS 模型<input name="ttsModel" value="${escape(general.ttsModel ?? 'tts-1')}" maxlength="120" placeholder="tts-1"></label>
      <label>默认音色<input name="ttsVoice" value="${escape(general.ttsVoice ?? 'alloy')}" maxlength="100" placeholder="如 alloy / Xiaoxiao"></label>
      <label>TTS API Key<input name="ttsKey" type="password" maxlength="4096" autocomplete="off" placeholder="${general.hasTtsKey ? '已配置，留空保留' : '留空则沿用全局模型密钥'}"></label>
    </fieldset>
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">保存设置</button></footer>
  </form>`);
  const mode = editor.querySelector('[name="ttsMode"]');
  const fields = editor.querySelector('fieldset');
  function updateFields() {
    fields.hidden = fields.disabled = mode.value !== 'api';
  }
  mode.addEventListener('change', updateFields);
  updateFields();
}

function generalEditor() {
  const general = data.general;
  openDialog(`<form data-form="general">
    <h2>通用设置</h2>
    <div class="reply-limits">
      ${[['fontSize', '字号', fontSizeLabels], ['fontFamily', '字体', fontFamilyLabels]].map(([key, label, options]) => `
        <label>${label}<select name="${key}">${Object.entries(options).map(([value, name]) =>
          `<option value="${value}" ${value === general[key] ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`).join('')}
    </div>
    <p class="typography-preview" aria-label="字体预览">文字预览 · 今天想聊点什么？ MNJS</p>
    <label>当前系统 Skill<select id="prompt-choice">
      <option value="">不使用</option>
      ${general.promptPresets.map(p => `<option value="${escape(p.id)}" ${p.text === general.prompt ? 'selected' : ''}>${escape(p.name)}</option>`).join('')}
      <option value="draft" hidden>自定义 Skill</option>
    </select></label>
    <label>Skill 内容<textarea name="prompt" rows="6" maxlength="24000">${escape(general.prompt)}</textarea></label>
    <p class="muted">保存设置后生效。直接修改内容会另存为新 Skill，可在「外观与通用 → 系统提示词 Skill」中管理或导入。</p>
    <div class="reply-limits">
      <label>最小回复字数<input name="minReply" type="number" min="1" max="16000" step="1" value="${general.minReply ?? ''}"></label>
      <label>最大回复字数<input name="maxReply" type="number" min="1" max="16000" step="1" value="${general.maxReply ?? ''}"></label>
    </div>
    <label>回复字数限制<select name="replyLimitMode">
      <option value="strict">严格限制 · 超出范围先暂存</option>
      <option value="soft" ${general.replyLimitMode === 'soft' ? 'selected' : ''}>尽量遵守 · 超出范围也接受</option>
    </select></label>
    <p class="muted">留空表示该项不限制。字数只计算对话内容。</p>
    <div class="reply-limits">
      <label>保留最近原文轮数<input name="recentRounds" type="number" min="0" max="20" step="1" value="${general.recentRounds ?? 4}"></label>
      <label>最大输出 Token<input name="maxTokens" type="number" min="64" max="32768" step="1" value="${general.maxTokens ?? ''}" placeholder="默认"></label>
    </div>
    <div class="reply-limits">
      <label>Temperature（0–2）<input name="temperature" type="number" min="0" max="2" step="0.05" value="${general.temperature ?? ''}" placeholder="默认"></label>
      <label>Top-P（0–1）<input name="topP" type="number" min="0" max="1" step="0.05" value="${general.topP ?? ''}" placeholder="默认"></label>
    </div>
    <div class="reply-limits">
      <label>上下文窗口（Token）<input name="contextWindow" type="number" min="4000" max="2000000" step="1000" required value="${general.contextWindow ?? 1000000}"></label>
      <label>自动压缩记忆<select name="autoCompact">
        <option value="true" ${general.autoCompact !== false ? 'selected' : ''}>开启（达 70% 自动压缩）</option>
        <option value="false" ${general.autoCompact === false ? 'selected' : ''}>关闭（仅手动整理）</option>
      </select></label>
    </div>
    <p class="muted">先发送固定设定、分层记忆和历史对话，再附上本轮触发的世界书、写作提示和用户输入。预留回复空间后，从最近一轮向前保留完整对话。开启自动压缩时，占用达到 70% 或未整理原文超出预算会触发后台整理。</p>
    <div class="reply-limits">
      ${[['assistantBubble', '角色消息样式'], ['userBubble', '用户消息样式']].map(([key, label]) => `
        <label>${label}<select name="${key}">${Object.entries(bubbleLabels).map(([value, name]) =>
          `<option value="${value}" ${value === bubbleStyle(general[key]) ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`).join('')}
    </div>
    <label>语义渲染<select name="semanticRendering">
      <option value="true" ${general.semanticRendering !== false ? 'selected' : ''}>开启 · 区分台词、动作与心声</option>
      <option value="false" ${general.semanticRendering === false ? 'selected' : ''}>关闭 · 原有排版</option>
    </select></label>
    <p class="muted">适用于角色聊天与大世界交谈。在本地识别常见写法，也支持【环境】【场景】【系统】等标记。只改变显示，保留消息原文。</p>
    <div class="bubble-preview" aria-label="聊天样式预览" data-assistant-bubble="${bubbleStyle(general.assistantBubble)}" data-user-bubble="${bubbleStyle(general.userBubble)}">
      <article class="message assistant"><small>角色</small><div>${dialogueText(dialogueExample)}</div></article>
      <article class="message user"><small>你</small><div>好，再坐一会儿。</div></article>
    </div>
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">保存设置</button></footer>
  </form>`);
  applyTypography(editor.querySelector('.typography-preview'), general);
  const choice = editor.querySelector('#prompt-choice');
  const text = editor.querySelector('[name="prompt"]');
  const custom = choice.querySelector('[value="draft"]');
  let draft = '';
  choice.addEventListener('change', () => {
    text.value = choice.value === 'draft' ? draft : general.promptPresets.find(p => p.id === choice.value)?.text ?? '';
  });
  text.addEventListener('input', () => {
    draft = text.value;
    custom.hidden = !draft.trim();
    choice.value = custom.hidden ? '' : 'draft';
  });
}

function contextEditor(key) {
  const session = data.sessions.find(item => item.id === sessionId);
  const busy = generation?.id === session.id;
  const label = data.chatFields.memoryFields[key] ?? '前置提示词';
  openDialog(`<form data-form="context" data-id="${escape(session.id)}" data-key="${key}">
    <h2>${label}</h2>
    <textarea name="text" rows="10" aria-label="${label}" maxlength="24000" ${busy ? 'readonly' : ''}>${escape(session[key])}</textarea>
    ${busy ? '<p class="muted">正在生成，结束后可重新打开编辑。</p>' : ''}
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">${busy ? '关闭' : '取消'}</button><button class="primary" ${busy ? 'hidden disabled' : ''}>保存</button></footer>
  </form>`);
}

function novelEditor(id, editing = false) {
  const item = editing ? data.books.find(book => book.id === id) : data.sessions.find(session => session.id === id);
  if (!item) return;
  const name = editing ? item.name : item.character?.name || '普通对话';
  const cover = editing ? item.cover : item.character?.cover;
  openDialog(`<form data-form="${editing ? 'novel-edit' : 'novel-export'}" data-id="${escape(id)}">
    <h2>${editing ? '编辑小说' : '导出为小说'}</h2>
    <label>小说名称<input name="name" value="${escape(name)}" maxlength="80" ${editing ? 'required' : ''}></label>
    ${editing ? '' : '<label>每章轮数<input name="roundsPerChapter" type="number" min="1" step="1" value="10" required></label><p class="muted">首章收录角色设定与开场白。之后每轮包含一条用户消息和一条 AI 回复。</p>'}
    ${cover ? `<div class="book-cover book-cover-preview">${roleImage(cover, 'portrait-image')}</div>` : ''}
    <label>自定义封面<input name="cover" type="file" accept="${imageAccept}"></label>
    ${editing ? '<label class="check"><input type="checkbox" name="resetCover">恢复默认封面</label>' : ''}
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">${editing ? '保存' : '导出到书架'}</button></footer>
  </form>`);
}

async function saveNovelForm(form, values) {
  const file = form.elements.cover.files[0];
  delete values.cover;
  if (file) {
    if (file.size > roleFiles[0].limit) throw new Error('封面最大支持 8 MB');
    values.cover = { name: file.name, bytes: await file.arrayBuffer() };
  } else if (form.elements.resetCover?.checked) {
    values.cover = null;
  }
  const editing = form.dataset.form === 'novel-edit';
  await call(editing ? 'editNovel' : 'exportNovel', values.id, values);
  editor.close();
  await refresh();
  go('shelf');
  flash(editing ? '小说已更新' : '小说已添加到书架');
}

function setReaderSettingsOpen(open) {
  readerSettingsOpen = open;
  view.querySelector('#reader-tools').hidden = !open;
  const toggle = view.querySelector('[data-action="reader-settings"]');
  toggle.setAttribute('aria-expanded', String(open));
  if (!open) toggle.focus({ preventScroll: true });
}

function selectChapter(value) {
  const index = Number(value);
  if (!Number.isInteger(index) || !readingBook.chapters[index] || index === chapterIndex) return;
  chapterIndex = index;
  const book = data.books.find(item => item.id === readingBook.id);
  if (book) book.lastReadChapter = index;
  render();
  view.querySelector('.chapter-content').scrollTop = 0;
  view.querySelector('#novel-chapter').focus();
  return call('saveNovelProgress', readingBook.id, index);
}

function novelSourceEditor(book) {
  if (!data.sessions.length) { flash('没有可关联的对话'); return; }
  const options = [...data.sessions].sort((left, right) => right.updatedAt - left.updatedAt).map(session => {
    const firstMessage = session.messages.find(message => message.role === 'user')?.text;
    const label = [session.character?.name || '普通对话', firstMessage?.slice(0, 50),
      session.updatedAt && dateFormat.format(session.updatedAt)].filter(Boolean).join(' · ');
    return `<option value="${escape(session.id)}">${escape(label)}</option>`;
  }).join('');
  openDialog(`<form data-form="novel-source" data-id="${escape(book.id)}">
    <h2>关联原对话</h2>
    <label>原对话<select name="sourceId" required><option value="">选择对话</option>${options}</select></label>
    <label>原每章轮数<input name="roundsPerChapter" type="number" min="1" step="1" value="10" required></label>
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">关联并续更</button></footer>
  </form>`);
}

async function syncNovel(id, sourceId, roundsPerChapter, form) {
  const added = await call('syncNovel', id, sourceId, roundsPerChapter);
  if (form && editor.contains(form)) editor.close();
  await refresh();
  render();
  flash(added ? `已续更 ${added} 轮对话` : '当前没有新增对话');
}

function presetPickerHtml(kind, items, currentKey) {
  const selected = currentKey?.startsWith('preset:') ? currentKey.slice(7) : '';
  return `<div class="preset-picker">
    <input type="hidden" name="${kind}Preset" value="${escape(selected)}">
    <div class="preset-grid ${kind === 'cover' ? 'avatar-grid' : 'bg-grid'}">${items.map(item => `
      <button type="button" class="preset-tile ${selected === item.preset ? 'selected' : ''}" data-action="preset-pick" data-kind="${kind}" data-id="${escape(item.preset)}" data-label="${escape(item.label)}" aria-pressed="${selected === item.preset}">
        <img src="presets/${escape(item.preset)}" alt="">
        <span>${escape(item.label)}</span>
      </button>`).join('')}</div>
  </div>`;
}
function loreRowHtml(entry = {}) {
  return `<div class="lore-row">
    <input name="loreKeys" value="${escape((entry.keys ?? []).join(', '))}" placeholder="触发关键词（逗号分隔）" maxlength="400">
    <textarea name="loreContent" rows="2" placeholder="命中关键词时注入的世界观/人物/物品设定" maxlength="4000">${escape(entry.content ?? '')}</textarea>
    <label>优先级（0–100，越高越优先）<input type="number" name="lorePriority" min="0" max="100" value="${escape(entry.priority ?? 0)}"></label>
    <div class="actions"><label class="check"><input type="checkbox" name="loreEnabled" ${entry.enabled !== false ? 'checked' : ''}>启用</label>
    <button type="button" class="danger" data-action="lore-remove">删除词条</button></div>
  </div>`;
}

function roleLabel(text, required = false) {
  return `<span class="role-label">${text}<small class="${required ? 'required' : ''}">${required ? '必填' : '选填'}</small></span>`;
}

function roleFileField(role, key) {
  const { label, accept, drawable } = roleFiles.find(file => file.key === key);
  return `<div class="attachment-field">
      <div class="attachment-heading">
        <label for="role-file-${key}">${roleLabel(label)}</label>
        ${drawable ? `<button type="button" data-art="role-image" data-key="${key}" aria-label="AI 绘图 · ${label}">AI 绘图</button>` : ''}
      </div>
      <input id="role-file-${key}" type="file" name="${key}" accept="${accept}">
      ${drawable ? '<div class="art-image-choice"></div>' : ''}
      ${key === 'background' ? presetPickerHtml('background', backgroundPresets, role.background?.key) : ''}
      ${role[key] ? `<label class="check"><input type="checkbox" name="remove-${key}">移除 ${escape(role[key].name)}</label>` : ''}</div>`;
}

function roleEditor(role = {}) {
  const steps = ['基础', '对话', '图片', '气泡', '声音'];
  const disabled = activeProfile() ? '' : 'disabled';
  const altGreetings = (role.alternateGreetings ?? []).join('\n---\n');
  const lorebook = role.lorebook ?? [];
  const theme = role.chatTheme ?? {};
  const defaultMusic = role.defaultMusic ?? 'mist';
  openDialog(`<form class="role-editor" data-form="role" data-id="${escape(role.id)}" novalidate>
    <div class="role-editor-heading">
      <h2>${role.id ? '编辑角色卡' : '创建角色卡'}</h2>
      <small class="role-progress" aria-live="polite"></small>
      <button type="button" data-action="dialog-close">取消</button>
    </div>
    <nav class="role-steps" aria-label="角色卡步骤">${steps.map((label, index) =>
      `<button type="button" data-step="${index}" aria-controls="role-step-${index}">${label}</button>`).join('')}
    </nav>
    <div class="role-step-body">
      <section id="role-step-0" aria-label="基础">
        <div class="actions role-ai">
          ${role.id ? '' : `<button type="button" data-action="role-draw" ${disabled}>AI 随机抽卡</button>`}
          <button type="button" data-action="role-complete" ${disabled}>AI 补全</button>
          <button type="button" data-action="role-repair" hidden>请求格式修复</button>
        </div>
        <p class="muted role-draw-status" role="status">${disabled ? '启用全局模型后可使用 AI 抽卡与补全。' : ''}</p>
        <label>${roleLabel('角色名称', true)}<input name="name" value="${escape(role.name)}" maxlength="60" required></label>
        <label>${roleLabel('角色设定', true)}<textarea name="prompt" rows="5" maxlength="24000" required>${escape(role.prompt)}</textarea></label>
        <label>${roleLabel('角色简介')}<textarea name="description" rows="2" maxlength="500">${escape(role.description)}</textarea></label>
        <label>${roleLabel('标签')}<input name="tags" value="${escape(tagText(role))}" maxlength="400" placeholder="用逗号分隔"></label>
      </section>
      <section id="role-step-1" aria-label="对话" hidden>
        <label>${roleLabel('开场白')}<textarea name="greeting" rows="3" maxlength="4000">${escape(role.greeting)}</textarea></label>
        <label>${roleLabel('备用开场白')}<textarea name="alternateGreetings" rows="3" maxlength="24000" placeholder="多条开场白用单独一行 --- 分隔">${escape(altGreetings)}</textarea></label>
        <fieldset class="lorebook-editor"><legend>${roleLabel('世界书词条')}</legend>
          <div id="lorebook-rows">${lorebook.map(loreRowHtml).join('')}</div>
          <button type="button" data-action="lore-add">＋ 添加世界书词条</button>
        </fieldset>
        ${roleFileField(role, 'attachment')}
      </section>
      <section id="role-step-2" aria-label="图片" hidden>
        ${window.townPixels.markup}
        <label>${roleLabel('固定外貌描述')}<textarea name="appearance" rows="2" maxlength="1500" placeholder="发色、五官、服装等，留空时从角色设定取材">${escape(role.appearance)}</textarea></label>
        ${roleFileField(role, 'cover')}
        ${roleFileField(role, 'background')}
      </section>
      <section id="role-step-3" aria-label="气泡" hidden>
        <fieldset class="theme-editor"><legend>${roleLabel('聊天气泡与配色')}</legend>
          <div class="reply-limits">
            <label>角色气泡样式<select name="roleAssistantBubble"><option value="">跟随全局</option>${Object.entries(bubbleLabels).map(([v, n]) =>
              `<option value="${v}" ${theme.assistantBubble === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            <label>用户气泡样式<select name="roleUserBubble"><option value="">跟随全局</option>${Object.entries(bubbleLabels).map(([v, n]) =>
              `<option value="${v}" ${theme.userBubble === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          </div>
          <div class="actions theme-presets">${themePresets.map(p =>
            `<button type="button" class="preset-chip" data-action="theme-preset" data-id="${p.id}">${p.assistantColor ? `<span class="swatch" style="background:${p.assistantColor}"></span>` : ''}${p.label}</button>`).join('')}</div>
          <div class="color-grid">
            <label>角色气泡色<input type="color" name="roleAssistantColor" value="${escape(theme.assistantColor || '#272e28')}" data-active="${theme.assistantColor ? '1' : ''}"></label>
            <label>角色文字色<input type="color" name="roleAssistantTextColor" value="${escape(theme.assistantTextColor || '#e9ece6')}" data-active="${theme.assistantTextColor ? '1' : ''}"></label>
            <label>用户气泡色<input type="color" name="roleUserColor" value="${escape(theme.userColor || '#303c2e')}" data-active="${theme.userColor ? '1' : ''}"></label>
            <label>用户文字色<input type="color" name="roleUserTextColor" value="${escape(theme.userTextColor || '#e9ece6')}" data-active="${theme.userTextColor ? '1' : ''}"></label>
          </div>
          <div class="css-workspace">
          <div class="role-css-editor">
            <div class="role-css-actions">
              <label class="check"><input type="checkbox" name="roleCssEnabled" ${theme.cssEnabled===false?'':'checked'}>启用专属 CSS</label>
              <button type="button" data-action="role-css-example">插入示例</button>
            </div>
            <div class="role-css-source">
              <select aria-label="从样式库选择" data-css-source><option value="">预览当前编辑内容</option>${cssSourceOptions(false)}</select>
              <button type="button" data-action="role-css-load">套用副本</button>
            </div>
            <textarea name="roleCss" rows="5" maxlength="${window.mnjsRoleCss.limit}" aria-label="角色对话 CSS" spellcheck="false" autocapitalize="off" placeholder=".assistant { border-radius: 18px; }&#10;.user { color: #ffe4ad; }">${escape(theme.customCss || '')}</textarea>
            <div class="role-css-status" role="status"></div>
            ${cssHelp()}
          </div>
          ${bubblePreview('role-bubble-preview',role.name || '角色',theme)}
          </div>
        </fieldset>
      </section>
      <section id="role-step-4" aria-label="声音" hidden>
        <label>${roleLabel('专属朗读音色')}<input name="voice" value="${escape(role.voice ?? '')}" maxlength="100" placeholder="留空使用默认音色"></label>
        <fieldset class="theme-editor"><legend>${roleLabel('背景音乐')}</legend>
          <div class="bgm-select-row">
            <label>内置默认音乐<select name="defaultMusic">${Object.entries(defaultMusicLabels).map(([v, n]) =>
              `<option value="${v}" ${defaultMusic === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            <button type="button" data-action="bgm-preview">试听默认</button>
          </div>
          <p class="muted">若下方上传了自定义音乐，将优先播放自定义音乐；移除后自动回到内置默认音乐。</p>
        </fieldset>
        ${roleFileField(role, 'music')}
      </section>
    </div>
    <div class="form-error" role="alert"></div>
    <footer>
      <button type="button" data-prev>上一步</button>
      <button type="submit" class="primary">保存角色卡</button>
      <button type="button" data-next>下一步</button>
    </footer>
  </form>`);
  const form = editor.querySelector('form');
  window.townPixels.editor(form, role);
  updateRoleBubblePreview(form);
  const tabs = form.querySelectorAll('[data-step]');
  const previous = form.querySelector('[data-prev]');
  const next = form.querySelector('[data-next]');
  let current = 0;
  function showStep(index) {
    if (current !== index) stopPreviewBgm();
    current = index;
    tabs.forEach((tab, position) => {
      const selected = position === index;
      tab.setAttribute('aria-current', selected ? 'step' : 'false');
      form.querySelector('#' + tab.getAttribute('aria-controls')).hidden = !selected;
    });
    form.querySelector('.role-progress').textContent = `${index + 1} / ${steps.length}`;
    previous.hidden = index === 0;
    next.hidden = index === steps.length - 1;
    form.querySelector('.role-step-body').scrollTop = 0;
    form.querySelector('.form-error').textContent = '';
    tabs[index].focus({ preventScroll: true });
  }
  tabs.forEach((tab, index) => tab.addEventListener('click', () => showStep(index)));
  previous.addEventListener('click', () => showStep(current - 1));
  next.addEventListener('click', () => {
    if (validateRoleFields(form, form.querySelector('.role-step-body section:not([hidden])'))) showStep(current + 1);
  });
  showStep(0);
  form.elements.name.focus();
}

function showRoleFieldError(form, field, message) {
  const section = field.closest('section');
  if (section.hidden) form.querySelector(`[aria-controls="${section.id}"]`).click();
  form.querySelector('.form-error').textContent = message;
  field.focus();
}

function validateRoleFields(form, scope = form) {
  for (const field of scope.querySelectorAll('input, textarea, select')) {
    if (field.required && !field.value.trim()) {
      showRoleFieldError(form, field, field.name === 'name' ? '请填写角色名称' : '请填写角色设定');
      return false;
    }
    if (!field.validity.valid) {
      showRoleFieldError(form, field, field.validationMessage);
      return false;
    }
  }
  return true;
}

function personaEditor(persona = {}) {
  openDialog(`<form data-form="persona" data-id="${escape(persona.id)}">
    <h2>${persona.id ? '编辑用户人设' : '新增用户人设'}</h2>
    <label>人设名称<input name="name" value="${escape(persona.name)}" maxlength="60" required placeholder="例如：林深 / 旅人"></label>
    <label>人设设定<textarea name="description" rows="5" maxlength="6000" required placeholder="填写你的身份、外貌、性格与背景">${escape(persona.description)}</textarea></label>
    ${window.townPixels.markup}
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">保存人设</button></footer>
  </form>`);
  window.townPixels.editor(editor.querySelector('form'),persona);
}

function startSessionDialog(role) {
  const greetings = [role.greeting || '（无开场白）', ...(role.alternateGreetings ?? [])];
  const personas = data.personas ?? [];
  openDialog(`<form data-form="session-start" data-id="${escape(role.id)}">
    <h2>开始对话 · ${escape(role.name)}</h2>
    ${greetings.length > 1 ? `<label>选择开场白<select name="greetingIndex">${greetings.map((g, i) =>
      `<option value="${i}">#${i + 1} · ${escape(g.slice(0, 60))}</option>`).join('')}</select></label>` : '<input type="hidden" name="greetingIndex" value="0">'}
    ${personas.length ? `<label>用户人设<select name="personaId"><option value="">不使用人设</option>${personas.map(p =>
      `<option value="${escape(p.id)}" ${p.id === data.activePersonaId ? 'selected' : ''}>${escape(p.name)}</option>`).join('')}</select></label>` : ''}
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">开始对话</button></footer>
  </form>`);
}

function importRoleDialog() {
  openDialog(`<form data-form="role-import">
    <h2>导入角色卡</h2>
    <p class="muted">支持 MNJS / SillyTavern Character Card V2 格式的 PNG 角色卡或 JSON 文件（含世界书与多开场白）。</p>
    <label>选择角色卡文件<input name="file" type="file" accept=".png,.json,image/png,application/json" required></label>
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">导入</button></footer>
  </form>`);
}

function roleExportOptions(query = '', selectedId = '') {
  const term = query.trim().toLowerCase();
  const roles = data.roles.filter(role => role.name.toLowerCase().includes(term));
  const prompt = roles.length ? '请选择' : term ? '未找到匹配的角色' : '暂无可导出的角色';
  return `<option value="">${prompt}</option>${roles.map(role =>
    `<option value="${escape(role.id)}" ${role.id === selectedId ? 'selected' : ''}>${escape(role.name)}</option>`).join('')}`;
}

function exportRoleDialog() {
  openDialog(`<form data-form="role-export">
    <h2>导出角色卡</h2>
    <label>搜索角色名<input type="search" id="role-export-search" placeholder="输入角色名" autocomplete="off"></label>
    <label>选择角色<select name="roleId" required>${roleExportOptions()}</select></label>
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">保存 PNG</button></footer>
  </form>`);
}

function importBackupDialog() {
  openDialog(`<form data-form="backup-import">
    <h2>导入工作区备份</h2>
    <p class="muted">选择之前导出的 MNJS 备份 JSON 文件。导入不会覆盖本机的模型 API Key 配置。</p>
    <label>选择备份文件<input name="file" type="file" accept=".json,application/json" required></label>
    <label>导入方式<select name="mode">
      <option value="merge">合并（保留现有数据，按 ID 更新）</option>
      <option value="replace">替换（用备份覆盖角色卡、对话、书架与人设）</option>
    </select></label>
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">开始导入</button></footer>
  </form>`);
}

async function generateRoleForm(button, action) {
  const form = button.form;
  const status = form.querySelector('.role-draw-status');
  const save = form.querySelector('button[type="submit"]');
  const buttons = form.querySelectorAll('.role-ai button');
  const repairButton = form.querySelector('[data-action="role-repair"]');
  const fields = ['name', 'description', 'prompt', 'greeting'].map(name => form.elements[name]);
  const repair = action === 'repairRole';
  const previous = invalidRoleReplies.get(form);
  if (save.disabled || (repair && !previous)) return;
  const completing = action === 'completeRole' || repair;
  const draft = completing ? Object.fromEntries(fields.map(field => [field.name, field.value])) : undefined;
  if (action === 'completeRole' && !fields.some(field => field.value.trim())) {
    status.textContent = '请先填写至少一项角色信息。';
    return;
  }
  if (completing && fields.every(field => field.value.trim())) {
    status.textContent = '四栏都已填写，无需补全。';
    return;
  }
  if (!repair) {
    invalidRoleReplies.delete(form);
    repairButton.hidden = true;
  }
  for (const control of buttons) control.disabled = true;
  save.disabled = true;
  for (const field of fields) field.readOnly = true;
  status.textContent = repair ? '正在修复角色卡 JSON…' : completing ? '正在补全角色卡…' : '正在生成角色卡…';
  try {
    const result = repair
      ? { card: await call('repairRole', previous.originalOutput, draft) }
      : await call(action, draft);
    if (!editor.open || !editor.contains(form)) return;
    if (!result.card) {
      for (const field of fields) {
        if (!field.value.trim() && result.partial?.[field.name]) field.value = result.partial[field.name];
      }
      invalidRoleReplies.set(form, { originalOutput: result.originalOutput });
      repairButton.hidden = false;
      status.textContent = '自动修复未成功，已保留有效字段。可手动补全或再次请求修复。';
      return;
    }
    invalidRoleReplies.delete(form);
    repairButton.hidden = true;
    for (const field of fields) {
      if (!completing || !field.value.trim()) field.value = result.card[field.name];
    }
    status.textContent = completing ? '已补全空白栏，可以修改后保存。' : '已填入名称、简介、设定和开场白，可以修改后保存。';
  } catch (error) {
    status.textContent = `${repair ? '格式修复失败' : completing ? '补全失败' : '抽卡失败'}：${error.message}`;
  } finally {
    for (const field of fields) field.readOnly = false;
    for (const control of buttons) control.disabled = false;
    save.disabled = false;
  }
}

function readRoleThemeFromForm(form) {
  const colorVal = name => form.elements[name]?.dataset.active === '1' ? form.elements[name].value : '';
  return {
    assistantBubble: form.elements.roleAssistantBubble?.value || '',
    userBubble: form.elements.roleUserBubble?.value || '',
    assistantColor: colorVal('roleAssistantColor'),
    assistantTextColor: colorVal('roleAssistantTextColor'),
    userColor: colorVal('roleUserColor'),
    userTextColor: colorVal('roleUserTextColor'),
    customCss: form.elements.roleCss.value.trim(),
    cssEnabled: form.elements.roleCssEnabled.checked
  };
}

function applyRoleThemeVars(element, theme) {
  if (!element) return;
  const entries = [
    ['--assistant-bg', theme?.assistantColor || ''],
    ['--assistant-fg', theme?.assistantTextColor || ''],
    ['--user-bg', theme?.userColor || ''],
    ['--user-fg', theme?.userTextColor || '']
  ];
  for (const [prop, val] of entries) {
    if (val) element.style.setProperty(prop, val);
    else element.style.removeProperty(prop);
  }
}

function updateRoleBubblePreview(form) {
  const preview = form?.querySelector('.role-bubble-preview');
  if (!preview) return;
  const theme = readRoleThemeFromForm(form);
  preview.dataset.assistantBubble = bubbleStyle(theme.assistantBubble || data.general?.assistantBubble);
  preview.dataset.userBubble = bubbleStyle(theme.userBubble || data.general?.userBubble);
  applyRoleThemeVars(preview, theme);
  const selected = form.querySelector('[data-css-source]').value;
  const preset = data.general.cssPresets.find(item=>item.id===selected);
  const style = preset ? { customCss: preset.css } : window.mnjsRoleCss.resolve(theme,data.general);
  const error = window.mnjsRoleCss.apply(preview, style, 'preview');
  const status = form.querySelector('.role-css-status');
  form.querySelector('[data-action="role-css-load"]').disabled = !preset || !!error;
  if (preset) {
    status.textContent = error || '正在预览「'+preset.name+'」，点击「套用副本」后才会替换编辑内容。';
    status.classList.toggle('invalid', !!error);
    return;
  }
  const current = data.general.cssPresets.find(p=>p.id===data.general.activeCssId);
  const fallback = current ? '跟随全局样式「'+current.name+'」。' : '使用原有气泡和配色。';
  status.textContent = error ? error + '。预览保留上次有效样式。' : (!theme.customCss ? fallback :
    theme.cssEnabled ? '专属 CSS 仅用于当前角色，优先于全局样式。' : '专属 CSS 已停用，代码保留。'+fallback);
  status.classList.toggle('invalid', Boolean(error));
  const ownError = theme.customCss && theme.cssEnabled ? error : '';
  form.elements.roleCss.setCustomValidity(ownError);
  form.elements.roleCss.setAttribute('aria-invalid',String(Boolean(ownError)));
}

function selectRoleImage(form, key, { artItem, preset = '', upload = false, remove = false } = {}) {
  const input = form.elements[key];
  const field = input.closest('.attachment-field');
  const preview = field.querySelector('.art-image-choice');
  if (!upload) input.value = '';
  const checkbox = form.elements[`remove-${key}`];
  if (checkbox) checkbox.checked = remove;
  const presetInput = form.elements[`${key}Preset`];
  if (presetInput) presetInput.value = preset;
  for (const tile of field.querySelectorAll('.preset-tile')) {
    const active = tile.dataset.id === preset;
    tile.classList.toggle('selected', active);
    tile.setAttribute('aria-pressed', String(active));
  }
  if (artItem) {
    input.dataset.artId = artItem.id;
    preview.innerHTML = `${roleImage(artItem.image, 'art-thumbnail')}
      <small>保存角色卡后生效</small><button type="button" data-action="undo-role-image" data-id="${key}">撤销</button>`;
  } else {
    delete input.dataset.artId;
    preview.replaceChildren();
  }
}

async function saveRoleForm(form, values) {
  for (const { key, label, limit } of roleFiles) {
    const file = form.elements[key].files[0];
    const presetVal = key === 'background' ? form.elements.backgroundPreset?.value : '';
    delete values[key];
    delete values[`remove-${key}`];
    delete values[`${key}Preset`];
    const artId = form.elements[key].dataset.artId;
    if (artId) {
      values[key] = { artId };
    } else if (file) {
      if (file.size > limit) {
        return showRoleFieldError(form, form.elements[key], `${label}最大支持 ${key === 'attachment' ? '128 KB' : key === 'music' ? '20 MB' : '8 MB'}`);
      }
      let bytes;
      try {
        bytes = await file.arrayBuffer();
      } catch {
        return showRoleFieldError(form, form.elements[key], `${label}读取失败。请先将文件下载到本机，再重新选择。`);
      }
      values[key] = { name: file.name, bytes };
    } else if (form.elements[`remove-${key}`]?.checked) {
      values[key] = null;
    } else if (presetVal) {
      const item = backgroundPresets.find(entry => entry.preset === presetVal);
      if (item) values[key] = { preset: item.preset, name: `内置 · ${item.label}` };
    }
  }
  values.chatTheme = readRoleThemeFromForm(form);
  for (const k of ['roleAssistantBubble', 'roleUserBubble', 'roleAssistantColor', 'roleAssistantTextColor', 'roleUserColor', 'roleUserTextColor', 'roleCss', 'roleCssEnabled']) delete values[k];
  values.lorebook = [...form.querySelectorAll('.lore-row')].map(row => ({
    keys: row.querySelector('[name="loreKeys"]').value,
    content: row.querySelector('[name="loreContent"]').value,
    priority: row.querySelector('[name="lorePriority"]').value || 0,
    enabled: row.querySelector('[name="loreEnabled"]').checked
  }));
  delete values.loreKeys;
  delete values.loreContent;
  delete values.lorePriority;
  delete values.loreEnabled;
  try {
    roleId = await call('saveRole', values);
  } catch (error) {
    const file = roleFiles.find(item => error.message.startsWith(item.label));
    if (file) return showRoleFieldError(form, form.elements[file.key], error.message);
    if (error.message.startsWith('备用开场白')) return showRoleFieldError(form, form.elements.alternateGreetings, error.message);
    throw error;
  }
  await refresh();
  editor.close();
  go('role');
}

function profileHelpContent() {
  return `<ol class="profile-help">
    <li><strong>接口格式</strong> 按供应商文档选择。使用 <code>/chat/completions</code> 选「OpenAI 兼容」，使用 <code>/responses</code> 选「OpenAI Responses」，使用 <code>/messages</code> 选「Anthropic」。</li>
    <li><strong>供应商地址</strong> 填 API 基础地址，并保留供应商要求的版本路径。以 OpenAI 官方接口为例，基础地址是 <code>https://api.openai.com/v1</code>，应用会自动补上接口后缀。如果供应商给的是完整接口地址，填入后勾选「使用完整接口地址」，再核对地址预览。</li>
    <li><strong>配置名称和模型名称</strong> 配置名称可自取，用于区分不同配置。模型名称要填供应商文档或控制台中的模型 ID。</li>
    <li><strong>API Key</strong> 在供应商控制台创建密钥，将密钥本身粘贴到输入框。</li>
    <li><strong>保存并启用</strong> 点击「保存配置」，在列表中点「测试连接」。测试通过后点「启用」，跟随全局的对话与 AI 角色卡功能就会使用这项配置。</li>
  </ol>`;
}

function profileHelp() {
  openDialog(`<section aria-labelledby="profile-help-title"><h2 id="profile-help-title">模型配置说明</h2>
    ${profileHelpContent()}<footer><button data-action="dialog-close">关闭</button></footer></section>`);
}

function profileEditor(profile = {}) {
  openDialog(`<form data-form="profile" data-id="${profile.id || ''}">
    <h2>${profile.id ? '编辑配置' : '新增配置'}</h2>
    <button type="button" data-action="profile-help-toggle" aria-expanded="false" aria-controls="profile-form-help">配置说明</button>
    <section id="profile-form-help" hidden>${profileHelpContent()}</section>
    <label>接口格式<select name="format">${Object.entries(formats).map(([id, label]) => `<option value="${id}" ${profile.format === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
    <label>配置名称<input name="name" value="${escape(profile.name)}" maxlength="80" required></label>
    <label>供应商地址<input name="address" type="url" placeholder="https://api.example.com/v1" value="${escape(profile.address)}" maxlength="2048" required></label>
    <label class="check"><input name="full" type="checkbox" ${profile.full ? 'checked' : ''}>使用完整接口地址（不加后缀）</label>
    <div class="address-preview" id="address-preview" aria-live="polite"></div>
    <label>模型名称<input name="model" value="${escape(profile.model)}" maxlength="200" required></label>
    <label>API Key<input name="key" type="password" maxlength="4096" autocomplete="off" ${profile.hasApiKey ? 'placeholder="已配置，留空保留"' : 'required'}></label>
    <p class="muted">更换地址或接口格式时，请重新填写密钥。</p>
    ${chatOptionFields(profile.chatOptions)}
    <div class="form-error" role="alert"></div>
    <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">保存配置</button></footer>
  </form>`);
  bindChatOptions(editor.querySelector('form'));
  updatePreview();
}

let previewVersion = 0;
async function updatePreview() {
  const output = editor.querySelector('#address-preview');
  if (!output) return;
  const version = ++previewVersion;
  const form = output.closest('form').elements;
  if (!form.address.value.trim()) {
    output.textContent = '';
    return;
  }
  try {
    const url = await call('endpoint', form.format.value, form.address.value, form.full.checked);
    if (version === previewVersion) output.textContent = url;
  } catch (error) {
    if (version === previewVersion) output.textContent = error.message;
  }
}

function confirmDelete(message, action, id) {
  openDialog(`<div><h2>确认删除</h2><p>${escape(message)}</p>
    <div class="form-error" role="alert"></div><footer>
    <button data-action="dialog-close">取消</button>
    <button class="danger" data-action="${action}" data-id="${escape(id)}">删除</button></footer></div>`);
}

function importPluginDialog() {
  openDialog(`<form data-form="plugin-preview"><h2>导入插件</h2>
    <label>${pluginPlatformName} 插件包<input type="file" name="file" accept=".json,application/json" required></label>
    <div class="form-error" role="alert"></div><footer>
    <button type="button" data-action="dialog-close">取消</button><button class="primary" type="submit">预览</button>
    </footer></form>`);
}

function installPluginDialog(plugin, file) {
  openDialog(`<form data-form="plugin-install"><h2>安装插件</h2>
    <div class="plugin-heading">
      ${appIcon(plugin)}
      <div><strong>${escape(plugin.name)}</strong> · ${pluginPlatformName} · ${escape(plugin.version)}
        <p class="muted">${escape(plugin.id)}</p></div>
    </div>
    ${plugin.description ? `<p>${escape(plugin.description)}</p>` : ''}
    ${plugin.rolePicker === 'single' ? '<p class="muted">打开时须手动选择一张角色卡。确认后，插件会收到该卡的名称、头像缩略图、标签、简介和部分设定。</p>' : ''}
    <div class="form-error" role="alert"></div><footer>
    <button type="button" data-action="dialog-close">取消</button><button class="primary" type="submit">安装</button>
    </footer></form>`);
  pluginPackages.set(editor.querySelector('form'), file);
}

async function mutate(action, ...args) {
  await call(action, ...args);
  await refresh();
  if (editor.open) editor.close();
  render();
}

function shouldShowWelcome() {
  const general = data.general ?? {};
  if (general.welcomeDismissed) return false;
  const lastShownAt = Number(general.welcomeLastShownAt || 0);
  return !lastShownAt || (Date.now() - lastShownAt >= WELCOME_INTERVAL_MS);
}

function openWelcomeDialog() {
  openDialog(`<section class="welcome-body" data-welcome-dialog="1" aria-labelledby="welcome-title">
    <div class="welcome-slogan">
      <strong id="welcome-title">欢迎来到 MNJS · 模拟角色</strong>
      <p class="muted">把灵感写成鲜活的角色，在本地工作台开启你的沉浸式故事与长篇创作。</p>
    </div>
    <div class="welcome-tip">
      <strong>新手提示：</strong>打开「<strong>应用广场 → 书架</strong>」即可阅读默认收藏的《MNJS 使用教程手册》，了解模型配置、角色卡创作、对话记忆、世界书与数据备份。
    </div>
    <label class="welcome-optout"><input type="checkbox" id="welcome-dismiss-check">以后不再弹出此提示</label>
    <footer>
      <button type="button" data-action="welcome-close">我知道了</button>
      <button type="button" class="primary" data-action="welcome-guide">去书架看教程</button>
    </footer>
  </section>`);
}

async function persistWelcomeState() {
  const dismissed = Boolean(editor.querySelector('#welcome-dismiss-check')?.checked);
  const lastShownAt = Date.now();
  if (data.general) {
    data.general.welcomeDismissed = dismissed;
    data.general.welcomeLastShownAt = lastShownAt;
  }
  await call('saveWelcomeState', { dismissed, lastShownAt });
}

function maybeShowWelcome() {
  if (welcomeChecked || editor.open) return;
  welcomeChecked = true;
  if (shouldShowWelcome()) openWelcomeDialog();
}

async function recover(action) {
  const id = sessionId;
  const session = data.sessions.find(s => s.id === id);
  const saved = session?.recovery;
  if (!saved) return;
  if (action === 'copy') {
    const text = saved.text || saved.raw;
    try { await navigator.clipboard.writeText(text); }
    catch {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      if (!ok) throw new Error('请长按暂存正文手动复制');
    }
    return flash('已复制');
  }
  if (generation) throw new Error('请等待本轮生成结束');
  if (action === 'keep' || action === 'discard') {
    await call('recoverReply', id, action);
    if (action === 'discard') {
      delete session.recovery;
      failedReply = null;
    } else await refresh();
    if (page === 'chat' && sessionId === id) updateChat(action === 'keep');
    return;
  }
  const pending = { id, continuation: saved.continuation, streamText: action === 'continue' && !saved.continuation ? saved.text : '',
    text: saved.replyIndex === undefined ? saved.input : undefined };
  generation = pending;
  failedReply = null;
  updateChat();
  try { await call('recoverReply', id, action); }
  catch (error) {
    if (generation === pending) generation = null;
    if (page === 'chat') updateChat();
    throw error;
  }
}

const actions = {
  'message-art': index => {
    editor.close();
    art.story(data.sessions.find(s => s.id === sessionId), Number(index));
  },
  recover,
  'plugin-import': importPluginDialog,
  'plugin-open': async (id, button) => {
    const version = ++navigationVersion;
    const plugin = data.plugins.find(entry => entry.id === id);
    if (plugin?.rolePicker === 'single') {
      return openRolePicker({
        title: '选择角色卡', initial: [], min: 1, max: 1,
        hint: `确认后将向「${plugin.name}」提供所选角色的名称、头像缩略图、标签、简介和前 2400 字设定。`,
        confirm: ([card]) => call('openPlugin', id, card.id)
      });
    }
    button.disabled = true;
    try {
      const result = await call('openPlugin', id);
      if (version !== navigationVersion) return;
      if (result?.embeddedPlugin) {
        embeddedPlugin = { ...result.embeddedPlugin, roleIds: [], previousPage: page };
        go('embedded-plugin');
      } else if (pluginPages.has(result?.page)) {
        await openPage(result.page);
      }
    }
    finally { button.disabled = false; }
  },
  'plugin-back': () => go(embeddedPlugin?.previousPage === 'plugins' ? 'plugins' : 'plaza'),
  'plugin-remove-confirm': id => {
    const plugin = data.plugins.find(entry => entry.id === id);
    if (plugin) {
      const details = plugin.page ? '原有玩法存档会保留。' : '';
      confirmDelete(`卸载「${plugin.name}」？${details}`, 'plugin-remove', id);
    }
  },
  'plugin-remove': async (id, button) => {
    button.disabled = true;
    try {
      await mutate('uninstallPlugin', id);
      flash('插件已卸载');
    } finally {
      button.disabled = false;
    }
  },
  'sidebar-toggle': () => setSidebarCollapsed(!sidebarCollapsed),
  'sidebar-close': () => setSidebarCollapsed(true),
  'welcome-close': async () => {
    await persistWelcomeState();
    editor.close();
  },
  'welcome-guide': async () => {
    await persistWelcomeState();
    editor.close();
    readingBook = await call('openNovel', BUILTIN_GUIDE_ID);
    chapterIndex = Math.min(readingBook.lastReadChapter ?? 0, readingBook.chapters.length - 1);
    go('novel');
  },
  'dialog-close': () => editor.close(),
  'general-edit': generalEditor,
  'tts-edit': ttsEditor,
  'prompt-new': () => promptEditor(),
  'prompt-import': importSkillPicker,
  'prompt-edit': id => promptEditor(data.general.promptPresets.find(p => p.id === id)),
  'prompt-use': async id => { await mutate('activatePromptPreset', id); flash('已切换系统 Skill'); },
  'prompt-disable': async () => { await mutate('activatePromptPreset', null); flash('已停用系统 Skill'); },
  'prompt-delete': id => {
    const preset = data.general.promptPresets.find(p => p.id === id);
    const count = data.sessions.filter(s => s.promptPresetId === id).length;
    confirmDelete(`删除 Skill「${preset.name}」？${preset.text === data.general.prompt ? '删除后将停用全局 Skill。' : ''}${count ? `单独使用此 Skill 的 ${count} 段对话将改为跟随全局。` : ''}`, 'prompt-remove', id);
  },
  'prompt-remove': id => mutate('deletePromptPreset', id),
  'context-edit': contextEditor,
  'role-new': () => roleEditor(),
  'listing-flag': async (id, button) => {
    button.disabled = true;
    try {
      await call('setListingFlag', button.dataset.type, id, button.dataset.key);
      await refresh();
      if (button.dataset.type === 'roles' || button.dataset.type === 'books') render();
      else if (editor.open && editor.contains(button)) {
        const session = data.sessions.find(item => item.id === id);
        const pressed = Boolean(session[button.dataset.key]);
        button.setAttribute('aria-pressed', String(pressed));
        const label = button.dataset.key === 'favorite' ? '收藏' : '置顶';
        button.textContent = pressed ? '取消' + label : label;
      }
    } finally { button.disabled = false; }
  },
  'session-details': sessionDetails,
  'session-profile': sessionProfileEditor,
  'session-progression': sessionProgressionEditor,
  'session-prompt': sessionPromptEditor,
  'prompt-settings': () => {
    editor.close();
    settingsTab = 'appearance';
    setPromptSkillsCollapsed(false);
    go('mine');
    view.querySelector('.prompt-card')?.scrollIntoView({ block: 'start' });
  },
  'prompt-collapse': () => setPromptSkillsCollapsed(!promptSkillsCollapsed),
  'model-settings': () => {
    editor.close();
    settingsTab = 'models';
    go('mine');
  },
  'role-draw': (_id, button) => generateRoleForm(button, 'drawRole'),
  'role-complete': (_id, button) => generateRoleForm(button, 'completeRole'),
  'role-repair': (_id, button) => generateRoleForm(button, 'repairRole'),
  'role-open': id => { roleId = id; go('role'); },
  'role-edit': id => roleEditor(data.roles.find(role => role.id === id)),
  'role-delete': id => {
    const role = data.roles.find(item => item.id === id);
    if (role) confirmDelete(`删除角色卡「${role.name}」？已有对话保留在「最近」。`, 'role-remove', id);
  },
  'role-remove': async (id, button) => {
    const cancel = editor.querySelector('[data-action="dialog-close"]');
    const feedback = editor.querySelector('.form-error');
    button.disabled = true;
    cancel.disabled = true;
    feedback.textContent = '';
    try {
      await call('deleteRole', id);
      await refresh();
      editor.close();
      roleId = null;
      go('roles');
      view.focus();
      flash('角色卡已删除');
    } catch (error) {
      feedback.textContent = `删除失败：${error.message}`;
    } finally {
      button.disabled = false;
      cancel.disabled = false;
    }
  },
  'session-new': async (id, button) => {
    const role = id ? data.roles.find(item => item.id === id) : null;
    if (role && ((role.alternateGreetings?.length ?? 0) > 0 || (data.personas?.length ?? 0) > 0)) {
      startSessionDialog(role);
      return;
    }
    button.disabled = true;
    try {
      sessionId = await call('newSession', id);
      await refresh();
      go('chat');
    } finally {
      button.disabled = false;
    }
  },
  'settings-tab': id => {
    settingsTab = id;
    render({ resetScroll: true });
  },
  'app-theme': async id => {
    await mutate('saveAppTheme', id);
    const label = appThemeMeta.find(t => t.id === id)?.name || id;
    flash(`已切换为「${label}」主题`);
  },
  'css-new': () => cssPresetEditor(),
  'css-edit': id => cssPresetEditor(data.general.cssPresets.find(p=>p.id===id)),
  'css-copy': id => cssPresetEditor(cssSources().find(p=>p.id===id),true),
  'css-activate': async id => {
    await mutate('activateCssPreset',id);
    flash(id ? '默认对话样式已更新' : '已停用全局 CSS');
  },
  'css-delete': id => {
    const preset = data.general.cssPresets.find(p=>p.id===id);
    confirmDelete('删除「'+preset.name+'」？'+(id===data.general.activeCssId?'全局将恢复原有气泡。':'')+'角色卡已套用的副本会保留。','css-delete-confirm',id);
  },
  'css-delete-confirm': id => mutate('deleteCssPreset',id),
  'role-tags-toggle': (_, button) => {
    roleTagsCollapsed = !roleTagsCollapsed;
    view.querySelector('#role-tags').hidden = roleTagsCollapsed;
    button.setAttribute('aria-expanded', String(!roleTagsCollapsed));
    button.querySelector('span').textContent = roleTagToggleLabel();
    try { localStorage.setItem('mnjs-role-tags-collapsed', roleTagsCollapsed ? '1' : '0'); } catch {}
  },
  'role-page': number => showRolePage(Number(number)),
  'role-tag': tag => {
    if (!tag) selectedRoleTags.clear();
    else if (selectedRoleTags.has(tag)) selectedRoleTags.delete(tag);
    else selectedRoleTags.add(tag);
    for (const pill of view.querySelectorAll('#role-tags .tag-pill')) {
      pill.setAttribute('aria-pressed', String(tagPressed(pill.dataset.id)));
    }
    view.querySelector('.tag-toggle').innerHTML = roleTagToggleContent();
    showRolePage(1);
  },
  'tools-toggle': () => setChatTools(view.querySelector('#chat-tools').hidden),
  'instruction-toggle': (_id, button) => { setChatTools(false); setInstructionMenu(button.getAttribute('aria-expanded') !== 'true'); },
  'instruction-insert': name => insertInstruction(name),
  'memory-update': () => call('summarizeNow', sessionId),
  'drawer-toggle': () => {
    setChatTools(false);
    chatDrawerOpen = !chatDrawerOpen;
    const panel = view.querySelector('#memory-panel');
    const toggle = view.querySelector('[aria-controls="memory-panel"]');
    panel.hidden = !chatDrawerOpen;
    panel.closest('.conversation').classList.toggle('with-drawer', chatDrawerOpen);
    toggle.setAttribute('aria-expanded', String(chatDrawerOpen));
    (chatDrawerOpen ? panel.querySelector('button') : view.querySelector('.tools-toggle')).focus({ preventScroll: true });
  },
  'bgm-toggle': async () => {
    const session = data.sessions.find(item => item.id === sessionId);
    if (!session) return;
    await toggleBgm(resolveRoleBgm(session.character));
  },
  'bgm-preview': async (_id, button) => {
    if (previewAudio) {
      stopPreviewBgm();
      button.textContent = '试听默认';
      return;
    }
    const preset = button.form?.elements.defaultMusic?.value;
    if (!preset || preset === 'none') { flash('当前选择了关闭背景音乐'); return; }
    stopBgm();
    previewAudio = new Audio(`bgm/${preset}.mp3`);
    previewAudio.loop = true;
    previewAudio.volume = bgmVolume;
    try {
      await previewAudio.play();
      button.textContent = '停止试听';
    } catch {
      stopPreviewBgm();
      flash('试听失败');
    }
  },
  'undo-role-image': (key, button) => selectRoleImage(button.form, key),
  'preset-pick': (presetId, button) => {
    const kind = button.dataset.kind;
    const form = button.form;
    if (!form || !kind) return;
    const hidden = form.elements[`${kind}Preset`];
    const next = hidden.value === presetId ? '' : presetId;
    selectRoleImage(form, kind, { preset: next });
  },
  'theme-preset': (id, button) => {
    const preset = themePresets.find(p => p.id === id);
    const form = button.form;
    if (!preset || !form) return;
    const map = [
      ['roleAssistantColor', preset.assistantColor, '#272e28'],
      ['roleAssistantTextColor', preset.assistantTextColor, '#e9ece6'],
      ['roleUserColor', preset.userColor, '#303c2e'],
      ['roleUserTextColor', preset.userTextColor, '#e9ece6']
    ];
    for (const [fieldName, color, fallback] of map) {
      const el = form.elements[fieldName];
      if (!el) continue;
      el.value = color || fallback;
      el.dataset.active = color ? '1' : '';
    }
    if (id === 'reset') {
      form.elements.roleAssistantBubble.value = '';
      form.elements.roleUserBubble.value = '';
      if (form.elements.roleCss.value.trim()) form.elements.roleCssEnabled.checked = false;
      form.querySelector('[data-css-source]').value = '';
    }
    updateRoleBubblePreview(form);
  },
  'role-css-load': (_id, button) => {
    const form = button.form;
    const preset = data.general.cssPresets.find(p=>p.id===form.querySelector('[data-css-source]').value);
    if (!preset) return flash('请先选择样式');
    form.querySelector('[data-css-source]').value = '';
    form.elements.roleCss.value = preset.css;
    form.elements.roleCssEnabled.checked = true;
    updateRoleBubblePreview(form);
    form.querySelector('.role-bubble-preview').scrollIntoView({block:'nearest'});
  },
  'role-css-example': (_id, button) => {
    const form = button.form;
    form.querySelector('[data-css-source]').value = '';
    const input = form.elements.roleCss;
    const text = (input.value.trim() ? input.value.trim()+'\n\n' : '')+window.mnjsRoleCss.example;
    if (text.length > input.maxLength) return flash('剩余空间不足，示例未插入');
    input.value = text;
    form.elements.roleCssEnabled.checked = true;
    updateRoleBubblePreview(form);
    form.querySelector('.role-bubble-preview').scrollIntoView({block:'nearest'});
  },
  'role-import': importRoleDialog,
  'role-export': exportRoleDialog,
  'lore-add': () => {
    const container = editor.querySelector('#lorebook-rows');
    if (container) container.insertAdjacentHTML('beforeend', loreRowHtml());
  },
  'lore-remove': (_id, button) => button.closest('.lore-row')?.remove(),
  'persona-new': () => personaEditor(),
  'persona-edit': id => personaEditor((data.personas ?? []).find(p => p.id === id)),
  'persona-activate': id => mutate('activatePersona', id),
  'persona-delete': id => mutate('deletePersona', id),
  'backup-export': async (_id, button) => {
    button.disabled = true;
    try { if (await call('exportBackup')) flash('工作区备份已导出'); }
    finally { button.disabled = false; }
  },
  'backup-import': importBackupDialog,
  'images-cleanup': async (_id, button) => {
    button.disabled = true;
    try {
      const { removed, freedBytes } = await call('cleanupImages');
      const mb = (freedBytes / (1024 * 1024)).toFixed(2);
      flash(removed ? `已清理 ${removed} 张冗余图片，释放 ${mb} MB` : '没有发现未使用的冗余图片');
    } finally { button.disabled = false; }
  },
  'message-speak': async index => {
    const session = data.sessions.find(item => item.id === sessionId);
    if (!session) return;
    const idx = Number(index);
    const text = idx === -1 ? session.character?.greeting : session.messages[idx]?.text;
    if (text) await toggleSpeech(idx, text, session.character?.voice);
  },
  'novel-polish': async (_id, button) => {
    button.disabled = true;
    const original = button.textContent;
    button.textContent = 'AI 润色中…';
    try {
      const updated = await call('polishNovelChapter', readingBook.id, chapterIndex);
      readingBook.chapters[chapterIndex] = updated;
      render();
      flash('本章已完成 AI 小说化润色');
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  },
  'reader-settings': () => setReaderSettingsOpen(!readerSettingsOpen),
  'reader-size': async delta => {
    const cur = data.general?.reader?.fontSize ?? 16;
    const next = Math.max(13, Math.min(28, cur + Number(delta)));
    await call('saveReaderSettings', { fontSize: next });
    await refresh();
    render();
  },
  'session-open': async id => {
    const updatedAt = await call('openSession', id);
    const session = data.sessions.find(s => s.id === id);
    if (!session) return;
    session.updatedAt = updatedAt;
    sessionId = id;
    go('chat');
  },
  'session-delete': id => confirmDelete('这段会话及其草稿将从本机删除。', 'session-remove', id),
  'message-continue': async () => {
    if (generation) return;
    if (editor.open) editor.close();
    const pending = { id: sessionId, continuation: true };
    generation = pending;
    failedReply = null;
    updateChat();
    view.querySelector('.jump-latest')?.click();
    try {
      await call('continueReply', pending.id);
    } catch (error) {
      if (generation === pending) generation = null;
      if (page === 'chat') updateChat();
      throw error;
    }
  },
  'message-rewind': value => {
    const session = data.sessions.find(item => item.id === sessionId);
    const end = Number(value);
    const count = session.messages.length;
    const rounds = (count - end) / 2;
    const target = end ? `保留前 ${end / 2} 轮，` : '';
    const first = Array.from(session.messages[end].text);
    const preview = first.slice(0, 40).join('') + (first.length > 40 ? '…' : '');
    confirmDelete(`${target}从「${preview}」开始删除最后 ${rounds} 轮问答及其所有候选回复。草稿保留，记忆回退到此前的记录。删除后无法撤销。`,
      'message-rewind-confirm', session.id);
    const confirm = editor.querySelector('[data-action="message-rewind-confirm"]');
    confirm.dataset.end = end;
    confirm.dataset.count = count;
  },
  'message-rewind-confirm': async (id, button) => {
    button.disabled = true;
    try {
      await call('rewindSession', id, Number(button.dataset.end), Number(button.dataset.count));
      if (failedReply?.id === id) failedReply = null;
      await refresh();
      if (editor.contains(button)) editor.close();
      if (page === 'chat' && sessionId === id) {
        stopSpeech();
        render();
        view.querySelector('.jump-latest')?.click();
        flash('已回退，草稿已保留');
      }
    } finally { button.disabled = false; }
  },
  'message-branch': async (index, button) => {
    button.disabled = true;
    try {
      const id = await call('branchSession', sessionId, Number(index));
      editor.close();
      sessionId = id;
      await refresh();
      go('chat');
      flash('已分出新对话');
    } finally { button.disabled = false; }
  },
  'message-regenerate': async (index, button) => {
    button.disabled = true;
    try {
      await regenerateMessage(Number(index));
      if (editor.contains(button)) editor.close();
    } finally { button.disabled = false; }
  },
  'message-edit': index => messageEditor(Number(index)),
  'message-rewrite': rewriteEditor,
  'message-versions': messageVersions,
  'novel-export': id => novelEditor(id),
  'novel-open': async (id, button) => {
    const book = await call('openNovel', id);
    if (page !== 'shelf' || !button.isConnected) return;
    readingBook = book;
    chapterIndex = Number.isInteger(book.lastReadChapter) && book.chapters[book.lastReadChapter] ? book.lastReadChapter : 0;
    go('novel');
  },
  'novel-chapter': selectChapter,
  'novel-chapter-edit': () => {
    const chapter = readingBook.chapters[chapterIndex];
    openDialog(`<form data-form="novel-chapter-title" data-id="${escape(readingBook.id)}" data-index="${chapterIndex}">
      <h2>修改章名</h2><label>章节名称<input name="title" maxlength="80" required value="${escape(chapter.title)}"></label>
      <div class="form-error" role="alert"></div>
      <footer><button type="button" data-action="dialog-close">取消</button><button class="primary">保存</button></footer>
    </form>`);
  },
  'novel-sync': async (id, button) => {
    const book = data.books.find(item => item.id === id);
    if (!book) return;
    if (!book.sourceId) { novelSourceEditor(book); return; }
    if (!data.sessions.some(session => session.id === book.sourceId)) { flash('原对话已删除，仍可阅读或导出小说'); return; }
    button.disabled = true;
    try { await syncNovel(id); } finally { button.disabled = false; }
  },
  'novel-download': async (id, button) => {
    button.disabled = true;
    const format = button.dataset.format || 'txt';
    try { if (await call('downloadNovel', id, format)) flash(`${format.toUpperCase()} 已保存`); }
    finally { button.disabled = false; }
  },
  'novel-edit': id => novelEditor(id, true),
  'novel-delete': id => {
    const book = data.books.find(item => item.id === id);
    if (book) confirmDelete(`从书架删除「${book.name}」？`, 'novel-remove', id);
  },
  'novel-remove': async (id, button) => {
    button.disabled = true;
    try {
      await mutate('deleteNovel', id);
      reading.forget('novel', id);
      flash('小说已删除');
    } finally { button.disabled = false; }
  },
  'session-remove': async id => {
    const character = data.sessions.find(session => session.id === id)?.character;
    await mutate('deleteSession', id);
    reading.forget('chat', id);
    roleId = character?.id ?? null;
    go(character && data.roles.some(role => role.id === character.id) ? 'role' : 'recent');
  },
  'profile-new': () => profileEditor(),
  'profile-help': profileHelp,
  'profile-help-toggle': (_id, button) => {
    const help = button.form.querySelector('#profile-form-help');
    help.hidden = !help.hidden;
    button.setAttribute('aria-expanded', String(!help.hidden));
  },
  'profile-edit': id => profileEditor(data.profiles.find(profile => profile.id === id)),
  'profile-enable': id => mutate('activateProfile', id),
  offline: () => mutate('activateProfile', null),
  'profile-delete': id => {
    const count = data.sessions.filter(session => session.profileId === id).length;
    const message = id === data.activeId ? '删除当前全局配置后，跟随全局的对话将离线。' : '删除这项模型配置？';
    confirmDelete(message + (count ? `使用此配置的 ${count} 段对话将改为跟随全局。` : ''), 'profile-remove', id);
  },
  'profile-remove': async id => { await mutate('deleteProfile', id); tests.delete(id); },
  'profile-test': async id => {
    const test = { busy: true };
    tests.set(id, test);
    render();
    try {
      await call('testProfile', id);
      Object.assign(test, { busy: false, ok: true, text: '连接成功，模型返回 {"ok":true}' });
    } catch (error) {
      Object.assign(test, { busy: false, ok: false, text: error.message });
    }
    if (page === 'mine' && tests.get(id) === test) render();
  },
  stop: () => call('stop')
};

document.addEventListener('click', async event => {
  if (event.target.closest('.sidebar-backdrop')) {
    setSidebarCollapsed(true);
    return;
  }
  const button = event.target.closest('button');
  if (page === 'chat' && !event.target.closest('.tools-toggle, .bgm-bar, [data-action="bgm-toggle"]')) setChatTools(false);
  if (page === 'chat' && !event.target.closest('.instruction-menu, .instruction-toggle')) setInstructionMenu(false);
  if (!button || button.disabled) return;
  if (button.dataset.plazaFilter) return filterPlaza(button.dataset.plazaFilter);
  if (button.id === 'plaza-reset') {
    const input = view.querySelector('#plaza-search');
    input.value = '';
    filterPlaza('全部');
    input.focus();
    return;
  }
  if (button.id === 'model-status') settingsTab = 'models';
  try {
    if (button.dataset.page) {
      await openPage(button.dataset.page);
      if (window.innerWidth <= 640 && button.closest('.sidebar')) setSidebarCollapsed(true);
    }
    await actions[button.dataset.action]?.(button.dataset.id, button);
  } catch (error) {
    flash(error.message);
  }
});

editor.addEventListener('cancel', event => {
  if (editor.querySelector('[data-action="role-remove"]:disabled')) {
    event.preventDefault();
    return;
  }
  if (editor.querySelector('[data-welcome-dialog]')) {
    persistWelcomeState().catch(() => {});
  }
});

editor.addEventListener('close', () => {
  stopPreviewBgm();
  if (!editor.open) editor.replaceChildren();
});

function handleEditorThemeEvent(event) {
  const { name, form, files, checked } = event.target;
  if (event.target.hasAttribute('data-css-source')) {
    updateRoleBubblePreview(form);
    return;
  }
  if (name === 'roleCss' || name === 'roleCssEnabled') form.querySelector('[data-css-source]').value = '';
  if (event.type === 'change' && form?.dataset.form === 'role') {
    if (['cover', 'background'].includes(name) && files?.length) {
      selectRoleImage(form, name, { upload: true });
    } else if (['remove-cover', 'remove-background'].includes(name) && checked) {
      selectRoleImage(form, name.slice('remove-'.length), { remove: true });
    }
  }
  if (['roleAssistantColor', 'roleAssistantTextColor', 'roleUserColor', 'roleUserTextColor'].includes(event.target.name)) {
    event.target.dataset.active = '1';
    updateRoleBubblePreview(event.target.form);
  }
  if (['roleAssistantBubble', 'roleUserBubble', 'roleCss', 'roleCssEnabled'].includes(event.target.name)) {
    updateRoleBubblePreview(event.target.form);
  }
}

editor.addEventListener('change', handleEditorThemeEvent);

editor.addEventListener('input', event => {
  if (event.target.id === 'role-export-search') {
    const select = event.target.form.elements.roleId;
    select.innerHTML = roleExportOptions(event.target.value, select.value);
    return;
  }
  handleEditorThemeEvent(event);
  if (['fontSize', 'fontFamily'].includes(event.target.name)) {
    const form = event.target.form;
    applyTypography(form.querySelector('.typography-preview'), {
      fontSize: form.elements.fontSize.value, fontFamily: form.elements.fontFamily.value
    });
  }
  if (['address', 'format', 'full'].includes(event.target.name)) updatePreview();
  const preview = editor.querySelector('.bubble-preview');
  if (preview && event.target.name === 'semanticRendering') {
    preview.querySelector('.assistant > div').innerHTML = dialogueText(dialogueExample,'assistant',event.target.value==='true');
  }
  if (preview && ['assistantBubble', 'userBubble'].includes(event.target.name)) {
    preview.dataset[event.target.name] = bubbleStyle(event.target.value);
  }
});

editor.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const values = Object.fromEntries(new FormData(form));
  const id = form.dataset.id;
  if (id) values.id = id;
  const save = form.querySelector('button[type="submit"], button.primary');
  if (save.disabled) return;
  save.disabled = true;
  form.querySelector('.form-error').textContent = '';
  try {
    if (form.pixelPending) throw new Error('像素形象正在载入，请稍后保存');
    if (form.pixelValue) values.pixel = form.pixelValue;
    if (form.dataset.form === 'role') {
      if (!validateRoleFields(form)) return;
      await saveRoleForm(form, values);
    } else if (form.dataset.form === 'plugin-preview') {
      const file = form.elements.file.files[0];
      if (!file || file.size > 256 * 1024) throw new Error('请选择 256 KB 以内的 MNJS 插件包');
      const pkg = { bytes: await file.arrayBuffer() };
      const plugin = await call('previewPlugin', pkg);
      const image = new Image();
      image.src = plugin.image;
      try {
        await image.decode();
      } catch {
        throw new Error('插件 PNG 图片无法显示');
      }
      if (editor.open && editor.contains(form)) installPluginDialog(plugin, pkg);
    } else if (form.dataset.form === 'plugin-install') {
      await call('installPlugin', pluginPackages.get(form));
      if (editor.contains(form)) editor.close();
      await refresh();
      render();
      flash('插件已安装');
    } else if (form.dataset.form === 'role-import') {
      const file = form.elements.file.files[0];
      if (!file) throw new Error('请选择角色卡文件');
      roleId = await call('importRoleCard', { name: file.name, bytes: await file.arrayBuffer() });
      await refresh();
      editor.close();
      go('role');
      flash('角色卡导入成功');
    } else if (form.dataset.form === 'role-export') {
      if (await call('exportRolePng', values.roleId)) {
        if (editor.contains(form)) editor.close();
        flash('PNG 角色卡已导出');
      }
    } else if (form.dataset.form === 'backup-import') {
      const file = form.elements.file.files[0];
      if (!file) throw new Error('请选择备份文件');
      const res = await call('importBackup', { name: file.name, bytes: await file.arrayBuffer() }, values.mode);
      for (const app of pluginPages.values()) app.ui.invalidate?.();
      await refresh();
      editor.close();
      render();
      flash(`导入完成：${res.roles} 张角色卡、${res.sessions} 段对话、${res.books} 本小说`);
    } else if (form.dataset.form === 'persona') {
      await mutate('savePersona', values);
      flash('用户人设已保存');
    } else if (form.dataset.form === 'session-start') {
      sessionId = await call('newSession', id, {
        greetingIndex: Number(values.greetingIndex || 0),
        personaId: values.personaId || null
      });
      await refresh();
      editor.close();
      go('chat');
    } else if (form.dataset.form === 'novel-edit' || form.dataset.form === 'novel-export') {
      await saveNovelForm(form, values);
    } else if (form.dataset.form === 'novel-source') {
      await syncNovel(id, values.sourceId, values.roundsPerChapter, form);
    } else if (form.dataset.form === 'novel-chapter-title') {
      const index = Number(form.dataset.index);
      const title = await call('renameNovelChapter', id, index, values.title);
      if (readingBook?.id === id) readingBook.chapters[index].title = title;
      if (editor.contains(form)) editor.close();
      render();
      flash('章名已保存');
    } else if (form.dataset.form === 'session-prompt') {
      const choice = values.promptPresetId;
      const presetId = choice === 'global' ? null : choice === 'off' ? '' : choice.slice('preset:'.length);
      await mutate('setSessionPrompt', id, presetId);
      flash('已保存这段对话的 Skill 设置');
    } else if (form.dataset.form === 'session-progression') {
      const session = data.sessions.find(s => s.id === id);
      await mutate('setSessionProfile', id, session.profileId, { ...session.chatOptions, pace: values.pace, agency: values.agency });
      flash('已保存本对话的剧情推进设置');
    } else if (form.dataset.form === 'session-profile') {
      const scene = values.sceneProfileId ? { profileId: values.sceneProfileId, every: values.sceneEvery } : null;
      await mutate('setSessionProfile', id, values.profileId || null, collectChatOptions(values), scene);
      flash('已保存这段对话的 AI 配置');
    } else if (form.dataset.form === 'session-details') {
      await mutate('saveSessionDetails', id, values);
    } else if (form.dataset.form === 'message-rewrite') {
      if (values.mode === 'custom' && !values.text.trim()) throw new Error('请输入改写要求');
      await regenerateMessage(Number(id), undefined, { mode: values.mode, text: values.text.trim() });
      if (editor.contains(form)) editor.close();
    } else if (form.dataset.form === 'message-edit') {
      if (!values.text.trim()) throw new Error('请输入消息');
      await regenerateMessage(Number(id) + 1, values.text.trim());
      if (editor.contains(form)) editor.close();
    } else if (form.dataset.form === 'reply-version') {
      const current = data.sessions.find(item => item.id === sessionId).messages[Number(id)];
      if (Number(values.variant) === (current.activeVariant ?? 0)) { editor.close(); return; }
      sessionId = await call('selectReply', sessionId, Number(id), Number(values.variant));
      if (editor.contains(form)) editor.close();
      await refresh();
      go('chat');
    } else if (form.dataset.form === 'css-preset') {
      values.activate = event.submitter?.value === 'use';
      const savedId = await call('saveCssPreset',values);
      await refresh();
      editor.close();
      render();
      selectCssPreview(savedId);
      flash(values.activate ? '样式已保存并设为默认' : '对话样式已保存');
    } else if (form.dataset.form === 'prompt-preset') {
      values.activate = event.submitter?.value === 'use';
      await mutate('savePromptPreset', values);
      flash(values.activate ? 'Skill 已保存并使用' : 'Skill 已保存');
    } else if (form.dataset.form === 'general' || form.dataset.form === 'tts') {
      await mutate('saveGeneral', values);
      flash(form.dataset.form === 'tts' ? '语音模型已保存' : '通用设置已保存');
    } else if (form.dataset.form === 'context') {
      await mutate('saveContext', id, form.dataset.key, values.text);
      flash('对话设置已保存');
    } else {
      values.full = form.elements.full.checked;
      if (id) tests.delete(id);
      await mutate('saveProfile', { ...values, chatOptions: collectChatOptions(values) });
    }
  } catch (error) {
    form.querySelector('.form-error').textContent = error.message;
  } finally {
    save.disabled = false;
  }
});

view.addEventListener('change', async event => {
  if (event.target.id === 'css-choice') selectCssPreview(event.target.value);
  if (event.target.id === 'novel-chapter') selectChapter(event.target.value)?.catch(error => flash(error.message));
  if (event.target.id === 'reader-theme' || event.target.id === 'reader-font') {
    const key = event.target.id === 'reader-theme' ? 'theme' : 'font';
    await call('saveReaderSettings', { [key]: event.target.value });
    await refresh();
    render();
  }
});

view.addEventListener('input', event => {
  if (event.target.id === 'css-choice') return selectCssPreview(event.target.value);
  if (event.target.id === 'plaza-search') return filterPlaza();
  if (event.target.id === 'bgm-volume') {
    bgmVolume = Math.max(0, Math.min(1, Number(event.target.value) / 100));
    bgmAudio.volume = bgmVolume;
    try { localStorage.setItem('mnjs-bgm-volume', String(bgmVolume)); } catch {}
    return;
  }
  if (event.target.id === 'novel-search') {
    novelSearchQuery = event.target.value;
    const chapter = readingBook?.chapters?.[chapterIndex];
    const el = view.querySelector('.chapter-text');
    if (chapter && el) {
      const box = view.querySelector('.chapter-content');
      const mark = reading.locate(box);
      el.innerHTML = chapterText(chapter.text, novelSearchQuery.trim());
      reading.restore(box, mark);
    }
    return;
  }
  if (event.target.id === 'shelf-search') {
    shelfSearchQuery = event.target.value;
    view.querySelector('#shelf-results').innerHTML = shelfResults();
    view.querySelector('.page-content').scrollTop = 0;
    return;
  }
  if (event.target.id === 'list-query' || event.target.id === 'list-favorites') {
    const filter = listFilters[page];
    filter.query = view.querySelector('#list-query').value;
    filter.favorites = view.querySelector('#list-favorites').checked;
    if (page === 'roles') return showRolePage(1);
    const sessions = page === 'role' ? data.sessions.filter(session => session.character?.id === roleId) : data.sessions;
    view.querySelector('#list-results').innerHTML = sessionList(sessions);
    if (page !== 'role') view.querySelector('.page-content').scrollTop = 0;
    return;
  }
  if (event.target.name !== 'message') return;
  const id = event.target.form.dataset.id;
  const session = data.sessions.find(item => item.id === id);
  session.draft = event.target.value;
  call('draft', id, session.draft).catch(error => flash(error.message));
});

function cancelMessagePress() {
  clearTimeout(messagePress?.timer);
  messagePress = null;
}

view.addEventListener('pointerdown', event => {
  const content = event.target.closest('[data-message-index]');
  if (!event.isPrimary || event.button !== 0 || !content) return;
  cancelMessagePress();
  messagePress = { id: event.pointerId, x: event.clientX, y: event.clientY, timer: setTimeout(() => {
    cancelMessagePress();
    if (content.isConnected) messageMenu(Number(content.dataset.messageIndex));
  }, 500) };
});

document.addEventListener('pointermove', event => {
  if (messagePress?.id === event.pointerId && Math.hypot(event.clientX - messagePress.x, event.clientY - messagePress.y) > 10) {
    cancelMessagePress();
  }
});
for (const type of ['pointerup', 'pointercancel']) {
  document.addEventListener(type, event => {
    if (messagePress?.id === event.pointerId) cancelMessagePress();
  });
}
window.addEventListener('blur', cancelMessagePress);

view.addEventListener('contextmenu', event => {
  const content = event.target.closest('[data-message-index]');
  if (!content) return;
  event.preventDefault();
  cancelMessagePress();
  messageMenu(Number(content.dataset.messageIndex));
});

view.addEventListener('focusin', event => {
  if (event.target.name === 'message') { setChatTools(false); setInstructionMenu(false); }
});

view.addEventListener('keydown', event => {
  if (event.key === 'Escape' && readerSettingsOpen) {
    setReaderSettingsOpen(false);
    return;
  }
  if (event.key === 'Escape' && view.querySelector('#instruction-menu:not([hidden])')) {
    setInstructionMenu(false);
    view.querySelector('.instruction-toggle')?.focus({ preventScroll: true });
    return;
  }
  if (event.key === 'Escape' && view.querySelector('#chat-tools:not([hidden])')) {
    setChatTools(false);
    return;
  }
  if (event.target.matches('[data-message-index]') && ['Enter', ' '].includes(event.key)) {
    event.preventDefault();
    messageMenu(Number(event.target.dataset.messageIndex));
    return;
  }
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.target.name !== 'message' || generation) return;
  if (!chatProfile(data.sessions.find(item => item.id === sessionId))) return;
  event.preventDefault();
  event.target.form.requestSubmit();
});

view.addEventListener('submit', async event => {
  if (event.target.matches('.role-page-jump')) {
    event.preventDefault();
    showRolePage(event.target.elements.pageNumber.valueAsNumber);
    return;
  }
  if (event.target.id !== 'composer') return;
  event.preventDefault();
  const id = event.target.dataset.id;
  const input = event.target.elements.message.value.trim();
  if (generation || !input) return;
  const session = data.sessions.find(s => s.id === id);
  if (session.recovery) {
    view.querySelector('.jump-latest')?.click();
    return flash('请先保留或丢弃暂存回复');
  }
  const pending = { id, text: input };
  session.draft = input;
  failedReply = null;
  generation = pending;
  updateChat();
  try {
    await call('send', id, input);
  } catch (error) {
    if (generation === pending) generation = null;
    if (page === 'chat') updateChat();
    flash(error.message);
  }
});

desktop.onGeneration(async update => {
  if (update.type === 'story-art') {
    if (!data) return;
    art.sceneUpdate(update);
    if (update.item && page === 'chat' && sessionId === update.target.sessionId) {
      const session = data.sessions.find(s => s.id === sessionId);
      if (session) syncChatBackground(session);
    }
    return;
  }
  if (update.type === 'profile-usage') {
    const profile = data?.profiles.find(p => p.id === update.id);
    if (!profile) return;
    profile.usage = update.usage;
    const box = view.querySelector('[data-usage-id="' + CSS.escape(update.id) + '"]');
    if (box) box.innerHTML = profileUsage(profile.usage);
    return;
  }
  if (data && update.contextUsage) (data.contextUsage ??= {})[update.id] = update.contextUsage;
  if (update.type === 'memory') {
    // Update only the drawer: a full render would interrupt typing and reset scroll.
    if (!data) return;
    data.memoryStatus ??= {};
    data.memoryStatus[update.id] = update.status;
    if (update.summary) {
      data.sessions = data.sessions.map(item => item.id === update.id ? { ...item, ...update.summary } : item);
    }
    if (page !== 'chat' || sessionId !== update.id) return;
    const session = data.sessions.find(item => item.id === update.id);
    const progress = view.querySelector('#memory-progress');
    if (!session || !progress) return;
    progress.innerHTML = memoryProgress(session);
    if (update.summary) {
      for (const node of view.querySelectorAll('[data-memory]')) {
        const key = node.dataset.memory;
        node.textContent = update.summary[key] || '暂无'+data.chatFields.memoryFields[key];
      }
      view.querySelector('#memory-covered').textContent = `总结已覆盖前 ${update.summary.summaryCoveredMessages} 条消息`;
    }
    return;
  }
  if (update.type === 'history-limit') {
    const omitted = [update.omitted && update.omitted / 2 + ' 轮未整理原文',
      update.skippedMemory && update.skippedMemory + ' 项记忆', update.skippedLore && update.skippedLore + ' 条世界书',
      update.skipStyle && '内置默认文风'].filter(Boolean);
    flash('上下文预算不足，本轮未发送' + omitted.join('、') + '。');
    return;
  }
  if (update.type === 'battle-repair') return pluginPages.get('battle').ui.showRepair();
  if (update.type === 'role-repair') {
    const status = editor.querySelector('.role-draw-status');
    if (status) status.textContent = '正在自动修复角色卡格式…';
    return;
  }
  if (update.type === 'error' && update.originalOutput) {
    failedReply = { id: update.id, text: update.originalOutput };
  }
  if (update.type === 'error') flash(update.message);
  if (update.type === 'delta' && generation?.id === update.id) {
    const pending = generation;
    pending.streamText = update.text;
    if (page !== 'chat' || sessionId !== update.id || pending.paintTimer) return;
    pending.paintTimer = setTimeout(() => {
      pending.paintTimer = null;
      if (generation !== pending || page !== 'chat' || sessionId !== update.id) return;
      const box = view.querySelector('#streaming-reply');
      if (!box) return;
      const messages = view.querySelector('#messages');
      const follow = reading.following(messages);
      box.innerHTML = dialogueText(pending.streamText);
      if (follow) scrollChat();
    }, 50);
  }
  if (update.type === 'done') {
    clearTimeout(generation?.paintTimer);
    generation = null;
    const session = data.sessions.find(s => s.id === update.id);
    if (!session || !update.changes || ![update.count, update.count - 2].includes(session.messages.length)) {
      try { await refresh(); render(); } catch (error) { flash(error.message); }
      return;
    }
    if (update.committed) session.messages = session.messages.slice(0, update.count - 2).concat(update.tail);
    Object.assign(session, update.changes);
    if (session.recovery) failedReply = null;
    const changed = update.committed || !!session.recovery;
    if (sessionId !== update.id || page !== 'chat') {
      if (changed) reading.unread(update.id);
    }
    if (page === 'chat') updateChat(sessionId === update.id && changed);
    else if (['recent','role','mine'].includes(page)) render();
  }
});

window.backInWorkspace = () => {
  if (art.closeTop()) return true;
  const picker = view.querySelector('.duel dialog[open]');
  if (picker) {
    picker.close();
  } else if (editor.open) {
    if (editor.dispatchEvent(new Event('cancel', { cancelable: true }))) editor.close();
  } else if (document.body.classList.contains('duel-playing')) {
    go('plaza');
  } else if (window.innerWidth <= 640 && !sidebarCollapsed) {
    setSidebarCollapsed(true);
  } else if (page === 'world' && window.mnjsTown.closeMap()) {
    return true;
  } else if (page === 'chat' && view.querySelector('#chat-tools:not([hidden])')) {
    setChatTools(false);
  } else if (page === 'chat' && chatDrawerOpen) {
    actions['drawer-toggle']();
  } else if (page === 'chat') {
    const character = data.sessions.find(session => session.id === sessionId)?.character;
    roleId = character?.id ?? null;
    go(data.roles.some(role => role.id === roleId) ? 'role' : 'recent');
  } else if (readerSettingsOpen) {
    setReaderSettingsOpen(false);
  } else if (page === 'novel') {
    go('shelf');
  } else if (page === 'embedded-plugin') {
    actions['plugin-back']();
  } else if (['shelf','studio','gallery','plugins'].includes(page) || pluginPages.has(page)) {
    go('plaza');
  } else if (page !== 'roles') {
    go('roles');
  } else {
    return false;
  }
  return true;
};

applySidebarState();
refresh().then(() => {
  render();
  window.launchScreen.finish(maybeShowWelcome);
}).catch(error => window.launchScreen.fail(error.message));
