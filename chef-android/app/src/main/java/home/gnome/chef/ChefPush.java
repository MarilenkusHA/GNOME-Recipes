package home.gnome.chef;
import android.app.*;
import android.content.*;
import android.os.Build;
import android.util.Log;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

public final class ChefPush extends FirebaseMessagingService {
    private static final String TOPIC="gnome-chef-recipes-v1";
    private static final String CHANNEL="chef_new_recipes";
    private static final String PREF="push:recipes";
    private static volatile Boolean subscribed;
    private static volatile boolean inFlight;
    static boolean available(Context c){
        try{return !FirebaseApp.getApps(c).isEmpty()||FirebaseApp.initializeApp(c)!=null;}catch(Exception e){return false;}
    }
    static void configure(Context c){
        Context app=c.getApplicationContext();
        if(!available(app))return;
        NotificationManager nm=app.getSystemService(NotificationManager.class);
        if(Build.VERSION.SDK_INT>=26)nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Новые рецепты",NotificationManager.IMPORTANCE_DEFAULT));
        boolean desired=app.getSharedPreferences("chef",MODE_PRIVATE).getBoolean(PREF,true);
        synchronized(ChefPush.class){
            if(inFlight||Boolean.valueOf(desired).equals(subscribed))return;
            inFlight=true;
        }
        try{
            (desired?FirebaseMessaging.getInstance().subscribeToTopic(TOPIC):FirebaseMessaging.getInstance().unsubscribeFromTopic(TOPIC))
                .addOnCompleteListener(task->{
                    synchronized(ChefPush.class){inFlight=false;subscribed=task.isSuccessful()?desired:null;}
                    if(task.isSuccessful()&&app.getSharedPreferences("chef",MODE_PRIVATE).getBoolean(PREF,true)!=desired)configure(app);
                });
        }catch(Exception e){synchronized(ChefPush.class){inFlight=false;subscribed=null;}Log.w("ChefPush","Subscription unavailable",e);}
    }
    @Override public void onNewToken(String token){synchronized(ChefPush.class){subscribed=null;}configure(this);}
    @Override public void onMessageReceived(RemoteMessage message){
        if(!"new_recipe".equals(message.getData().get("type")))return;
        SharedPreferences prefs=getSharedPreferences("chef",MODE_PRIVATE);
        if(!prefs.getBoolean(PREF,true))return;
        String raw=message.getData().get("recipeId"),title=message.getData().get("title");
        int id;try{id=Integer.parseInt(raw);}catch(Exception e){return;}
        if(id<1||id>=1000||title==null||title.trim().isEmpty()||title.length()>200)return;
        NotificationManager nm=getSystemService(NotificationManager.class);
        if(!nm.areNotificationsEnabled())return;
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)return;
        if(Build.VERSION.SDK_INT>=26)nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Новые рецепты",NotificationManager.IMPORTANCE_DEFAULT));
        String key="push:recipe-seen:"+id;
        synchronized(ChefPush.class){
            if(prefs.getBoolean(key,false))return;
            Intent open=new Intent(this,MainActivity.class).putExtra("pushRecipeId",id).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent tap=PendingIntent.getActivity(this,id,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder builder=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,CHANNEL):new Notification.Builder(this);
            nm.notify("chef_recipe",id,builder.setSmallIcon(R.drawable.ic_chef).setContentTitle("Новый рецепт GNOME CHEF").setContentText(title).setStyle(new Notification.BigTextStyle().bigText(title)).setContentIntent(tap).setAutoCancel(true).build());
            prefs.edit().putBoolean(key,true).apply();
        }
    }
}
