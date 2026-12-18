package com.voluntrack.voluntrack;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Hands the home-screen widget what to show (#519, #1563). The web app works
 * out the text in the person's language (src/lib/widgetContent.js) and calls
 * update() whenever it changes; it's kept in this app's private
 * SharedPreferences and every placed widget is redrawn. Nothing leaves the
 * device.
 */
@CapacitorPlugin(name = "ProgressWidget")
public class ProgressWidgetPlugin extends Plugin {
    static final String PREFS = "voluntrack_widget";

    private static String clip(String s, int max) {
        if (s == null) return "";
        return s.length() > max ? s.substring(0, max) : s;
    }

    @PluginMethod
    public void update(PluginCall call) {
        Context context = getContext();
        SharedPreferences.Editor editor = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        editor.putBoolean("signedIn", Boolean.TRUE.equals(call.getBoolean("signedIn", true)));
        editor.putString("value", clip(call.getString("value", ""), 24));
        editor.putString("label", clip(call.getString("label", ""), 80));
        editor.putString("sub", clip(call.getString("sub", ""), 80));
        Double progress = call.getDouble("progress", -1.0);
        editor.putFloat("progress", progress == null ? -1f : progress.floatValue());
        editor.putString("path", clip(call.getString("path", "/"), 120));
        editor.putString("actionLabel", clip(call.getString("actionLabel", ""), 30));
        editor.putString("actionPath", clip(call.getString("actionPath", ""), 120));
        editor.apply();
        HoursWidgetProvider.refreshAll(context);
        call.resolve(new JSObject());
    }

    @PluginMethod
    public void clear(PluginCall call) {
        Context context = getContext();
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply();
        HoursWidgetProvider.refreshAll(context);
        call.resolve(new JSObject());
    }
}
