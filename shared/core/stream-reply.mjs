// 一些兼容服务将思考内容包在正文开头；流式预览也不能提前显示该部分。
export function plainReplyText(raw) {
  let text = raw.trimStart();
  while (text.startsWith('<think>')) {
    const end = text.indexOf('</think>');
    if (end < 0) return '';
    text = text.slice(end + 8).trimStart();
  }
  return '<think>'.startsWith(text) ? '' : text;
}

/**
 * 从尚未完整的流式 JSON 片段中增量提取并反转义 "reply" 字段文本，用于前端打字机实时展示。
 * @param {string} raw 已累积的模型原始输出文本
 * @returns {string} 当前已解码的 reply 正文
 */
export function extractStreamingReply(raw) {
  const match = raw.match(/"(?:reply|回复)"\s*:\s*"/);
  if (!match) return '';
  let i = match.index + match[0].length;
  let out = '';
  while (i < raw.length) {
    const ch = raw[i++];
    if (ch === '"') break;
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    if (i >= raw.length) break;
    const esc = raw[i++];
    if (esc === 'n') out += '\n';
    else if (esc === 'r') out += '\r';
    else if (esc === 't') out += '\t';
    else if (esc === '"' || esc === '\\' || esc === '/') out += esc;
    else if (esc === 'b') out += '\b';
    else if (esc === 'f') out += '\f';
    else if (esc === 'u') {
      if (i + 4 > raw.length) break;
      const code = parseInt(raw.slice(i, i + 4), 16);
      if (!Number.isNaN(code)) out += String.fromCharCode(code);
      i += 4;
    }
  }
  return out;
}
