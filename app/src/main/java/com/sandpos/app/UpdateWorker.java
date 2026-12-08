package com.sandpos.app;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.concurrent.TimeUnit;

public class UpdateWorker extends Worker {
    public UpdateWorker(@NonNull Context ctx, @NonNull WorkerParameters p) { super(ctx, p); }

    @NonNull @Override public Result doWork() {
        UpdateCheck.Info info = UpdateCheck.fetch();
        if (UpdateCheck.isNewer(info)) {
            Notifications.headsUp(getApplicationContext(), info.version, info.url);
        }
        return Result.success();
    }

    public static void schedule(Context c) {
        Constraints cons = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(UpdateWorker.class, 12, TimeUnit.HOURS)
                .setConstraints(cons).build();
        WorkManager.getInstance(c).enqueueUniquePeriodicWork("sand-pos-update", ExistingPeriodicWorkPolicy.KEEP, req);
    }
}
