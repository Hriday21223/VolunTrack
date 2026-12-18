package com.voluntrack.voluntrack;

import android.app.ActivityManager;
import android.content.Context;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Locks the device to the check-in kiosk (#1585, src/lib/kioskLock.js) with
 * Android's app pinning: start() asks the system to pin the app (it shows its
 * own "Pin this app?" prompt unless the device is managed), stop() unpins it
 * when the organizer leaves the kiosk. While pinned, Home and Recents don't
 * leave the app.
 */
@CapacitorPlugin(name = "KioskLock")
public class KioskLockPlugin extends Plugin {

    private boolean pinned() {
        ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        return am != null && am.getLockTaskModeState() != ActivityManager.LOCK_TASK_MODE_NONE;
    }

    private JSObject state() {
        JSObject result = new JSObject();
        result.put("supported", true);
        result.put("active", pinned());
        result.put("kind", "pinning");
        return result;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(state());
    }

    @PluginMethod
    public void start(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try { getActivity().startLockTask(); } catch (Exception ignored) { /* pinning turned off in Settings */ }
            call.resolve(state());
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try { if (pinned()) getActivity().stopLockTask(); } catch (Exception ignored) { /* not pinned by us */ }
            call.resolve(state());
        });
    }
}
