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
    private static final java.util.concurrent.atomic.AtomicLong personalGeneration=new java.util.concurrent.atomic.AtomicLong();
    static boolean available(Context c){
        try{return !FirebaseApp.getApps(c).isEmpty()||FirebaseApp.initializeApp(c)!=null;}catch(Exception e){return false;}
    }
    static void configure(Context c){
        Context app=c.getApplicationContext();
        if(!available(app))return;
        FamilyCloud cloud=new FamilyCloud(app,app.getSharedPreferences("chef",MODE_PRIVATE));
        if(cloud.hasSession())try{
            String owner=cloud.account();long epoch=cloud.sessionEpoch(),generation=personalGeneration.incrementAndGet();
            FirebaseMessaging.getInstance().getToken().addOnSuccessListener(token->new Thread(()->{
                try{cloud.scoped(owner,epoch,()->{if(generation==personalGeneration.get())cloud.device(token);return null;});}catch(Exception ignored){}
            },"chef-device").start());
        }catch(Exception ignored){}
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
        if("chef_inbox".equals(message.getData().get("type"))){
            receiveDelivery(message.getData().get("delivery"));return;
        }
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
            nm.notify("chef_recipe",id,builder.setSmallIcon(R.drawable.ic_chef).setContentTitle("Новый рецепт · Кулинарная книга Гнома").setContentText(title).setStyle(new Notification.BigTextStyle().bigText(title)).setContentIntent(tap).setAutoCancel(true).build());
            prefs.edit().putBoolean(key,true).apply();
        }
    }

    static void reconcile(Context context,String active){
        NotificationManager nm=context.getSystemService(NotificationManager.class);
        for(android.service.notification.StatusBarNotification n:nm.getActiveNotifications()){
            String tag=n.getTag();
            if(tag!=null&&tag.startsWith("family:")&&!tag.equals("family:"+active))nm.cancel(tag,n.getId());
        }
    }
    private void receiveDelivery(String raw){
        try{
            String id=java.util.UUID.fromString(raw).toString();
            SharedPreferences p=getSharedPreferences("chef",MODE_PRIVATE);
            FamilyCloud cloud=new FamilyCloud(this,p);
            if(!cloud.hasSession())return;
            String owner=cloud.account();long epoch=cloud.sessionEpoch();
            cloud.scoped(owner,epoch,()->{
            if(!cloud.hasConfirmedDevice())return null;
            org.json.JSONObject item=cloud.incoming(null);
            if(item==null||!id.equals(item.optString("delivery")))return null;
            sendBroadcast(new Intent("home.gnome.chef.INBOX").setPackage(getPackageName()));
            NotificationManager nm=getSystemService(NotificationManager.class);
            if(!nm.areNotificationsEnabled()||!cloud.hasSession())return null;
            String channel="chef_family_inbox";
            if(Build.VERSION.SDK_INT>=26)nm.createNotificationChannel(new NotificationChannel(channel,"Семейная книга",NotificationManager.IMPORTANCE_DEFAULT));
            String nonce=java.util.UUID.randomUUID().toString();
            p.edit().putString("chef:tap",nonce).apply();
            Intent open=new Intent(this,MainActivity.class).setAction("family:"+id)
                .putExtra("delivery",id).putExtra("chef:tap",nonce)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent tap=PendingIntent.getActivity(this,0,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,channel):new Notification.Builder(this);
            nm.notify("family:"+id,1,b.setSmallIcon(R.drawable.ic_chef).setOnlyAlertOnce(true)
                .setContentTitle("Кулинарная книга Гнома").setContentText("Вам отправили рецепт или записку")
                 .setVisibility(Notification.VISIBILITY_SECRET).setContentIntent(tap).build());
            return null;
            });
        }catch(Exception ignored){ /* onResume independently checks the server */ }
    }
}
