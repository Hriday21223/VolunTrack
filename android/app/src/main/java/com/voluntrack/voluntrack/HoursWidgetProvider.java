package com.voluntrack.voluntrack;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;

/**
 * Home-screen widget (#519, #1563). Shows what ProgressWidgetPlugin saved on
 * this device: a big value with its label (a student's hours toward the goal,
 * an adviser's entries to check, a host's next event…), one more line, an
 * optional progress bar and an optional button. The text arrives already in
 * the person's language.
 */
public class HoursWidgetProvider extends AppWidgetProvider {
    // Opened in the app through the Capacitor App plugin's appUrlOpen event.
    static final String APP_URL = "voluntrack://app";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, build(context));
    }

    static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, HoursWidgetProvider.class));
        for (int id : ids) manager.updateAppWidget(id, build(context));
    }

    private static String safePath(String path) {
        if (path == null || !path.matches("^/[\\w/-]*$")) return "/";
        return path;
    }

    private static PendingIntent open(Context context, String path, int requestCode) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(APP_URL + safePath(path)), context, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static RemoteViews build(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(ProgressWidgetPlugin.PREFS, Context.MODE_PRIVATE);
        boolean signedIn = prefs.getBoolean("signedIn", false);
        String value = prefs.getString("value", "");
        String label = prefs.getString("label", "");
        String sub = prefs.getString("sub", "");
        float progress = prefs.getFloat("progress", -1f);
        String actionLabel = prefs.getString("actionLabel", "");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_hours);
        if (!signedIn || value.isEmpty()) {
            views.setTextViewText(R.id.widget_hours, context.getString(R.string.widget_open_app));
            views.setTextViewText(R.id.widget_goal, "");
            views.setViewVisibility(R.id.widget_progress, View.GONE);
            views.setViewVisibility(R.id.widget_log, View.GONE);
            views.setOnClickPendingIntent(R.id.widget_root, open(context, "/", 1));
            return views;
        }
        views.setTextViewText(R.id.widget_hours, label.isEmpty() ? value : value + " " + label);
        views.setTextViewText(R.id.widget_goal, sub);
        if (progress >= 0f) {
            views.setViewVisibility(R.id.widget_progress, View.VISIBLE);
            views.setProgressBar(R.id.widget_progress, 100, (int) Math.floor(Math.min(1f, progress) * 100), false);
        } else {
            views.setViewVisibility(R.id.widget_progress, View.GONE);
        }
        if (actionLabel.isEmpty()) {
            views.setViewVisibility(R.id.widget_log, View.GONE);
        } else {
            views.setViewVisibility(R.id.widget_log, View.VISIBLE);
            views.setTextViewText(R.id.widget_log, "+ " + actionLabel);
            views.setOnClickPendingIntent(R.id.widget_log, open(context, prefs.getString("actionPath", "/"), 2));
        }
        views.setOnClickPendingIntent(R.id.widget_root, open(context, prefs.getString("path", "/"), 1));
        return views;
    }
}
