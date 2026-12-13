package home.gnome.chef;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import android.media.AudioAttributes;
import android.provider.Settings;

public final class TimerAlarm extends BroadcastReceiver {
    private static final String LEGACY_CHANNEL="chef_timers";
    private static final String CHANNEL="chef_timers_chime_v1";

    // Resource NAME (not a numeric resource ID) remains constant across APK upgrades.
    // The original, offline chime is delivered by Android's notification system exactly once per alert.
    private static Uri chime(Context c){
        return new Uri.Builder().scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
                .authority(c.getPackageName()).appendPath("raw").appendPath("gnome_timer_chime").build();
    }
    private static AudioAttributes soundAttributes(){
        return new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    }
    static void init(Context c){
        if(Build.VERSION.SDK_INT>=26){
            NotificationManager manager=c.getSystemService(NotificationManager.class);
            // Android does not allow changing the sound of an already-created channel.
            // Never overwrite the new channel after creation: the owner can mute or change it.
            if(manager.getNotificationChannel(CHANNEL)!=null)return;
            NotificationChannel previous=manager.getNotificationChannel(LEGACY_CHANNEL);
            int importance=previous==null?NotificationManager.IMPORTANCE_HIGH:previous.getImportance();
            NotificationChannel channel=new NotificationChannel(CHANNEL,"Кухонные таймеры — сигнал",importance);
            channel.setDescription("Мелодия по окончании кухонного таймера");
            Uri sound=chime(c);AudioAttributes attributes=soundAttributes();
            if(previous!=null){
                Uri previousSound=previous.getSound();
                boolean custom=Build.VERSION.SDK_INT>=30?previous.hasUserSetSound():
                        !Settings.System.DEFAULT_NOTIFICATION_URI.equals(previousSound);
                if(previousSound==null||custom){
                    sound=previousSound;
                    if(previous.getAudioAttributes()!=null)attributes=previous.getAudioAttributes();
                }
                channel.setShowBadge(previous.canShowBadge());
                channel.setLockscreenVisibility(previous.getLockscreenVisibility());
                if(previous.getVibrationPattern()!=null)channel.setVibrationPattern(previous.getVibrationPattern());
                channel.enableVibration(previous.shouldVibrate());
            }else channel.enableVibration(true);
            channel.setSound(sound,attributes);
            manager.createNotificationChannel(channel);
        }
    }
    private static PendingIntent pending(Context c,String key,long end){
        Intent i=new Intent(c,TimerAlarm.class).setData(new Uri.Builder().scheme("chef").authority("timer").appendPath(key).build());
        i.putExtra("key",key).putExtra("end",end);
        return PendingIntent.getBroadcast(c,0,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    static void schedule(Context c,String key){
        SharedPreferences preferences = c.getSharedPreferences("chef", Context.MODE_PRIVATE);
        if (preferences.contains("timer:paused:" + key)) return;
        long end = preferences.getLong("timer:end:" + key, 0);
        if(end<=System.currentTimeMillis())return;
        AlarmManager a=c.getSystemService(AlarmManager.class);
        PendingIntent p=pending(c,key,end);
        try{
            if(Build.VERSION.SDK_INT<31||a.canScheduleExactAlarms())a.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,end,p);
            else a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,end,p);
        }catch(SecurityException ex){a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,end,p);}
    }
    static void cancel(Context c,String key){
        PendingIntent p=pending(c,key,0);
        c.getSystemService(AlarmManager.class).cancel(p);
        p.cancel();
        c.getSystemService(NotificationManager.class).cancel("timer:"+key,1);
    }
    @Override public void onReceive(Context c,Intent i){
        String key=i.getStringExtra("key");if(key==null)return;
        long end=i.getLongExtra("end",0);
        SharedPreferences p=c.getSharedPreferences("chef",Context.MODE_PRIVATE);
        if(end<=0||p.contains("timer:paused:"+key)||p.getBoolean("timer:acknowledged:"+key,false)||p.getLong("timer:end:"+key,0)!=end)return;
        if(end>System.currentTimeMillis()){schedule(c,key);return;}
        if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)return;
        init(c);
        Intent open=new Intent(c,MainActivity.class).setData(new Uri.Builder().scheme("chef").authority("open-timer").appendPath(key).build()).putExtra("timerKey",key).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content=PendingIntent.getActivity(c,0,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder n=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,CHANNEL):new Notification.Builder(c).setDefaults(Notification.DEFAULT_VIBRATE|Notification.DEFAULT_LIGHTS).setSound(chime(c),soundAttributes()).setPriority(Notification.PRIORITY_HIGH);
        n.setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle("Таймер завершён").setContentText(p.getString("timer:label:"+key,"Кухонный таймер")).setContentIntent(content).setAutoCancel(true).setOnlyAlertOnce(true);
        c.getSystemService(NotificationManager.class).notify("timer:"+key,1,n.build());
    }
}
