package com.animeweek.tracker;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Checks AniList's latest aired episode for followed AnimeWeek entries.
 * The first observation establishes a baseline; only later episode increases notify.
 */
public final class AiringEpisodeCheckWorker extends Worker {
    public static final String PREFS_NAME = "animeweek_airing_notifications";
    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_TRACKED_JSON = "tracked_anime_json";
    public static final String UNIQUE_PERIODIC_NAME = "animeweek-airing-episode-check-periodic";
    public static final String UNIQUE_INITIAL_NAME = "animeweek-airing-episode-check-initial";
    private static final String CHANNEL_ID = "animeweek_new_episodes";
    private static final String GRAPHQL_URL = "https://graphql.anilist.co";
    private static final String QUERY =
            "query ($ids: [Int]) { Page(page: 1, perPage: 50) { media(id_in: $ids, type: ANIME) { " +
            "id status title { userPreferred english romaji } nextAiringEpisode { airingAt episode } " +
            "airingSchedule(notYetAired: false, perPage: 1, sort: TIME_DESC) { nodes { airingAt episode } } " +
            "} } }";

    public AiringEpisodeCheckWorker(Context context, WorkerParameters parameters) {
        super(context, parameters);
    }

    public static void schedule(Context context) {
        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
        PeriodicWorkRequest periodic = new PeriodicWorkRequest.Builder(
                AiringEpisodeCheckWorker.class, 6, TimeUnit.HOURS
        ).setConstraints(constraints).build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                UNIQUE_PERIODIC_NAME, ExistingPeriodicWorkPolicy.KEEP, periodic
        );
        OneTimeWorkRequest initial = new OneTimeWorkRequest.Builder(AiringEpisodeCheckWorker.class)
                .setConstraints(constraints).build();
        WorkManager.getInstance(context).enqueueUniqueWork(
                UNIQUE_INITIAL_NAME, ExistingWorkPolicy.REPLACE, initial
        );
    }

    public static void cancel(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_PERIODIC_NAME);
        WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_INITIAL_NAME);
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit().putBoolean(KEY_ENABLED, false).apply();
    }

    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_ENABLED, false)) return Result.success();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return Result.success();
        }

        try {
            JSONArray tracked = new JSONArray(prefs.getString(KEY_TRACKED_JSON, "[]"));
            List<Integer> ids = new ArrayList<>();
            for (int i = 0; i < tracked.length(); i++) {
                int id = tracked.optJSONObject(i) == null ? 0 : tracked.optJSONObject(i).optInt("id", 0);
                if (id > 0 && !ids.contains(id)) ids.add(id);
            }
            if (ids.isEmpty()) return Result.success();

            ensureChannel(context);
            for (int start = 0; start < ids.size(); start += 50) {
                JSONArray batch = new JSONArray();
                for (int i = start; i < Math.min(start + 50, ids.size()); i++) batch.put(ids.get(i));
                JSONObject variables = new JSONObject();
                variables.put("ids", batch);
                JSONObject request = new JSONObject();
                request.put("query", QUERY);
                request.put("variables", variables);
                JSONObject response = postAniList(request);
                JSONArray errors = response.optJSONArray("errors");
                if (errors != null && errors.length() > 0) throw new java.io.IOException("AniList GraphQL devolvió un error.");
                JSONArray mediaRows = response.optJSONObject("data") == null ? null :
                        response.optJSONObject("data").optJSONObject("Page") == null ? null :
                        response.optJSONObject("data").optJSONObject("Page").optJSONArray("media");
                if (mediaRows == null) continue;

                for (int i = 0; i < mediaRows.length(); i++) {
                    JSONObject media = mediaRows.optJSONObject(i);
                    if (media == null) continue;
                    int mediaId = media.optInt("id", 0);
                    JSONObject schedule = media.optJSONObject("airingSchedule");
                    JSONArray nodes = schedule == null ? null : schedule.optJSONArray("nodes");
                    JSONObject latest = nodes == null || nodes.length() == 0 ? null : nodes.optJSONObject(0);
                    if (mediaId <= 0) continue;
                    String key = "last_episode_" + mediaId;
                    int previous = prefs.getInt(key, -1);
                    if (latest == null) {
                        JSONObject nextAiring = media.optJSONObject("nextAiringEpisode");
                        int nextEpisode = nextAiring == null ? 0 : nextAiring.optInt("episode", 0);
                        String mediaStatus = media.optString("status", "");
                        // If this is a genuine premiere with no aired episode yet, episode 1 should notify.
                        if (previous < 0 && (nextEpisode == 1 || "NOT_YET_RELEASED".equals(mediaStatus))) {
                            prefs.edit().putInt(key, 0).apply();
                        }
                        continue;
                    }
                    int episode = latest.optInt("episode", 0);
                    long airingAt = latest.optLong("airingAt", 0L);
                    if (episode <= 0 || airingAt <= 0L) continue;

                    if (previous < 0) {
                        // Existing shows start from their latest aired episode; old releases are not replayed.
                        prefs.edit().putInt(key, episode).apply();
                    } else if (episode > previous) {
                        String title = notificationTitle(media, mediaId, tracked);
                        postEpisodeNotification(context, mediaId, title, episode);
                        prefs.edit().putInt(key, episode).apply();
                    } else if (episode < previous) {
                        // AniList records are season-specific; tolerate corrected schedule data.
                        prefs.edit().putInt(key, episode).apply();
                    }
                }
            }
            return Result.success();
        } catch (SecurityException permissionError) {
            return Result.success();
        } catch (Exception error) {
            android.util.Log.w("AnimeWeekEpisodes", "No se pudo consultar el calendario de AniList.", error);
            return Result.retry();
        }
    }

    private JSONObject postAniList(JSONObject payload) throws Exception {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(GRAPHQL_URL).openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(20000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Accept", "application/json");
            byte[] bytes = payload.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream output = connection.getOutputStream()) { output.write(bytes); }
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) throw new java.io.IOException("AniList HTTP " + status);
            StringBuilder body = new StringBuilder();
            try (InputStream input = connection.getInputStream();
                 BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) body.append(line);
            }
            return new JSONObject(body.toString());
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Nuevos episodios de anime", NotificationManager.IMPORTANCE_DEFAULT
        );
        channel.setDescription("Avisos cuando AniList registra un nuevo episodio de los animes que sigues.");
        manager.createNotificationChannel(channel);
    }

    private String notificationTitle(JSONObject media, int id, JSONArray tracked) {
        JSONObject title = media.optJSONObject("title");
        String result = title == null ? "" : title.optString("userPreferred",
                title.optString("english", title.optString("romaji", "")));
        if (result.trim().isEmpty()) {
            for (int i = 0; i < tracked.length(); i++) {
                JSONObject item = tracked.optJSONObject(i);
                if (item != null && item.optInt("id", 0) == id) return item.optString("title", "Anime");
            }
            return "Anime";
        }
        return result;
    }

    private void postEpisodeNotification(Context context, int mediaId, String title, int episode) {
        Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launchIntent == null) return;
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                context, 954000 + (mediaId % 50000), launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT |
                        (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0)
        );
        NotificationCompat.Builder notification = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("Nuevo episodio: " + title)
                .setContentText("AniList registra el episodio " + episode + ".")
                .setStyle(new NotificationCompat.BigTextStyle().bigText(
                        title + " · Episodio " + episode + " registrado como emitido en AniList."
                ))
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        NotificationManagerCompat.from(context).notify(954000 + (mediaId % 50000), notification.build());
    }
}
