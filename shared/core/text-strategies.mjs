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

export function conversationStrategy({minReply, maxReply}) {
  return {
    type: 'conversation',
    schema: stringSchema('shortSummary', 'longSummary', 'reply'),
    validate(data) {
      const result = {
        shortSummary: data?.shortSummary ?? data?.短期总结,
        longSummary: data?.longSummary ?? data?.长期总结,
        reply: data?.reply ?? data?.回复
      };
      for (const [key, value] of Object.entries(result)) {
        if (typeof value !== 'string' || !value.trim()) throw new Error(key + ' 必须是非空字符串');
        if (key !== 'reply' && value.length > 24000) throw new Error(key + ' 超过 24000 字符');
        result[key] = value.trim();
      }
      const count = Array.from(result.reply).length;
      if ((minReply != null && count < minReply) || (maxReply != null && count > maxReply)) {
        throw new Error('模型回复为 ' + count + ' 字，超出设置范围，回复和总结未更新');
      }
      return result;
    }
  };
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
