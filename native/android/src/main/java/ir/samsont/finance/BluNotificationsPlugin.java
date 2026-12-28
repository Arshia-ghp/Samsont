package ir.samsont.finance;

import android.content.ComponentName;
import android.content.Intent;
import android.provider.Settings;
import android.text.TextUtils;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

@CapacitorPlugin(name = "BluNotifications")
public class BluNotificationsPlugin extends Plugin {

    @PluginMethod
    public void hasAccess(PluginCall call) {
        ComponentName component = new ComponentName(
            getContext(),
            ir.samsont.finance.notifications.BluNotificationListenerService.class
        );
        String enabledListeners = Settings.Secure.getString(
            getContext().getContentResolver(),
            "enabled_notification_listeners"
        );
        boolean enabled = !TextUtils.isEmpty(enabledListeners)
            && enabledListeners.contains(component.flattenToString());

        JSObject result = new JSObject();
        result.put("enabled", enabled);
        call.resolve(result);
    }

    @PluginMethod
    public void openAccessSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("باز کردن تنظیمات دسترسی اعلان‌ها ناموفق بود.", error);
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
        JSONArray ids = input == null ? new JSONArray() : input.toJSONArray();
        BluNotificationStore.acknowledge(getContext(), ids);
        call.resolve();
    }
}
