package com.dzmm.workbench;

import android.app.Activity;
import android.os.Bundle;
import android.util.Base64;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.Collections;

public final class PluginActivity extends Activity {
    private static boolean profileConfigured;
    private WebView web;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        byte[] document = getIntent().getByteArrayExtra("document");
        if (document == null) {
            finish();
            return;
        }
        if (!profileConfigured) {
            WebView.setDataDirectorySuffix("plugins");
            profileConfigured = true;
        }
        setTitle("插件 · " + getIntent().getStringExtra("title"));
        if (getActionBar() != null) getActionBar().setDisplayHomeAsUpEnabled(true);
        web = new WebView(this);
        web.setOnApplyWindowInsetsListener((view, insets) -> {
            var bars = insets.getInsets(WindowInsets.Type.systemBars()
                | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
        });
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setBlockNetworkLoads(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setDomStorageEnabled(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if ("data".equals(request.getUrl().getScheme())) return null;
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", Collections.emptyMap(), null);
            }

            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                finish();
                return true;
            }
        });
        setContentView(web);
        web.loadData(Base64.encodeToString(document, Base64.NO_WRAP), "text/html", "base64");
    }

    @Override public boolean onNavigateUp() {
        finish();
        return true;
    }

    @Override protected void onDestroy() {
        if (web != null) {
            setContentView(new FrameLayout(this));
            web.destroy();
        }
        super.onDestroy();
    }
}
