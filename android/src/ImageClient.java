package com.dzmm.workbench;

import java.io.*;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.*;

final class ImageClient {
    static final class Failure extends Exception {
        Failure(String message) { super(message); }
    }

    static String generate(HttpURLConnection http, Map<?, ?> config, int timeout) throws Exception {
        var params = (Map<?, ?>) config.get("params");
        String reference = (String) config.get("reference");
        http.setConnectTimeout(12000);
        http.setReadTimeout(timeout);
        http.setInstanceFollowRedirects(false);
        http.setRequestMethod("POST");
        http.setRequestProperty("Accept", "application/json");
        http.setRequestProperty("Authorization", "Bearer " + config.get("key"));
        http.setDoOutput(true);
        byte[] body;
        if (reference != null && !reference.isEmpty()) {
            String boundary = "MNJS-" + UUID.randomUUID();
            http.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
            var bytes = new ByteArrayOutputStream();
            var out = new DataOutputStream(bytes);
            for (var entry : params.entrySet()) {
                out.writeBytes("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + entry.getKey() + "\"\r\n\r\n");
                out.write(entry.getValue().toString().getBytes(StandardCharsets.UTF_8));
                out.writeBytes("\r\n");
            }
            out.writeBytes("--" + boundary + "\r\nContent-Disposition: form-data; name=\"image\"; filename=\"reference.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n");
            out.write(Base64.getDecoder().decode(reference));
            out.writeBytes("\r\n--" + boundary + "--\r\n");
            body = bytes.toByteArray();
        } else {
            http.setRequestProperty("Content-Type", "application/json");
            body = Json.stringify(params).getBytes(StandardCharsets.UTF_8);
        }
        http.setFixedLengthStreamingMode(body.length);
        try (var output = http.getOutputStream()) { output.write(body); }
        int status = http.getResponseCode();
        if (status < 200 || status >= 300) throw new Failure("绘图请求失败 (HTTP " + status + ")，请检查地址、密钥、模型权限与额度");
        try (var reader = new InputStreamReader(http.getInputStream(), StandardCharsets.UTF_8)) {
            var result = new StringBuilder();
            char[] buf = new char[8192];
            int n;
            while ((n = reader.read(buf)) != -1) {
                if (result.length() + n > 12 * 1024 * 1024) throw new Failure("绘图响应过大，请降低尺寸或质量");
                result.append(buf, 0, n);
            }
            return readImage(result, status);
        } catch (IOException error) {
            throw new Failure("绘图接口已响应 (HTTP " + status + ")，读取图片时连接中断或超时，请先查看供应商记录");
        }
    }

    private static String readImage(StringBuilder result, int status) throws Failure {
        int start = 0;
        while (start < result.length() && (result.charAt(start) == '\uFEFF' ||
                Character.isWhitespace(result.charAt(start)))) start++;
        String info = " (HTTP " + status + "，" + result.length() + " 字符)";
        if (start == result.length()) throw new Failure("绘图接口返回空响应" + info + "，请先查看供应商记录");
        if (result.charAt(start) == '<') throw new Failure("绘图接口返回网页或 XML" + info + "，请检查网关");
        String body = result.substring(start);
        if (body.startsWith("data:") || body.startsWith("event:")) {
            throw new Failure("绘图接口返回事件流" + info + "，请使用非流式 JSON 接口");
        }
        Object response;
        try {
            response = Json.parseProviderResponse(body);
        } catch (RuntimeException error) {
            throw new Failure("绘图响应不是完整有效的 JSON" + info + "，请先查看供应商记录");
        }
        if (response instanceof Map<?, ?> data) {
            if (data.get("data") instanceof List<?> entries && !entries.isEmpty() &&
                    entries.get(0) instanceof Map<?, ?> first) {
                if (first.get("b64_json") instanceof String encoded && !encoded.isEmpty()) return encoded;
                if (first.get("url") instanceof String) throw new Failure("绘图接口只返回图片链接，请配置为返回 b64_json");
            }
            if (data.get("error") != null) throw new Failure("绘图接口返回错误" + info + "，请查看供应商记录");
        }
        throw new Failure("绘图接口未返回 data[0].b64_json 图片" + info);
    }
}
