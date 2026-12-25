package org.dclmosun2.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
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
