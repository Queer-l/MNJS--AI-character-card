package com.dzmm.workbench;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.Map;

// Run on a desktop JDK with shared/java/Json.java and android/src/ImageClient.java.
public final class ImageClientTest {
    private static String request(String body, int status) throws Exception {
        var http = new HttpURLConnection(new URL("https://example.invalid")) {
            public void connect() { throw new AssertionError("Unexpected network access"); }
            public void disconnect() {}
            public boolean usingProxy() { return false; }
            public OutputStream getOutputStream() { return OutputStream.nullOutputStream(); }
            public int getResponseCode() { return status; }
            public InputStream getInputStream() throws IOException {
                if (body == null) throw new EOFException();
                return new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8));
            }
        };
        return ImageClient.generate(http, Map.of("params", Map.of("n", 1), "key", "dummy"), 1000);
    }

    private static void fails(String body, int status, String message) throws Exception {
        try {
            request(body, status);
            throw new AssertionError("Expected failure: " + message);
        } catch (ImageClient.Failure error) {
            if (!error.getMessage().contains(message) || error.getMessage().contains("private-text"))
                throw new AssertionError(error.getMessage());
        }
    }

    public static void main(String[] args) throws Exception {
        String large = "AQID".repeat(1_000_000);
        String json = "{\"created\":1,\"created\":2,\"data\":[{\"b64_json\":\"" + large + "\"}]}";
        if (!large.equals(request("\uFEFF\n" + json, 200))) throw new AssertionError();
        if (!"/9j/".equals(request("{\"data\":[{\"b64_json\":\"\\/9j\\/\"}]}", 200))) throw new AssertionError();
        fails(null, 200, "连接中断");
        fails(" \n", 204, "空响应");
        fails("<html>private-text", 200, "网页");
        fails("data: private-text", 200, "事件流");
        fails("{\"private-text\":", 200, "JSON");
        fails("{\"error\":\"private-text\"}", 200, "返回错误");
        fails("{\"data\":[{\"url\":\"private-text\"}]}", 200, "链接");
        fails("{\"data\":[]}", 200, "b64_json");
        fails("", 401, "401");
        fails("a".repeat(12 * 1024 * 1024 + 1), 200, "过大");
        String text = "中文\n\"\\\t\u0000";
        if (!text.equals(Json.parse(Json.stringify(text)))) throw new AssertionError();
        for (String invalid : new String[]{json, "\"\\q\"", "\"\\u00xz\"", "\"\n\"", "\"unfinished", "\"\\"}) {
            try {
                Json.parse(invalid);
                throw new AssertionError("Invalid JSON accepted");
            } catch (IllegalArgumentException expected) {}
        }
        System.out.println("ImageClient and JSON checks passed");
    }
}
