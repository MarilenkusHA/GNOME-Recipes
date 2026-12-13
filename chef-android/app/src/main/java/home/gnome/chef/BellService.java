package home.gnome.chef;
import android.app.*;
import android.content.*;
import android.media.*;
import android.os.*;
import java.util.*;

public final class BellService extends Service {
    private static BellService current;
    private final Handler h=new Handler(Looper.getMainLooper());
    private MediaPlayer player;
    private TimerAlarm.Entry shown;
    private final Runnable refresh=this::update;
    static boolean changed(){
        if(current==null)return false;
        current.h.removeCallbacks(current.refresh);
        current.h.post(current.refresh);
        return true;
    }
    public IBinder onBind(Intent intent){return null;}
    public int onStartCommand(Intent intent,int flags,int startId){
        current=this;try{update();}finally{TimerAlarm.releaseHandoff();}return START_NOT_STICKY;
    }
    private void update(){
        h.removeCallbacks(refresh);
        List<TimerAlarm.Entry> all=TimerAlarm.list(this);
        TimerAlarm.Entry first=all.isEmpty()?null:all.get(0);
        if(shown!=null){
            for(TimerAlarm.Entry e:all)if(e.state==1&&e.id.equals(shown.id))TimerAlarm.publish(this,e);
        }
        if(first==null||first.state!=0){finish();return;}
        shown=first;
        try{
            startForeground(951,TimerAlarm.notification(this,first));
            getSystemService(NotificationManager.class).cancel("timer:"+first.key,1);
            if(player==null){
                AudioAttributes attr=new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
                player=MediaPlayer.create(this,R.raw.bell,attr,0);
                if(player==null)throw new IllegalStateException();
                player.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);
                player.setLooping(true);player.start();
                android.util.Log.i("ChefTimer","Playback started, alarm volume="+getSystemService(AudioManager.class).getStreamVolume(AudioManager.STREAM_ALARM)+", interruptionFilter="+getSystemService(NotificationManager.class).getCurrentInterruptionFilter());
            }
            h.postDelayed(refresh,Math.max(1,first.end+LiveRules.LIMIT-System.currentTimeMillis()));
        }catch(RuntimeException error){android.util.Log.w("ChefTimer","Playback failed: "+error.getClass().getSimpleName());TimerAlarm.publish(this,first);finish();}
    }
    private void finish(){
        if(current==this)current=null;
        h.removeCallbacks(refresh);
        if(player!=null){player.release();player=null;}
        stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();
    }
    @Override public void onDestroy(){finish();super.onDestroy();}
}
