/**
 * @file 桌面端原生 fetch 模型与 TTS 客户端。
 * 兼容 OpenAI Chat Completions、OpenAI Responses 与 Anthropic Messages 协议，
 * 支持 SSE 流式增量提取 reply、结构化输出自动降级、超时/手动取消与 /audio/speech 语音合成。
 */
const TEST_PROMPT = 'Reply with exactly this JSON object: {"ok":true}. Do not use Markdown.';
const MAX_RESPONSE_CHARS = 4_000_000;

class ProviderError extends Error {}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function get(value, key) {
  return isPlainObject(value) ? value[key] : undefined;
}

function text(value, key) {
  const field = get(value, key);
  return typeof field === 'string' ? field : '';
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

const { extractStreamingReply, plainReplyText } = require('../../shared/core/stream-reply.mjs');
const { normalizeUsage } = require('../../shared/core/model-usage.mjs');

function initialLevel(config) {
  if (config?.schemaType === 'none') return 2;
  return config?.preferJsonObject && config.format === 'chat' ? 1 : 0;
}

/**
 * 按指定协议格式与结构化输出兼容级别构造 HTTP 请求配置。
 * @param {object} config 请求参数（format/url/model/key/system/messages/采样参数等）
 * @param {number} [compatibilityLevel=0] 0=json_schema，1=json_object，2=纯文本无约束
 * @returns {{ url: string, format: string, test: boolean, headers: Record<string, string>, body: string }}
 */
function buildRequest(config, compatibilityLevel = initialLevel(config)) {
  const test = config?.test === true;
  const schemaType = config?.schemaType ?? (test ? 'test' : 'conversation');
  const format = text(config, 'format');
  const key = text(config, 'key');
  const system = text(config, 'system');
  const messages = [];
  if (test) {
    messages.push({ role: 'user', content: TEST_PROMPT });
  } else {
    for (const item of list(get(config, 'messages'))) {
      messages.push({ role: text(item, 'role'), content: text(item, 'text') });
    }
  }

  const body = {
    model: text(config, 'model'),
    stream: !test && config.stream !== false
  };
  const headers = {
    'Content-Type': 'application/json',
    Accept: test || config.stream === false ? 'application/json' : 'text/event-stream, application/json'
  };

  if (format === 'chat') {
    headers.Authorization = `Bearer ${key}`;
    if (body.stream && config.includeUsage) body.stream_options = { include_usage: true };
    if (system) messages.unshift({ role: 'system', content: system });
    body.messages = messages;
  } else if (format === 'responses') {
    headers.Authorization = `Bearer ${key}`;
    if (system) body.instructions = system;
    body.input = messages;
  } else if (format === 'anthropic') {
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
    if (system) body.system = system;
    body.messages = messages;
    body.max_tokens = test ? 64 : (Number.isInteger(config?.maxTokens) ? config.maxTokens : 4096);
  } else {
    throw new Error('无效的接口格式');
  }

  if (!test) {
    if (typeof config?.temperature === 'number' && Number.isFinite(config.temperature)) body.temperature = config.temperature;
    if (typeof config?.topP === 'number' && Number.isFinite(config.topP)) body.top_p = config.topP;
    if (format === 'chat') {
      for (const [key, param] of [['frequencyPenalty','frequency_penalty'], ['presencePenalty','presence_penalty'], ['repetitionPenalty','repetition_penalty']]) {
        if (Number.isFinite(config[key])) body[param] = config[key];
      }
    }
    if (Number.isInteger(config?.maxTokens)) {
      if (format === 'chat') body.max_tokens = config.maxTokens;
      else if (format === 'responses') body.max_output_tokens = config.maxTokens;
    }
  }

  if (test && format === 'responses') body.max_output_tokens = 64;
  if (test && format === 'chat') body.max_completion_tokens = 64;

  if (schemaType !== 'none') {
    if (compatibilityLevel === 0) {
      const properties = test
        ? { ok: { type: 'boolean' } }
        : schemaType === 'novel'
          ? { title: { type: 'string' }, text: { type: 'string' } }
          : schemaType === 'memory'
            ? { shortSummary: { type: 'string' }, longSummary: { type: 'string' } }
            : { reply: { type: 'string' } };
      const schema = config.outputSchema ?? {
        type: 'object',
        properties,
        required: Object.keys(properties),
        additionalProperties: false
      };
      const name = test ? 'connection_test' : schemaType === 'novel' ? 'novel_chapter' : schemaType;
      if (format === 'chat') {
        body.response_format = { type: 'json_schema', json_schema: { name, strict: true, schema } };
      } else if (format === 'responses') {
        body.text = { format: { type: 'json_schema', name, strict: true, schema } };
      } else if (format === 'anthropic') {
        body.output_config = { format: { type: 'json_schema', schema } };
      }
    } else if (compatibilityLevel === 1) {
      if (format === 'chat') body.response_format = { type: 'json_object' };
      if (format === 'responses') body.text = { format: { type: 'json_object' } };
    }
  }

  const effort = config.reasoningEffort;
  if (!test && effort && effort !== 'auto') {
    if (format === 'chat') body.reasoning_effort = effort;
    else if (format === 'responses') body.reasoning = { effort };
    else if (effort === 'none') body.thinking = { type: 'disabled' };
    else body.output_config = { ...body.output_config, effort };
  }
  return {
    url: text(config, 'url'),
    format,
    test,
    headers,
    body: JSON.stringify(body)
  };
}

function fallbackLevel(request, level, status, errorBody) {
  if ((status !== 400 && status !== 422) || level >= 2 || !errorBody) return -1;
  const error = errorBody.toLowerCase();
  const formatParameter = ['response_format', 'json_schema', 'json_object', 'output_config', 'text.format']
    .some(token => error.includes(token));
  const unsupported = [
    'unsupported', 'not supported', 'unavailable', 'unknown', 'unrecognized', 'unexpected',
    'not permitted', 'extra_forbidden', 'not allowed', 'invalid parameter', '不支持', '未知参数'
  ].some(token => error.includes(token));
  if (!formatParameter || !unsupported) return -1;
  return request.format === 'anthropic' ? 2 : level + 1;
}

function truncatedError() {
  return new ProviderError('模型输出达到长度上限，回复和总结未更新。请缩短回复字数或使用支持更长输出的模型。');
}

function httpError(status) {
  if (status === 400 || status === 422) return `供应商拒绝请求，请检查接口格式和模型 (HTTP ${status})`;
  if (status === 401 || status === 403) return `鉴权失败，请检查 API Key 或模型权限 (HTTP ${status})`;
  if (status === 404) return '找不到接口或模型 (HTTP 404)';
  if (status === 429) return '供应商限流或配额不足 (HTTP 429)';
  return `供应商请求失败 (HTTP ${status})`;
}

function rejectError(value) {
  const type = text(value, 'type');
  const response = type === 'response.incomplete' ? get(value, 'response') : value;
  if (text(get(response, 'incomplete_details'), 'reason') === 'max_output_tokens') throw truncatedError();
  if (get(value, 'error') != null || ['error', 'response.failed', 'response.incomplete'].includes(type)) {
    throw new ProviderError('供应商返回错误或未完成响应');
  }
}

function blockText(item, type) {
  let result = '';
  for (const block of list(get(item, 'content'))) {
    if (text(block, 'type') === type) result += text(block, 'text');
  }
  return result;
}

function responseText(format, response) {
  rejectError(response);
  if (format === 'chat') {
    const choices = list(get(response, 'choices'));
    if (choices.length && text(choices[0], 'finish_reason') === 'length') throw truncatedError();
    return choices.length ? text(get(choices[0], 'message'), 'content') : '';
  }
  if (format === 'responses') {
    let result = '';
    for (const item of list(get(response, 'output'))) result += blockText(item, 'output_text');
    return result || text(response, 'output_text');
  }
  if (format === 'anthropic') {
    if (text(response, 'stop_reason') === 'max_tokens') throw truncatedError();
    return blockText(response, 'text');
  }
  return '';
}

function isOkTestResult(raw) {
  try {
    const parsed = JSON.parse(raw);
    return isPlainObject(parsed) && Object.keys(parsed).length === 1 && parsed.ok === true;
  } catch {
    return false;
  }
}

async function readBodyLimited(response) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let body = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      body += decoder.decode(value, { stream: true });
      if (body.length > MAX_RESPONSE_CHARS) throw new ProviderError('供应商响应过大');
    }
    body += decoder.decode();
    if (body.length > MAX_RESPONSE_CHARS) throw new ProviderError('供应商响应过大');
    return body;
  } finally {
    reader.releaseLock();
  }
}

function readUsage(value, raw) {
  const counts = value?.response?.usage ?? value?.usage ?? value?.message?.usage;
  if (!counts) return;
  for (const [key, count] of Object.entries(counts)) {
    if (Number.isSafeInteger(count) && count >= 0) raw[key] = count;
  }
  const cached = counts.input_tokens_details?.cached_tokens ?? counts.prompt_tokens_details?.cached_tokens;
  if (Number.isSafeInteger(cached) && cached >= 0) raw.cached_tokens = cached;
}

async function readEventStream(response, format, onDelta, plain, usage) {
  if (!response.body) throw new ProviderError('供应商流式连接提前关闭');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let data = '';
  let result = '';
  let lastReply = '';
  let lastPreview = 0;
  let complete = false;

  const processEvent = () => {
    if (!data) return false;
    const event = data;
    data = '';
    if (event === '[DONE]') return true;
    const chunk = JSON.parse(event);
    rejectError(chunk);
    readUsage(chunk, usage);
    const type = text(chunk, 'type');
    let delta = '', truncated = false;
    if (format === 'responses') {
      if (type === 'response.output_text.delta') delta = text(chunk, 'delta');
      if (type === 'response.completed') {
        if (!result) delta = responseText(format, get(chunk, 'response'));
        complete = true;
      }
    } else if (format === 'anthropic') {
      const block = type === 'content_block_start' ? get(chunk, 'content_block') : get(chunk, 'delta');
      if (text(block, 'stop_reason') === 'max_tokens') throw truncatedError();
      if (type === 'content_block_delta' || type === 'content_block_start') delta = text(block, 'text');
      complete = type === 'message_stop';
    } else {
      for (const choice of list(get(chunk, 'choices'))) {
        const index = get(choice, 'index');
        if (String(index ?? 0) === '0') {
          truncated = text(choice, 'finish_reason') === 'length';
          delta = text(get(choice, 'delta'), 'content');
          complete = complete || get(choice, 'finish_reason') != null;
          break;
        }
      }
    }
    if (delta) {
      result += delta;
      if (result.length > MAX_RESPONSE_CHARS) throw new ProviderError('供应商响应过大');
      if (onDelta && Date.now() - lastPreview >= 40) {
        const replyNow = plain ? plainReplyText(result) : extractStreamingReply(result);
        if (replyNow && replyNow !== lastReply) {
          lastReply = replyNow;
          lastPreview = Date.now();
          onDelta(replyNow);
        }
      }
    }
    if (truncated) throw truncatedError();
    return complete && format !== 'chat';
  };

  const processLine = line => {
    if (line === '') return processEvent();
    if (line.startsWith('data:')) {
      if (data) data += '\n';
      data += line.slice(line.startsWith('data: ') ? 6 : 5);
      if (data.length > MAX_RESPONSE_CHARS) throw new ProviderError('供应商响应过大');
    }
    return false;
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        let line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.endsWith('\r')) line = line.slice(0, -1);
        if (processLine(line)) return result;
      }
      if (buffer.length > MAX_RESPONSE_CHARS) throw new ProviderError('供应商响应过大');
    }
    buffer += decoder.decode();
    if (buffer) {
      const line = buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer;
      if (processLine(line)) return result;
    }
    if (processEvent()) return result;
    if (!complete) throw new ProviderError('供应商流式连接提前关闭');
    return result;
  } catch (error) {
    // Preserve the already received tail even if the preview throttle has not fired.
    if (onDelta && result.length <= MAX_RESPONSE_CHARS) {
      const tail = plain ? plainReplyText(result) : extractStreamingReply(result);
      if (tail && tail !== lastReply) onDelta(tail, true);
    }
    throw error;
  } finally {
    try { await reader.cancel(); } catch {}
    reader.releaseLock();
  }
}

/**
 * 发起一次可取消的模型请求，自动处理结构化输出 400/422 降级与 SSE 流式读取。
 * @param {object} payload 请求配置
 * @param {number} timeout 超时毫秒数
 * @param {(replyText: string) => void} [onDelta] 流式 reply 增量回调
 * @returns {{ result: Promise<string>, cancel: () => void }}
 */
function modelRequest(payload, timeout, onDelta) {
  const usage = {}, rawUsage = {};
  const controller = new AbortController();
  let abortReason = null;
  let timer = setTimeout(() => {
    abortReason = '请求超时';
    controller.abort();
  }, timeout);

  const run = async () => {
    try {
      let level = initialLevel(payload);
      while (true) {
        const model = buildRequest(payload, level);
        const response = await fetch(model.url, {
          method: 'POST',
          headers: model.headers,
          body: model.body,
          redirect: 'manual',
          signal: controller.signal
        });

        const status = response.status;
        if (status < 200 || status >= 300) {
          let errorBody = '';
          try { errorBody = await readBodyLimited(response); } catch {}
          if (model.format === 'chat' && payload.includeUsage && [400, 422].includes(status) &&
              /stream_options|include_usage/i.test(errorBody)) {
            payload = { ...payload, includeUsage: false };
            continue;
          }
          const nextLevel = fallbackLevel(model, level, status, errorBody);
          if (nextLevel >= 0) {
            level = nextLevel;
            continue;
          }
          if ([400, 422].includes(status) && payload.reasoningEffort && payload.reasoningEffort !== 'auto' &&
              /reasoning|effort|thinking/i.test(errorBody)) {
            throw new ProviderError('模型拒绝了推理设置，请在「AI 配置」中将推理强度改为「自动」或其他支持的档位。');
          }
          throw new ProviderError(httpError(status));
        }

        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        const streaming = contentType.includes('text/event-stream');
        let output;
        if (streaming) {
          output = await readEventStream(response, model.format, onDelta, payload.plainReply, rawUsage);
        } else {
          const json = JSON.parse(await readBodyLimited(response));
          readUsage(json, rawUsage);
          output = responseText(model.format, json);
        }

        if (model.test) {
          if (!isOkTestResult(output)) throw new ProviderError('模型未返回要求的 {"ok":true}');
        } else if (!output.trim()) {
          throw new ProviderError('模型没有返回文本');
        }
        return output;
      }
    } catch (error) {
      if (abortReason) throw new Error(abortReason);
      if (error instanceof ProviderError) throw new Error(error.message);
      if (error?.name === 'AbortError') throw new Error('已停止生成');
      if (error instanceof TypeError) throw new Error('网络连接中断或无法连接供应商');
      throw new Error('无法解析供应商响应或请求配置无效');
    } finally {
      Object.assign(usage, normalizeUsage(rawUsage));
      clearTimeout(timer);
    }
  };

  return {
    usage,
    result: run(),
    cancel: () => {
      if (!abortReason) abortReason = '已停止生成';
      clearTimeout(timer);
      controller.abort();
    }
  };
}

/**
 * 调用 OpenAI 兼容 /audio/speech 接口合成语音并返回 Base64 音频数据。
 * @param {{ url: string, key: string, model: string, voice: string, input: string }} options TTS 请求参数
 * @param {number} [timeout=30000] 超时毫秒数
 * @returns {Promise<{ mime: string, base64: string }>}
 */
async function ttsRequest({ url, key, model, voice, input }, timeout = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`
      },
      body: JSON.stringify({ model, voice, input, response_format: 'mp3' }),
      redirect: 'manual',
      signal: controller.signal
    });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`语音合成请求失败 (HTTP ${response.status})`);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length) throw new Error('语音服务未返回音频数据');
    const mime = (response.headers.get('content-type') || 'audio/mpeg').split(';')[0].trim();
    return { mime, base64: bytes.toString('base64') };
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('语音合成超时');
    if (error instanceof TypeError) throw new Error('无法连接语音合成服务');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { modelRequest, buildRequest, fallbackLevel, extractStreamingReply, ttsRequest };
