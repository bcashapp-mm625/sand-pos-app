package com.sandpos.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public class Notifications {
    public static final String CHANNEL = "updates";

    public static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            NotificationChannel ch = new NotificationChannel(CHANNEL, "تحديثات التطبيق", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("إشعار عند توفر نسخة جديدة من التطبيق");
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        }
    }

    public static void headsUp(Context c, String version, String url) {
        ensureChannel(c);
        Intent open = new Intent(c, MainActivity.class);
        open.putExtra("update_url", url);
        open.putExtra("update_version", version);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(c, 1001, open, flags);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        b.setSmallIcon(android.R.drawable.stat_sys_download_done)
         .setContentTitle("نسخة جديدة من سند متاحة")
         .setContentText("الإصدار " + version + " جاهز للتثبيت — اضغط للتحديث")
         .setAutoCancel(true)
         .setPriority(Notification.PRIORITY_HIGH)
         .setCategory(Notification.CATEGORY_RECOMMENDATION)
         .setDefaults(Notification.DEFAULT_ALL)
         .setContentIntent(pi);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        nm.notify(1001, b.build());
    }
}
