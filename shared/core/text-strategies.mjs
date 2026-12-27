import { field } from './store.mjs';
import { stringSchema } from './model-output.mjs';

export function chapterStrategy(defaultTitle) {
  return {
    type: 'novel',
    schema: stringSchema('title', 'text'),
    validate(data) {
      return {
        title: field(data?.title ?? data?.标题 ?? defaultTitle, '章节名称', 80),
        text: field(data?.text ?? data?.正文, '章节正文', 60000)
      };
    }
  };
}

// 字数超限时保留完整正文，供用户决定是否接受。
export class ReplyLengthError extends Error {
  constructor(reply, count) {
    super('模型回复为 ' + count + ' 字，超出设置范围，回复和总结未更新');
    this.reply = reply;
  }
}

export function validateReply(text, { minReply, maxReply, replyLimitMode }, prefix = '') {
  if (!text.trim()) throw new Error('模型没有返回有效正文');
  const reply = (prefix + text).trim();
  if (replyLimitMode !== 'soft' && (minReply != null || maxReply != null)) {
    const count = Array.from(reply).length;
    if ((minReply != null && count < minReply) || (maxReply != null && count > maxReply)) {
      throw new ReplyLengthError(reply, count);
    }
  }
  return reply;
}

const roleFields = [
  ['name', '角色名称', 60], ['description', '角色简介', 500],
  ['prompt', '角色设定', 24000], ['greeting', '开场白', 4000]
];

export function roleStrategy(draft) {
  const partial = {};
  return {
    type: 'role',
    schema: stringSchema(...roleFields.map(([key]) => key)),
    validate(data) {
      const invalid = [];
      for (const [key, label, max] of roleFields) {
        try {
          partial[key] ??= field(draft?.[key] || (data?.[key] ?? data?.[label]), label, max);
        } catch (error) { invalid.push(error.message); }
      }
      if (invalid.length) throw new Error(invalid.join('，'));
      return { card: partial };
    },
    recover({originalOutput}) { return { originalOutput, partial }; }
  };
}
