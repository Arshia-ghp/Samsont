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

    private static final String D_OBSERVED = "diag_observed";
    private static final String D_BLU_OBSERVED = "diag_blu_observed";
    private static final String D_CAPTURED = "diag_captured";
    private static final String D_UNRECOGNIZED = "diag_unrecognized";
    private static final String D_EMPTY = "diag_empty";
    private static final String D_DUPLICATE = "diag_duplicate";
    private static final String D_STORAGE_ERROR = "diag_storage_error";
    private static final String D_LAST_NOTIFICATION = "diag_last_notification";
    private static final String D_LAST_BLU_NOTIFICATION = "diag_last_blu_notification";
    private static final String D_LAST_OUTCOME = "diag_last_outcome";

    private BluNotificationStore() {}

    public static void recordObserved(Context context, boolean fromBlu, long postedAt) {
        synchronized (LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = prefs.edit()
                .putInt(D_OBSERVED, prefs.getInt(D_OBSERVED, 0) + 1)
                .putLong(D_LAST_NOTIFICATION, Math.max(0L, postedAt));
            if (fromBlu) {
                editor.putInt(D_BLU_OBSERVED, prefs.getInt(D_BLU_OBSERVED, 0) + 1)
                    .putLong(D_LAST_BLU_NOTIFICATION, Math.max(0L, postedAt));
            }
            editor.apply();
        }
    }

    public static void recordOutcome(Context context, String outcome) {
        synchronized (LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = prefs.edit().putString(D_LAST_OUTCOME, outcome);
            if ("captured".equals(outcome)) {
                editor.putInt(D_CAPTURED, prefs.getInt(D_CAPTURED, 0) + 1);
            } else if ("unrecognized_format".equals(outcome)) {
                editor.putInt(D_UNRECOGNIZED, prefs.getInt(D_UNRECOGNIZED, 0) + 1);
            } else if ("empty_extras".equals(outcome) || "empty_text".equals(outcome)) {
                editor.putInt(D_EMPTY, prefs.getInt(D_EMPTY, 0) + 1);
            } else if ("duplicate".equals(outcome)) {
                editor.putInt(D_DUPLICATE, prefs.getInt(D_DUPLICATE, 0) + 1);
            } else if ("storage_error".equals(outcome)) {
                editor.putInt(D_STORAGE_ERROR, prefs.getInt(D_STORAGE_ERROR, 0) + 1);
            }
            editor.apply();
        }
    }

    public static JSONObject getDiagnostics(Context context) {
        synchronized (LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONObject result = new JSONObject();
            try {
                result.put("observedCount", prefs.getInt(D_OBSERVED, 0));
                result.put("bluObservedCount", prefs.getInt(D_BLU_OBSERVED, 0));
                result.put("capturedCount", prefs.getInt(D_CAPTURED, 0));
                result.put("unrecognizedCount", prefs.getInt(D_UNRECOGNIZED, 0));
                result.put("emptyCount", prefs.getInt(D_EMPTY, 0));
                result.put("duplicateCount", prefs.getInt(D_DUPLICATE, 0));
                result.put("storageErrorCount", prefs.getInt(D_STORAGE_ERROR, 0));
                result.put("lastNotificationAt", prefs.getLong(D_LAST_NOTIFICATION, 0L));
                result.put("lastBluNotificationAt", prefs.getLong(D_LAST_BLU_NOTIFICATION, 0L));
                result.put("lastOutcome", prefs.getString(D_LAST_OUTCOME, "not_tested"));
                result.put("pendingCount", readPending(prefs).length());
            } catch (JSONException ignored) {
                // All values are primitive; this is defensive only.
            }
            return result;
        }
    }

    public static boolean enqueue(Context context, JSONObject event) {
        synchronized (LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray current = readPending(prefs);
            String id = event.optString("id", "");
            if (id.isEmpty()) return false;

            for (int i = 0; i < current.length(); i++) {
                JSONObject existing = current.optJSONObject(i);
                if (existing != null && id.equals(existing.optString("id"))) {
                    return false;
                }
            }

            current.put(event);
            while (current.length() > MAX_PENDING) {
                current.remove(0);
            }
            // commit() is intentional: persist before the notification callback returns.
            return prefs.edit().putString(KEY_PENDING, current.toString()).commit();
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
