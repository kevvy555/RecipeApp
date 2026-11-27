package com.kevvy555.recipeapp;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

public final class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String ORIGIN = "https://" + HOST;
    static final String START = ORIGIN + "/assets/index.html";
    private static final int IMPORT_REQUEST = 100;
    private static final int EXPORT_REQUEST = 101;
    private WebView webView;
    private ValueCallback<Uri[]> fileCallback;
    private String pendingExport;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(17, 24, 39));
        getWindow().setNavigationBarColor(Color.rgb(17, 24, 39));
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            new AlertDialog.Builder(this).setMessage("Please update Android System WebView to use Recipe App.")
                .setPositiveButton("Close", (d, w) -> finish()).setCancelable(false).show();
            return;
        }
        webView = new WebView(this);
        setContentView(webView);
        configureWebView();
        webView.loadUrl(START);
    }

    private void configureWebView() {
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(false);
        webView.getSettings().setSupportMultipleWindows(false);
        webView.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        webView.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isLocal(uri) && uri.getPath() != null && uri.getPath().startsWith("/assets/")) {
                    WebResourceResponse response = loader.shouldInterceptRequest(uri);
                    if (response != null) return response;
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return !isLocal(uri) || !"/assets/index.html".equals(uri.getPath());
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                       FileChooserParams params) {
                return chooseImport(callback);
            }
        });
        WebViewCompat.addWebMessageListener(webView, "RecipeNative", Collections.singleton(ORIGIN),
            (view, message, sourceOrigin, isMainFrame, reply) -> {
                if (!isMainFrame || !isLocal(sourceOrigin)) return;
                try {
                    JSONObject request = new JSONObject(message.getData());
                    if ("export".equals(request.getString("action"))) {
                        exportBackup(request.getString("filename"), request.getJSONObject("payload").toString(2));
                    } else if ("print".equals(request.getString("action"))) {
                        PrintManager printer = (PrintManager) getSystemService(PRINT_SERVICE);
                        if (printer != null) printer.print("Recipe App shopping list",
                            webView.createPrintDocumentAdapter("Recipe App shopping list"), null);
                    }
                } catch (Exception e) {
                    notifyUser("Unable to complete action: " + e.getMessage());
                }
            });
    }

    static boolean isLocal(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost())
            && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private boolean chooseImport(ValueCallback<Uri[]> callback) {
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        fileCallback = callback;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        try { startActivityForResult(intent, IMPORT_REQUEST); }
        catch (Exception e) {
            fileCallback.onReceiveValue(null);
            fileCallback = null;
            notifyUser("Unable to open file picker");
        }
        return true;
    }

    private void exportBackup(String filename, String json) {
        if (pendingExport != null) return;
        pendingExport = json;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, filename);
        try { startActivityForResult(intent, EXPORT_REQUEST); }
        catch (Exception e) { pendingExport = null; notifyUser("Unable to open save dialog"); }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == IMPORT_REQUEST && fileCallback != null) {
            ValueCallback<Uri[]> callback = fileCallback;
            fileCallback = null;
            callback.onReceiveValue(uri == null ? null : new Uri[]{uri});
        }
        if (request == EXPORT_REQUEST) {
            String json = pendingExport;
            pendingExport = null;
            if (uri == null) return;
            if (json == null) { notifyUser("Export interrupted; please export again"); return; }
            try (OutputStream stream = getContentResolver().openOutputStream(uri, "wt")) {
                if (stream == null) throw new IllegalStateException("Cannot open selected file");
                stream.write(json.getBytes(StandardCharsets.UTF_8));
                notifyUser("Recipe App backup saved");
            } catch (Exception e) { notifyUser("Export failed: " + e.getMessage()); }
        }
    }

    private void notifyUser(String message) {
        Toast.makeText(this, message, Toast.LENGTH_LONG).show();
    }

    @Override public void onBackPressed() {
        if (webView == null) { super.onBackPressed(); return; }
        webView.evaluateJavascript("typeof window.recipeAndroidBack === 'function' && window.recipeAndroidBack()",
            result -> { if (!"true".equals(result)) finish(); });
    }

    WebView getWebViewForTest() { return webView; }

    @Override protected void onDestroy() {
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        if (webView != null) { webView.stopLoading(); webView.destroy(); }
        super.onDestroy();
    }
}
