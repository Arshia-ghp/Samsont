package ir.samsont.finance;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

public final class BluNotificationStore {
    private static final String PREFS = "samsont_blu_notifications";
    private static final String KEY_PENDING = "pending_events";
    private static final int MAX_PENDING = 1500;
    private static final Object LOCK = new Object();

    private BluNotificationStore() {}

    public static void enqueue(Context context, JSONObject event) {
        synchronized (LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray current = readPending(prefs);
            String id = event.optString("id", "");
            if (id.isEmpty()) return;

            for (int i = 0; i < current.length(); i++) {
                JSONObject existing = current.optJSONObject(i);
                if (existing != null && id.equals(existing.optString("id"))) {
                    return;
                }
            }

            current.put(event);
            while (current.length() > MAX_PENDING) {
                current.remove(0);
            }
            // commit() is intentional: persist before the notification callback returns.
            prefs.edit().putString(KEY_PENDING, current.toString()).commit();
        }
    }

    public static JSONArray getPending(Context context) {
        synchronized (LOCK) {
            return readPending(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE));
        }
    }

    public static void acknowledge(Context context, JSONArray ids) {
        if (ids == null || ids.length() == 0) return;
        synchronized (LOCK) {
            Set<String> acknowledged = new HashSet<>();
            for (int i = 0; i < ids.length(); i++) {
                String id = ids.optString(i, "");
                if (!id.isEmpty()) acknowledged.add(id);
            }

            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray current = readPending(prefs);
            JSONArray remaining = new JSONArray();
            for (int i = 0; i < current.length(); i++) {
                JSONObject event = current.optJSONObject(i);
                if (event == null || !acknowledged.contains(event.optString("id"))) {
                    if (event != null) remaining.put(event);
                }
            }
            prefs.edit().putString(KEY_PENDING, remaining.toString()).commit();
        }
    }

    private static JSONArray readPending(SharedPreferences prefs) {
        try {
            return new JSONArray(prefs.getString(KEY_PENDING, "[]"));
        } catch (JSONException | RuntimeException error) {
            return new JSONArray();
        }
    }
}
