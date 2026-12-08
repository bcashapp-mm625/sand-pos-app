package com.sandpos.app;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.BroadcastReceiver;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.Environment;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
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

import java.io.ByteArrayInputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;

/**
 * Safe-boot shell: one activity, one web view, and a visible error screen.
 * No database, no background worker, no notification or Bluetooth code in this build.
 */
public class MainActivity extends Activity {
    private static final String START_URL = "https://appassets.androidplatform.net/assets/www/index.html";
    private static final String CRASH_FILE = "last-crash.txt";
    private static final String RUN_FILE = "running.marker";
    private static final String JS_LOG = "js-errors.log";

    private FrameLayout root;
    private WebView web;
    private volatile String stage = "بداية التشغيل";
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private long downloadId = -1;
    private boolean downloadReceiverOn = false;

    /** Registered only when an update download actually starts, never at launch. */
    private final BroadcastReceiver onDownloaded = new BroadcastReceiver() {
        @Override public void onReceive(Context ctx, Intent intent) {
            try {
                if (intent == null || !DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) return;
                long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                if (id != downloadId) return;
                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                if (dm == null) return;
                android.net.Uri uri = dm.getUriForDownloadedFile(id);
                if (uri == null) return;
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(uri, "application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Throwable ignored) { }
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        installCrashHandler();
        try {
            root = new FrameLayout(this);
            setContentView(root);
        } catch (Throwable t) {
            return;
        }
        try {
            stage = "إنشاء الواجهة";
            buildWeb();
        } catch (Throwable t) {
            showError("تعذّر تشغيل التطبيق", "مرحلة: " + stage + "\n\n" + describe(t));
            return;
        }
        String previous = readCrash();
        String marker = readText(RUN_FILE);
        if (previous != null) {
            showError("التطبيق أُغلق في المرة السابقة", previous + jsTail());
        } else if (marker != null) {
            showError("أُغلق التطبيق فجأة أثناء الاستخدام",
                    marker + "\n\nلم يسجّل التطبيق استثناءً بنفسه، فالأرجح أن النظام أغلق العملية (ذاكرة منخفضة) أو أُغلق التطبيق من الخلفية." + jsTail());
        }
    }

    private void buildWeb() {
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);

        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                return assetResponse(req == null ? null : req.getUrl());
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest req, WebResourceError err) {
                if (req == null || !req.isForMainFrame()) return;
                String desc = err == null ? "" : (err.getDescription() + " (code " + err.getErrorCode() + ")");
                showError("لم تُفتح الواجهة", req.getUrl() + "\n" + desc);
            }
            @Override public void onPageFinished(WebView v, String url) {
                // Everything that needs a permission waits until the shop screen exists.
                try { v.postDelayed(MainActivity.this::askNotificationPermission, 800); } catch (Throwable ignored) { }
                try { v.postDelayed(MainActivity.this::checkForUpdate, 1500); } catch (Throwable ignored) { }
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                final boolean crashed = detail != null && detail.didCrash();
                appendLog(JS_LOG, "renderer gone, didCrash=" + crashed + ", stage=" + stage);
                try { root.removeView(v); v.destroy(); } catch (Throwable ignored) { }
                web = null;
                showError("توقف محرك العرض",
                        (crashed ? "انهار محرك عرض الصفحة." : "أغلق النظام محرك عرض الصفحة لضغط الذاكرة.")
                        + "\n\nسيُعاد فتح الواجهة خلال لحظات. بياناتك محفوظة على الجهاز.");
                try {
                    root.postDelayed(() -> {
                        try { root.removeAllViews(); buildWeb(); }
                        catch (Throwable t) { showError("تعذّر إعادة تشغيل الواجهة", describe(t)); }
                    }, 1500);
                } catch (Throwable ignored) { }
                return true;
            }
        });
        web.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override public void onPermissionRequest(final android.webkit.PermissionRequest request) {
                try {
                    runOnUiThread(() -> {
                        try { request.grant(request.getResources()); }
                        catch (Throwable t) { appendLog(JS_LOG, "grant: " + t); }
                    });
                } catch (Throwable t) { appendLog(JS_LOG, "onPermissionRequest: " + t); }
            }
        });
        web.addJavascriptInterface(new Bridge(), "SandNative");
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        stage = "تحميل الصفحة";
        web.loadUrl(START_URL);
    }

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

    private void checkForUpdate() {
        try {
            io.execute(() -> {
                try {
                    final UpdateCheck.Info info = UpdateCheck.fetch();
                    if (!UpdateCheck.isNewer(info)) return;
                    runOnUiThread(() -> {
                        try {
                            if (web != null) web.evaluateJavascript("window.SAND_UPDATE&&window.SAND_UPDATE(" + json(info) + ")", null);
                        } catch (Throwable ignored) { }
                    });
                } catch (Throwable ignored) { }
            });
        } catch (Throwable ignored) { }
    }

    private String json(UpdateCheck.Info i) {
        return "{\"version\":\"" + i.version + "\",\"versionCode\":" + i.code + ",\"url\":\"" + i.url + "\",\"notes\":\"" + i.notes.replace("\"", "'") + "\"}";
    }

    private void askNotificationPermission() {
        try {
            if (android.os.Build.VERSION.SDK_INT >= 33
                    && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7);
            }
        } catch (Throwable ignored) { }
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
                try { clearCrash(); root.removeView(sc); } catch (Throwable ignored) { }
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
            saveCrash("مرحلة: " + stage + "\nالخيط: " + (t == null ? "?" : t.getName())
                    + (t != null && t == android.os.Looper.getMainLooper().getThread() ? " (الواجهة)" : "")
                    + "\nالوقت: " + now() + "\n\n" + describe(e));
            if (previous != null) previous.uncaughtException(t, e);
        });
    }

    private String describe(Throwable t) {
        try {
            StringWriter sw = new StringWriter();
            t.printStackTrace(new PrintWriter(sw));
            String[] lines = sw.toString().split("\n");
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

    private String now() {
        try {
            return new java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss", java.util.Locale.US).format(new java.util.Date());
        } catch (Throwable t) { return ""; }
    }

    private void writeText(String name, String text) {
        try (FileOutputStream out = new FileOutputStream(new File(getFilesDir(), name))) {
            out.write(text.getBytes("UTF-8"));
        } catch (Throwable ignored) { }
    }

    private String readText(String name) {
        try {
            File f = new File(getFilesDir(), name);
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

    private void removeFile(String name) {
        try { new File(getFilesDir(), name).delete(); } catch (Throwable ignored) { }
    }

    /** Small rolling log, used for things that do not kill the process but explain a freeze. */
    private void appendLog(String name, String line) {
        try {
            String old = readText(name);
            String s = (old == null ? "" : old) + now() + "  " + line + "\n";
            if (s.length() > 8000) s = s.substring(s.length() - 8000);
            writeText(name, s);
        } catch (Throwable ignored) { }
    }

    private String jsTail() {
        try {
            String s = readText(JS_LOG);
            if (s == null || s.trim().isEmpty()) return "";
            if (s.length() > 900) s = s.substring(s.length() - 900);
            return "\n\nآخر ما سجّلته الواجهة:\n" + s;
        } catch (Throwable t) { return ""; }
    }

    private void saveCrash(String text) {
        writeText(CRASH_FILE, text + "\n\nنسخة " + BuildConfig.VERSION_NAME);
    }

    private String readCrash() { return readText(CRASH_FILE); }

    private void clearCrash() { removeFile(CRASH_FILE); }

    @Override protected void onResume() {
        super.onResume();
        try {
            writeText(RUN_FILE, "المرحلة: " + stage + "\nالوقت: " + now() + "\nالنسخة: " + BuildConfig.VERSION_NAME);
        } catch (Throwable ignored) { }
        try { if (web != null) checkForUpdate(); } catch (Throwable ignored) { }
    }

    /** A clean step away from the screen removes the marker; a kill leaves it behind for the next launch. */
    @Override protected void onPause() {
        try { removeFile(RUN_FILE); } catch (Throwable ignored) { }
        super.onPause();
    }

    @Override protected void onDestroy() {
        try { if (downloadReceiverOn) unregisterReceiver(onDownloaded); } catch (Throwable ignored) { }
        downloadReceiverOn = false;
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    /**
     * Bridge. Every method is wrapped: an exception thrown from a JavascriptInterface method is
     * uncaught on the bridge thread and would end the process, so each one returns or logs a value
     * instead of throwing.
     */
    public class Bridge {
        @JavascriptInterface public String version() {
            try { return BuildConfig.VERSION_NAME; } catch (Throwable t) { return ""; }
        }

        @JavascriptInterface public int versionCode() {
            try { return BuildConfig.VERSION_CODE; } catch (Throwable t) { return 0; }
        }

        @JavascriptInterface public void checkNow() {
            try { checkForUpdate(); } catch (Throwable t) { appendLog(JS_LOG, "checkNow: " + t); }
        }

        @JavascriptInterface public void install(final String url) {
            try {
                runOnUiThread(() -> {
                    try {
                        IntentFilter f = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
                        if (!downloadReceiverOn) {
                            if (android.os.Build.VERSION.SDK_INT >= 33) registerReceiver(onDownloaded, f, Context.RECEIVER_EXPORTED);
                            else registerReceiver(onDownloaded, f);
                            downloadReceiverOn = true;
                        }
                        DownloadManager.Request req = new DownloadManager.Request(android.net.Uri.parse(url));
                        req.setTitle("SAND — تحديث التطبيق");
                        req.setDescription("تنزيل النسخة الجديدة");
                        req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                        req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "sand-pos-update.apk");
                        DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                        if (dm != null) downloadId = dm.enqueue(req);
                    } catch (Throwable t) {
                        appendLog(JS_LOG, "install: " + t);
                        try { Toast.makeText(MainActivity.this, "تعذّر التنزيل: " + t.getMessage(), Toast.LENGTH_LONG).show(); } catch (Throwable ignored) { }
                    }
                });
            } catch (Throwable t) { appendLog(JS_LOG, "install(outer): " + t); }
        }

        @JavascriptInterface public String printers() {
            try { return Printer.list(MainActivity.this); } catch (Throwable t) { return "[]"; }
        }

        /** Asked for from the printer screen, never at launch. */
        @JavascriptInterface public void askCamera() {
            try {
                runOnUiThread(() -> {
                    try {
                        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                            requestPermissions(new String[]{Manifest.permission.CAMERA}, 9);
                        }
                    } catch (Throwable t) { appendLog(JS_LOG, "askCamera: " + t); }
                });
            } catch (Throwable t) { appendLog(JS_LOG, "askCamera(outer): " + t); }
        }

        @JavascriptInterface public void askBluetooth() {
            try {
                runOnUiThread(() -> {
                    try {
                        if (android.os.Build.VERSION.SDK_INT >= 31
                                && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                            requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, 8);
                        }
                    } catch (Throwable t) { appendLog(JS_LOG, "askBluetooth: " + t); }
                });
            } catch (Throwable t) { appendLog(JS_LOG, "askBluetooth(outer): " + t); }
        }

        @JavascriptInterface public void printText(final String address, final String text, final String callback) {
            printOnWorker(address, callback, () -> ("\u001B@" + (text == null ? "" : text) + "\n\n\n").getBytes(java.nio.charset.Charset.forName("UTF-8")));
        }

        @JavascriptInterface public void printRaw(final String address, final String base64, final String callback) {
            printOnWorker(address, callback, () -> android.util.Base64.decode(base64 == null ? "" : base64, android.util.Base64.DEFAULT));
        }

        /** Bluetooth work never runs on the UI thread, and never lets a failure escape the thread. */
        private void printOnWorker(final String address, final String callback, final java.util.concurrent.Callable<byte[]> build) {
            try {
                if (address == null || address.isEmpty()) { printResult(callback, "no-printer"); return; }
                Thread th = new Thread(() -> {
                    String res;
                    try {
                        res = Printer.print(MainActivity.this, address, build.call());
                    } catch (Throwable t) {
                        res = "error: " + t.getMessage();
                    }
                    printResult(callback, res);
                }, "sand-print");
                th.setUncaughtExceptionHandler((t, e) -> {
                    appendLog(JS_LOG, "print thread: " + e);
                    printResult(callback, "error: " + e);
                });
                th.start();
            } catch (Throwable t) {
                appendLog(JS_LOG, "print(outer): " + t);
                printResult(callback, "error: " + t);
            }
        }

        private void printResult(final String cb, final String value) {
            if (cb == null || cb.isEmpty() || web == null) return;
            try {
                runOnUiThread(() -> {
                    try {
                        WebView w = web;
                        if (w == null) return;
                        w.evaluateJavascript("window.SAND_PRINT_RESULT&&window.SAND_PRINT_RESULT(" + org.json.JSONObject.quote(value) + ")", null);
                    } catch (Throwable t) { appendLog(JS_LOG, "printResult: " + t); }
                });
            } catch (Throwable t) { appendLog(JS_LOG, "printResult(outer): " + t); }
        }

        @JavascriptInterface public void notify(final String title, final String body) {
            try {
                runOnUiThread(() -> {
                    try { Notifications.alert(MainActivity.this, title == null ? "SAND" : title, body == null ? "" : body, 1); }
                    catch (Throwable t) { appendLog(JS_LOG, "notify: " + t); }
                });
            } catch (Throwable t) { appendLog(JS_LOG, "notify(outer): " + t); }
        }

        /** A page-level error: it does not end the process, but it explains a frozen screen later. */
        @JavascriptInterface public void shareText(final String text) {
            try {
                runOnUiThread(() -> {
                    try {
                        Intent send = new Intent(Intent.ACTION_SEND);
                        send.setType("text/plain");
                        send.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
                        Intent chooser = Intent.createChooser(send, "مشاركة");
                        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        MainActivity.this.startActivity(chooser);
                    } catch (Throwable t) { appendLog(JS_LOG, "shareText: " + t); }
                });
            } catch (Throwable t) { appendLog(JS_LOG, "shareText outer: " + t); }
        }

        @JavascriptInterface public void jsError(final String text) {
            try { appendLog(JS_LOG, String.valueOf(text)); } catch (Throwable ignored) { }
        }
    }
}
