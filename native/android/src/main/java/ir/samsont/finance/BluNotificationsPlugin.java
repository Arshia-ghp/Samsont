package ir.samsont.finance;

import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

import ir.samsont.finance.notifications.BluNotificationListenerService;

@CapacitorPlugin(name = "BluNotifications")
public class BluNotificationsPlugin extends Plugin {

    @PluginMethod
    public void hasAccess(PluginCall call) {
        ComponentName component = new ComponentName(
            getContext(),
            ir.samsont.finance.notifications.BluNotificationListenerService.class
        );
        NotificationManager notificationManager =
            getContext().getSystemService(NotificationManager.class);
        boolean enabled = notificationManager != null
            && notificationManager.isNotificationListenerAccessGranted(component);

        JSObject result = new JSObject();
        result.put("enabled", enabled);
        result.put("connected", BluNotificationListenerService.isListenerConnected());
        call.resolve(result);
    }

    @PluginMethod
    public void openAppDetailsSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("باز کردن اطلاعات برنامه ناموفق بود.", error);
        }
    }

    @PluginMethod
    public void openAccessSettings(PluginCall call) {
        try {
            ComponentName component = new ComponentName(
                getContext(),
                ir.samsont.finance.notifications.BluNotificationListenerService.class
            );
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                // Android 11+: open the page for Samsont's listener directly where supported.
                intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
                intent.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, component.flattenToString());
            } else {
                intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            // OEM settings apps may not implement the per-listener page; fall back to the list.
            try {
                Intent fallback = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
                call.resolve();
            } catch (Exception fallbackError) {
                call.reject("باز کردن تنظیمات دسترسی اعلان‌ها ناموفق بود.", fallbackError);
            }
        }
    }

    @PluginMethod
    public void getPendingNotifications(PluginCall call) {
        JSObject result = new JSObject();
        result.put("items", BluNotificationStore.getPending(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void acknowledgeNotifications(PluginCall call) {
        JSArray input = call.getArray("ids");
        JSONArray ids = input == null ? new JSONArray() : input;
        BluNotificationStore.acknowledge(getContext(), ids);
        call.resolve();
    }
}
