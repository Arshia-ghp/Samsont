package ir.samsont.finance.notifications;

import android.app.Notification;
import android.content.ComponentName;
import android.os.Bundle;
import android.os.Parcelable;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import ir.samsont.finance.BluNotificationStore;

import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class BluNotificationListenerService extends NotificationListenerService {
    private static volatile boolean listenerConnected = false;

    private static final String BLU_PACKAGE = "com.samanpr.blu";
    private static final Pattern MONEY_PATTERN = Pattern.compile(
        "([0-9][0-9,٬،.٫\\s]*)\\s*(ریال|تومان|تومن|rial|toman)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern DATE_PATTERN =
        Pattern.compile("([0-9]{4})[./-]([0-9]{1,2})[./-]([0-9]{1,2})");
    private static final Pattern TIME_PATTERN =
        Pattern.compile("([0-9]{1,2}):([0-9]{2})");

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
        } catch (RuntimeException error) {
            BluNotificationStore.recordOutcome(getApplicationContext(), "active_notifications_error");
        }
    }

    @Override
    public void onListenerDisconnected() {
        listenerConnected = false;
        super.onListenerDisconnected();
        // Android can temporarily unbind notification listeners. Request a system rebind.
        try {
            requestRebind(new ComponentName(this, BluNotificationListenerService.class));
        } catch (RuntimeException error) {
            BluNotificationStore.recordOutcome(getApplicationContext(), "rebind_error");
        }
    }

    @Override
    public void onDestroy() {
        listenerConnected = false;
        super.onDestroy();
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        captureBluNotification(sbn);
    }

    private void captureBluNotification(StatusBarNotification sbn) {
        if (sbn == null) return;
        boolean isBlu = BLU_PACKAGE.equals(sbn.getPackageName());
        BluNotificationStore.recordObserved(
            getApplicationContext(), isBlu, sbn.getPostTime()
        );
        if (!isBlu) return;

        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) {
            BluNotificationStore.recordOutcome(getApplicationContext(), "empty_extras");
            return;
        }

        String rawText = collectBluText(notification);
        if (rawText.isEmpty()) {
            BluNotificationStore.recordOutcome(getApplicationContext(), "empty_text");
            return;
        }

        String normalized = normalizeText(rawText);
        boolean credit = containsAny(normalized,
            "واریز", "دریافت وجه", "دریافت پول", "افزایش موجودی", "به حساب شما");
        boolean debit = containsAny(normalized,
            "برداشت", "خرید", "پرداخت", "کسر مبلغ", "کسر از حساب", "خروج وجه", "از حساب شما");

        // "انتقال وجه" by itself has no direction. Use its explicit source/destination wording.
        if (!credit && normalized.contains("انتقال") && normalized.contains("به حساب")) credit = true;
        if (!debit && normalized.contains("انتقال") && normalized.contains("از حساب")) debit = true;
        boolean hasMoney = MONEY_PATTERN.matcher(normalized).find();
        boolean transactionEvidence = credit || debit
            || (hasMoney && containsAny(normalized,
                "تراکنش", "انتقال", "واریز", "برداشت", "خرید", "پرداخت", "مبلغ", "موفق"));
        if (!transactionEvidence) {
            BluNotificationStore.recordOutcome(getApplicationContext(), "unrecognized_format");
            return;
        }
        String direction = credit == debit ? "unknown" : (credit ? "credit" : "debit");
        String description = "credit".equals(direction) ? "واریز پول"
            : "debit".equals(direction) ? "برداشت پول"
            : "تراکنش بلو — نوع نیازمند بررسی";

        Matcher moneyMatcher = MONEY_PATTERN.matcher(normalized);
        Long amount = moneyMatcher.find()
            ? parseMoney(moneyMatcher.group(1), moneyMatcher.group(2))
            : null;
        Long balance = moneyMatcher.find()
            ? parseMoney(moneyMatcher.group(1), moneyMatcher.group(2))
            : null;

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
                "unknown".equals(direction) || amount == null || jalaliDate == null || time == null
                    ? "needs_review" : "parsed");

            int enqueueResult = BluNotificationStore.enqueue(getApplicationContext(), event);
            if (enqueueResult > 0) {
                BluNotificationStore.recordOutcome(getApplicationContext(), "captured");
            } else if (enqueueResult == 0) {
                BluNotificationStore.recordOutcome(getApplicationContext(), "duplicate");
            } else {
                BluNotificationStore.recordOutcome(getApplicationContext(), "storage_error");
            }
        } catch (JSONException error) {
            BluNotificationStore.recordOutcome(getApplicationContext(), "storage_error");
        }
    }

    private static String collectBluText(Notification notification) {
        Bundle extras = notification.extras;
        java.util.LinkedHashSet<String> uniqueLines = new java.util.LinkedHashSet<>();
        CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
        if (title == null || title.toString().trim().isEmpty()) title = extras.getCharSequence(Notification.EXTRA_TITLE_BIG);
        append(uniqueLines, title);
        // Use one body representation; mixing collapsed and expanded copies duplicates amounts.
        CharSequence[] expandedLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
        if (expandedLines != null && expandedLines.length > 0) {
            for (CharSequence line : expandedLines) append(uniqueLines, line);
        } else {
            CharSequence expanded = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
            append(uniqueLines, expanded != null && expanded.length() > 0
                ? expanded : extras.getCharSequence(Notification.EXTRA_TEXT));
        }
        if (uniqueLines.size() <= 1) {
            android.os.Parcelable[] messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
            if (messages != null) for (android.os.Parcelable message : messages) {
                if (message instanceof Bundle) append(uniqueLines, ((Bundle) message).getCharSequence("text"));
            }
        }
        if (uniqueLines.size() <= 1) {
            append(uniqueLines, extras.getCharSequence(Notification.EXTRA_SUB_TEXT));
            append(uniqueLines, extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT));
            append(uniqueLines, notification.tickerText);
        }
        StringBuilder text = new StringBuilder();
        for (String line : uniqueLines) {
            if (text.length() > 0) text.append('\n');
            text.append(line);
        }
        return text.toString();
    }

    private static void append(Set<String> target, CharSequence value) {
        if (value == null) return;
        String item = value.toString().trim();
        if (!item.isEmpty()) target.add(item);
    }

    private static String normalizeText(String input) {
        return normalizeDigits(input)
            .replace('ي', 'ی')
            .replace('ى', 'ی')
            .replace('ك', 'ک')
            .replace('\u200c', ' ')
            .toLowerCase(Locale.ROOT);
    }

    private static boolean containsAny(String text, String... needles) {
        for (String needle : needles) {
            if (text.contains(needle)) return true;
        }
        return false;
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

    private static Long parseMoney(String raw, String currency) {
        String digits = raw.replaceAll("[^0-9]", "");
        if (digits.isEmpty()) return null;
        try {
            long value = Long.parseLong(digits);
            if ("تومان".equals(currency) || "تومن".equals(currency)
                || "toman".equalsIgnoreCase(currency)) {
                return Math.multiplyExact(value, 10L);
            }
            return value;
        } catch (NumberFormatException | ArithmeticException ignored) {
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
            return Integer.toHexString(value.hashCode()) + "-" + value.length();
        }
    }
}
