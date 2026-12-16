package home.gnome.chef;
import java.util.*;
import org.json.*;

/** Real RPC contract, independently testable without Android or a production account. */
final class FamilyProtocol {
    interface Transport {String rpc(String method,JSONObject args)throws Exception;JSONArray legacyFamilies()throws Exception;}
    static final class Snapshot {
        final JSONArray rows;final boolean v2;
        Snapshot(JSONArray rows,boolean v2){this.rows=rows;this.v2=v2;}
    }
    static JSONObject args(Object... pairs)throws JSONException{
        JSONObject out=new JSONObject();for(int i=0;i<pairs.length;i+=2)out.put((String)pairs[i],pairs[i+1]==null?JSONObject.NULL:pairs[i+1]);return out;
    }
    static String uuid(String id){if(id==null||!id.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))throw new IllegalArgumentException();return id;}
    static Snapshot list(Transport t,String account)throws Exception{
        uuid(account);JSONArray rows;boolean v2;
        try{rows=new JSONArray(t.rpc("chef_my_families_v2",new JSONObject()));v2=true;}
        catch(FamilyFailure e){if(!FamilySelection.mayFallback(e))throw e;rows=t.legacyFamilies();v2=false;
            if(rows.length()>1)throw new FamilyFailure(FamilyFailure.Kind.UPDATE);
            for(int i=0;i<rows.length();i++){JSONObject f=rows.getJSONObject(i);f.put("role",account.equals(f.getString("owner_id"))?"owner":"member");}
        }
        HashSet<String> ids=new HashSet<>();int owners=0;
        for(int i=0;i<rows.length();i++){
            JSONObject f=rows.getJSONObject(i);String id=uuid(f.getString("id")),owner=uuid(f.getString("owner_id"));f.getString("name");String role=f.getString("role");
            if(!ids.add(id)||(!role.equals("owner")&&!role.equals("member"))||role.equals("owner")!=account.equals(owner)||role.equals("owner")&&++owners>1)throw new FamilyFailure(FamilyFailure.Kind.ACCESS);
            if(v2){
                if(f.getLong("name_version")<1||f.getInt("member_count")<1||!f.has("alias")||!f.has("alias_version")||f.isNull("alias")!=f.isNull("alias_version"))throw new FamilyFailure(FamilyFailure.Kind.ACCESS);
                if(!f.isNull("alias")){f.getString("alias");if(f.getLong("alias_version")<1)throw new FamilyFailure(FamilyFailure.Kind.ACCESS);}
                aliasRevision(f);
            }
        }
        return new Snapshot(rows,v2);
    }
    static JSONObject member(JSONArray rows,String family)throws Exception{
        uuid(family);for(int i=0;i<rows.length();i++){JSONObject f=rows.getJSONObject(i);if(family.equals(f.getString("id")))return f;}throw new FamilyFailure(FamilyFailure.Kind.MEMBERSHIP);
    }
    static JSONObject nullableObject(String raw)throws JSONException{return raw.equals("null")?null:new JSONObject(raw);}
    static JSONObject people(Transport t,Snapshot snapshot,String family)throws Exception{
        member(snapshot.rows,family);
        JSONObject data=nullableObject(t.rpc(snapshot.v2?"chef_people_v2":"chef_people",snapshot.v2?args("p_family",family):new JSONObject()));
        if(data==null||!family.equals(data.getString("family")))throw new FamilyFailure(FamilyFailure.Kind.MEMBERSHIP);
        JSONArray p=data.getJSONArray("people");for(int i=0;i<p.length();i++){JSONObject person=p.getJSONObject(i);uuid(person.getString("id"));person.getString("name");}
        return data;
    }
    static JSONObject inbox(Transport t,Snapshot snapshot,String delivery)throws Exception{
        if(delivery!=null)uuid(delivery);
        JSONObject item=nullableObject(t.rpc(snapshot.v2?"chef_inbox_v2":"chef_inbox",args("p_delivery",delivery)));
        if(item!=null){member(snapshot.rows,item.getString("family"));uuid(item.getString("delivery"));if(delivery!=null&&!delivery.equals(item.getString("delivery")))throw new FamilyFailure(FamilyFailure.Kind.OBJECT);}
        return item;
    }
    static JSONArray pending(Transport t,Snapshot snapshot)throws Exception{
        if(!snapshot.v2)return new JSONArray();
        JSONArray rows=new JSONArray(t.rpc("chef_pending_invites_v2",new JSONObject()));Set<String> seen=new HashSet<>();
        for(int i=0;i<rows.length();i++){JSONObject row=rows.getJSONObject(i);if(!seen.add(uuid(row.getString("token"))))throw new FamilyFailure(FamilyFailure.Kind.OTHER);row.getString("name");row.getString("expires_at");}
        return rows;
    }
    static String send(Transport t,Snapshot snapshot,String family,String recipient,String kind,String object,String request)throws Exception{
        member(snapshot.rows,family);uuid(recipient);uuid(request);
        if("public".equals(kind)){if(!object.matches("[1-9][0-9]*"))throw new IllegalArgumentException();}
        else if("recipe".equals(kind)||"note".equals(kind))uuid(object);else throw new IllegalArgumentException();
        String result=t.rpc("chef_send",args("p_family",family,"p_to",recipient,"p_kind",kind,"p_id",object,"p_request",request));
        if(!Arrays.asList("sent","busy","conflict","membership","missing").contains(result))throw new FamilyFailure(FamilyFailure.Kind.OTHER);
        return result;
    }
    static boolean ack(Transport t,String delivery)throws Exception{
        String raw=t.rpc("chef_ack",args("p_delivery",uuid(delivery)));if(!"true".equals(raw)&&!"false".equals(raw))throw new FamilyFailure(FamilyFailure.Kind.OTHER);return "true".equals(raw);
    }
    static JSONObject preview(Transport t,Snapshot snapshot,String token)throws Exception{
        uuid(token);if(!snapshot.v2)return null;JSONObject v=nullableObject(t.rpc("chef_preview_invite_v2",args("p_token",token)));
        if(v!=null){v.getString("name");boolean already=v.getBoolean("already_member");if(already&&!v.isNull("family_id"))member(snapshot.rows,v.getString("family_id"));else if(!v.isNull("family_id"))throw new FamilyFailure(FamilyFailure.Kind.ACCESS);}
        return v;
    }
    static Object aliasRevision(JSONObject f)throws Exception{
        if(!f.has("alias_revision"))return f.isNull("alias_version")?JSONObject.NULL:f.getLong("alias_version");
        if(f.isNull("alias_revision")){
            if(!f.isNull("alias_version"))throw new FamilyFailure(FamilyFailure.Kind.OTHER);
            return JSONObject.NULL;
        }
        Object raw=f.get("alias_revision");
        if(!(raw instanceof Integer||raw instanceof Long))throw new FamilyFailure(FamilyFailure.Kind.OTHER);
        long revision=((Number)raw).longValue();
        if(revision<1||(!f.isNull("alias_version")&&revision!=f.getLong("alias_version")))throw new FamilyFailure(FamilyFailure.Kind.OTHER);
        return revision;
    }
    static boolean device(Transport t,String id,String token)throws Exception{
        String raw=t.rpc("chef_device",args("p_device",uuid(id),"p_token",token)).trim();
        if("true".equals(raw))return true;
        if("false".equals(raw))return false;
        throw new FamilyFailure(FamilyFailure.Kind.OTHER);
    }
    static JSONObject rename(Transport t,Snapshot snapshot,String family,String value,Object version,boolean common,boolean reset)throws Exception{
        JSONObject f=member(snapshot.rows,family);
        if(!snapshot.v2)throw new FamilyFailure(FamilyFailure.Kind.FUNCTION);
        if(common&&!"owner".equals(f.getString("role")))throw new FamilyFailure(FamilyFailure.Kind.ACCESS);
        String method=common?"chef_rename_family_v2":reset?"chef_reset_family_alias_v2":"chef_set_family_alias_v2";
        JSONObject body=args("p_family",family,"p_version",version);if(!reset)body.put(common?"p_name":"p_alias",FamilySelection.name(value));
        JSONObject result=new JSONObject(t.rpc(method,body));String status=result.getString("result");
        if(!status.equals("ok")&&!status.equals("conflict"))throw new FamilyFailure(FamilyFailure.Kind.OTHER);
        String k=common?"name":"alias",v=common?"name_version":"alias_version";
        if(!result.has(k)||!result.has(v)||result.isNull(k)!=result.isNull(v)||common&&result.isNull(k))throw new FamilyFailure(FamilyFailure.Kind.OTHER);
        if(!common)aliasRevision(result);
        return result;
    }
    static String create(Transport t,Snapshot snapshot,String name,String request)throws Exception{
        name=FamilySelection.name(name);uuid(request);
        for(int i=0;i<snapshot.rows.length();i++)if("owner".equals(snapshot.rows.getJSONObject(i).getString("role"))) {
            // v2 must still allow retry of a successful request after an interrupted response.
            if(!snapshot.v2)throw new FamilyFailure(FamilyFailure.Kind.OWNER_EXISTS);
        }
        if(!snapshot.v2&&snapshot.rows.length()!=0)throw new FamilyFailure(FamilyFailure.Kind.UPDATE);
        return uuid(t.rpc(snapshot.v2?"chef_create_family_v2":"chef_create_family",snapshot.v2?args("p_name",name,"p_request",request):args("p_name",name)));
    }
    static String join(Transport t,Snapshot snapshot,String token)throws Exception{
        uuid(token);if(!snapshot.v2&&snapshot.rows.length()!=0)throw new FamilyFailure(FamilyFailure.Kind.UPDATE);
        return uuid(t.rpc(snapshot.v2?"chef_join_v2":"chef_join",args("p_token",token)));
    }
    static void leave(Transport t,Snapshot snapshot,String family)throws Exception{
        JSONObject f=member(snapshot.rows,family);if("owner".equals(f.getString("role")))throw new FamilyFailure(FamilyFailure.Kind.ACCESS);
        if(!snapshot.v2&&snapshot.rows.length()!=1)throw new FamilyFailure(FamilyFailure.Kind.UPDATE);
        t.rpc(snapshot.v2?"chef_leave_family_v2":"chef_leave_family",snapshot.v2?args("p_family",family):new JSONObject());
    }
    static void requireLegacyPersonalSubmitAllowed(String rpc,JSONObject body)throws Exception{
        if("chef_workshop_personal_submit".equals(rpc)&&"family".equals(body.getJSONObject("p_data").optString("visibility")))
            throw new FamilyFailure(FamilyFailure.Kind.UNBOUND_REQUEST);
    }
    static String workshop(Transport t,Snapshot snapshot,String family,String request,JSONObject data,String source)throws Exception{
        boolean priv="family".equals(data.getString("visibility"));if(priv)member(snapshot.rows,family);else if(!"public".equals(data.getString("visibility")))throw new FamilyFailure(FamilyFailure.Kind.INPUT);
        if(!snapshot.v2&&priv&&(snapshot.rows.length()!=1||!family.equals(snapshot.rows.getJSONObject(0).getString("id"))))throw new FamilyFailure(FamilyFailure.Kind.MEMBERSHIP);
        JSONObject body=args("p_request",uuid(request),"p_data",data);if(source!=null)body.put("p_source",uuid(source));if(snapshot.v2)body.put("p_family",priv?family:JSONObject.NULL);
        return t.rpc((source==null?"chef_workshop_submit":"chef_workshop_personal_submit")+(snapshot.v2?"_v2":""),body);
    }
}
