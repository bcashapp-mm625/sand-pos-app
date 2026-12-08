package com.sandpos.app;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private WebView web;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private long downloadId = -1;

    private final BroadcastReceiver onDownloaded = new BroadcastReceiver() {
        @Override public void onReceive(Context ctx, Intent intent) {
            if (!DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) return;
            long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
            if (id != downloadId) return;
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            Uri uri = dm.getUriForDownloadedFile(id);
            if (uri == null) return;
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                return loader.shouldInterceptRequest(req.getUrl());
            }
        });
        web.addJavascriptInterface(new Bridge(), "SandNative");
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html");

        Notifications.ensureChannel(this);
        askNotificationPermission();
        UpdateWorker.schedule(this);
        registerReceiver(onDownloaded, new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE));
        checkNow(false);
    }

    private void askNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7);
        }
        if (Build.VERSION.SDK_INT >= 31 && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, 8);
        }
    }

    private void checkNow(final boolean asNotification) {
        io.execute(() -> {
            final UpdateCheck.Info info = UpdateCheck.fetch();
            if (!UpdateCheck.isNewer(info)) return;
            runOnUiThread(() -> {
                if (asNotification) {
                    Notifications.headsUp(MainActivity.this, info.version, info.url);
                } else if (web != null) {
                    String js = "window.SAND_UPDATE&&window.SAND_UPDATE(" + json(info) + ")";
                    web.evaluateJavascript(js, null);
                }
            });
        });
    }

    private String json(UpdateCheck.Info i) {
        return "{\"version\":\"" + i.version + "\",\"versionCode\":" + i.code + ",\"url\":\"" + i.url + "\",\"notes\":\"" + i.notes.replace("\"", "'") + "\"}";
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) {
            checkNow(false);
            String pending = getIntent() != null ? getIntent().getStringExtra("update_url") : null;
            if (pending != null) {
                String v = getIntent().getStringExtra("update_version");
                String js = "window.SAND_UPDATE&&window.SAND_UPDATE({\"version\":\"" + v + "\",\"url\":\"" + pending + "\"})";
                web.evaluateJavascript(js, null);
                getIntent().removeExtra("update_url");
            }
        }
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        try { unregisterReceiver(onDownloaded); } catch (Exception ignored) {}
        super.onDestroy();
    }

    public class Bridge {
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public int versionCode() { return BuildConfig.VERSION_CODE; }
        @JavascriptInterface public void checkNow() { MainActivity.this.checkNow(false); }
        @JavascriptInterface public void notify(final String title, final String body) {
            runOnUiThread(() -> Notifications.alert(MainActivity.this, title == null ? "سند" : title, body == null ? "" : body, 1));
        }

        @JavascriptInterface public String printers() { return Printer.list(MainActivity.this); }

        @JavascriptInterface public void printText(final String address, final String text, final String callback) {
            if (address == null || address.isEmpty()) { result(callback, "no-printer"); return; }
            new Thread(() -> {
                byte[] body = ("\u001B@" + (text == null ? "" : text) + "\n\n\n").getBytes(java.nio.charset.Charset.forName("UTF-8"));
                String res = Printer.print(MainActivity.this, address, body);
                result(callback, res);
            }).start();
        }

        private void result(final String cb, final String value) {
            if (cb == null || cb.isEmpty() || web == null) return;
            runOnUiThread(() -> web.evaluateJavascript("window.SAND_PRINT_RESULT&&window.SAND_PRINT_RESULT(" + JSONObject.quote(value) + ")", null));
        }

        @JavascriptInterface public void install(final String url) {
            runOnUiThread(() -> {
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                req.setTitle("سند — تحديث التطبيق");
                req.setDescription("تنزيل النسخة الجديدة");
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "sand-pos-update.apk");
                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                downloadId = dm.enqueue(req);
            });
        }
    }
}
