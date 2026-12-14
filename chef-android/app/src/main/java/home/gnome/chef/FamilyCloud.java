package home.gnome.chef;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import org.json.*;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

/** Single-person device binding. No administrator key, no plaintext session on disk. */
final class FamilyCloud {
    private static final String BASE="https://xekbzeeiohkuboxveezn.supabase.co";
    private static final String KEY="sb_publishable_35ANz4qnpr5UTEhANCrF8A_gy8_hOTs";
    private static final String ALIAS="gnome-chef-session-v1";
    private static final Object LOCK=new Object();
    private final AtomicFile file;
    private final SharedPreferences prefs;
    FamilyCloud(Context c,SharedPreferences p){file=new AtomicFile(new File(c.getNoBackupFilesDir(),"chef-session.bin"));prefs=p;}
    boolean hasSession(){return file.getBaseFile().exists();}
    static JSONObject object(Object... args)throws JSONException{
        JSONObject o=new JSONObject();for(int i=0;i<args.length;i+=2)o.put((String)args[i],args[i+1]);return o;
    }
    private static String req(String method,String path,String token,JSONObject data,String prefer)throws Exception{
        URL url=new URL(BASE+path);
        javax.net.ssl.HttpsURLConnection c=(javax.net.ssl.HttpsURLConnection)url.openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(12000);c.setReadTimeout(18000);
        c.setRequestMethod(method);c.setRequestProperty("apikey",KEY);c.setRequestProperty("Accept","application/json");
        if(token!=null)c.setRequestProperty("Authorization","Bearer "+token);
        if(prefer!=null)c.setRequestProperty("Prefer",prefer);
        try{
            if(data!=null){c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");byte[] b=data.toString().getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(b.length);try(OutputStream out=c.getOutputStream()){out.write(b);}}
            int code=c.getResponseCode();
            if(code<200||code>=300){
                String reason="",detail="";
                try(InputStream stream=c.getErrorStream()){
                    if(stream!=null){
                        byte[] bytes=new byte[4096];int used=0,n;
                        while(used<bytes.length&&(n=stream.read(bytes,used,bytes.length-used))>0)used+=n;
                        JSONObject error=new JSONObject(new String(bytes,0,used,StandardCharsets.UTF_8));
                        reason=error.optString("error_code",error.optString("code",""));
                        detail=error.optString("message","");
                    }
                }catch(Exception ignored){ /* status is still available */ }
                throw FamilyFailure.http(code,path,reason,detail);
            }
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){if(out.size()+n>8*1024*1024)throw new FamilyFailure(FamilyFailure.Kind.TOO_LARGE);out.write(b,0,n);}return new String(out.toByteArray(),StandardCharsets.UTF_8);
            }
        }catch(FamilyFailure known){throw known;}
        catch(IOException offline){throw new FamilyFailure(FamilyFailure.Kind.NETWORK);}
        finally{c.disconnect();}
    }
    private javax.crypto.SecretKey key()throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        java.security.Key k=ks.getKey(ALIAS,null);
        if(k!=null)return (javax.crypto.SecretKey)k;
        KeyGenerator kg=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return kg.generateKey();
    }
    private void save(JSONObject o)throws Exception{
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());
        byte[] iv=cipher.getIV(),bytes=cipher.doFinal(o.toString().getBytes(StandardCharsets.UTF_8));
        FileOutputStream out=file.startWrite();
        try{out.write(iv.length);out.write(iv);out.write(bytes);file.finishWrite(out);}catch(Exception e){file.failWrite(out);throw e;}
    }
    private JSONObject read()throws Exception{
        byte[] all=file.readFully();int n=all[0]&255;if(n!=12||all.length<=n+17)throw new IOException("Сессия повреждена. Войдите снова.");
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,all,1,n));
        return new JSONObject(new String(c.doFinal(all,n+1,all.length-n-1),StandardCharsets.UTF_8));
    }
    void signup(String email,String password,String name)throws Exception{
        req("POST","/auth/v1/signup",null,object("email",email,"password",password,"data",object("display_name",name)),null);
    }
    void recover(String email)throws Exception{req("POST","/auth/v1/recover",null,object("email",email),null);}
    void resend(String email)throws Exception{req("POST","/auth/v1/resend",null,object("email",email,"type","signup"),null);}
    private JSONObject verify(String email,String code,String type)throws Exception{
        return new JSONObject(req("POST","/auth/v1/verify",null,object("email",email,"token",code,"type",type),null));
    }
    void confirm(String email,String code)throws Exception{synchronized(LOCK){bind(verify(email,code,"email"));}}
    void reset(String email,String code,String password)throws Exception{
        synchronized(LOCK){JSONObject session=verify(email,code,"recovery");String token=session.getString("access_token");
            try{req("PUT","/auth/v1/user",token,object("password",password),null);}
            finally{try{req("POST","/auth/v1/logout?scope=local",token,null,null);}catch(Exception ignored){}}
        }
    }
    void login(String email,String password)throws Exception{
        synchronized(LOCK){bind(new JSONObject(req("POST","/auth/v1/token?grant_type=password",null,object("email",email,"password",password),null)));}
    }
    private void bind(JSONObject session)throws Exception{
        String token=session.getString("access_token");
        JSONObject user=new JSONObject(req("GET","/auth/v1/user",token,null,null));
        String id=user.getString("id");java.util.UUID.fromString(id);
        if(user.isNull("email_confirmed_at")||user.optString("email_confirmed_at").isEmpty())throw new FamilyFailure(FamilyFailure.Kind.VERIFY_EMAIL);
        String bound=prefs.getString("cloud:owner","");
        if(!bound.isEmpty()&&!bound.equals(id)){
            try{req("POST","/auth/v1/logout?scope=local",token,null,null);}catch(Exception ignored){}
            throw new FamilyFailure(FamilyFailure.Kind.BOUND);
        }
        if(!prefs.edit().putString("cloud:owner",id).putString("cloud:email",user.getString("email")).commit())throw new IOException("Не удалось сохранить привязку");
        storeSession(session,id);
    }
    private void storeSession(JSONObject session,String id)throws Exception{
        long expires=session.optLong("expires_at",System.currentTimeMillis()/1000+session.optLong("expires_in",3600));
        save(object("access",session.getString("access_token"),"refresh",session.getString("refresh_token"),"expires",expires,"uid",id));
    }
    private String access()throws Exception{
        JSONObject stored=read();String id=stored.getString("uid");
        if(!id.equals(prefs.getString("cloud:owner","")))throw new FamilyFailure(FamilyFailure.Kind.AUTH);
        if(stored.getLong("expires")>System.currentTimeMillis()/1000+90)return stored.getString("access");
        JSONObject next=new JSONObject(req("POST","/auth/v1/token?grant_type=refresh_token",null,object("refresh_token",stored.getString("refresh")),null));
        if(!id.equals(next.getJSONObject("user").getString("id")))throw new FamilyFailure(FamilyFailure.Kind.AUTH);
        storeSession(next,id);return next.getString("access_token");
    }
    void syncDisplayName(String name)throws Exception{synchronized(LOCK){if(name.isEmpty()||!hasSession())return;String token=access();JSONObject user=new JSONObject(req("GET","/auth/v1/user",token,null,null));JSONObject meta=user.optJSONObject("user_metadata");if(meta==null||!name.equals(meta.optString("display_name")))req("PUT","/auth/v1/user",token,object("data",object("display_name",name)),null);}}
    String call(String name,Object... args)throws Exception{
        synchronized(LOCK){return rpc(name,object(args));}
    }
    String callAs(String owner,String name,Object... args)throws Exception{
        synchronized(LOCK){
            if(owner.isEmpty()||!owner.equals(prefs.getString("cloud:owner",""))||!hasSession())throw new FamilyFailure(FamilyFailure.Kind.AUTH);
            return rpc(name,object(args));
        }
    }
    JSONObject incoming(String id)throws Exception{
        String raw=call("chef_inbox","p_delivery",id==null?JSONObject.NULL:id);
        return raw.isEmpty()||raw.equals("null")?null:new JSONObject(raw);
    }
    JSONObject people()throws Exception{
        String raw=call("chef_people");
        if(raw.isEmpty()||raw.equals("null"))throw new FamilyFailure(FamilyFailure.Kind.MEMBERSHIP);
        return new JSONObject(raw);
    }
    JSONArray book(String family)throws Exception{
        JSONArray items=new JSONArray(call("chef_book","p_family",family));
        if(items.length()==0&&!family.equals(people().optString("family")))
            throw new FamilyFailure(FamilyFailure.Kind.MEMBERSHIP);
        return items;
    }
    void device(String token)throws Exception{
        synchronized(LOCK){
            if(!hasSession())return;
            String id=prefs.getString("chef:device","");
            if(id.isEmpty()){
                if(token==null)return;
                id=java.util.UUID.randomUUID().toString();
                if(!prefs.edit().putString("chef:device",id).commit())return;
            }
            call("chef_device","p_device",id,"p_token",token==null?JSONObject.NULL:token);
        }
    }
    void logout()throws Exception{
        synchronized(LOCK){try{device(null);}catch(Exception ignored){}try{if(hasSession())req("POST","/auth/v1/logout?scope=local",access(),null,null);}finally{file.delete();}}
    }
    JSONArray families()throws Exception{synchronized(LOCK){return new JSONArray(req("GET","/rest/v1/chef_families?select=id,name,owner_id",access(),null,null));}}
    String create(String name)throws Exception{synchronized(LOCK){return rpc("chef_create_family",object("p_name",name));}}
    String invite(String family,String email)throws Exception{synchronized(LOCK){return rpc("chef_invite",object("p_family",family,"p_email",email));}}
    void join(String token)throws Exception{synchronized(LOCK){java.util.UUID.fromString(token);rpc("chef_join",object("p_token",token));}}
    void leave()throws Exception{synchronized(LOCK){rpc("chef_leave_family",new JSONObject());}}
    JSONArray members(String family)throws Exception{synchronized(LOCK){return new JSONArray(req("GET","/rest/v1/chef_members?select=user_id,role&family_id=eq."+java.util.UUID.fromString(family),access(),null,null));}}
    JSONObject adminRoster(String family)throws Exception{
        synchronized(LOCK){return new JSONObject(rpc("chef_admin_roster",object("p_family",family)));}
    }
    boolean revokeInvite(String family,String email,String expires)throws Exception{synchronized(LOCK){return "true".equals(rpc("chef_revoke_invite",object("p_family",family,"p_email",email,"p_expires_at",expires)).trim());}}
    void remove(String family,String member)throws Exception{synchronized(LOCK){rpc("chef_remove_member",object("p_family",family,"p_user",member));}}
    private String rpc(String name,JSONObject body)throws Exception{
        String value=req("POST","/rest/v1/rpc/"+name,access(),body,null);
        if(value.startsWith("\""))return (String)new JSONTokener(value).nextValue();return value;
    }
    void share(String family,JSONObject recipe)throws Exception{
        synchronized(LOCK){req("POST","/rest/v1/chef_shared_recipes",access(),object("family_id",family,"title",recipe.getString("title"),"recipe",recipe),"return=minimal");}
    }
    JSONArray shared(String family)throws Exception{
        synchronized(LOCK){return new JSONArray(req("GET","/rest/v1/chef_shared_recipes?select=id,title,recipe&order=created_at.desc&limit=100&family_id=eq."+java.util.UUID.fromString(family),access(),null,null));}
    }
    void backup(JSONObject payload)throws Exception{
        synchronized(LOCK){req("POST","/rest/v1/chef_backups",access(),object("schema_version",1,"payload",payload),"return=minimal");}
    }
}
