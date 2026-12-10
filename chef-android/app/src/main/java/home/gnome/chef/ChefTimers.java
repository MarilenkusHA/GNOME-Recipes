package home.gnome.chef;

import android.content.Context;
import android.content.SharedPreferences;

final class ChefTimers {
    private final Context context;
    private final SharedPreferences preferences;

    ChefTimers(Context context, SharedPreferences preferences) {
        this.context = context;
        this.preferences = preferences;
    }

    long end(String key) {
        return preferences.getLong("timer:end:" + key, 0);
    }

    boolean exists(String key) {
        return end(key) > 0;
    }

    boolean paused(String key) {
        return preferences.contains("timer:paused:" + key);
    }

    long remaining(String key) {
        return paused(key) ? preferences.getLong("timer:paused:" + key, 0)
                : Math.max(0, end(key) - System.currentTimeMillis());
    }

    int progress(String key, long left) {
        if (left <= 0) return 0;
        String durationKey = "timer:duration:" + key;
        long total = preferences.getLong(durationKey, 0);
        if (total <= 0) {
            // Timers from older versions may only have a deadline.
            total = left;
            preferences.edit().putLong(durationKey, total).apply();
        }
        return (int) Math.min(10000, Math.round(10000.0 * left / total));
    }

    void start(String key, String label, int recipe, long duration) {
        preferences.edit().putLong("timer:end:" + key, System.currentTimeMillis() + duration)
                .putLong("timer:duration:" + key, duration).remove("timer:paused:" + key)
                .putString("timer:label:" + key, label).putInt("timer:recipe:" + key, recipe).apply();
        TimerAlarm.schedule(context, key);
    }

    void togglePause(String key) {
        long left = remaining(key);
        if (left <= 0) return;
        if (paused(key)) {
            preferences.edit().remove("timer:paused:" + key)
                    .putLong("timer:end:" + key, System.currentTimeMillis() + left).apply();
            TimerAlarm.schedule(context, key);
        } else {
            preferences.edit().putLong("timer:paused:" + key, left).apply();
            TimerAlarm.cancel(context, key);
        }
    }

    void extend(String key, long milliseconds) {
        long left = remaining(key) + milliseconds;
        long total = preferences.getLong("timer:duration:" + key, left - milliseconds);
        SharedPreferences.Editor edit = preferences.edit().putLong("timer:duration:" + key, total + milliseconds);
        if (paused(key)) {
            edit.putLong("timer:paused:" + key, left).apply();
        } else {
            TimerAlarm.cancel(context, key);
            edit.putLong("timer:end:" + key, System.currentTimeMillis() + left).apply();
            TimerAlarm.schedule(context, key);
        }
    }

    void remove(String key) {
        preferences.edit().remove("timer:end:" + key).remove("timer:duration:" + key)
                .remove("timer:paused:" + key).remove("timer:label:" + key)
                .remove("timer:recipe:" + key).apply();
        TimerAlarm.cancel(context, key);
    }
}
