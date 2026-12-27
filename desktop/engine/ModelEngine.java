package com.dzmm.workbench;

import java.io.*;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;

public final class ModelEngine {
    private static final PrintWriter OUTPUT = new PrintWriter(new OutputStreamWriter(System.out, StandardCharsets.UTF_8), true);

    public static void main(String[] args) {
        try (var input = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
            run(Json.parse(input.readLine()));
        } catch (ModelProtocol.ProviderException error) {
            emit("error", "message", error.getMessage());
        } catch (java.net.http.HttpTimeoutException error) {
            emit("error", "message", "请求超时");
        } catch (IOException error) {
            emit("error", "message", "网络连接中断或无法连接供应商");
        } catch (Exception error) {
            emit("error", "message", "无法解析供应商响应或请求配置无效");
        }
    }

    private static void run(Object config) throws Exception {
        var client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(12))
            .followRedirects(HttpClient.Redirect.NEVER).build();
        int level = ModelProtocol.initialLevel(config);
        while (true) {
            var model = ModelProtocol.request(config, level);
            var request = HttpRequest.newBuilder(URI.create(model.url()))
                .timeout(Duration.ofSeconds(model.test() ? 20 : 180));
            model.headers().forEach(request::header);
            var response = client.send(request.POST(HttpRequest.BodyPublishers.ofString(model.body())).build(),
                HttpResponse.BodyHandlers.ofInputStream());
            try (var reader = new BufferedReader(new InputStreamReader(response.body(), StandardCharsets.UTF_8))) {
                int fallback = ModelProtocol.fallbackLevel(model, level, response.statusCode(), reader, config);
                if (fallback >= 0) {
                    level = fallback;
                    continue;
                }
                emit("done", "text", ModelProtocol.response(model, response.statusCode(),
                    response.headers().firstValue("Content-Type").orElse(""), reader));
                return;
            }
        }
    }

    private static void emit(String type, String key, String value) {
        OUTPUT.println(Json.stringify(Map.of("type", type, key, value)));
    }

}
