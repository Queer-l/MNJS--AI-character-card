const { randomUUID } = require('node:crypto');
const fs = require('node:fs');

const formats = Object.freeze({ chat: '/chat/completions', responses: '/responses', anthropic: '/messages' });
const bubbleStyles = ['classic', 'rounded', 'outline', 'plain'];
const defaultGeneral = {
  prompt: '', minReply: null, maxReply: null, assistantBubble: 'classic', userBubble: 'classic'
};
const contextFields = { shortSummary: '短期总结', longSummary: '长期总结', prePrompt: '前置提示词' };

function readTags(input) {
  return [...new Set(field(input, '标签', 400, false).split(/[,，、\n]/).map(tag => tag.trim()).filter(Boolean))];
}

function field(value, label, limit, required = true) {
  if (typeof value !== 'string') throw new Error(`${label}格式有误`);
  const result = value.trim();
  if ((required && !result) || result.length > limit) throw new Error(`${label}${required ? '必填，' : ''}最多 ${limit} 字符`);
  return result;
}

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

function createStore(file, encryption) {
  return createStoreWithStorage({
    read: () => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null,
    write: content => {
      const temp = `${file}.${randomUUID()}.tmp`;
      try {
        fs.writeFileSync(temp, content, { mode: 0o600, flush: true });
        fs.renameSync(temp, file);
      } finally {
        fs.rmSync(temp, { force: true });
      }
    }
  }, {
    isEncryptionAvailable: () => encryption.isEncryptionAvailable() && encryption.getSelectedStorageBackend?.() !== 'basic_text',
    encrypt: key => encryption.encryptString(key).toString('base64'),
    decrypt: secret => encryption.decryptString(Buffer.from(secret, 'base64'))
  }, randomUUID);
}

function createStoreWithStorage(storage, encryption, randomUUID) {
  const saved = storage.read();
  let data = saved === null ? { profiles: [], activeId: null, sessions: [] } : JSON.parse(saved);
  data.roles ??= [];
  data.deletedRoleSources ??= [];
  data.books ??= [];
  data.general = { ...defaultGeneral, ...data.general };

  function update(change) {
    const next = structuredClone(data);
    const result = change(next);
    storage.write(JSON.stringify(next));
    data = next;
    return result;
  }

  function getProfile(id) {
    const profile = data.profiles.find(item => item.id === id);
    if (!profile) throw new Error('配置不存在');
    return profile;
  }

  function snapshot() {
    return {
      ...data,
      books: data.books.map(({ chapters, ...book }) => ({ ...book, chapterCount: chapters.length })),
      profiles: data.profiles.map(({ secret, ...profile }) => ({ ...profile, hasApiKey: Boolean(secret) }))
    };
  }

  function saveProfile(input) {
    const previous = input.id ? getProfile(input.id) : null;
    const { format } = input;
    const full = input.full === true;
    const name = field(input.name, '配置名称', 80);
    const model = field(input.model, '模型名称', 200);
    const address = field(input.address, '供应商地址', 2048);
    const url = endpoint(format, address, full);
    const key = field(input.key ?? '', 'API Key', 4096, false);
    if (/[\u0000-\u001f\u007f]/.test(key)) throw new Error('API Key 不能包含控制字符');
    if (!key && (!previous?.secret || previous.format !== format || previous.address !== address || previous.url !== url)) {
      throw new Error('请填写 API Key。修改接口格式或地址时需要重新填写。');
    }
    if (key && !encryption.isEncryptionAvailable()) {
      throw new Error('系统密钥存储不可用，无法保存 API Key');
    }
    const secret = key ? encryption.encrypt(key) : previous.secret;
    const profile = { id: previous?.id ?? randomUUID(), name, model, format, address, full, url, secret };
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
    return { format, model, url, key };
  }

  function saveGeneral(input) {
    const settings = {
      prompt: field(input.prompt, '通用提示词', 24000, false),
      minReply: replyLimit(input.minReply, '最小回复字数'),
      maxReply: replyLimit(input.maxReply, '最大回复字数'),
      assistantBubble: input.assistantBubble ?? data.general.assistantBubble,
      userBubble: input.userBubble ?? data.general.userBubble
    };
    if (![settings.assistantBubble, settings.userBubble].every(style => bubbleStyles.includes(style))) {
      throw new Error('请选择有效的聊天气泡样式');
    }
    if (settings.minReply !== null && settings.maxReply !== null && settings.minReply > settings.maxReply) {
      throw new Error('最小回复字数不能大于最大回复字数');
    }
    update(next => { next.general = settings; });
  }

  function saveContext(id, key, input) {
    if (!Object.hasOwn(contextFields, key)) throw new Error('未知的对话设置');
    const value = field(input, contextFields[key], 24000, false);
    editSession(id, session => { session[key] = value; });
  }

  function getRole(id) {
    const role = data.roles.find(item => item.id === id);
    if (!role) throw new Error('角色卡不存在');
    return role;
  }

  function saveRole(input) {
    const previous = input.id ? getRole(input.id) : null;
    const role = {
      id: previous?.id ?? randomUUID(),
      name: field(input.name, '角色名称', 60),
      description: field(input.description ?? '', '角色简介', 500, false),
      prompt: field(input.prompt, '角色设定', 24000),
      greeting: field(input.greeting ?? '', '开场白', 4000, false),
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
      if (role.source?.id && !next.deletedRoleSources.includes(role.source.id)) {
        next.deletedRoleSources.push(role.source.id);
      }
    });
  }

  function setListingFlag(type, id, key) {
    if (!['roles', 'sessions'].includes(type) || !['favorite', 'pinned'].includes(key)) {
      throw new Error('无效的列表操作');
    }
    const item = type === 'roles' ? getRole(id) : getSession(id);
    update(next => { next[type].find(entry => entry.id === id)[key] = !item[key]; });
  }

  function saveSessionDetails(id, input) {
    const title = field(input.title, '对话名称', 80, false);
    const tags = readTags(input.tags);
    editSession(id, session => { Object.assign(session, { title, tags }); });
  }

  function newSession(roleId) {
    const now = Date.now();
    const session = { id: randomUUID(), messages: [], draft: '', updatedAt: now };
    if (roleId !== undefined) {
      const role = getRole(roleId);
      session.character = structuredClone(role);
    }
    update(next => next.sessions.unshift(session));
    return session.id;
  }

  function getSession(id) {
    const session = data.sessions.find(item => item.id === id);
    if (!session) throw new Error('会话不存在');
    return session;
  }

  function branchSession(id, index, change) {
    const source = getSession(id);
    const selected = source.messages[index];
    if (!Number.isInteger(index) || (!selected && !(index === -1 && source.character?.greeting))) {
      throw new Error('消息不存在');
    }
    const end = index + (selected?.role === 'assistant' ? 1 : 0);
    const messages = source.messages.slice(0, Math.max(0, end));
    const context = messages.length && messages.length === source.messages.length
      ? source : messages.at(-1)?.summary;
    const session = {
      id: randomUUID(), messages, draft: selected?.role === 'user' ? selected.text : '', updatedAt: Date.now(),
      character: source.character, prePrompt: source.prePrompt,
      shortSummary: context?.shortSummary, longSummary: context?.longSummary
    };
    const branch = structuredClone(session);
    change?.(branch);
    update(next => next.sessions.unshift(branch));
    return session.id;
  }

  function editSession(id, change) {
    update(next => {
      const session = next.sessions.find(item => item.id === id);
      if (!session) throw new Error('会话不存在');
      change(session);
    });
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
    getBook(id);
    update(next => { next.books = next.books.filter(book => book.id !== id); });
  }

  return {
    snapshot, update, getProfile, saveProfile, requestProfile, saveGeneral,
    saveContext, getRole, saveRole, deleteRole, newSession, getSession, branchSession, editSession,
    getBook, addBook, editBook, deleteBook, setListingFlag, saveSessionDetails
  };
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

module.exports = { endpoint, field, createStore, createStoreWithStorage };
