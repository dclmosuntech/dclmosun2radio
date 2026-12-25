package org.dclmosun2.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.lang.ref.WeakReference;

@CapacitorPlugin(
    name = "RadioBridge",
    permissions = {
        @Permission(
            strings = { Manifest.permission.POST_NOTIFICATIONS },
            alias = "notifications"
        )
    }
)
public class RadioBridgePlugin extends Plugin {

    private static WeakReference<Bridge> sBridgeRef = null;

    @Override
    public void load() {
        super.load();
        sBridgeRef = new WeakReference<>(getBridge());
    }

    public static void dispatchMediaCommand(final String action) {
        Bridge bridge = sBridgeRef != null ? sBridgeRef.get() : null;
        if (bridge == null || bridge.getWebView() == null) return;
        final String safeAction = action.replace("'", "");
        bridge.getWebView().post(() ->
            bridge.getWebView().evaluateJavascript(
                "window.handleNativeMediaCommand && window.handleNativeMediaCommand('" + safeAction + "');",
                null
            )
        );
    }

    private boolean hasNotificationPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return true;
        }
        return getPermissionState("notifications") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void getNotificationPermissionStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasNotificationPermission());
        ret.put("foregroundActive", RadioPlaybackService.isServiceActive());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (hasNotificationPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermCallback");
    }

    @PermissionCallback
    private void notificationsPermCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", hasNotificationPermission());
        call.resolve(ret);
    }

    private boolean isIgnoringBatteryOptimizations() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        Context ctx = getContext();
        if (ctx == null) return false;
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
    }

    @PluginMethod
    public void getBackgroundPermissionStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("batteryOptimizationIgnored", isIgnoringBatteryOptimizations());
        ret.put("keepAliveEnabled", MainActivity.isKeepAliveMinimized(getContext()));
        call.resolve(ret);
    }

    @SuppressLint("BatteryLife")
    @PluginMethod
    public void requestBackgroundPermission(PluginCall call) {
        MainActivity.setKeepAliveMinimized(getContext(), true);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || isIgnoringBatteryOptimizations()) {
            JSObject ret = new JSObject();
            ret.put("batteryOptimizationIgnored", true);
            ret.put("keepAliveEnabled", true);
            call.resolve(ret);
            return;
        }

        Context ctx = getContext();
        String pkg = ctx.getPackageName();
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + pkg));
            startActivityForResult(call, intent, "batteryPermCallback");
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                startActivityForResult(call, fallback, "batteryPermCallback");
            } catch (Exception ex) {
                try {
                    Intent appSettings = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    appSettings.setData(Uri.parse("package:" + pkg));
                    startActivityForResult(call, appSettings, "batteryPermCallback");
                } catch (Exception finalEx) {
                    call.reject("Unable to open background battery optimization settings: " + finalEx.getMessage());
                }
            }
        }
    }

    @ActivityCallback
    private void batteryPermCallback(PluginCall call, ActivityResult result) {
        JSObject ret = new JSObject();
        ret.put("batteryOptimizationIgnored", isIgnoringBatteryOptimizations());
        ret.put("keepAliveEnabled", MainActivity.isKeepAliveMinimized(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void setBackgroundKeepAlive(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        MainActivity.setKeepAliveMinimized(getContext(), enabled);
        JSObject ret = new JSObject();
        ret.put("batteryOptimizationIgnored", isIgnoringBatteryOptimizations());
        ret.put("keepAliveEnabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void syncPlayback(PluginCall call) {
        Context ctx = getContext();
        boolean activeSession = Boolean.TRUE.equals(call.getBoolean("activeSession", false));
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));
        String title = call.getString("title", "DCLM OSUN II RADIO");
        String speaker = call.getString("speaker", "Deeper Life Bible Church");

        if (!activeSession) {
            Intent stopIntent = new Intent(ctx, RadioPlaybackService.class);
            stopIntent.setAction(RadioPlaybackService.ACTION_STOP);
            ctx.startService(stopIntent);
            JSObject ret = new JSObject();
            ret.put("active", false);
            call.resolve(ret);
            return;
        }

        Intent intent = new Intent(ctx, RadioPlaybackService.class);
        intent.setAction(RadioPlaybackService.ACTION_UPDATE);
        intent.putExtra(RadioPlaybackService.EXTRA_PLAYING, isPlaying);
        intent.putExtra(RadioPlaybackService.EXTRA_TITLE, title);
        intent.putExtra(RadioPlaybackService.EXTRA_SPEAKER, speaker);

        try {
            ContextCompat.startForegroundService(ctx, intent);
        } catch (Exception e) {
            call.reject("Unable to start background playback service: " + e.getMessage());
            return;
        }

        JSObject ret = new JSObject();
        ret.put("active", true);
        ret.put("granted", hasNotificationPermission());
        call.resolve(ret);
    }
}
