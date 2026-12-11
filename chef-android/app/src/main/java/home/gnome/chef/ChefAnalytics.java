package home.gnome.chef;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import org.json.JSONObject;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

/** Opt-in installation statistics. No account, hardware ID or personal data. */
final class ChefAnalytics {
    private static final String BASE="https://xekbzeeiohkuboxveezn.supabase.co";
    private static final String KEY="sb_publishable_35ANz4qnpr5UTEhANCrF8A_gy8_hOTs";
    private static final String ENABLED="analytics:enabled", ID="analytics:id", PENDING="analytics:forget";
    private static final ExecutorService IO=Executors.newSingleThreadExecutor();
    private static final long INTERVAL=60*60*1000L;
    private static String lastVersion="";
    private static long lastSent=0;
    private ChefAnalytics(){}
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("chef",Context.MODE_PRIVATE);}
    static boolean enabled(Context c){return prefs(c).getBoolean(ENABLED,false);}
    static void setEnabled(Context c,boolean value){
        Context app=c.getApplicationContext();
        SharedPreferences p=prefs(app);
        synchronized(ChefAnalytics.class){
            if(value){
                if(!p.contains(ID))p.edit().putString(ID,UUID.randomUUID().toString()).apply();
                p.edit().putBoolean(ENABLED,true).apply();
            }else{
                String id=p.getString(ID,"");
                SharedPreferences.Editor e=p.edit().putBoolean(ENABLED,false);
                if(!id.isEmpty())e.putString(PENDING,id);
                e.remove(ID).apply();
            }
            lastSent=0;
        }
        refresh(app);
    }
    static void refresh(Context c){
        Context app=c.getApplicationContext();
        IO.execute(()->{
            SharedPreferences p=prefs(app);
            try{
                String pending=p.getString(PENDING,"");
                if(!pending.isEmpty()){
                    rpc("chef_installation_forget",new JSONObject().put("p_installation",pending));
                    synchronized(ChefAnalytics.class){
                        if(pending.equals(p.getString(PENDING,"")))p.edit().remove(PENDING).apply();
                    }
                }
                String id;
                synchronized(ChefAnalytics.class){
                    if(!p.getBoolean(ENABLED,false))return;
                    id=p.getString(ID,"");
                    if(id.isEmpty()){id=UUID.randomUUID().toString();p.edit().putString(ID,id).apply();}
                }
                PackageInfo info=app.getPackageManager().getPackageInfo(app.getPackageName(),0);
                String version=info.versionName.replaceFirst("-review$","");
                if(!version.matches("[0-9]{1,5}\\.[0-9]{1,5}\\.[0-9]{1,5}"))return;
                synchronized(ChefAnalytics.class){
                    if(!p.getBoolean(ENABLED,false)||!id.equals(p.getString(ID,"")))return;
                    if(version.equals(lastVersion)&&System.currentTimeMillis()-lastSent<INTERVAL)return;
                }
                rpc("chef_installation_ping",new JSONObject().put("p_installation",id).put("p_platform","android").put("p_version",version));
                synchronized(ChefAnalytics.class){lastVersion=version;lastSent=System.currentTimeMillis();}
            }catch(Exception ignored){/* offline: retry on next foreground launch */}
        });
    }
    private static void rpc(String name,JSONObject payload)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL(BASE+"/rest/v1/rpc/"+name).openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(10000);
        c.setRequestMethod("POST");c.setRequestProperty("apikey",KEY);c.setRequestProperty("Content-Type","application/json");c.setDoOutput(true);
        byte[] bytes=payload.toString().getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(bytes.length);
        try{try(OutputStream out=c.getOutputStream()){out.write(bytes);}int status=c.getResponseCode();if(status<200||status>=300)throw new java.io.IOException("Analytics request failed");}finally{c.disconnect();}
    }
}
