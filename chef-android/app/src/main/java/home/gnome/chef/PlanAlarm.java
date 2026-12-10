package home.gnome.chef;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
final public class PlanAlarm extends BroadcastReceiver {
    private static final String CHANNEL="chef_plan";
    private static PendingIntent pending(Context c,String uid,long when){
        Intent intent=new Intent(c,PlanAlarm.class).setData(new Uri.Builder().scheme("chef").authority("plan").appendPath(uid).build());
        intent.putExtra("uid",uid).putExtra("when",when);
        return PendingIntent.getBroadcast(c,0,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    }
    static void cancel(Context c,String uid){
        PendingIntent p=pending(c,uid,0);c.getSystemService(AlarmManager.class).cancel(p);p.cancel();
        c.getSharedPreferences("chef",Context.MODE_PRIVATE).edit().remove("plan:alarm:"+uid).remove("plan:label:"+uid).apply();
        c.getSystemService(NotificationManager.class).cancel("plan:"+uid,1);
    }
    static void schedule(Context c,String uid,long when,String label){
        if(uid.isEmpty()||when<=System.currentTimeMillis())return;
        c.getSharedPreferences("chef",Context.MODE_PRIVATE).edit().putLong("plan:alarm:"+uid,when).putString("plan:label:"+uid,label).apply();
        AlarmManager a=c.getSystemService(AlarmManager.class);PendingIntent p=pending(c,uid,when);
        try{if(Build.VERSION.SDK_INT<31||a.canScheduleExactAlarms())a.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,when,p);else a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,when,p);}
        catch(SecurityException e){a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,when,p);}
    }
    @Override public void onReceive(Context c,Intent intent){
        String uid=intent.getStringExtra("uid");long when=intent.getLongExtra("when",0);
        if(uid==null||when<=0)return;SharedPreferences p=c.getSharedPreferences("chef",Context.MODE_PRIVATE);
        if(p.getLong("plan:alarm:"+uid,0)!=when)return;
        if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)return;
        NotificationManager manager=c.getSystemService(NotificationManager.class);
        if(Build.VERSION.SDK_INT>=26)manager.createNotificationChannel(new NotificationChannel(CHANNEL,"План приготовления",NotificationManager.IMPORTANCE_HIGH));
        Intent open=new Intent(c,MainActivity.class).setData(new Uri.Builder().scheme("chef").authority("open-plan").appendPath(uid).build()).putExtra("openPlan",true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent action=PendingIntent.getActivity(c,0,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder n=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,CHANNEL):new Notification.Builder(c);
        n.setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle("Пора готовить").setContentText(p.getString("plan:label:"+uid,"Запланированное блюдо")).setContentIntent(action).setAutoCancel(true);
        manager.notify("plan:"+uid,1,n.build());
    }
}
