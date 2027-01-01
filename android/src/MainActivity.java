package com.dzmm.workbench;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.File;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String PAGE = "https://" + HOST + "/index.html";
    private static final int PICK_FILE = 1;
    private static final int SAVE_FILE = 2;
    private WebView web;
    private NativeBridge bridge;
    private ValueCallback<Uri[]> chooser;
    private byte[] pendingFile;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(23, 27, 25));
        FrameLayout content = new FrameLayout(this);
        content.setBackgroundColor(Color.rgb(29, 34, 30));
        content.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        content.setOnApplyWindowInsetsListener((view, insets) -> {
            var bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
        });
        getWindow().setDecorFitsSystemWindows(false);
        setContentView(content);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !PAGE.equals(request.getUrl().toString());
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if ("https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && path != null) {
                    try {
                        if (path.matches("/role-images/[a-f0-9]{64}\\.(png|jpg)")) {
                            return resource(path.endsWith(".png") ? "image/png" : "image/jpeg", null,
                                bridge.openImage(path.substring("/role-images/".length())));
                        }
                        if (path.matches("/bgm/(mist|piano|rain)\\.mp3")) {
                            return resource("audio/mpeg", null, getAssets().open("web" + path));
                        }
                        if ("/battle-meadow.png".equals(path) || path.matches("/town-sprites/[a-z]+\\.png")) {
                            return resource("image/png", null, getAssets().open("web" + path));
                        }
                        if (path.matches("/plugins/images/[a-z-]+\\.png")) {
                            return resource("image/png", null, getAssets().open("web" + path));
                        }
                        if (path.matches("/presets/(avatars|backgrounds)/[a-z0-9-]+\\.svg")) {
                            return resource("image/svg+xml", "UTF-8", getAssets().open("web" + path));
                        }
                        String mime = switch (path) {
                            case "/index.html" -> "text/html";
                            case "/style.css", "/mobile.css", "/town.css", "/town-story.css", "/town-shop.css", "/town-fishing.css", "/town-farm.css", "/town-games.css", "/town-table.css", "/pixel-command.css" -> "text/css";
                            case "/launch.js", "/reading.js", "/dialogue.js", "/role-css.js", "/art-pixels.js", "/art-ui.js", "/ui.js", "/platform.mjs",
                                 "/town-map.js", "/town-art.js", "/town-home.js", "/town-activities.js", "/town-table.js", "/town-games.js", "/town.js",
                                 "/pixel-match.js", "/pixel-field.js", "/pixel-command.js",
                                 "/town-pixels.js", "/town-life.js", "/town-story.js", "/town-panel.js", "/town-market.js", "/town-shop.js", "/town-fishing.js", "/town-farm.js",
                                 "/plugins/games/roulette-tree.js",
                                 "/plugins/games/roulette-ui.js", "/plugins/games/werewolf-ui.js",
                                 "/plugins/games/battle-ui.js", "/plugins/games/undercover-ui.js",
                                 "/plugins/games/moments-ui.js" -> "text/javascript";
                            case "/mnjs-icon.svg" -> "image/svg+xml";
                            // Serve flat bundled ES modules plus the built-in Skill folder (skills/<name>/SKILL.md).
                            default -> path.matches("/core/[a-z0-9-]+\\.mjs") ? "text/javascript"
                                : path.matches("/core/skills/[a-z0-9-]+/SKILL\\.md") ? "text/markdown" : null;
                        };
                        if (mime != null) {
                            try (var input = getAssets().open("web" + path)) {
                                var output = new ByteArrayOutputStream();
                                byte[] bytes = new byte[8192];
                                int length;
                                while ((length = input.read(bytes)) != -1) output.write(bytes, 0, length);
                                return resource(mime, "UTF-8", new ByteArrayInputStream(output.toByteArray()));
                            }
                        }
                    } catch (IOException error) {
                        android.util.Log.e("DZMM", "Unable to load asset " + path, error);
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(), null);
            }

            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                finish();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = callback;
                try {
                    startActivityForResult(params.createIntent(), PICK_FILE);
                } catch (android.content.ActivityNotFoundException error) {
                    chooser = null;
                    callback.onReceiveValue(null);
                }
                return true;
            }
        });

        try {
            File directory = new File(getFilesDir(), "role-images");
            if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException();
            bridge = new NativeBridge(this, web, directory);
            web.addJavascriptInterface(bridge, "DZMMNative");
            web.loadUrl(PAGE);
        } catch (Exception error) {
            new AlertDialog.Builder(this).setTitle("启动失败").setMessage("无法读取本地工作台数据。")
                .setPositiveButton("关闭", (dialog, which) -> finish()).setOnCancelListener(dialog -> finish()).show();
        }
    }

    private static WebResourceResponse resource(String mime, String charset, InputStream content) {
        return new WebResourceResponse(mime, charset, 200, "OK", Collections.singletonMap("Cache-Control", "no-store"), content);
    }

    void saveFile(String filename, String mime, byte[] bytes) {
        if (pendingFile != null) return;
        pendingFile = bytes;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(mime)
            .putExtra(Intent.EXTRA_TITLE, filename);
        try {
            startActivityForResult(intent, SAVE_FILE);
        } catch (android.content.ActivityNotFoundException error) {
            pendingFile = null;
            fileSaved(false, "没有可用的文件保存程序");
        }
    }

    private void fileSaved(boolean saved, String error) {
        web.evaluateJavascript("window.dzmmFileSaved?.(" + saved + "," + Json.stringify(error) + ")", null);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PICK_FILE && chooser != null) {
            ValueCallback<Uri[]> callback = chooser;
            chooser = null;
            callback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
        }
        if (requestCode == SAVE_FILE && pendingFile != null) {
            byte[] bytes = pendingFile;
            pendingFile = null;
            Uri destination = data == null ? null : data.getData();
            if (resultCode != RESULT_OK || destination == null) {
                fileSaved(false, null);
                return;
            }
            try (var output = getContentResolver().openOutputStream(destination, "wt")) {
                if (output == null) throw new IOException();
                output.write(bytes);
            } catch (IOException | SecurityException error) {
                fileSaved(false, "无法保存文件");
                return;
            }
            fileSaved(true, null);
        }
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.backInWorkspace?.() ?? false", handled -> {
            if (!"true".equals(handled)) super.onBackPressed();
        });
    }

    @Override protected void onDestroy() {
        if (chooser != null) chooser.onReceiveValue(null);
        if (bridge != null) bridge.close();
        if (web != null) {
            ((ViewGroup) web.getParent()).removeView(web);
            web.removeJavascriptInterface("DZMMNative");
            web.destroy();
        }
        super.onDestroy();
    }
}
