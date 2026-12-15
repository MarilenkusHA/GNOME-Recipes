package home.gnome.chef;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.content.pm.*;
import android.os.Build;
import android.provider.Settings;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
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
            int best=0; String tag="", title="", digest="", notes="", currentVersion="", error=null; long size=0;
            HttpURLConnection c=null;
            try {
                PackageInfo installedInfo=a.getPackageManager().getPackageInfo(a.getPackageName(),0);
                int installed=installedInfo.versionCode;currentVersion=installedInfo.versionName;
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
                            if(!"uploaded".equals(asset.optString("state")))continue;
                            best=code;tag=t;title=r.optString("name","Кулинарная книга Гнома").replace("GNOME CHEF","Кулинарная книга Гнома");notes=r.optString("body","");digest=asset.optString("digest","");size=asset.optLong("size",0);break;
                        }
                    }
                }
            }catch(Exception e){error="Не удалось проверить обновления. Попробуйте позже.";}
            finally{if(c!=null)c.disconnect();}
            final String resultTag=tag, resultTitle=title, resultError=error, resultDigest=digest, resultNotes=notes, installedVersion=currentVersion; final long resultSize=size; final int resultCode=best;
            a.runOnUiThread(()->{
                busy=false;if(a.isFinishing()||a.isDestroyed())return;
                if(resultError!=null){if(manual)new AlertDialog.Builder(a).setMessage(resultError).setPositiveButton("OK",null).show();return;}
                if(resultTag.isEmpty()){if(manual)new AlertDialog.Builder(a).setTitle("Обновления").setMessage("Новых версий нет.").setPositiveButton("OK",null).show();return;}
                new AlertDialog.Builder(a).setTitle("Доступно обновление")
                    .setMessage(resultTitle+"\nУстановленная версия: "+installedVersion+"\n\nЧто нового\n"+formatNotes(resultNotes)+"\n\nОбновление будет скачано в приложении. Android попросит подтвердить установку.")
                    .setNegativeButton("Позже",null)
                    .setPositiveButton("Скачать и установить",(d,w)->download(a,resultTag,resultCode,resultSize,resultDigest)).show();
            });
        },"chef-update-check").start();
    }

    private static String formatNotes(String raw){
        if(raw==null||raw.trim().isEmpty()||"null".equals(raw.trim()))return "Описание изменений не опубликовано.";
        StringBuilder out=new StringBuilder();
        for(String line:raw.replace("\r\n","\n").replace('\r','\n').split("\n",-1)){
            String clean=line.replaceFirst("^\\s*#{1,6}\\s+","").replaceFirst("^\\s*[-*+]\\s+","• ").replace("**","").replace("__","");
            if(out.length()>0)out.append('\n');
            out.append(clean);
        }
        return out.toString().trim();
    }
    private static void notice(Activity a,String message){
        if(!a.isFinishing()&&!a.isDestroyed())new AlertDialog.Builder(a).setTitle("Кулинарная книга Гнома").setMessage(message).setPositiveButton("Хорошо",null).show();
    }
    private static void download(Activity a,String tag,int code,long size,String digest){
        if(busy||a.isFinishing()||a.isDestroyed())return;
        if(Build.VERSION.SDK_INT>=26&&!a.getPackageManager().canRequestPackageInstalls()){
            new AlertDialog.Builder(a).setTitle("Разрешение на обновление")
                .setMessage("Разрешите установку приложений из приложения «Кулинарная книга Гнома». Затем вернитесь в книгу и снова нажмите «Скачать и установить».")
                .setNegativeButton("Отмена",null).setPositiveButton("Разрешить",(d,w)->{
                    try{a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+a.getPackageName())));}
                    catch(Exception e){notice(a,"Не удалось открыть настройки установки.");}
                }).show();return;
        }
        busy=true;
        ProgressDialog progress=new ProgressDialog(a);
        progress.setTitle("Обновление «Кулинарная книга Гнома»");progress.setMessage("Скачиваем новую версию…");
        progress.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);progress.setMax(100);
        progress.setIndeterminate(size<=0);progress.setCancelable(false);
        java.util.concurrent.atomic.AtomicBoolean cancelled=new java.util.concurrent.atomic.AtomicBoolean(false);
        progress.setButton(DialogInterface.BUTTON_NEGATIVE,"Отменить",(d,w)->cancelled.set(true));progress.show();
        new Thread(()->{
            File apk=new File(a.getCacheDir(),"chef-update-"+code+".apk");
            HttpURLConnection connection=null;String failure=null;
            try{
                if(size<=0||size>536870912L)throw new IOException("Недопустимый размер обновления.");
                connection=(HttpURLConnection)new URL(BASE+tag+"/GNOME-CHEF.apk").openConnection();
                connection.setConnectTimeout(15000);connection.setReadTimeout(30000);
                connection.setRequestProperty("User-Agent","GNOME-CHEF");
                if(connection.getResponseCode()!=200||!"https".equals(connection.getURL().getProtocol()))throw new IOException("Не удалось скачать обновление.");
                MessageDigest hash=MessageDigest.getInstance("SHA-256");long count=0;int last=-1;
                try(InputStream in=connection.getInputStream();FileOutputStream out=new FileOutputStream(apk)){
                    byte[] buf=new byte[65536];int n;
                    while((n=in.read(buf))!=-1){
                        if(cancelled.get())throw new InterruptedIOException();
                        count+=n;if(count>size)throw new IOException("Размер обновления не совпадает.");
                        out.write(buf,0,n);hash.update(buf,0,n);
                        int percent=(int)(count*100/size);
                        if(percent!=last){last=percent;final int p=percent;a.runOnUiThread(()->{if(!a.isDestroyed())progress.setProgress(p);});}
                    }
                    out.getFD().sync();
                }
                if(count!=size)throw new IOException("Загрузка не завершена.");
                if(digest!=null&&!digest.isEmpty()&&!"null".equals(digest)){
                    StringBuilder hex=new StringBuilder("sha256:");
                    for(byte x:hash.digest())hex.append(String.format(Locale.ROOT,"%02x",x&255));
                    if(!hex.toString().equalsIgnoreCase(digest))throw new IOException("Контрольная сумма обновления не совпадает.");
                }
                verify(a,apk,code);
                if(cancelled.get())throw new InterruptedIOException();
            }catch(Exception e){failure=cancelled.get()?"":e instanceof IOException&&e.getMessage()!=null?e.getMessage():"Не удалось проверить обновление.";}
            finally{if(connection!=null)connection.disconnect();}
            final String error=failure;
            a.runOnUiThread(()->{
                busy=false;if(!a.isDestroyed())progress.dismiss();
                if(error!=null||cancelled.get()||a.isFinishing()||a.isDestroyed()){apk.delete();if(error!=null&&!error.isEmpty())notice(a,error);return;}
                try{
                    Uri uri=Uri.parse("content://"+a.getPackageName()+".updates/"+apk.getName());
                    Intent install=new Intent(Intent.ACTION_VIEW);
                    install.setDataAndType(uri,"application/vnd.android.package-archive");
                    install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    install.setClipData(ClipData.newRawUri("GNOME CHEF update",uri));
                    a.startActivity(install);
                }catch(Exception e){apk.delete();notice(a,"Не удалось открыть системный установщик Android.");}
            });
        },"chef-update-download").start();
    }
    @SuppressWarnings("deprecation")
    private static void verify(Activity a,File apk,int code)throws Exception{
        PackageManager pm=a.getPackageManager();
        PackageInfo installed=pm.getPackageInfo(a.getPackageName(),PackageManager.GET_SIGNATURES);
        PackageInfo candidate=pm.getPackageArchiveInfo(apk.getAbsolutePath(),PackageManager.GET_SIGNATURES);
        if(candidate==null||!a.getPackageName().equals(candidate.packageName)||candidate.versionCode!=code||candidate.versionCode<=installed.versionCode)
            throw new IOException("Обновление не соответствует установленному приложению.");
        if(installed.signatures==null||candidate.signatures==null||installed.signatures.length==0||
            !new java.util.HashSet<Signature>(Arrays.asList(installed.signatures)).equals(new java.util.HashSet<Signature>(Arrays.asList(candidate.signatures))))
            throw new IOException("Цифровая подпись обновления не совпадает. Установка отменена.");
    }
}
