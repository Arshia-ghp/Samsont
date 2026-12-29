package ir.samsont.finance.notifications;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import ir.samsont.finance.BluNotificationStore;

import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class BluNotificationListenerService extends NotificationListenerService {
    private static volatile boolean listenerConnected = false;

    public static boolean isListenerConnected() {
        return listenerConnected;
    }

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        listenerConnected = true;
        try {
            StatusBarNotification[] active = getActiveNotifications();
            if (active != null) {
                for (StatusBarNotification notification : active) {
                    captureBluNotification(notification);
                }
            }
        } catch (RuntimeException ignored) {
            // Future posted notifications are still received through onNotificationPosted.
        }
    }

    @Override
    public void onListenerDisconnected() {
        listenerConnected = false;
        super.onListenerDisconnected();
    }

    @Override
    public void onDestroy() {
        listenerConnected = false;
        super.onDestroy();
    }
    private static final String BLU_PACKAGE = "com.samanpr.blu";
    private static final Pattern MONEY_PATTERN =
        Pattern.compile("([0-9][0-9,٬،.٫]*)\\s*ریال");
    private static final Pattern DATE_PATTERN =
        Pattern.compile("([0-9]{4})[./-]([0-9]{1,2})[./-]([0-9]{1,2})");
    private static final Pattern TIME_PATTERN =
        Pattern.compile("([0-9]{1,2}):([0-9]{2})");

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        captureBluNotification(sbn);
    }

    private void captureBluNotification(StatusBarNotification sbn) {
        if (sbn == null || !BLU_PACKAGE.equals(sbn.getPackageName())) {
            // Do not inspect or persist notifications from any other application.
            return;
        }

        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) return;

        String text = collectBluText(notification.extras);
        String normalized = normalizeDigits(text);
        final String direction;
        final String description;
        if (normalized.contains("واریز پول")) {
            direction = "credit";
            description = "واریز پول";
        } else if (normalized.contains("برداشت پول")) {
            direction = "debit";
            description = "برداشت پول";
        } else {
            // Only the two confirmed Blu transaction-notice formats are accepted.
            return;
        }

        Matcher moneyMatcher = MONEY_PATTERN.matcher(normalized);
        Long amount = moneyMatcher.find() ? parseMoney(moneyMatcher.group(1)) : null;
        Long balance = moneyMatcher.find() ? parseMoney(moneyMatcher.group(1)) : null;

        Matcher dateMatcher = DATE_PATTERN.matcher(normalized);
        String jalaliDate = dateMatcher.find()
            ? String.format(Locale.US, "%04d/%02d/%02d",
                Integer.parseInt(dateMatcher.group(1)),
                Integer.parseInt(dateMatcher.group(2)),
                Integer.parseInt(dateMatcher.group(3)))
            : null;

        Matcher timeMatcher = TIME_PATTERN.matcher(normalized);
        String time = timeMatcher.find()
            ? String.format(Locale.US, "%02d:%02d",
                Integer.parseInt(timeMatcher.group(1)),
                Integer.parseInt(timeMatcher.group(2)))
            : null;

        long postedAt = sbn.getPostTime();
        String key = sbn.getKey() == null ? "" : sbn.getKey();
        String stableId = sha256(
            BLU_PACKAGE + "|" + key + "|" + postedAt + "|" + direction + "|"
                + (amount == null ? "" : amount) + "|" + (balance == null ? "" : balance)
                + "|" + (jalaliDate == null ? "" : jalaliDate) + "|" + (time == null ? "" : time)
        );

        JSONObject event = new JSONObject();
        try {
            event.put("id", stableId);
            event.put("sourcePackage", BLU_PACKAGE);
            event.put("direction", direction);
            event.put("amount", amount == null ? JSONObject.NULL : amount);
            event.put("balance", balance == null ? JSONObject.NULL : balance);
            event.put("jalaliDate", jalaliDate == null ? JSONObject.NULL : jalaliDate);
            event.put("time", time == null ? JSONObject.NULL : time);
            event.put("description", description);
            event.put("postedAt", postedAt);
            event.put("parseStatus",
                amount == null || jalaliDate == null || time == null ? "needs_review" : "parsed");
            BluNotificationStore.enqueue(getApplicationContext(), event);
        } catch (JSONException ignored) {
            // Malformed event data is discarded; no bank data is sent outside the device.
        }
    }

    private static String collectBluText(Bundle extras) {
        StringBuilder text = new StringBuilder();
        java.util.LinkedHashSet<String> uniqueLines = new java.util.LinkedHashSet<>();
        append(uniqueLines, extras.getCharSequence(Notification.EXTRA_TITLE));

        // Prefer expanded text lines, then BIG_TEXT, then the collapsed preview.
        // Mixing collapsed and expanded variants can duplicate an amount and corrupt
        // the second monetary match (the account balance).
        CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
        if (lines != null && lines.length > 0) {
            for (CharSequence line : lines) append(uniqueLines, line);
        } else {
            CharSequence expanded = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
            append(uniqueLines, expanded != null ? expanded : extras.getCharSequence(Notification.EXTRA_TEXT));
        }
        append(uniqueLines, extras.getCharSequence(Notification.EXTRA_SUB_TEXT));
        append(uniqueLines, extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT));

        for (String line : uniqueLines) {
            if (text.length() > 0) text.append('\n');
            text.append(line);
        }
        return text.toString();
    }

    private static void append(java.util.Set<String> target, CharSequence value) {
        if (value == null) return;
        String item = value.toString().trim();
        if (!item.isEmpty()) target.add(item);
    }

    private static String normalizeDigits(String input) {
        StringBuilder output = new StringBuilder(input.length());
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            if (c >= '۰' && c <= '۹') c = (char) ('0' + (c - '۰'));
            else if (c >= '٠' && c <= '٩') c = (char) ('0' + (c - '٠'));
            output.append(c);
        }
        return output.toString();
    }

    private static Long parseMoney(String raw) {
        String digits = raw.replaceAll("[^0-9]", "");
        if (digits.isEmpty()) return null;
        try {
            return Long.parseLong(digits);
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    private static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder output = new StringBuilder(digest.length * 2);
            for (byte item : digest) output.append(String.format(Locale.US, "%02x", item));
            return output.toString();
        } catch (NoSuchAlgorithmException error) {
            // Android always provides SHA-256; this fallback is only defensive.
            return Integer.toHexString(value.hashCode()) + "-" + value.length();
        }
    }
}
