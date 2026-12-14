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
    private volatile long sessionEpoch;
    long sessionEpoch(){return sessionEpoch;}
    String account(){return prefs.getString("cloud:owner","");}
    interface ScopedWork {Object run()throws Exception;}
    Object scoped(String owner,long epoch,ScopedWork work)throws Exception{synchronized(LOCK){if(!hasSession()||!account().equals(owner)||sessionEpoch!=epoch)throw new FamilyFailure(FamilyFailure.Kind.AUTH);return work.run();}}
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
        storeSession(session,id);sessionEpoch++;confirmed=new JSONArray();confirmedAccount="";lastV2=false;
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
            if("chef_workshop_personal_submit".equals(name)){JSONObject body=object(args);if("family".equals(body.getJSONObject("p_data").optString("visibility"))){families();if(lastV2)throw new FamilyFailure(FamilyFailure.Kind.UPDATE);}}
            return rpc(name,object(args));
        }
    }
    JSONObject incoming(String id)throws Exception{
        String raw; synchronized(LOCK){JSONArray all=families();raw=call(v2(all)?"chef_inbox_v2":"chef_inbox","p_delivery",id==null?JSONObject.NULL:id);}
        return raw.isEmpty()||raw.equals("null")?null:new JSONObject(raw);
    }
    JSONObject people()throws Exception{
        synchronized(LOCK){JSONArray all=families();JSONObject chosen=selected(all);if(chosen==null)throw new FamilyFailure(all.length()==0?FamilyFailure.Kind.MEMBERSHIP:FamilyFailure.Kind.CHOOSE);return people(chosen.getString("id"));}
    }
    JSONObject people(String family)throws Exception{synchronized(LOCK){
        JSONArray all=families();require(all,family);
        String raw=v2(all)?rpc("chef_people_v2",object("p_family",family)):rpc("chef_people",new JSONObject());
        if(raw.isEmpty()||raw.equals("null"))throw new FamilyFailure(FamilyFailure.Kind.MEMBERSHIP);
        JSONObject data=new JSONObject(raw);if(!family.equals(data.optString("family")))throw new FamilyFailure(FamilyFailure.Kind.MEMBERSHIP);return data;
    }}
    JSONArray book(String family)throws Exception{
        JSONArray items=new JSONArray(call("chef_book","p_family",family));
        if(items.length()==0&&!family.equals(people(family).optString("family")))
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
        synchronized(LOCK){try{device(null);}catch(Exception ignored){}try{if(hasSession())req("POST","/auth/v1/logout?scope=local",access(),null,null);}finally{file.delete();sessionEpoch++;confirmed=new JSONArray();confirmedAccount="";lastV2=false;}}
    }
    // Capability is proven on each fresh authenticated list. Only exact missing-function codes allow legacy.
    private volatile boolean lastV2=false;
    private volatile JSONArray confirmed=new JSONArray();private volatile String confirmedAccount="";
    String familyName(String id,boolean common){if(!hasSession()||!account().equals(confirmedAccount))return "";JSONArray a=confirmed;for(int i=0;i<a.length();i++){JSONObject f=a.optJSONObject(i);if(f!=null&&id.equals(f.optString("id")))return common?f.optString("name"):label(f);}return "";}
    boolean multiple(){return hasSession()&&account().equals(confirmedAccount)&&confirmed.length()>1;}
    boolean supportsV2(){return lastV2;}
    JSONArray families()throws Exception{synchronized(LOCK){
        JSONArray rows;
        try{rows=new JSONArray(rpc("chef_my_families_v2",new JSONObject()));lastV2=true;}
        catch(FamilyFailure e){if(!FamilySelection.mayFallback(e))throw e;lastV2=false;
            rows=new JSONArray(req("GET","/rest/v1/chef_families?select=id,name,owner_id",access(),null,null));
            if(rows.length()>1)throw new FamilyFailure(FamilyFailure.Kind.UPDATE);
            for(int i=0;i<rows.length();i++){JSONObject f=rows.getJSONObject(i);f.put("role",account().equals(f.getString("owner_id"))?"owner":"member");}
        }
        java.util.HashSet<String> ids=new java.util.HashSet<>();int owners=0;
        for(int i=0;i<rows.length();i++){JSONObject f=rows.getJSONObject(i);String id=f.getString("id");java.util.UUID.fromString(id);f.getString("name");String role=f.getString("role");
            if(!ids.add(id)||(!role.equals("owner")&&!role.equals("member"))||role.equals("owner")!=account().equals(f.getString("owner_id")))throw new FamilyFailure(FamilyFailure.Kind.ACCESS);
            if(role.equals("owner")&&++owners>1)throw new FamilyFailure(FamilyFailure.Kind.ACCESS);
        }
        selected(rows);confirmed=rows;confirmedAccount=account();return rows;
    }}
    private boolean v2(JSONArray rows){return lastV2;}
    JSONObject selected(JSONArray rows)throws JSONException{
        java.util.ArrayList<String> ids=new java.util.ArrayList<>();for(int i=0;i<rows.length();i++)ids.add(rows.getJSONObject(i).getString("id"));
        String key=FamilySelection.key(account()),old=prefs.getString(key,""),id=FamilySelection.selected(ids,old);
        if(!id.equals(old))prefs.edit().putString(key,id).apply();
        for(int i=0;i<rows.length();i++)if(id.equals(rows.getJSONObject(i).getString("id")))return rows.getJSONObject(i);return null;
    }
    JSONObject require(JSONArray rows,String id)throws Exception{
        for(int i=0;i<rows.length();i++){JSONObject f=rows.getJSONObject(i);if(id.equals(f.getString("id")))return f;}throw new FamilyFailure(FamilyFailure.Kind.MEMBERSHIP);
    }
    JSONObject select(String id)throws Exception{synchronized(LOCK){JSONObject f=require(families(),id);prefs.edit().putString(FamilySelection.key(account()),id).commit();return f;}}
    JSONObject current()throws Exception{synchronized(LOCK){return selected(families());}}
    String selectedId(){return prefs.getString(FamilySelection.key(account()),"");}
    static String label(JSONObject f){if(f==null)return "";String a=f.isNull("alias")?"":f.optString("alias");return a.isEmpty()?f.optString("name"):a;}
    String create(String name,String request)throws Exception{synchronized(LOCK){
        name=FamilySelection.name(name);JSONArray all=families();String id;
        if(v2(all))id=rpc("chef_create_family_v2",object("p_name",name,"p_request",request));
        else {if(all.length()!=0)throw new FamilyFailure(FamilyFailure.Kind.UPDATE);id=rpc("chef_create_family",object("p_name",name));}
        select(id);return id;
    }}
    JSONArray pendingInvites()throws Exception{synchronized(LOCK){JSONArray all=families();return v2(all)?new JSONArray(rpc("chef_pending_invites_v2",new JSONObject())):new JSONArray();}}
    JSONObject preview(String token)throws Exception{synchronized(LOCK){java.util.UUID.fromString(token);JSONArray all=families();if(!v2(all))return null;
        String raw=rpc("chef_preview_invite_v2",object("p_token",token));return "null".equals(raw)?null:new JSONObject(raw);
    }}
    JSONObject rename(String family,String value,Object version,boolean common,boolean reset)throws Exception{synchronized(LOCK){
        JSONArray all=families();JSONObject f=require(all,family);if(!v2(all))throw new FamilyFailure(FamilyFailure.Kind.FUNCTION);
        if(common&&!"owner".equals(f.getString("role")))throw new FamilyFailure(FamilyFailure.Kind.ACCESS);
        String rpcName=common?"chef_rename_family_v2":reset?"chef_reset_family_alias_v2":"chef_set_family_alias_v2";
        JSONObject args=object("p_family",family,"p_version",version==null?JSONObject.NULL:version);
        if(!reset)args.put(common?"p_name":"p_alias",FamilySelection.name(value));
        return new JSONObject(rpc(rpcName,args));
    }}
    String workshop(String family,String request,JSONObject data)throws Exception{synchronized(LOCK){
        JSONArray all=families();boolean priv="family".equals(data.optString("visibility"));if(priv)require(all,family);
        if(v2(all))return rpc("chef_workshop_submit_v2",object("p_family",priv?family:JSONObject.NULL,"p_request",request,"p_data",data));
        if(priv&&(all.length()!=1||!family.equals(all.getJSONObject(0).getString("id"))))throw new FamilyFailure(FamilyFailure.Kind.MEMBERSHIP);
        return rpc("chef_workshop_submit",object("p_request",request,"p_data",data));
    }}
    String personalSubmit(String owner,String family,Object... args)throws Exception{synchronized(LOCK){
        if(!account().equals(owner)||!hasSession())throw new FamilyFailure(FamilyFailure.Kind.AUTH);
        JSONObject body=object(args),data=body.getJSONObject("p_data");boolean priv="family".equals(data.optString("visibility"));
        JSONArray all=families();if(priv)require(all,family);
        if(v2(all)){body.put("p_family",priv?family:JSONObject.NULL);return rpc("chef_workshop_personal_submit_v2",body);}
        if(priv&&(all.length()!=1||!family.equals(all.getJSONObject(0).getString("id"))))throw new FamilyFailure(FamilyFailure.Kind.MEMBERSHIP);
        return rpc("chef_workshop_personal_submit",body);
    }}
    String invite(String family,String email)throws Exception{synchronized(LOCK){return rpc("chef_invite",object("p_family",family,"p_email",email));}}
    String join(String token)throws Exception{synchronized(LOCK){
        java.util.UUID.fromString(token);JSONArray all=families();if(!v2(all)&&all.length()!=0)throw new FamilyFailure(FamilyFailure.Kind.UPDATE);
        String id=rpc(v2(all)?"chef_join_v2":"chef_join",object("p_token",token));select(id);return id;
    }}
    void leave(String family)throws Exception{synchronized(LOCK){
        JSONArray all=families();JSONObject f=require(all,family);if("owner".equals(f.getString("role")))throw new FamilyFailure(FamilyFailure.Kind.ACCESS);
        if(v2(all))rpc("chef_leave_family_v2",object("p_family",family));
        else {if(all.length()!=1)throw new FamilyFailure(FamilyFailure.Kind.UPDATE);rpc("chef_leave_family",new JSONObject());}
        if(family.equals(selectedId()))prefs.edit().remove(FamilySelection.key(account())).apply();families();
    }}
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
