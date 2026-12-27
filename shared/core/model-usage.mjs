// 各协议的 usage 是累计快照。流式首帧和尾帧可能各自只带一部分字段。
const valid = n => Number.isSafeInteger(n) && n >= 0;
const first = (...values) => values.find(valid);

export function normalizeUsage(raw = {}) {
  const output = first(raw.output_tokens, raw.completion_tokens);
  const hit = first(raw.cache_read_input_tokens, raw.prompt_cache_hit_tokens,
    raw.input_tokens_details?.cached_tokens, raw.prompt_tokens_details?.cached_tokens, raw.cached_tokens);
  let input = first(raw.input_tokens, raw.prompt_tokens);
  // Anthropic 的 input_tokens 不含缓存写入和读取，OpenAI 和 DeepSeek 已经包含。
  if (valid(raw.input_tokens) && (valid(raw.cache_read_input_tokens) || valid(raw.cache_creation_input_tokens))) {
    input += first(raw.cache_read_input_tokens, 0) + first(raw.cache_creation_input_tokens, 0);
  } else if (!valid(input) && valid(hit) && valid(raw.prompt_cache_miss_tokens)) {
    input = hit + raw.prompt_cache_miss_tokens;
  }
  const usage = {};
  if (valid(input)) usage.inputTokens = input;
  if (valid(output)) usage.outputTokens = output;
  if (valid(hit) && valid(input) && hit <= input) usage.cachedTokens = hit;
  return usage;
}

// 命中率的分母仅使用报告缓存数据的请求，避免把未知当作未命中。
export function addUsage(previous = {}, sample = {}) {
  const next = { ...previous, requests: (previous.requests ?? 0) + 1 };
  for (const key of ['input', 'output']) {
    const field = key + 'Tokens';
    if (!valid(sample[field])) continue;
    next[field] = (previous[field] ?? 0) + sample[field];
    next[key + 'Reports'] = (previous[key + 'Reports'] ?? 0) + 1;
  }
  if (valid(sample.cachedTokens) && valid(sample.inputTokens) && sample.cachedTokens <= sample.inputTokens) {
    next.cachedTokens = (previous.cachedTokens ?? 0) + sample.cachedTokens;
    next.cacheInputTokens = (previous.cacheInputTokens ?? 0) + sample.inputTokens;
    next.cacheReports = (previous.cacheReports ?? 0) + 1;
  }
  return next;
}

export function meteredRequest(store, transport, notify) {
  return ({ profileId, ...payload }, ...args) => {
    const request = transport({ ...payload, includeUsage: true }, ...args);
    if (!profileId) return request;
    const record = () => {
      const usage = store.recordProfileUsage(profileId, request.usage);
      if (usage && request.usage) notify?.({ type: 'profile-usage', id: profileId, usage });
    };
    // 独立观察最终结果，保留原请求的流式回调、取消机制及错误。
    request.result.then(record, () => {
      if (request.usage?.inputTokens != null || request.usage?.outputTokens != null) record();
    });
    return request;
  };
}
