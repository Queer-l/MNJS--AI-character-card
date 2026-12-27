package com.dzmm.workbench;

import android.content.pm.ActivityInfo;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class NativeBridge {
    private static final String KEY_ALIAS = "dzmm-model-api-keys";
    private static final int MAX_IMAGE_BYTES = 8 * 1024 * 1024;
    private static final int MAX_IMAGE_EDGE = 2048;
    private final AtomicFile workspace, drafts;
    private final File images;
    private final MainActivity context;
    private final WebView web;
    private final ConcurrentHashMap<String, Request> requests = new ConcurrentHashMap<>();
    private final java.util.concurrent.ExecutorService workers = Executors.newCachedThreadPool();
    private final ScheduledExecutorService deadlines = Executors.newSingleThreadScheduledExecutor();
    private volatile boolean closed;
    private Integer orientationBeforeBattle;

    NativeBridge(MainActivity context, WebView web, File images) {
        this.context = context;
        this.web = web;
        this.images = images;
        workspace = new AtomicFile(new File(context.getFilesDir(), "workspace.json"));
        drafts = new AtomicFile(new File(context.getFilesDir(), "workspace.json.drafts"));
    }

    @JavascriptInterface public void openPlugin(String title, String document) {
        byte[] bytes = document.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > 257 * 1024) throw new IllegalArgumentException("插件文件过大");
        context.runOnUiThread(() -> {
            if (!closed && !context.isFinishing()) {
                context.startActivity(new Intent(context, PluginActivity.class)
                    .putExtra("title", title).putExtra("document", bytes));
            }
        });
    }

    @JavascriptInterface public void setBattleLandscape(boolean active) {
        context.runOnUiThread(() -> {
            if (closed || context.isFinishing()) return;
            if (active && orientationBeforeBattle == null) {
                orientationBeforeBattle = context.getRequestedOrientation();
                context.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            } else if (!active && orientationBeforeBattle != null) {
                context.setRequestedOrientation(orientationBeforeBattle);
                orientationBeforeBattle = null;
            }
        });
    }

    @JavascriptInterface public void saveNovelText(String filename, String text) {
        String mime = filename.endsWith(".json") ? "application/json" : "text/plain";
        saveFile(filename, mime, text.getBytes(StandardCharsets.UTF_8));
    }

    @JavascriptInterface public void saveRolePng(String filename, String encoded) {
        saveFile(filename, "image/png", Base64.decode(encoded, Base64.NO_WRAP));
    }

    @JavascriptInterface public void saveArtwork(String filename, String encoded) {
        saveFile(filename, filename.endsWith(".jpg") ? "image/jpeg" : "image/png", Base64.decode(encoded, Base64.NO_WRAP));
    }

    private void saveFile(String filename, String mime, byte[] bytes) {
        context.runOnUiThread(() -> {
            if (!closed) context.saveFile(filename, mime, bytes);
        });
    }

    @JavascriptInterface public String access(String action, String raw) {
        try {
            return switch (action) {
                case "read" -> readWorkspace(workspace);
                case "readDrafts" -> readWorkspace(drafts);
                case "write", "writeDrafts" -> {
                    write(action.equals("write") ? workspace : drafts, ((String) Json.parse(raw)).getBytes(StandardCharsets.UTF_8));
                    yield "{}";
                }
                case "encrypt" -> value(encrypt((String) Json.parse(raw)));
                case "decrypt" -> value(decrypt((String) Json.parse(raw)));
                case "readImage" -> {
                    String key = (String) Json.parse(raw);
                    if (!key.matches("[a-f0-9]{64}\\.(png|jpg)")) throw new IOException();
                    byte[] bytes = new AtomicFile(new File(images, key)).readFully();
                    yield value(Base64.encodeToString(bytes, Base64.NO_WRAP));
                }
                default -> throw new IOException("无效请求");
            };
        } catch (Exception error) {
            String message = switch (action) {
                case "read", "write" -> "无法读取或保存本地工作台数据";
                case "encrypt", "decrypt" -> "无法访问系统密钥存储";
                case "readImage" -> "无法读取角色图片";
                default -> "无法保存角色图片";
            };
            return Json.stringify(Map.of("error", message));
        }
    }

    @JavascriptInterface public String saveRoleImage(String name, String encoded) {
        if (encoded.length() > ((MAX_IMAGE_BYTES + 2) / 3) * 4) return imageError("单张图片最大支持 8 MB");
        byte[] bytes;
        try {
            bytes = Base64.decode(encoded, Base64.DEFAULT);
        } catch (IllegalArgumentException error) {
            return imageError("图片数据读取失败，请重新选择");
        }
        if (bytes.length > MAX_IMAGE_BYTES) return imageError("单张图片最大支持 8 MB");
        if (bytes.length == 0) return imageError("图片文件为空");

        String extension;
        String[] mime = { null };
        try {
            var source = ImageDecoder.createSource(ByteBuffer.wrap(bytes));
            var image = ImageDecoder.decodeBitmap(source, (decoder, info, input) -> {
                mime[0] = info.getMimeType();
                int width = info.getSize().getWidth();
                int height = info.getSize().getHeight();
                double scale = Math.min(1.0, (double) MAX_IMAGE_EDGE / Math.max(width, height));
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                decoder.setTargetSize(Math.max(1, (int) (width * scale)), Math.max(1, (int) (height * scale)));
            });
            try {
                switch (mime[0]) {
                    case "image/png" -> extension = ".png";
                    case "image/jpeg" -> extension = ".jpg";
                    case "image/webp", "image/heif", "image/heic" -> {
                        var converted = new ByteArrayOutputStream();
                        boolean alpha = image.hasAlpha();
                        if (!image.compress(alpha ? Bitmap.CompressFormat.PNG : Bitmap.CompressFormat.JPEG, 92, converted)) {
                            return imageError("图片转换失败，请将图片另存为 JPEG 或 PNG");
                        }
                        extension = alpha ? ".png" : ".jpg";
                        bytes = converted.toByteArray();
                    }
                    default -> { return imageError("请选择 PNG、JPEG、WebP 或 HEIC／HEIF 图片"); }
                }
            } finally {
                image.recycle();
            }
        } catch (IOException | IllegalArgumentException error) {
            return imageError("手机无法解码这张图片，请将图片另存为 JPEG 或 PNG");
        }
        try {
            return value(writeImage(bytes, name, extension));
        } catch (Exception error) {
            return imageError("无法写入本地图片，请检查手机剩余空间");
        }
    }

    private static String imageError(String message) {
        return Json.stringify(Map.of("error", message));
    }

    private String readWorkspace(AtomicFile workspace) throws IOException {
        try {
            return value(new String(workspace.readFully(), StandardCharsets.UTF_8));
        } catch (FileNotFoundException error) {
            if (workspace.getBaseFile().exists()) throw error;
            return "{\"value\":null}";
        }
    }

    private static String value(Object value) {
        return Json.stringify(Map.of("value", value));
    }

    private static void write(AtomicFile target, byte[] bytes) throws IOException {
        FileOutputStream file = target.startWrite();
        try {
            file.write(bytes);
            file.getFD().sync();
            target.finishWrite(file);
        } catch (IOException error) {
            target.failWrite(file);
            throw error;
        }
    }

    InputStream openImage(String key) throws IOException {
        return new AtomicFile(new File(images, key)).openRead();
    }

    private Map<String, String> writeImage(byte[] bytes, String name, String extension) throws Exception {
        var key = new StringBuilder(68);
        for (byte part : MessageDigest.getInstance("SHA-256").digest(bytes)) {
            key.append(Character.forDigit((part & 255) >>> 4, 16)).append(Character.forDigit(part & 15, 16));
        }
        key.append(extension);
        File file = new File(images, key.toString());
        if (!file.exists()) write(new AtomicFile(file), bytes);
        return Map.of("key", key.toString(), "name", name);
    }

    private SecretKey deviceKey(boolean create) throws Exception {
        KeyStore keystore = KeyStore.getInstance("AndroidKeyStore");
        keystore.load(null);
        var existing = (SecretKey) keystore.getKey(KEY_ALIAS, null);
        if (existing != null) return existing;
        if (!create) throw new IOException();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build());
        return generator.generateKey();
    }

    private String encrypt(String key) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, deviceKey(true));
        byte[] iv = cipher.getIV();
        byte[] secret = cipher.doFinal(key.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(ByteBuffer.allocate(1 + iv.length + secret.length)
            .put((byte) iv.length).put(iv).put(secret).array(), Base64.NO_WRAP);
    }

    private String decrypt(String value) throws Exception {
        ByteBuffer data = ByteBuffer.wrap(Base64.decode(value, Base64.DEFAULT));
        byte[] iv = new byte[Byte.toUnsignedInt(data.get())];
        data.get(iv);
        byte[] secret = new byte[data.remaining()];
        data.get(secret);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, deviceKey(false), new GCMParameterSpec(128, iv));
        return new String(cipher.doFinal(secret), StandardCharsets.UTF_8);
    }

    @JavascriptInterface public void model(String id, String raw, int timeout) {
        if (closed) return;
        Request request = new Request(id);
        if (requests.putIfAbsent(id, request) != null) return;
        request.deadline = deadlines.schedule(() -> request.finish("请求超时", null), timeout, TimeUnit.MILLISECONDS);
        workers.execute(() -> request.run(raw, timeout));
    }

    @JavascriptInterface public void cancel(String id) {
        Request request = requests.get(id);
        if (request != null) request.finish("已停止生成", null);
    }

    private final class Request {
        final String id;
        volatile HttpURLConnection connection;
        volatile ScheduledFuture<?> deadline;

        Request(String id) { this.id = id; }

        void run(String raw, int timeout) {
            try {
                Object config = Json.parse(raw);
                if (config instanceof Map<?, ?> art && Boolean.TRUE.equals(art.get("drawing"))) {
                    String stage = "准备绘图请求";
                    try {
                        HttpURLConnection http = (HttpURLConnection) URI.create((String) art.get("url")).toURL().openConnection();
                        connection = http;
                        if (requests.get(id) != this) return;
                        stage = "发送绘图请求或接收响应";
                        String encoded = ImageClient.generate(http, art, timeout);
                        stage = "解码或保存绘图结果";
                        if (requests.get(id) == this) finish(null, saveRoleImage("AI 绘图", encoded));
                    } catch (ImageClient.Failure error) {
                        finish(error.getMessage(), null);
                    } catch (Exception error) {
                        finish(stage + "失败 (" + error.getClass().getSimpleName() + ")，请先查看供应商记录", null);
                    } finally { if (connection != null) connection.disconnect(); }
                    return;
                }
                int level = ModelProtocol.initialLevel(config);
                while (requests.get(id) == this) {
                var model = ModelProtocol.request(config, level);
                var http = (HttpURLConnection) URI.create(model.url()).toURL().openConnection();
                connection = http;
                if (requests.get(id) != this) { http.disconnect(); return; }
                try {
                http.setConnectTimeout(12000);
                http.setReadTimeout(timeout);
                http.setInstanceFollowRedirects(false);
                http.setRequestMethod("POST");
                model.headers().forEach(http::setRequestProperty);
                byte[] body = model.body().getBytes(StandardCharsets.UTF_8);
                http.setDoOutput(true);
                http.setFixedLengthStreamingMode(body.length);
                try (var output = http.getOutputStream()) { output.write(body); }
                int status = http.getResponseCode();
                String contentType = http.getContentType();
                if (status < 200 || status >= 300) {
                    try (var error = http.getErrorStream();
                         var reader = error == null ? null : new BufferedReader(new InputStreamReader(error, StandardCharsets.UTF_8))) {
                        int fallback = ModelProtocol.fallbackLevel(model, level, status, reader, config);
                        if (fallback >= 0) {
                            level = fallback;
                            continue;
                        }
                        ModelProtocol.response(model, status, contentType, null);
                    }
                }
                try (var reader = new BufferedReader(new InputStreamReader(http.getInputStream(), StandardCharsets.UTF_8))) {
                    boolean preview = config instanceof Map<?, ?> cfg && Boolean.TRUE.equals(cfg.get("previewReply"));
                    finish(null, ModelProtocol.response(model, status, contentType, reader, preview ? this::delta : null, usage));
                    return;
                }
                } finally {
                    http.disconnect();
                }
                }
            } catch (ModelProtocol.ProviderException error) {
                finish(error.getMessage(), null);
            } catch (SocketTimeoutException error) {
                finish("请求超时", null);
            } catch (IOException error) {
                finish("网络连接中断或无法连接供应商", null);
            } catch (Exception error) {
                finish("无法解析供应商响应或请求配置无效", null);
            }
        }

        private final StringBuilder pending = new StringBuilder();
        private long lastPreview;
        private final Map<String, Long> usage = new ConcurrentHashMap<>();

        // Serialize preview delivery and the final buffered tail on error/cancel.
        synchronized void delta(String part) {
            if (requests.get(id) != this) return;
            pending.append(part);
            long now = android.os.SystemClock.elapsedRealtime();
            if (now - lastPreview < 45) return;
            lastPreview = now;
            String chunk = Json.stringify(pending.toString());
            pending.setLength(0);
            web.post(() -> {
                if (!closed) web.evaluateJavascript("window.dzmmModelDelta?.(" + Json.stringify(id) + "," + chunk + ")", null);
            });
        }

        void finish(String error, String value) {
            if (!requests.remove(id, this)) return;
            if (deadline != null) deadline.cancel(false);
            if (connection != null) connection.disconnect();
            if (closed) return;
            String response;
            synchronized (this) {
                response = Json.stringify(error == null ? Map.of("value", value, "usage", usage)
                    : Map.of("error", error, "tail", pending.toString(), "usage", usage));
            }
            web.post(() -> {
                if (!closed) web.evaluateJavascript("window.dzmmModelResult(" + Json.stringify(id) + "," + response + ")", null);
            });
        }
    }

    void close() {
        closed = true;
        for (Request request : requests.values()) request.finish("已停止生成", null);
        workers.shutdownNow();
        deadlines.shutdownNow();
    }
}
