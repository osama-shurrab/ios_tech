package app.safetyzone.technician;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;
import android.webkit.CookieManager;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Comparator;

public class ReportSyncWorker extends Worker {
    private static final String TAG = "SafetyZoneSyncWorker";
    private static final Object SYNC_LOCK = new Object();

    public ReportSyncWorker(@NonNull Context context, @NonNull WorkerParameters workerParams) {
        super(context, workerParams);
    }

    @NonNull
    @Override
    public Result doWork() {
        synchronized (SYNC_LOCK) {
            Context context = getApplicationContext();
            File queueDir = new File(context.getFilesDir(), OfflineSyncPlugin.QUEUE_DIR);
            if (!queueDir.exists()) {
                return Result.success();
            }

            File[] files = queueDir.listFiles((dir, name) -> name.endsWith(".json"));
            if (files == null || files.length == 0) {
                return Result.success();
            }

            Arrays.sort(files, Comparator.comparingLong(File::lastModified));

            String cookie = resolveSessionCookie(context);
            if (cookie == null || cookie.trim().isEmpty()) {
                Log.w(TAG, "No session cookie found yet; retrying later.");
                return Result.retry();
            }

            boolean hasRetryableError = false;

            for (File file : files) {
                if (!file.exists()) continue;
                try {
                    String raw = readFileUtf8(file);
                    JSONObject wrapper = new JSONObject(raw);
                    String localId = wrapper.optString("localId", "");
                    JSONObject payload = wrapper.optJSONObject("payload");
                    if (payload == null) {
                        file.delete();
                        continue;
                    }

                    int code = postReport(payload.toString(), cookie);
                    if (code >= 200 && code < 300) {
                        file.delete();
                        if (!localId.isEmpty()) {
                            markSyncedId(context, localId);
                        }
                        Log.i(TAG, "Background upload succeeded for localId=" + localId);
                    } else if (code == 400) {
                        // Permanent validation failure - do not retry forever
                        Log.e(TAG, "Server returned 400 for localId=" + localId + ", removing bad payload.");
                        file.delete();
                    } else {
                        Log.w(TAG, "Server returned HTTP " + code + " for localId=" + localId + ", will retry.");
                        hasRetryableError = true;
                    }
                } catch (Exception e) {
                    Log.w(TAG, "Network/upload error during background sync: " + e.getMessage());
                    hasRetryableError = true;
                }
            }

            return hasRetryableError ? Result.retry() : Result.success();
        }
    }

    private String resolveSessionCookie(Context context) {
        try {
            String cmCookie = CookieManager.getInstance().getCookie(OfflineSyncPlugin.BASE_URL);
            if (cmCookie != null && !cmCookie.trim().isEmpty()) {
                return cmCookie;
            }
        } catch (Exception ignored) {
        }
        SharedPreferences prefs = context.getSharedPreferences(OfflineSyncPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getString(OfflineSyncPlugin.KEY_COOKIE, "");
    }

    private int postReport(String jsonBody, String cookie) throws Exception {
        URL url = new URL(OfflineSyncPlugin.BASE_URL + "/api/reports");
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("POST");
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(25000);
        conn.setDoOutput(true);
        conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
        conn.setRequestProperty("Accept", "application/json");
        conn.setRequestProperty("Cookie", cookie);

        byte[] outBytes = jsonBody.getBytes(StandardCharsets.UTF_8);
        conn.setFixedLengthStreamingMode(outBytes.length);
        try (OutputStream os = conn.getOutputStream()) {
            os.write(outBytes);
        }

        int status = conn.getResponseCode();
        InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
        if (stream != null) {
            try (BufferedReader br = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                while (br.readLine() != null) {
                    // Drain response cleanly
                }
            }
        }
        conn.disconnect();
        return status;
    }

    private void markSyncedId(Context context, String localId) {
        try {
            File syncedDir = new File(context.getFilesDir(), OfflineSyncPlugin.SYNCED_DIR);
            if (!syncedDir.exists()) syncedDir.mkdirs();
            File marker = new File(syncedDir, OfflineSyncPlugin.sanitizeId(localId) + ".ok");
            try (FileOutputStream fos = new FileOutputStream(marker)) {
                fos.write(1);
            }
        } catch (Exception ignored) {
        }
    }

    private String readFileUtf8(File file) throws Exception {
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line);
            }
        }
        return sb.toString();
    }
}
