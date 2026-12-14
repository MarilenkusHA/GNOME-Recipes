package home.gnome.chef;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import java.util.*;

public final class TimerAlarm extends BroadcastReceiver {
    static final String CHANNEL="chef_timer_controls_v2";
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("chef",0);}
    private static PowerManager.WakeLock handoff;
    static void releaseHandoff(){
        if(handoff!=null&&handoff.isHeld())handoff.release();
        handoff=null;
    }
    private static void acquireHandoff(Context c){
        if(handoff==null){
            handoff=c.getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"GnomeChef:timerStart");
            handoff.setReferenceCounted(false);
        }
        handoff.acquire(10000L);
    }
    static void init(Context c){
        if(Build.VERSION.SDK_INT>=26){
            NotificationManager manager=c.getSystemService(NotificationManager.class);
            if(manager.getNotificationChannel("chef_timers")!=null)manager.deleteNotificationChannel("chef_timers");
            NotificationChannel ch=new NotificationChannel(CHANNEL,"Кухонные таймеры",NotificationManager.IMPORTANCE_LOW);
            ch.setSound(null,null);ch.enableVibration(false);
            c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
    }
    static String token(SharedPreferences p,String k){
        return p.getString("timer:run:"+k,"legacy-"+p.getLong("timer:end:"+k,0));
    }
    static boolean valid(SharedPreferences p,String k,String id){
        return k!=null && p.contains("timer:end:"+k) && LiveRules.accepts(token(p,k),id,p.getBoolean("timer:acknowledged:"+k,false));
    }
    static final class Entry {
        final String key,id,label,title;
        final long end,left;
        final int state;
        Entry(SharedPreferences p,String k,long now){
            key=k;id=token(p,k);end=p.getLong("timer:end:"+k,0);
            boolean paused=p.contains("timer:paused:"+k);
            state=LiveRules.state(end,now,paused);
            left=paused?p.getLong("timer:paused:"+k,0):Math.max(0,end-now);
            String name=p.getString("timer:label:"+k,"").trim();
            label=name.isEmpty()?"Кухонный таймер":name;
            title=p.getString("timer:title:"+k,label);
        }
    }
    static List<Entry> list(Context c){
        SharedPreferences p=prefs(c);long now=System.currentTimeMillis();
        List<Entry> all=new ArrayList<>();
        for(String s:p.getAll().keySet())if(s.startsWith("timer:end:")){
            String k=s.substring(10);
            if(!p.getBoolean("timer:acknowledged:"+k,false)&&p.getLong(s,0)>0)all.add(new Entry(p,k,now));
        }
        all.sort((a,b)->LiveRules.order(a.state,b.state,a.end,b.end,a.key,b.key));
        return all;
    }
    private static PendingIntent action(Context c,Entry e,String op){
        boolean open=op.equals("open");
        Intent i=new Intent(c,open?MainActivity.class:TimerAlarm.class)
            .setData(new Uri.Builder().scheme("chef").authority("controls").appendPath(op).appendPath(e.key).appendPath(e.id).build())
            .putExtra("timerKey",e.key).putExtra("run",e.id).putExtra("op",op);
        if(open)return PendingIntent.getActivity(c,0,i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE);
        return PendingIntent.getBroadcast(c,0,i,PendingIntent.FLAG_IMMUTABLE);
    }
    private static PendingIntent alarm(Context c,String key,String id){
        Intent i=new Intent(c,TimerAlarm.class).setData(new Uri.Builder().scheme("chef").authority("timer").appendPath(key).build());
        if(id!=null)i.putExtra("timerKey",key).putExtra("run",id).putExtra("op","fire");
        return PendingIntent.getBroadcast(c,0,i,PendingIntent.FLAG_IMMUTABLE|(id==null?PendingIntent.FLAG_NO_CREATE:PendingIntent.FLAG_CANCEL_CURRENT));
    }
    static void schedule(Context c,String k){
        SharedPreferences p=prefs(c);
        if(!valid(p,k,token(p,k)))return;
        Entry e=new Entry(p,k,System.currentTimeMillis());
        publish(c,e);
        if(e.state!=LiveRules.RUN){sync(c);return;}
        AlarmManager a=c.getSystemService(AlarmManager.class);
        PendingIntent pi=alarm(c,k,e.id);
        try{
            if(Build.VERSION.SDK_INT<31||a.canScheduleExactAlarms())a.setAlarmClock(new AlarmManager.AlarmClockInfo(e.end,action(c,e,"open")),pi);
            else a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,e.end,pi);
        }catch(SecurityException ex){a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,e.end,pi);}
        BellService.changed();
    }
    static void cancel(Context c,String key){
        PendingIntent pi=alarm(c,key,null);
        if(pi!=null){c.getSystemService(AlarmManager.class).cancel(pi);pi.cancel();}
        c.getSystemService(NotificationManager.class).cancel("timer:"+key,1);
        BellService.changed();
    }
    static Notification notification(Context c,Entry e){
        init(c);
        boolean done=e.state<=LiveRules.QUIET, paused=e.state==LiveRules.PAUSE;
        String text=e.title.equals(e.label)?e.label:e.title+" · "+e.label;
        Notification.Builder n=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,CHANNEL):new Notification.Builder(c);
        n.setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle(done?"Время вышло!":e.title)
          .setContentText(done?text:paused?"Пауза · "+LiveRules.time(e.left):e.label)
          .setVisibility(Notification.VISIBILITY_PRIVATE).setOnlyAlertOnce(true).setOngoing(true)
          .setContentIntent(action(c,e,"open")).setShowWhen(e.state==LiveRules.RUN);
        n.setCategory(done?Notification.CATEGORY_ALARM:Notification.CATEGORY_PROGRESS);
        if(done){
            Notification.Builder redacted=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,CHANNEL):new Notification.Builder(c);
            n.setPublicVersion(redacted.setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("Время вышло!").setCategory(Notification.CATEGORY_ALARM)
                .addAction(0,e.state==0?"Выключить звонок":"Подтвердить",action(c,e,"ack")).build());
            if(Build.VERSION.SDK_INT>=31)n.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        }
        if(e.state==LiveRules.RUN)n.setWhen(e.end).setUsesChronometer(true).setChronometerCountDown(true);
        n.addAction(0,done?(e.state==0?"Выключить звонок":"Подтвердить"):paused?"Продолжить":"Пауза",
            action(c,e,done?"ack":paused?"resume":"pause"));
        return n.addAction(0,"Открыть",action(c,e,"open")).build();
    }
    static void publish(Context c,Entry e){
        try{c.getSystemService(NotificationManager.class).notify("timer:"+e.key,1,notification(c,e));}
        catch(SecurityException ignored){}
    }
    static void sync(Context c){
        if(BellService.changed())return;
        for(Entry e:list(c))if(e.state==0){
            Intent s=new Intent(c,BellService.class);
            try{acquireHandoff(c);if(Build.VERSION.SDK_INT>=26)c.startForegroundService(s);else c.startService(s);}
            catch(IllegalStateException|SecurityException denied){
                releaseHandoff();
                android.util.Log.w("ChefTimer","Service start denied: "+denied.getClass().getSimpleName());
                publish(c,e);
            }
            break;
        }
    }
    @Override public void onReceive(Context c,Intent i){
        String k=i.getStringExtra("timerKey"),op=i.getStringExtra("op");
        SharedPreferences p=prefs(c);
        if(!valid(p,k,i.getStringExtra("run")))return;
        ChefTimers t=new ChefTimers(c,p);
        if("ack".equals(op))t.acknowledge(k);
        else if("fire".equals(op)){
            android.util.Log.i("ChefTimer","Alarm received, interactive="+c.getSystemService(PowerManager.class).isInteractive());
            schedule(c,k);
        }
        else if(("pause".equals(op)&&!t.paused(k))||("resume".equals(op)&&t.paused(k)))t.togglePause(k);
    }
}
