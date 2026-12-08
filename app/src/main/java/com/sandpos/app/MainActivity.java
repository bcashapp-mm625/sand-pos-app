package com.sandpos.app;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.util.TypedValue;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The app shell. Everything here is written so that a failure shows a readable screen
 * instead of closing the app: the web view is created inside a guarded block, every
 * optional step is guarded on its own, and any uncaught exception is written to a file
 * that the next launch shows on screen.
 */
public class MainActivity extends Activity {
    private static final String START_URL = "https://appassets.androidplatform.net/assets/www/index.html";
    private static final String CRASH_FILE = "last-crash.txt";

    private FrameLayout root;
    private WebView web;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private long downloadId = -1;
    private volatile String stage = "بداية التشغيل";

    private final BroadcastReceiver onDownloaded = new BroadcastReceiver() {
        @Override public void onReceive(Context ctx, Intent intent) {
            if (intent == null || !DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) return;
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
        installCrashHandler();
        try {
            root = new FrameLayout(this);
            setContentView(root);
        } catch (Throwable t) {
            return; // nothing can be shown at all
        }
        try {
            stage = "إنشاء الواجهة";
            buildWeb();
            stage = "الخطوات الخلفية";
            root.postDelayed(this::postBoot, 500);
        } catch (Throwable t) {
            showError("تعذّر تشغيل التطبيق", "مرحلة: " + stage + "\n\n" + describe(t));
            return;
        }
        String previous = readCrash();
        if (previous != null) showError("التطبيق أُغلق في المرة السابقة", previous);
    }

    /* ---------- web view ---------- */
    private void buildWeb() {
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        try { WebView.setWebContentsDebuggingEnabled(true); } catch (Throwable ignored) { }

        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                return assetResponse(req == null ? null : req.getUrl());
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest req, WebResourceError err) {
                if (req == null || !req.isForMainFrame()) return;
                String desc = err == null ? "" : (err.getDescription() + " (code " + err.getErrorCode() + ")");
                showError("لم تُفتح الواجهة", req.getUrl() + "\n" + desc);
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                showError("توقف محرك العرض", "انتهت عملية عرض الصفحة. أغلق التطبيق وافتحه مرة أخرى.");
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "SandNative");
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.loadUrl(START_URL);
    }

    /** Serves assets/www/* for the appassets host without any extra library. */
    private WebResourceResponse assetResponse(Uri uri) {
        try {
            if (uri == null) return null;
            if (!"appassets.androidplatform.net".equals(uri.getHost())) return null;
            String path = uri.getPath();
            if (path == null || !path.startsWith("/assets/")) return null;
            String name = path.substring("/assets/".length());
            if (name.isEmpty() || name.contains("..")) return null;
            InputStream in = getAssets().open(name);
            return new WebResourceResponse(mimeOf(name), "UTF-8", in);
        } catch (Throwable t) {
            byte[] body = ("asset not found: " + uri).getBytes();
            return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(body));
        }
    }

    private String mimeOf(String name) {
        String n = name.toLowerCase();
        if (n.endsWith(".html")) return "text/html";
        if (n.endsWith(".js")) return "application/javascript";
        if (n.endsWith(".css")) return "text/css";
        if (n.endsWith(".wasm")) return "application/wasm";
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".woff2")) return "font/woff2";
        if (n.endsWith(".woff")) return "font/woff";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    /* ---------- optional work after the page is up ---------- */
    private void postBoot() {
        stage = "قناة الإشعارات";
        try { Notifications.ensureChannel(this); } catch (Throwable ignored) { }
        stage = "أذونات";
        try { askPermissions(); } catch (Throwable ignored) { }
        stage = "مستقبل التنزيلات";
        try { registerDownloadReceiver(); } catch (Throwable ignored) { }
        stage = "فحص التحديث";
        try { checkNow(false); } catch (Throwable ignored) { }
    }

    private void askPermissions() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7);
        }
        if (Build.VERSION.SDK_INT >= 31 && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, 8);
        }
    }

    private void registerDownloadReceiver() {
        IntentFilter f = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(onDownloaded, f, Context.RECEIVER_EXPORTED);
        } else {
            registerReceiver(onDownloaded, f);
        }
    }

    private void checkNow(final boolean asNotification) {
        io.execute(() -> {
            try {
                final UpdateCheck.Info info = UpdateCheck.fetch();
                if (!UpdateCheck.isNewer(info)) return;
                runOnUiThread(() -> {
                    try {
                        if (asNotification) Notifications.headsUp(MainActivity.this, info.version, info.url);
                        else if (web != null) web.evaluateJavascript("window.SAND_UPDATE&&window.SAND_UPDATE(" + json(info) + ")", null);
                    } catch (Throwable ignored) { }
                });
            } catch (Throwable ignored) { }
        });
    }

    private String json(UpdateCheck.Info i) {
        return "{\"version\":\"" + i.version + "\",\"versionCode\":" + i.code + ",\"url\":\"" + i.url + "\",\"notes\":\"" + i.notes.replace("\"", "'") + "\"}";
    }

    /* ---------- error screen ---------- */
    private void showError(final String title, final String detail) {
        try {
            final ScrollView sc = new ScrollView(this);
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setBackgroundColor(0xFFFFFAF2);
            float d = getResources().getDisplayMetrics().density;
            int pad = (int) (18 * d);
            box.setPadding(pad, pad, pad, pad);

            TextView h = new TextView(this);
            h.setText(title);
            h.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
            h.setTypeface(null, Typeface.BOLD);
            h.setTextColor(0xFF2B1A08);
            h.setPadding(0, 0, 0, (int) (12 * d));

            TextView body = new TextView(this);
            body.setText(detail == null ? "" : detail);
            body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            body.setTextColor(0xFF57401F);
            body.setTextIsSelectable(true);
            body.setPadding(0, 0, 0, (int) (16 * d));

            Button copy = new Button(this);
            copy.setText("نسخ رسالة الخطأ");
            copy.setOnClickListener(v -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                    cm.setPrimaryClip(ClipData.newPlainText("sand-error", title + "\n\n" + detail));
                    Toast.makeText(this, "تم النسخ", Toast.LENGTH_SHORT).show();
                } catch (Throwable ignored) { }
            });

            Button again = new Button(this);
            again.setText("إعادة المحاولة");
            again.setOnClickListener(v -> { try { recreate(); } catch (Throwable ignored) { } });

            Button cont = new Button(this);
            cont.setText("متابعة إلى التطبيق");
            cont.setOnClickListener(v -> {
                try {
                    clearCrash();
                    root.removeView(sc);
                } catch (Throwable ignored) { }
            });

            box.addView(h);
            box.addView(body);
            box.addView(copy);
            box.addView(again);
            box.addView(cont);
            sc.addView(box);
            root.addView(sc, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        } catch (Throwable ignored) { }
    }

    /* ---------- crash record ---------- */
    private void installCrashHandler() {
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            saveCrash("مرحلة: " + stage + "\n\n" + describe(e));
            if (previous != null) previous.uncaughtException(t, e);
        });
    }

    private String describe(Throwable t) {
        try {
            StringWriter sw = new StringWriter();
            t.printStackTrace(new PrintWriter(sw));
            String full = sw.toString();
            String[] lines = full.split("\n");
            StringBuilder sb = new StringBuilder();
            sb.append(t.getClass().getName());
            if (t.getMessage() != null) sb.append(": ").append(t.getMessage());
            sb.append("\n");
            int shown = 0;
            for (String line : lines) {
                if (shown >= 14) break;
                sb.append(line.trim()).append("\n");
                shown++;
            }
            return sb.toString();
        } catch (Throwable inner) {
            return String.valueOf(t);
        }
    }

    private void saveCrash(String text) {
        try (FileOutputStream out = new FileOutputStream(new File(getFilesDir(), CRASH_FILE))) {
            out.write((text + "\n\nنسخة " + BuildConfig.VERSION_NAME).getBytes("UTF-8"));
        } catch (Throwable ignored) { }
    }

    private String readCrash() {
        try {
            File f = new File(getFilesDir(), CRASH_FILE);
            if (!f.exists()) return null;
            java.io.FileInputStream in = new java.io.FileInputStream(f);
            byte[] buf = new byte[(int) f.length()];
            int read = in.read(buf);
            in.close();
            if (read <= 0) return null;
            return new String(buf, 0, read, "UTF-8");
        } catch (Throwable t) {
            return null;
        }
    }

    private void clearCrash() {
        try { new File(getFilesDir(), CRASH_FILE).delete(); } catch (Throwable ignored) { }
    }

    /* ---------- lifecycle ---------- */
    @Override protected void onResume() {
        super.onResume();
        try {
            if (web != null) {
                checkNow(false);
                String pending = getIntent() != null ? getIntent().getStringExtra("update_url") : null;
                if (pending != null) {
                    String v = getIntent().getStringExtra("update_version");
                    web.evaluateJavascript("window.SAND_UPDATE&&window.SAND_UPDATE({\"version\":\"" + v + "\",\"url\":\"" + pending + "\"})", null);
                    getIntent().removeExtra("update_url");
                }
            }
        } catch (Throwable ignored) { }
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        try { unregisterReceiver(onDownloaded); } catch (Throwable ignored) { }
        super.onDestroy();
    }

    /* ---------- bridge ---------- */
    public class Bridge {
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public int versionCode() { return BuildConfig.VERSION_CODE; }
        @JavascriptInterface public void checkNow() { MainActivity.this.checkNow(false); }

        @JavascriptInterface public void notify(final String title, final String body) {
            runOnUiThread(() -> {
                try { Notifications.alert(MainActivity.this, title == null ? "SAND" : title, body == null ? "" : body, 1); }
                catch (Throwable ignored) { }
            });
        }

        @JavascriptInterface public String printers() {
            try { return Printer.list(MainActivity.this); } catch (Throwable t) { return "[]"; }
        }

        @JavascriptInterface public void printText(final String address, final String text, final String callback) {
            if (address == null || address.isEmpty()) { result(callback, "no-printer"); return; }
            new Thread(() -> {
                String res;
                try {
                    byte[] body = ("\u001B@" + (text == null ? "" : text) + "\n\n\n").getBytes(java.nio.charset.Charset.forName("UTF-8"));
                    res = Printer.print(MainActivity.this, address, body);
                } catch (Throwable t) {
                    res = "error: " + t.getMessage();
                }
                result(callback, res);
            }).start();
        }

        private void result(final String cb, final String value) {
            if (cb == null || cb.isEmpty() || web == null) return;
            runOnUiThread(() -> {
                try { web.evaluateJavascript("window.SAND_PRINT_RESULT&&window.SAND_PRINT_RESULT(" + JSONObject.quote(value) + ")", null); }
                catch (Throwable ignored) { }
            });
        }

        @JavascriptInterface public void install(final String url) {
            runOnUiThread(() -> {
                try {
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setTitle("SAND — تحديث التطبيق");
                    req.setDescription("تنزيل النسخة الجديدة");
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "sand-pos-update.apk");
                    DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    downloadId = dm.enqueue(req);
                } catch (Throwable t) {
                    Toast.makeText(MainActivity.this, "تعذّر التنزيل: " + t.getMessage(), Toast.LENGTH_LONG).show();
                }
            });
        }
    }
}
