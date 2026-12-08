package app.safetyzone.technician;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.CookieManager;

import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name = "OfflineSync")
public class OfflineSyncPlugin extends Plugin {
    public static final String BASE_URL = "https://safety-zone.app";
    public static final String PREFS_NAME = "SafetyZoneAuthPrefs";
    public static final String KEY_COOKIE = "session_cookie";
    public static final String QUEUE_DIR = "offline_queue";
    public static final String SYNCED_DIR = "synced_ids";
    private static final String UNIQUE_WORK_NAME = "safety_zone_report_sync";

    @PluginMethod
    public void syncCookie(PluginCall call) {
        captureLatestCookie(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clearSession(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().remove(KEY_COOKIE).apply();
        call.resolve();
    }

    @PluginMethod
    public void enqueueReport(PluginCall call) {
        String localId = call.getString("localId");
        JSObject payload = call.getObject("payload");

        if (localId == null || localId.trim().isEmpty() || payload == null) {
            call.reject("Missing localId or payload");
            return;
        }

        try {
            captureLatestCookie(getContext());

            File queueDir = new File(getContext().getFilesDir(), QUEUE_DIR);
            if (!queueDir.exists()) {
                queueDir.mkdirs();
            }

            JSONObject wrapper = new JSONObject();
            wrapper.put("localId", localId);
            wrapper.put("payload", payload);
            wrapper.put("queuedAt", System.currentTimeMillis());

            File targetFile = new File(queueDir, sanitizeId(localId) + ".json");
            try (FileOutputStream fos = new FileOutputStream(targetFile)) {
                fos.write(wrapper.toString().getBytes(StandardCharsets.UTF_8));
            }

            scheduleSyncWorker(getContext());

            JSObject ret = new JSObject();
            ret.put("queued", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to enqueue offline report: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void removeReport(PluginCall call) {
        String localId = call.getString("localId");
        if (localId != null && !localId.trim().isEmpty()) {
            File queueDir = new File(getContext().getFilesDir(), QUEUE_DIR);
            File target = new File(queueDir, sanitizeId(localId) + ".json");
            if (target.exists()) {
                target.delete();
            }
        }
        JSObject ret = new JSObject();
        ret.put("removed", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void triggerSyncNow(PluginCall call) {
        captureLatestCookie(getContext());
        File queueDir = new File(getContext().getFilesDir(), QUEUE_DIR);
        File[] files = queueDir.exists() ? queueDir.listFiles() : null;
        if (files != null && files.length > 0) {
            scheduleSyncWorker(getContext());
        }
        call.resolve();
    }

    @PluginMethod
    public void consumeSyncedIds(PluginCall call) {
        JSArray ids = new JSArray();
        File syncedDir = new File(getContext().getFilesDir(), SYNCED_DIR);
        if (syncedDir.exists()) {
            File[] files = syncedDir.listFiles();
            if (files != null) {
                for (File f : files) {
                    String name = f.getName();
                    if (name.endsWith(".ok")) {
                        ids.put(name.substring(0, name.length() - 3));
                    }
                    f.delete();
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("ids", ids);
        call.resolve(ret);
    }

    public static void captureLatestCookie(Context context) {
        try {
            CookieManager cm = CookieManager.getInstance();
            cm.flush();
            String cookie = cm.getCookie(BASE_URL);
            if (cookie != null && !cookie.trim().isEmpty()) {
                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit().putString(KEY_COOKIE, cookie).apply();
            }
        } catch (Exception ignored) {
        }
    }

    public static void scheduleSyncWorker(Context context) {
        Constraints constraints = new Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build();

        OneTimeWorkRequest workRequest = new OneTimeWorkRequest.Builder(ReportSyncWorker.class)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
            .build();

        WorkManager.getInstance(context).enqueueUniqueWork(
            UNIQUE_WORK_NAME,
            ExistingWorkPolicy.REPLACE,
            workRequest
        );
    }

    public static String sanitizeId(String id) {
        return id.replaceAll("[^a-zA-Z0-9._-]", "_");
    }
}
