package com.dzmm.workbench;

import java.io.*;
import java.util.*;

final class ModelProtocol {
    private static final String TEST_PROMPT = "Reply with exactly this JSON object: {\"ok\":true}. Do not use Markdown.";
    record Request(String url, String format, boolean test, Map<String, String> headers, String body) {}

    static int initialLevel(Object config) {
        if ("none".equals(text(config, "schemaType"))) return 2;
        return Boolean.TRUE.equals(get(config, "preferJsonObject")) && "chat".equals(text(config, "format")) ? 1 : 0;
    }

    static Request request(Object config) {
        return request(config, initialLevel(config));
    }

    static Request request(Object config, int compatibilityLevel) {
        boolean test = Boolean.TRUE.equals(get(config, "test"));
        String format = text(config, "format");
        String key = text(config, "key");
        String system = text(config, "system");
        var messages = new ArrayList<Map<String, String>>();
        if (test) messages.add(Map.of("role", "user", "content", TEST_PROMPT));
        else for (Object item : list(get(config, "messages"))) {
            messages.add(Map.of("role", text(item, "role"), "content", text(item, "text")));
        }
        var body = new LinkedHashMap<String, Object>();
        body.put("model", text(config, "model"));
        boolean streaming = !test && !Boolean.FALSE.equals(get(config, "stream"));
        body.put("stream", streaming);
        var outputConfig = new LinkedHashMap<String, Object>();
        var headers = new LinkedHashMap<String, String>();
        headers.put("Content-Type", "application/json");
        headers.put("Accept", !streaming ? "application/json" : "text/event-stream, application/json");
        switch (format) {
            case "chat" -> {
                if (streaming && Boolean.TRUE.equals(get(config, "includeUsage"))) {
                    body.put("stream_options", Map.of("include_usage", true));
                }
                headers.put("Authorization", "Bearer " + key);
                if (!system.isEmpty()) messages.add(0, Map.of("role", "system", "content", system));
                body.put("messages", messages);
            }
            case "responses" -> {
                headers.put("Authorization", "Bearer " + key);
                if (!system.isEmpty()) body.put("instructions", system);
                body.put("input", messages);
            }
            case "anthropic" -> {
                headers.put("x-api-key", key);
                headers.put("anthropic-version", "2023-06-01");
                if (!system.isEmpty()) body.put("system", system);
                body.put("messages", messages);
                body.put("max_tokens", test ? 64 : 4096);
            }
            default -> throw new IllegalArgumentException();
        }
        if (test && format.equals("responses")) body.put("max_output_tokens", 64);
        if (test && format.equals("chat")) body.put("max_completion_tokens", 64);
        if (!test) {
            String effort = text(config, "reasoningEffort");
            if (!effort.isEmpty() && !effort.equals("auto")) {
                switch (format) {
                    case "chat" -> body.put("reasoning_effort", effort);
                    case "responses" -> body.put("reasoning", Map.of("effort", effort));
                    case "anthropic" -> {
                        if (effort.equals("none")) body.put("thinking", Map.of("type", "disabled"));
                        else outputConfig.put("effort", effort);
                    }
                }
            }
            if (get(config, "temperature") instanceof Number value) body.put("temperature", value);
            if (get(config, "topP") instanceof Number value) body.put("top_p", value);
            if (format.equals("chat")) {
                if (get(config, "frequencyPenalty") instanceof Number value) body.put("frequency_penalty", value);
                if (get(config, "presencePenalty") instanceof Number value) body.put("presence_penalty", value);
                if (get(config, "repetitionPenalty") instanceof Number value) body.put("repetition_penalty", value);
            }
            if (get(config, "maxTokens") instanceof Number limit) {
                body.put(format.equals("responses") ? "max_output_tokens" : "max_tokens", limit.intValue());
            }
        }
        if (compatibilityLevel == 0 && !"none".equals(text(config, "schemaType"))) {
            var properties = new LinkedHashMap<String, Object>();
            if (test) properties.put("ok", Map.of("type", "boolean"));
            else for (String name : "memory".equals(text(config, "schemaType"))
                    ? List.of("shortSummary", "longSummary") : List.of("reply")) {
                properties.put(name, Map.of("type", "string"));
            }
            Object schema = get(config, "outputSchema");
            if (schema == null) schema = Map.of("type", "object", "properties", properties,
                "required", new ArrayList<>(properties.keySet()), "additionalProperties", false);
            String name = test ? "connection_test" : switch (text(config, "schemaType")) {
                case "" -> "conversation";
                case "novel" -> "novel_chapter";
                default -> text(config, "schemaType");
            };
            switch (format) {
                case "chat" -> body.put("response_format", Map.of("type", "json_schema", "json_schema",
                    Map.of("name", name, "strict", true, "schema", schema)));
                case "responses" -> body.put("text", Map.of("format", Map.of("type", "json_schema",
                    "name", name, "strict", true, "schema", schema)));
                case "anthropic" -> outputConfig.put("format", Map.of("type", "json_schema", "schema", schema));
            }
        } else if (compatibilityLevel == 1) {
            if (format.equals("chat")) body.put("response_format", Map.of("type", "json_object"));
            if (format.equals("responses")) body.put("text", Map.of("format", Map.of("type", "json_object")));
        }
        if (!outputConfig.isEmpty()) body.put("output_config", outputConfig);
        return new Request(text(config, "url"), format, test, headers, Json.stringify(body));
    }

    static int fallbackLevel(Request request, int level, int status, BufferedReader reader, Object config) throws IOException, ProviderException {
        if ((status != 400 && status != 422) || reader == null) return -1;
        String error = readBody(reader).toLowerCase(Locale.ROOT);
        // config 是本次请求的独立副本。网关拒绝用量参数时仅移除该参数，最多重试一次。
        if (request.format().equals("chat") && Boolean.TRUE.equals(get(config, "includeUsage")) &&
                (error.contains("stream_options") || error.contains("include_usage")) && config instanceof Map<?, ?> params) {
            params.remove("includeUsage");
            return level;
        }
        String effort = text(config, "reasoningEffort");
        if (!effort.isEmpty() && !effort.equals("auto") &&
                (error.contains("effort") || error.contains("reasoning") || error.contains("thinking"))) {
            throw new ProviderException("模型拒绝了推理设置，请在「AI 配置」中将推理强度改为「自动」或其他支持的档位。");
        }
        if (level >= 2) return -1;
        boolean formatParameter = error.contains("response_format") || error.contains("json_schema") ||
            error.contains("json_object") || error.contains("output_config") || error.contains("text.format");
        boolean unsupported = error.contains("unsupported") || error.contains("not supported") || error.contains("unavailable") ||
            error.contains("unknown") || error.contains("unrecognized") || error.contains("unexpected") ||
            error.contains("not permitted") || error.contains("extra_forbidden") ||
            error.contains("not allowed") || error.contains("invalid parameter") || error.contains("不支持") || error.contains("未知参数");
        if (!formatParameter || !unsupported) return -1;
        return request.format().equals("anthropic") ? 2 : level + 1;
    }

    static String response(Request request, int status, String contentType, BufferedReader reader) throws Exception {
        return response(request, status, contentType, reader, null);
    }

    static String response(Request request, int status, String contentType, BufferedReader reader,
                           java.util.function.Consumer<String> onDelta) throws Exception {
        return response(request, status, contentType, reader, onDelta, null);
    }

    private static void readUsage(Object value, Map<String, Long> counts) {
        if (counts == null) return;
        Object usage = get(value, "usage");
        if (usage == null) usage = get(get(value, "response"), "usage");
        if (usage == null) usage = get(get(value, "message"), "usage");
        if (usage == null) return;
        for (String key : List.of("input_tokens", "prompt_tokens", "output_tokens", "completion_tokens",
                "cache_read_input_tokens", "cache_creation_input_tokens", "prompt_cache_hit_tokens",
                "prompt_cache_miss_tokens", "cached_tokens")) {
            Object count = get(usage, key);
            if (count instanceof Number n && n.doubleValue() == n.longValue() && n.longValue() >= 0)
                counts.put(key, n.longValue());
        }
        Object hit = get(get(usage, "input_tokens_details"), "cached_tokens");
        if (hit == null) hit = get(get(usage, "prompt_tokens_details"), "cached_tokens");
        if (hit instanceof Number n && n.doubleValue() == n.longValue() && n.longValue() >= 0)
            counts.put("cached_tokens", n.longValue());
    }

    static String response(Request request, int status, String contentType, BufferedReader reader,
                           java.util.function.Consumer<String> onDelta, Map<String, Long> counts) throws Exception {
        if (status < 200 || status >= 300) throw new ProviderException(httpError(status));
        boolean streaming = contentType != null && contentType.toLowerCase(Locale.ROOT).contains("text/event-stream");
        String result;
        if (streaming) result = stream(reader, request.format(), onDelta, counts);
        else {
            Object json = Json.parse(readBody(reader));
            readUsage(json, counts);
            result = responseText(request.format(), json);
        }
        if (request.test()) {
            if (!Map.of("ok", true).equals(parseTest(result))) throw new ProviderException("模型未返回要求的 {\"ok\":true}");
        } else if (Json.blank(result)) {
            throw new ProviderException("模型没有返回文本");
        }
        return result;
    }

    private static Object parseTest(String result) {
        try { return Json.parse(result); } catch (IllegalArgumentException error) { return null; }
    }

    private static String readBody(Reader reader) throws IOException, ProviderException {
        var body = new StringBuilder();
        var buffer = new char[4096];
        int count;
        while ((count = reader.read(buffer)) != -1) {
            body.append(buffer, 0, count);
            if (body.length() > 4_000_000) throw new ProviderException("供应商响应过大");
        }
        return body.toString();
    }

    private static String responseText(String format, Object response) throws ProviderException {
        rejectError(response);
        return switch (format) {
            case "chat" -> {
                var choices = list(get(response, "choices"));
                if (!choices.isEmpty() && "length".equals(text(choices.get(0), "finish_reason"))) throw truncated();
                yield choices.isEmpty() ? "" : text(get(choices.get(0), "message"), "content");
            }
            case "responses" -> {
                var result = new StringBuilder();
                for (Object item : list(get(response, "output"))) result.append(blockText(item, "output_text"));
                yield result.length() == 0 ? text(response, "output_text") : result.toString();
            }
            case "anthropic" -> {
                if ("max_tokens".equals(text(response, "stop_reason"))) throw truncated();
                yield blockText(response, "text");
            }
            default -> "";
        };
    }

    private static String blockText(Object item, String type) {
        var result = new StringBuilder();
        for (Object block : list(get(item, "content"))) {
            if (type.equals(text(block, "type"))) result.append(text(block, "text"));
        }
        return result.toString();
    }

    private static String stream(BufferedReader reader, String format, java.util.function.Consumer<String> onDelta,
                                 Map<String, Long> counts) throws Exception {
        var data = new StringBuilder();
        var result = new StringBuilder();
        boolean complete = false;
        while (true) {
            String line = reader.readLine();
            if (line == null || line.isEmpty()) {
                if (data.length() != 0) {
                    String event = data.toString();
                    data.setLength(0);
                    if (event.equals("[DONE]")) return result.toString();
                    Object chunk = Json.parse(event);
                    rejectError(chunk);
                    readUsage(chunk, counts);
                    String type = text(chunk, "type");
                    String delta = "";
                    boolean limited = false;
                    if (format.equals("responses")) {
                        if (type.equals("response.output_text.delta")) delta = text(chunk, "delta");
                        if (type.equals("response.completed")) {
                            if (result.length() == 0) delta = responseText(format, get(chunk, "response"));
                            complete = true;
                        }
                    } else if (format.equals("anthropic")) {
                        Object block = type.equals("content_block_start") ? get(chunk, "content_block") : get(chunk, "delta");
                        if ("max_tokens".equals(text(block, "stop_reason"))) throw truncated();
                        if (type.equals("content_block_delta") || type.equals("content_block_start")) delta = text(block, "text");
                        complete = type.equals("message_stop");
                    } else {
                        for (Object choice : list(get(chunk, "choices"))) {
                            if ("0".equals(Objects.toString(get(choice, "index"), "0"))) {
                                limited = "length".equals(text(choice, "finish_reason"));
                                delta = text(get(choice, "delta"), "content");
                                complete |= get(choice, "finish_reason") != null;
                                break;
                            }
                        }
                    }
                    if (!delta.isEmpty()) {
                        result.append(delta);
                        if (onDelta != null) onDelta.accept(delta);
                        if (result.length() > 4_000_000) throw new ProviderException("供应商响应过大");
                    }
                    if (limited) throw truncated();
                    if (complete && !format.equals("chat")) return result.toString();
                }
                if (line == null) {
                    if (!complete) throw new ProviderException("供应商流式连接提前关闭");
                    return result.toString();
                }
            } else if (line.startsWith("data:")) {
                if (data.length() != 0) data.append('\n');
                data.append(line.substring(line.startsWith("data: ") ? 6 : 5));
                if (data.length() > 4_000_000) throw new ProviderException("供应商响应过大");
            }
        }
    }

    private static void rejectError(Object value) throws ProviderException {
        String type = text(value, "type");
        Object response = type.equals("response.incomplete") ? get(value, "response") : value;
        if ("max_output_tokens".equals(text(get(response, "incomplete_details"), "reason"))) throw truncated();
        if (get(value, "error") != null || Set.of("error", "response.failed", "response.incomplete").contains(type)) {
            throw new ProviderException("供应商返回错误或未完成响应");
        }
    }

    private static ProviderException truncated() {
        return new ProviderException("模型输出达到长度上限，回复和总结未更新。请缩短回复字数或使用支持更长输出的模型。");
    }

    private static String httpError(int status) {
        return switch (status) {
            case 400, 422 -> "供应商拒绝请求，请检查接口格式和模型 (HTTP " + status + ")";
            case 401, 403 -> "鉴权失败，请检查 API Key 或模型权限 (HTTP " + status + ")";
            case 404 -> "找不到接口或模型 (HTTP 404)";
            case 429 -> "供应商限流或配额不足 (HTTP 429)";
            default -> "供应商请求失败 (HTTP " + status + ")";
        };
    }

    private static Object get(Object value, String key) {
        return value instanceof Map<?, ?> map ? map.get(key) : null;
    }

    private static String text(Object value, String key) {
        return get(value, key) instanceof String string ? string : "";
    }

    private static List<?> list(Object value) {
        return value instanceof List<?> list ? list : List.of();
    }

    static final class ProviderException extends Exception {
        ProviderException(String message) { super(message); }
    }
}
