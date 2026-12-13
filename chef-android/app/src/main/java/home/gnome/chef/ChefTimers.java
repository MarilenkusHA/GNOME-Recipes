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
        return CookingState.remaining(end(key),paused(key)?preferences.getLong("timer:paused:"+key,0):null,System.currentTimeMillis());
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
        return CookingState.progress(left,total);
    }

    boolean acknowledged(String key){return preferences.getBoolean("timer:acknowledged:"+key,false);}

    void acknowledge(String key){
        if(acknowledged(key)||paused(key)||!CookingState.canAcknowledge(exists(key),remaining(key)))return;
        SharedPreferences.Editor edit=preferences.edit().putBoolean("timer:acknowledged:"+key,true);
        TimerHistory.record(preferences,edit,key);
        edit.apply();
        TimerAlarm.cancel(context,key);
    }

    void start(String key, String label, int recipe, long duration) {
        if(!CookingSessions.canStartTimer(preferences.getAll(),key,recipe))return;
        String title=context instanceof MainActivity?((MainActivity)context).timerDish(recipe,label):label;
        String session=recipe>0?CookingSessions.sessionId(preferences.getAll(),recipe):"";
        preferences.edit().putString("timer:session:"+key,session).putString("timer:title:"+key,title).putString("timer:run:"+key,java.util.UUID.randomUUID().toString()).putLong("timer:end:" + key, System.currentTimeMillis() + duration)
                .putLong("timer:duration:" + key, duration).remove("timer:paused:" + key).remove("timer:acknowledged:"+key)
                .putString("timer:label:" + key, label).putInt("timer:recipe:" + key, recipe).apply();
        TimerAlarm.schedule(context, key);
    }

    void togglePause(String key) {
        long left = remaining(key);
        if (left <= 0) return;
        if (paused(key)) {
            revision(key).remove("timer:paused:" + key)
                    .putLong("timer:end:" + key, System.currentTimeMillis() + left).apply();
            TimerAlarm.schedule(context, key);
        } else {
            revision(key).putLong("timer:paused:" + key, left).apply();
            TimerAlarm.cancel(context, key);
            TimerAlarm.schedule(context,key);
        }
    }

    private SharedPreferences.Editor revision(String key){
        return preferences.edit().putString("timer:run:"+key,java.util.UUID.randomUUID().toString());
    }

    void extend(String key, long milliseconds) {
        long left = remaining(key) + milliseconds;
        long total = preferences.getLong("timer:duration:" + key, left - milliseconds);
        SharedPreferences.Editor edit = revision(key).putLong("timer:duration:" + key, total + milliseconds).remove("timer:acknowledged:"+key);
        if (paused(key)) {
            edit.putLong("timer:paused:" + key, left).apply();
            TimerAlarm.schedule(context,key);
        } else {
            TimerAlarm.cancel(context, key);
            edit.putLong("timer:end:" + key, System.currentTimeMillis() + left).apply();
            TimerAlarm.schedule(context, key);
        }
    }

    // Explicit edits use the same persistent timer and scheduler; pause stays paused.
    void changeRemaining(String key,long left,boolean reset){
        if(!exists(key)||acknowledged(key)||left<1000||left>TimersPageRules.MAX_MILLIS)return;
        long total=preferences.getLong("timer:duration:"+key,left);
        boolean pause=reset||paused(key);
        TimerAlarm.cancel(context,key);
        SharedPreferences.Editor edit=revision(key)
                .putLong("timer:end:"+key,System.currentTimeMillis()+left)
                .putLong("timer:duration:"+key,reset?left:Math.max(total,left))
                .remove("timer:acknowledged:"+key);
        if(pause)edit.putLong("timer:paused:"+key,left);else edit.remove("timer:paused:"+key);
        edit.apply();
        TimerAlarm.schedule(context,key);
    }

    void remove(String key) {
        preferences.edit().remove("timer:title:"+key).remove("timer:run:"+key).remove("timer:end:" + key).remove("timer:duration:" + key)
                .remove("timer:paused:" + key).remove("timer:label:" + key)
                .remove("timer:recipe:" + key).remove("timer:session:"+key).remove("timer:acknowledged:"+key).apply();
        TimerAlarm.cancel(context, key);
    }
}
