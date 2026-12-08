package com.sandpos.admin;

import android.app.Activity;
import android.content.Intent;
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

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;

/**
 * SAND Admin: one activity, one web view, a backup file picker and a visible error screen.
 * No database library, no background worker, no permissions.
 */
public class MainActivity extends Activity {
    private static final String START_URL = "https://appassets.androidplatform.net/assets/www/index.html";
    private static final String CRASH_FILE = "last-crash.txt";
    private static final String BACKUP_FILE = "backup.sqlite";
    private static final int PICK_BACKUP = 41;

    private FrameLayout root;
    private WebView web;
    private volatile String stage = "بداية التشغيل";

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
        if (previous != null) showError("التطبيق أُغلق في المرة السابقة", previous);
    }

    private void buildWeb() {
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);

        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                return localResponse(req == null ? null : req.getUrl());
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest req, WebResourceError err) {
                if (req == null || !req.isForMainFrame()) return;
                String desc = err == null ? "" : (err.getDescription() + " (code " + err.getErrorCode() + ")");
                showError("لم تُفتح الواجهة", req.getUrl() + "\n" + desc);
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                showError("توقف محرك العرض", "أغلق التطبيق وافتحه مرة أخرى.");
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "SandNative");
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        stage = "تحميل الصفحة";
        web.loadUrl(START_URL);
    }

    private WebResourceResponse localResponse(Uri uri) {
        try {
            if (uri == null) return null;
            if (!"appassets.androidplatform.net".equals(uri.getHost())) return null;
            String path = uri.getPath();
            if (path == null) return null;
            if ("/backup.sqlite".equals(path)) {
                File f = new File(getFilesDir(), BACKUP_FILE);
                if (!f.exists()) return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream("no backup".getBytes()));
                return new WebResourceResponse("application/octet-stream", "UTF-8", new java.io.FileInputStream(f));
            }
            if (!path.startsWith("/assets/")) return null;
            String name = path.substring("/assets/".length());
            if (name.isEmpty() || name.contains("..")) return null;
            InputStream in = getAssets().open(name);
            return new WebResourceResponse(mimeOf(name), "UTF-8", in);
        } catch (Throwable t) {
            byte[] body = ("not found: " + uri).getBytes();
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
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    /* ---------- backup picker ---------- */
    private void pickBackup() {
        try {
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("*/*");
            startActivityForResult(i, PICK_BACKUP);
        } catch (Throwable t) {
            showError("تعذّر فتح مستكشف الملفات", describe(t));
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != PICK_BACKUP) return;
        if (resultCode != RESULT_OK || data == null || data.getData() == null) return;
        try {
            InputStream in = getContentResolver().openInputStream(data.getData());
            File out = new File(getFilesDir(), BACKUP_FILE);
            FileOutputStream fos = new FileOutputStream(out);
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) fos.write(buf, 0, n);
            fos.close();
            in.close();
            if (web != null) web.evaluateJavascript("window.SAND_BACKUP_READY&&window.SAND_BACKUP_READY()", null);
        } catch (Throwable t) {
            showError("تعذّرت قراءة الملف المختار", describe(t));
        }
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

            Button again = new Button(this);
            again.setText("إعادة المحاولة");
            again.setOnClickListener(v -> { try { recreate(); } catch (Throwable ignored) { } });

            Button cont = new Button(this);
            cont.setText("متابعة");
            cont.setOnClickListener(v -> { try { clearCrash(); root.removeView(sc); } catch (Throwable ignored) { } });

            box.addView(h);
            box.addView(body);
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

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    public class Bridge {
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public int versionCode() { return BuildConfig.VERSION_CODE; }
        @JavascriptInterface public void pickBackup() { runOnUiThread(MainActivity.this::pickBackup); }
    }
}
