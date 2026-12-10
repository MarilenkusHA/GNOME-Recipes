package home.gnome.chef;
import android.app.*;
import android.content.*;
import android.net.Uri;
import org.json.*;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

final class ChefUpdates {
    private static boolean autoChecked, busy;
    private static final String API="https://api.github.com/repos/MarilenkusHA/GNOME-Recipes/releases?per_page=30";
    private static final String BASE="https://github.com/MarilenkusHA/GNOME-Recipes/releases/download/";
    static void check(Activity a, boolean manual) {
        if(a.isFinishing()||a.isDestroyed()||busy||(!manual&&autoChecked))return;
        if(!manual)autoChecked=true;
        busy=true;
        new Thread(()->{
            int best=0; String tag="", title="", error=null;
            HttpURLConnection c=null;
            try {
                int installed=a.getPackageManager().getPackageInfo(a.getPackageName(),0).versionCode;
                c=(HttpURLConnection)new URL(API).openConnection();
                c.setConnectTimeout(8000); c.setReadTimeout(10000);
                c.setRequestProperty("Accept","application/vnd.github+json");
                c.setRequestProperty("User-Agent","GNOME-CHEF");
                if(c.getResponseCode()!=200)throw new IOException("HTTP");
                ByteArrayOutputStream data=new ByteArrayOutputStream();
                try(InputStream in=c.getInputStream()){
                    byte[] buf=new byte[8192];int n;
                    while((n=in.read(buf))!=-1){if(data.size()+n>2097152)throw new IOException("size");data.write(buf,0,n);}
                }
                JSONArray releases=new JSONArray(new String(data.toByteArray(),StandardCharsets.UTF_8));
                for(int i=0;i<releases.length();i++){
                    JSONObject r=releases.getJSONObject(i);
                    String t=r.optString("tag_name");
                    if(r.optBoolean("draft")||r.optBoolean("prerelease")||!t.matches("gnome-chef-[0-9]{1,9}"))continue;
                    int code=Integer.parseInt(t.substring("gnome-chef-".length()));
                    if(code<=installed||code<=best)continue;
                    JSONArray assets=r.optJSONArray("assets");if(assets==null)continue;
                    for(int j=0;j<assets.length();j++){
                        JSONObject asset=assets.getJSONObject(j);
                        if(asset.optString("name").equals("GNOME-CHEF.apk")&&asset.optString("browser_download_url").equals(BASE+t+"/GNOME-CHEF.apk")){
                            best=code;tag=t;title=r.optString("name","GNOME CHEF");break;
                        }
                    }
                }
            }catch(Exception e){error="Не удалось проверить обновления. Попробуйте позже.";}
            finally{if(c!=null)c.disconnect();}
            final String resultTag=tag, resultTitle=title, resultError=error;
            a.runOnUiThread(()->{
                busy=false;if(a.isFinishing()||a.isDestroyed())return;
                if(resultError!=null){if(manual)new AlertDialog.Builder(a).setMessage(resultError).setPositiveButton("OK",null).show();return;}
                if(resultTag.isEmpty()){if(manual)new AlertDialog.Builder(a).setTitle("Обновления").setMessage("Новых версий нет.").setPositiveButton("OK",null).show();return;}
                new AlertDialog.Builder(a).setTitle("Доступно обновление")
                    .setMessage(resultTitle+"\nСкачайте APK и откройте его. Android попросит подтвердить обновление. Ваши данные сохранятся при совпадении подписи.")
                    .setNegativeButton("Позже",null)
                    .setPositiveButton("Скачать",(d,w)->{
                        try{a.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(BASE+resultTag+"/GNOME-CHEF.apk")));}
                        catch(ActivityNotFoundException e){new AlertDialog.Builder(a).setMessage("Откройте GitHub Releases в браузере.").setPositiveButton("OK",null).show();}
                    }).show();
            });
        },"chef-update-check").start();
    }
}
