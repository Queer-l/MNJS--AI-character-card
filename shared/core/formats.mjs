/**
 * @file 零依赖二进制文件格式编解码器（桌面端与 Android 共用）。
 * 提供：
 * - CRC32 / Adler32 校验（PNG 块与 ZIP/EPUB 共用）
 * - SillyTavern Character Card V2 PNG（tEXt "chara" 块）读写与默认底图生成
 * - EPUB 3（STORE 无压缩 ZIP）与 Markdown 小说导出构建
 */
const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes) {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function u32be(value) {
  return new Uint8Array([(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]);
}

function readU32be(bytes, offset) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function toBase64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function fromBase64(str) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(str, 'base64'));
  const binary = atob(str);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function makePngChunk(type, data) {
  const typeBytes = new TextEncoder().encode(type);
  const body = concatBytes([typeBytes, data]);
  return concatBytes([u32be(data.length), body, u32be(crc32(body))]);
}

function isPng(bytes) {
  if (!bytes || bytes.length < 24) return false;
  for (let i = 0; i < 8; i++) if (bytes[i] !== PNG_SIG[i]) return false;
  return true;
}

// Minimal valid 256x256 emerald gradient PNG (zlib uncompressed stored blocks) for coverless role export
function createDefaultCardPng() {
  const w = 256;
  const h = 256;
  const raw = new Uint8Array(h * (1 + w * 3));
  let p = 0;
  for (let y = 0; y < h; y++) {
    raw[p++] = 0; // filter None
    for (let x = 0; x < w; x++) {
      const dx = (x - w / 2) / (w / 2);
      const dy = (y - h / 2) / (h / 2);
      const glow = Math.max(0, 1 - Math.hypot(dx, dy) * 0.9);
      raw[p++] = Math.round(22 + glow * 34);
      raw[p++] = Math.round(30 + glow * 58);
      raw[p++] = Math.round(26 + glow * 40);
    }
  }
  // Wrap in zlib stored blocks (max 65535 per block)
  const zparts = [new Uint8Array([0x78, 0x01])];
  for (let off = 0; off < raw.length; off += 65535) {
    const end = Math.min(raw.length, off + 65535);
    const len = end - off;
    const final = end === raw.length ? 1 : 0;
    const nlen = (~len) & 0xffff;
    zparts.push(new Uint8Array([final, len & 255, (len >>> 8) & 255, nlen & 255, (nlen >>> 8) & 255]));
    zparts.push(raw.subarray(off, end));
  }
  zparts.push(u32be(adler32(raw)));
  const idat = concatBytes(zparts);

  const ihdr = new Uint8Array(13);
  ihdr.set(u32be(w), 0);
  ihdr.set(u32be(h), 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return concatBytes([PNG_SIG, makePngChunk('IHDR', ihdr), makePngChunk('IDAT', idat), makePngChunk('IEND', new Uint8Array(0))]);
}

function roleToCardV2(role) {
  const lorebook = Array.isArray(role.lorebook) ? role.lorebook : [];
  const data = {
    name: role.name || '',
    description: role.prompt || '',
    personality: role.description || '',
    scenario: '',
    first_mes: role.greeting || '',
    mes_example: '',
    creator_notes: role.description || '',
    system_prompt: '',
    post_history_instructions: '',
    alternate_greetings: Array.isArray(role.alternateGreetings) ? role.alternateGreetings : [],
    tags: Array.isArray(role.tags) ? role.tags : [],
    creator: 'MNJS',
    character_version: '1.0',
    extensions: {
      mnjs: {
        description: role.description || '',
        prompt: role.prompt || '',
        voice: role.voice || '',
        pixel: role.pixel || 'auto',
        chatTheme: role.chatTheme || null,
        defaultMusic: role.defaultMusic || 'mist',
        attachment: role.attachment || null
      }
    }
  };
  if (lorebook.length) {
    data.character_book = {
      name: `${role.name || '角色'}世界书`,
      entries: lorebook.map((entry, idx) => ({
        id: idx,
        keys: Array.isArray(entry.keys) ? entry.keys : [],
        content: entry.content || '',
        enabled: entry.enabled !== false,
        extensions: { mnjs: { priority: entry.priority ?? 0 } },
        insertion_order: idx
      }))
    };
  }
  return {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data
  };
}

/**
 * 将角色卡数据封装为标准 SillyTavern Character Card V2 JSON 并写入 PNG 的 tEXt "chara" 块。
 * 若未提供有效 PNG 底图，则自动生成一张 256×256 默认深绿渐变 PNG。
 * @param {Uint8Array|null} pngBytes 原始 PNG 字节
 * @param {object} role 角色卡对象
 * @returns {Uint8Array} 含角色卡元数据的完整 PNG 字节
 */
function embedRoleInPng(pngBytes, role) {
  return embedJsonInPng(pngBytes, 'chara', roleToCardV2(role), ['chara', 'ccv3']);
}

function embedJsonInPng(pngBytes, key, value, replacedKeys = [key]) {
  const source = isPng(pngBytes) ? pngBytes : createDefaultCardPng();
  const payloadBase64 = toBase64(new TextEncoder().encode(JSON.stringify(value)));
  const keyword = new TextEncoder().encode(key);
  const textBytes = new TextEncoder().encode(payloadBase64);
  const textChunk = makePngChunk('tEXt', concatBytes([keyword, new Uint8Array([0]), textBytes]));

  const out = [PNG_SIG];
  let offset = 8;
  let inserted = false;
  while (offset + 12 <= source.length) {
    const length = readU32be(source, offset);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > source.length) break;
    const type = String.fromCharCode(source[offset + 4], source[offset + 5], source[offset + 6], source[offset + 7]);
    let skip = false;
    if (type === 'tEXt') {
      const dataStart = offset + 8;
      const zero = source.indexOf(0, dataStart);
      if (zero > dataStart && zero < offset + 8 + length) {
        const key = new TextDecoder('latin1').decode(source.subarray(dataStart, zero));
        if (replacedKeys.includes(key)) skip = true;
      }
    }
    if (type === 'IEND' && !inserted) {
      out.push(textChunk);
      inserted = true;
    }
    if (!skip) out.push(source.subarray(offset, chunkEnd));
    offset = chunkEnd;
  }
  if (!inserted) out.push(textChunk);
  return concatBytes(out);
}

/**
 * 从 PNG 文件的 tEXt "chara"（或 "ccv3"）块中解码并解析角色卡 JSON。
 * @param {Uint8Array} pngBytes PNG 文件字节
 * @returns {object} 解析后的角色卡原始对象
 */
function extractCharaFromPng(pngBytes) {
  return extractJsonFromPng(pngBytes, ['chara', 'ccv3'], '该 PNG 图片中未包含角色卡数据（chara）');
}

function extractJsonFromPng(pngBytes, keys, missingMessage) {
  if (!isPng(pngBytes)) throw new Error('不是有效的 PNG 图片');
  let offset = 8;
  let found = null;
  while (offset + 12 <= pngBytes.length) {
    const length = readU32be(pngBytes, offset);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > pngBytes.length) break;
    const type = String.fromCharCode(pngBytes[offset + 4], pngBytes[offset + 5], pngBytes[offset + 6], pngBytes[offset + 7]);
    if (type === 'tEXt') {
      const dataStart = offset + 8;
      const zero = pngBytes.indexOf(0, dataStart);
      if (zero > dataStart && zero < offset + 8 + length) {
        const key = new TextDecoder('latin1').decode(pngBytes.subarray(dataStart, zero));
        if (keys.includes(key)) {
          const b64 = new TextDecoder('latin1').decode(pngBytes.subarray(zero + 1, offset + 8 + length));
          const jsonText = new TextDecoder('utf-8').decode(fromBase64(b64.trim()));
          found = JSON.parse(jsonText);
          if (key === keys[0]) break;
        }
      }
    }
    offset = chunkEnd;
  }
  if (!found) throw new Error(missingMessage);
  return found;
}

/**
 * 将 MNJS / SillyTavern V1/V2/V3 角色卡对象规范化为内部 saveRole 入参格式。
 * @param {object} raw 原始角色卡 JSON 对象
 * @returns {object} 规范化角色卡字段
 */
function parseCharacterCard(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('无效的角色卡数据');
  const d = (raw.spec === 'chara_card_v2' || raw.spec === 'chara_card_v3') && raw.data && typeof raw.data === 'object'
    ? raw.data
    : raw;
  const mnjs = d.extensions?.mnjs;
  const name = String(d.name || '').trim().slice(0, 60);
  if (!name) throw new Error('角色卡缺少角色名称');

  let prompt = '';
  let description = '';
  if (mnjs && typeof mnjs.prompt === 'string' && mnjs.prompt.trim()) {
    prompt = mnjs.prompt.trim();
    description = String(mnjs.description || '').trim();
  } else {
    const promptParts = [
      d.description && String(d.description).trim(),
      d.personality && String(d.personality).trim() && `性格：${String(d.personality).trim()}`,
      d.scenario && String(d.scenario).trim() && `场景：${String(d.scenario).trim()}`,
      d.system_prompt && String(d.system_prompt).trim(),
      d.mes_example && String(d.mes_example).trim() && `对话示例：\n${String(d.mes_example).trim()}`,
      d.prompt && String(d.prompt).trim()
    ].filter(Boolean);
    prompt = promptParts.join('\n\n') || name;
    description = String(d.creator_notes || d.personality || d.description || '').trim();
  }

  const greeting = String(d.first_mes ?? d.greeting ?? '').trim().slice(0, 4000);
  const alternateGreetings = Array.isArray(d.alternate_greetings ?? d.alternateGreetings)
    ? (d.alternate_greetings ?? d.alternateGreetings).map(g => String(g || '').trim()).filter(Boolean).slice(0, 12)
    : [];
  const tags = Array.isArray(d.tags) ? d.tags.map(t => String(t || '').trim()).filter(Boolean).join(', ') : '';

  const rawBook = d.character_book?.entries ?? d.lorebook ?? [];
  const lorebook = [];
  const entries = Array.isArray(rawBook) ? rawBook : Object.values(rawBook || {});
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const keys = Array.isArray(entry.keys) ? entry.keys.map(k => String(k || '').trim()).filter(Boolean) : [];
    const content = String(entry.content || '').trim();
    if (keys.length && content) {
      const priority = entry.extensions?.mnjs?.priority ?? entry.priority;
      lorebook.push({ keys, content: content.slice(0, 4000), enabled: entry.enabled !== false,
        ...(Number.isInteger(priority) && priority > 0 && priority <= 100 ? { priority } : {}) });
    }
  }

  return {
    name,
    description: description.slice(0, 500),
    prompt: prompt.slice(0, 24000),
    greeting,
    alternateGreetings,
    tags,
    lorebook,
    voice: typeof mnjs?.voice === 'string' ? mnjs.voice.trim().slice(0, 100) : '',
    pixel: typeof mnjs?.pixel === 'string' ? mnjs.pixel : 'auto',
    chatTheme: mnjs?.chatTheme && typeof mnjs.chatTheme === 'object' ? mnjs.chatTheme : undefined,
    defaultMusic: typeof mnjs?.defaultMusic === 'string' ? mnjs.defaultMusic : undefined,
    attachment: mnjs?.attachment && typeof mnjs.attachment.content === 'string' ? mnjs.attachment : undefined
  };
}

// ---- Minimal uncompressed ZIP (STORE) builder for valid EPUB 3 ----
function u16le(v) { return new Uint8Array([v & 255, (v >>> 8) & 255]); }
function u32le(v) { return new Uint8Array([v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]); }

function buildZipStore(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const enc = new TextEncoder();

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const dataBytes = typeof file.content === 'string' ? enc.encode(file.content) : file.content;
    const crc = crc32(dataBytes);
    const localHeader = concatBytes([
      u32le(0x04034b50), u16le(20), u16le(0x0800), u16le(0),
      u16le(0), u16le(0), u32le(crc), u32le(dataBytes.length), u32le(dataBytes.length),
      u16le(nameBytes.length), u16le(0), nameBytes
    ]);
    localParts.push(localHeader, dataBytes);

    const centralHeader = concatBytes([
      u32le(0x02014b50), u16le(20), u16le(20), u16le(0x0800), u16le(0),
      u16le(0), u16le(0), u32le(crc), u32le(dataBytes.length), u32le(dataBytes.length),
      u16le(nameBytes.length), u16le(0), u16le(0), u16le(0), u16le(0), u32le(0),
      u32le(offset), nameBytes
    ]);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralDir = concatBytes(centralParts);
  const eocd = concatBytes([
    u32le(0x06054b50), u16le(0), u16le(0),
    u16le(files.length), u16le(files.length),
    u32le(centralDir.length), u32le(offset), u16le(0)
  ]);
  return concatBytes([...localParts, centralDir, eocd]);
}

function xmlEscape(str = '') {
  return String(str).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[ch]);
}

function novelToMarkdown(book) {
  return `# ${book.name}\n\n` + book.chapters.map(ch => `## ${ch.title}\n\n${ch.text}`).join('\n\n---\n\n') + '\n';
}

/**
 * 将书架小说打包为符合 EPUB 3 规范的二进制字节流（使用 STORE 无压缩 ZIP）。
 * @param {{ id?: string, name: string, chapters: Array<{ title: string, text: string }> }} book 小说对象
 * @returns {Uint8Array} EPUB 文件字节
 */
function novelToEpub(book) {
  const id = `urn:uuid:${book.id || 'mnjs-book'}`;
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const files = [
    { name: 'mimetype', content: 'application/epub+zip' },
    {
      name: 'META-INF/container.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`
    }
  ];

  const manifestItems = ['<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'];
  const spineItems = [];
  const navLinks = [];

  book.chapters.forEach((chapter, index) => {
    const href = `ch${index + 1}.xhtml`;
    const itemId = `ch${index + 1}`;
    manifestItems.push(`<item id="${itemId}" href="${href}" media-type="application/xhtml+xml"/>`);
    spineItems.push(`<itemref idref="${itemId}"/>`);
    navLinks.push(`<li><a href="${href}">${xmlEscape(chapter.title)}</a></li>`);
    const paragraphs = chapter.text.split(/\n{2,}/).map(p => `<p>${xmlEscape(p).replace(/\n/g, '<br/>')}</p>`).join('\n');
    files.push({
      name: `OEBPS/${href}`,
      content: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">
<head><meta charset="utf-8"/><title>${xmlEscape(chapter.title)}</title></head>
<body><h1>${xmlEscape(chapter.title)}</h1>${paragraphs}</body>
</html>`
    });
  });

  files.push({
    name: 'OEBPS/nav.xhtml',
    content: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN">
<head><meta charset="utf-8"/><title>目录</title></head>
<body><nav epub:type="toc"><h1>${xmlEscape(book.name)}</h1><ol>${navLinks.join('')}</ol></nav></body>
</html>`
  });

  files.push({
    name: 'OEBPS/content.opf',
    content: `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">${xmlEscape(id)}</dc:identifier>
    <dc:title>${xmlEscape(book.name)}</dc:title>
    <dc:language>zh-CN</dc:language>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>${manifestItems.join('\n    ')}</manifest>
  <spine>${spineItems.join('\n    ')}</spine>
</package>`
  });

  return buildZipStore(files);
}

export {
  isPng, toBase64, fromBase64,
  embedJsonInPng, extractJsonFromPng,
  embedRoleInPng, extractCharaFromPng, parseCharacterCard, roleToCardV2,
  novelToMarkdown, novelToEpub
};
