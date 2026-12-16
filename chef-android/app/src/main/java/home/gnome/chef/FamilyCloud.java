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
    private static volatile long sessionEpoch;
    private static final java.util.concurrent.ConcurrentMap<String,String> NAME_DRAFTS=new java.util.concurrent.ConcurrentHashMap<>();
    private String nameDraftKey(String family,boolean common){return sessionEpoch+":"+family+":"+common;}
    String nameDraft(String family,boolean common,String fallback){return NAME_DRAFTS.getOrDefault(nameDraftKey(family,common),fallback);}
    void rememberNameDraft(String family,boolean common,String draft){NAME_DRAFTS.put(nameDraftKey(family,common),draft);}
    private void clearNameDrafts(String family){
        for(boolean common:new boolean[]{false,true})NAME_DRAFTS.remove(nameDraftKey(family,common));
    }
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
        prefs.edit().remove("chef:familyPushConfirmed").commit();storeSession(session,id);sessionEpoch++;NAME_DRAFTS.clear();confirmed=new JSONArray();confirmedAccount="";lastV2=false;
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
            JSONObject body=object(args);FamilyProtocol.requireLegacyPersonalSubmitAllowed(name,body);
            return rpc(name,body);
        }
    }
    JSONObject incoming(String id)throws Exception{
        synchronized(LOCK){return FamilyProtocol.inbox(transport(),snapshot(),id);}
    }
    JSONObject people()throws Exception{
        synchronized(LOCK){JSONArray all=families();JSONObject chosen=selected(all);if(chosen==null)throw new FamilyFailure(all.length()==0?FamilyFailure.Kind.MEMBERSHIP:FamilyFailure.Kind.CHOOSE);return people(chosen.getString("id"));}
    }
    JSONObject people(String family)throws Exception{synchronized(LOCK){
        return FamilyProtocol.people(transport(),snapshot(),family);
    }}
    JSONArray book(String family)throws Exception{
        JSONArray items=new JSONArray(call("chef_book","p_family",family));
        if(items.length()==0&&!family.equals(people(family).optString("family")))
            throw new FamilyFailure(FamilyFailure.Kind.MEMBERSHIP);
        return items;
    }
    private String pushSession()throws Exception{
        String[] parts=read().getString("access").split("\\.",-1);
        if(parts.length!=3)return "";
        String sid=new JSONObject(new String(Base64.decode(parts[1],Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING),StandardCharsets.UTF_8)).optString("session_id");
        return sid.isEmpty()?"":java.util.UUID.fromString(sid).toString();
    }
    boolean hasConfirmedDevice(){
        synchronized(LOCK){try{
            String sid=pushSession();return !sid.isEmpty()&&sid.equals(prefs.getString("chef:familyPushConfirmed",""));
        }catch(Exception e){return false;}}
    }
    boolean device(String token)throws Exception{
        synchronized(LOCK){
            if(!prefs.edit().remove("chef:familyPushConfirmed").commit())return false;
            if(!hasSession())return false;
            String id=prefs.getString("chef:device","");
            if(id.isEmpty()){
                if(token==null)return true;
                id=java.util.UUID.randomUUID().toString();
                if(!prefs.edit().putString("chef:device",id).commit())return false;
            }
            // Never replace the device UUID to bypass a live binding after offline logout.
            boolean accepted=FamilyProtocol.device(transport(),id,token);
            if(!accepted||token==null)return accepted;
            // Keep the receipt on the exact session that authenticated the RPC, including across normal token refresh.
            String sid=pushSession();
            return !sid.isEmpty()&&prefs.edit().putString("chef:familyPushConfirmed",sid).commit();
        }
    }
    void logout()throws Exception{
        synchronized(LOCK){
            Exception registrationFailure=null;
            try{
                if(hasSession())try{if(!device(null))registrationFailure=new FamilyFailure(FamilyFailure.Kind.OTHER);}catch(Exception e){registrationFailure=e;}
                if(hasSession())req("POST","/auth/v1/logout?scope=local",access(),null,null);
            }finally{
                prefs.edit().remove("chef:familyPushConfirmed").commit();file.delete();sessionEpoch++;NAME_DRAFTS.clear();confirmed=new JSONArray();confirmedAccount="";lastV2=false;
            }
            if(registrationFailure!=null)throw registrationFailure;
        }
    }
    // Capability is proven on each fresh authenticated list. Only exact missing-function codes allow legacy.
    private volatile boolean lastV2=false;
    private volatile JSONArray confirmed=new JSONArray();private volatile String confirmedAccount="";
    String familyName(String id,boolean common){if(!hasSession()||!account().equals(confirmedAccount))return "";JSONArray a=confirmed;for(int i=0;i<a.length();i++){JSONObject f=a.optJSONObject(i);if(f!=null&&id.equals(f.optString("id")))return common?f.optString("name"):label(f);}return "";}
    boolean multiple(){return hasSession()&&account().equals(confirmedAccount)&&confirmed.length()>1;}
    String confirmedSignature(){return hasSession()&&account().equals(confirmedAccount)?confirmed.toString():"";}
    boolean supportsV2(){return lastV2;}
    boolean ownsFamily(){if(!hasSession()||!account().equals(confirmedAccount))return false;for(int i=0;i<confirmed.length();i++){JSONObject f=confirmed.optJSONObject(i);if(f!=null&&"owner".equals(f.optString("role")))return true;}return false;}
    private FamilyProtocol.Transport transport(){return new FamilyProtocol.Transport(){
        public String rpc(String name,JSONObject body)throws Exception{return FamilyCloud.this.rpc(name,body);}
        public JSONArray legacyFamilies()throws Exception{return new JSONArray(req("GET","/rest/v1/chef_families?select=id,name,owner_id",access(),null,null));}
    };}
    private FamilyProtocol.Snapshot snapshot()throws Exception{
        try{
            FamilyProtocol.Snapshot snap=FamilyProtocol.list(transport(),account());lastV2=snap.v2;
            JSONObject choice=selected(snap.rows);String key=FamilySelection.key(account()),id=choice==null?"":choice.getString("id");if(!id.equals(prefs.getString(key,"")))prefs.edit().putString(key,id).apply();
            java.util.Set<String> allowed=new java.util.HashSet<>();
            for(int i=0;i<snap.rows.length();i++){
                String family=snap.rows.getJSONObject(i).getString("id");
                allowed.add(nameDraftKey(family,false));allowed.add(nameDraftKey(family,true));
            }
            NAME_DRAFTS.keySet().removeIf(k->!allowed.contains(k));
            confirmed=snap.rows;confirmedAccount=account();return snap;
        }catch(Exception e){confirmed=new JSONArray();confirmedAccount="";throw e;}
    }
    JSONArray families()throws Exception{synchronized(LOCK){return snapshot().rows;}}
    private boolean v2(JSONArray rows){return lastV2;}
    JSONObject selected(JSONArray rows)throws JSONException{
        java.util.ArrayList<String> ids=new java.util.ArrayList<>();for(int i=0;i<rows.length();i++)ids.add(rows.getJSONObject(i).getString("id"));
        String key=FamilySelection.key(account()),old=prefs.getString(key,""),id=FamilySelection.selected(ids,old);
        for(int i=0;i<rows.length();i++)if(id.equals(rows.getJSONObject(i).getString("id")))return rows.getJSONObject(i);return null;
    }
    JSONObject require(JSONArray rows,String id)throws Exception{
        return FamilyProtocol.member(rows,id);
    }
    JSONObject select(String id)throws Exception{synchronized(LOCK){JSONObject f=require(families(),id);prefs.edit().putString(FamilySelection.key(account()),id).commit();return f;}}
    JSONObject current()throws Exception{synchronized(LOCK){return selected(families());}}
    String selectedId(){return prefs.getString(FamilySelection.key(account()),"");}
    static String label(JSONObject f){if(f==null)return "";String a=f.isNull("alias")?"":f.optString("alias");return a.isEmpty()?f.optString("name"):a;}
    String create(String name,String request)throws Exception{synchronized(LOCK){
        String id=FamilyProtocol.create(transport(),snapshot(),name,request);select(id);return id;
    }}
    JSONArray pendingInvites()throws Exception{synchronized(LOCK){return FamilyProtocol.pending(transport(),snapshot());}}
    JSONObject menuSnapshot()throws Exception{synchronized(LOCK){FamilyProtocol.Snapshot s=snapshot();return object("families",s.rows,"invites",new JSONArray());}}
    String send(String family,String recipient,String kind,String object,String request)throws Exception{synchronized(LOCK){return FamilyProtocol.send(transport(),snapshot(),family,recipient,kind,object,request);}}
    boolean ack(String delivery)throws Exception{synchronized(LOCK){return FamilyProtocol.ack(transport(),delivery);}}
    JSONObject preview(String token)throws Exception{synchronized(LOCK){return FamilyProtocol.preview(transport(),snapshot(),token);
    }}
    JSONObject rename(String family,String value,Object version,boolean common,boolean reset)throws Exception{synchronized(LOCK){
        JSONObject result=FamilyProtocol.rename(transport(),snapshot(),family,value,version,common,reset);
        if("ok".equals(result.optString("result")))NAME_DRAFTS.remove(nameDraftKey(family,common));
        return result;
    }}
    String workshop(String family,String request,JSONObject data)throws Exception{synchronized(LOCK){
        return FamilyProtocol.workshop(transport(),snapshot(),family,request,data,null);
    }}
    String personalSubmit(String owner,String family,Object... args)throws Exception{synchronized(LOCK){
        if(!account().equals(owner)||!hasSession())throw new FamilyFailure(FamilyFailure.Kind.AUTH);
        JSONObject body=object(args);
        return FamilyProtocol.workshop(transport(),snapshot(),family,body.getString("p_request"),body.getJSONObject("p_data"),body.getString("p_source"));
    }}
    String familyCode(String family,boolean rotate)throws Exception{synchronized(LOCK){JSONObject row=require(families(),family);if(!"owner".equals(row.optString("role")))throw new FamilyFailure(FamilyFailure.Kind.ACCESS);String code=rpc("chef_family_code_v3",object("p_family",family,"p_rotate",rotate));if(!code.matches("[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}(-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}){2}"))throw new FamilyFailure(FamilyFailure.Kind.SERVER);return code;}}
    JSONObject joinFamilyCode(String code)throws Exception{synchronized(LOCK){JSONObject result=new JSONObject(rpc("chef_join_by_code_v3",object("p_code",code)));String status=result.optString("result");if("joined".equals(status)||"already_member".equals(status)){select(result.getString("family_id"));}else if(!"invalid".equals(status)&&!"limited".equals(status)&&!"disabled".equals(status))throw new FamilyFailure(FamilyFailure.Kind.SERVER);return result;}}
    String invite(String family,String email)throws Exception{synchronized(LOCK){return rpc("chef_invite",object("p_family",family,"p_email",email));}}
    String join(String token)throws Exception{synchronized(LOCK){
        String id=FamilyProtocol.join(transport(),snapshot(),token);select(id);return id;
    }}
    void leave(String family)throws Exception{synchronized(LOCK){
        FamilyProtocol.leave(transport(),snapshot(),family);clearNameDrafts(family);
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
        if("chef_device".equals(name))return value; // Preserve the wire boolean type for FamilyProtocol.device.
        if(value.startsWith("\""))return (String)new JSONTokener(value).nextValue();return value;
    }
    void share(String family,JSONObject recipe)throws Exception{
        if(CombinedRecipeRules.mixed(recipe))throw new IllegalArgumentException("Experimental recipe cannot be shared");
        synchronized(LOCK){req("POST","/rest/v1/chef_shared_recipes",access(),object("family_id",family,"title",recipe.getString("title"),"recipe",recipe),"return=minimal");}
    }
    JSONArray shared(String family)throws Exception{
        synchronized(LOCK){return new JSONArray(req("GET","/rest/v1/chef_shared_recipes?select=id,title,recipe&order=created_at.desc&limit=100&family_id=eq."+java.util.UUID.fromString(family),access(),null,null));}
    }
    void backup(JSONObject payload)throws Exception{
        synchronized(LOCK){req("POST","/rest/v1/chef_backups",access(),object("schema_version",1,"payload",payload),"return=minimal");}
    }
}
