package com.sandpos.app;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

/** Reads version.json from the repository. Plain HttpURLConnection, no library, never on the main thread. */
public class UpdateCheck {
    public static class Info {
        public String version = "";
        public int code = 0;
        public String url = "";
        public String notes = "";
    }

    public static Info fetch() {
        HttpURLConnection c = null;
        try {
            URL u = new URL(BuildConfig.VERSION_URL);
            c = (HttpURLConnection) u.openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(8000);
            c.setRequestProperty("Cache-Control", "no-cache");
            c.setRequestProperty("Accept", "application/json");
            if (c.getResponseCode() != 200) return null;
            StringBuilder sb = new StringBuilder();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
                String line;
                while ((line = r.readLine()) != null) sb.append(line);
            }
            JSONObject o = new JSONObject(sb.toString());
            Info i = new Info();
            i.version = o.optString("version", "");
            i.code = o.optInt("versionCode", 0);
            i.url = o.optString("url", "");
            i.notes = o.optString("notes", "");
            return i;
        } catch (Throwable e) {
            return null;
        } finally {
            if (c != null) try { c.disconnect(); } catch (Throwable ignored) { }
        }
    }

    public static boolean isNewer(Info info) {
        return info != null && info.code > BuildConfig.VERSION_CODE && info.url != null && !info.url.isEmpty();
    }
}
