package home.gnome.chef;

import org.json.*;
import java.nio.file.*;
import java.net.*;
import java.net.http.*;
import java.time.Duration;
import java.util.UUID;

/** The real client decoder and request builder over native PostgREST; loopback synthetic data only. */
public final class Chef18Matrix {
    static final HttpClient HTTP=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).build();
    static void ok(String name,boolean pass){if(!pass)throw new AssertionError(name);System.out.println("PASS "+name);}
    static final class Rpc implements FamilyProtocol.Transport {
        final String base,token,uid;
        Rpc(String base,JSONObject u,String key){
            URI endpoint=URI.create(base);
            if(!"http".equals(endpoint.getScheme())||!"127.0.0.1".equals(endpoint.getHost())||endpoint.getPort()<1||endpoint.getUserInfo()!=null)throw new AssertionError("loopback only");
            this.base=base;token=u.getString(key);uid=u.getString("id");
        }
        public JSONArray legacyFamilies(){throw new AssertionError("schema cannot use fallback");}
        public String rpc(String name,JSONObject body)throws Exception{
            HttpResponse<String> r=HTTP.send(HttpRequest.newBuilder(URI.create(base+"/rpc/"+name)).timeout(Duration.ofSeconds(12))
                .header("Authorization","Bearer "+token).header("Content-Type","application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString())).build(),HttpResponse.BodyHandlers.ofString());
            if(r.statusCode()<200||r.statusCode()>=300){
                JSONObject e=new JSONObject(r.body());throw FamilyFailure.http(r.statusCode(),"/rest/v1/rpc/"+name,e.optString("code"),e.optString("message"));
            }
            return r.body();
        }
        FamilyProtocol.Snapshot list()throws Exception{return FamilyProtocol.list(this,uid);}
        JSONObject member(String fid)throws Exception{return FamilyProtocol.member(list().rows,fid);}
        Object version(String fid)throws Exception{return FamilyProtocol.aliasRevision(member(fid));}
        JSONObject change(String fid,String draft,Object p,boolean common,boolean reset)throws Exception{return FamilyProtocol.rename(this,list(),fid,draft,p,common,reset);}
    }
    static boolean result(JSONObject row,String result){return result.equals(row.optString("result"));}
    public static void main(String[] args)throws Exception{
        JSONObject fixture=new JSONObject(Files.readString(Path.of(System.getenv("CHEF18_FIXTURE"))));
        boolean fixed="fixed".equals(fixture.getString("mode"));
        JSONObject users=fixture.getJSONObject("users"),a=users.getJSONObject("a"),b=users.getJSONObject("b");
        String base=fixture.getString("base"),fid=fixture.getJSONObject("families").getString("a"),other=fixture.getJSONObject("families").getString("b");
        Rpc first=new Rpc(base,a,"token"),second=new Rpc(base,a,"secondToken"),peer=new Rpc(base,b,"token");
        ok("two memberships, same display name, different UUIDs",first.list().rows.length()==2
            &&first.member(fid).getString("name").equals(first.member(other).getString("name"))
            &&!fid.equals(other));
        Object empty=first.version(fid);
        ok("first personal rename",result(first.change(fid,"Первая QA",empty,false,false),"ok"));
        Object old=second.version(fid);
        ok("second personal rename",result(first.change(fid,"Вторая QA",old,false,false),"ok"));
        ok("two-session stale write refused",result(second.change(fid,"Прежнее QA",old,false,false),"conflict"));
        ok("alias private to author",peer.member(fid).isNull("alias"));
        Object latest=first.version(fid);
        ok("reset",result(first.change(fid,"",latest,false,true),"ok"));
        JSONObject after=second.member(fid);
        Object cleared=FamilyProtocol.aliasRevision(after);
        ok("legacy null pair; fixed retains separate tombstone",after.isNull("alias")&&after.isNull("alias_version")
            &&(fixed?cleared instanceof Number:cleared==JSONObject.NULL));
        ok("stale edit after reset is rejected",result(second.change(fid,"Прежнее QA",latest,false,false),"conflict"));
        ok("explicit new save uses fresh supported CAS",result(second.change(fid,"Повтор QA",cleared,false,false),"ok"));
        ok("owner common rename visible to participant",result(first.change(fid,"Обновлено QA",first.member(fid).getLong("name_version"),true,false),"ok")
            &&"Обновлено QA".equals(peer.member(fid).optString("name")));
        String id=UUID.randomUUID().toString(),token="synthetic-fcm-"+UUID.randomUUID();
        ok("signed session registers scalar true",FamilyProtocol.device(first,id,token));
        ok("repeat same push registration idempotent",FamilyProtocol.device(first,id,token));
        ok("foreign registration denied",!FamilyProtocol.device(peer,id,"synthetic-fcm-"+UUID.randomUUID()));
        ok("legacy/fixed session takeover distinction",FamilyProtocol.device(second,id,token)!=fixed);
        if(fixed){
            ok("stale second session cannot revoke",!FamilyProtocol.device(second,id,null));
            ok("token rotation under originating session",FamilyProtocol.device(first,id,"synthetic-fcm-"+UUID.randomUUID()));
            ok("ordered deregister before reauthorization",FamilyProtocol.device(first,id,null)&&FamilyProtocol.device(second,id,token));
            ok("delayed old logout cannot delete new session",!FamilyProtocol.device(first,id,null)&&FamilyProtocol.device(second,id,token));
        }
        ok("valid final deregister",FamilyProtocol.device(second,id,null));
        String noSession=UUID.randomUUID().toString();
        try{
            FamilyProtocol.device(new Rpc(base,a,"expiredToken"),noSession,token);
            throw new AssertionError("expired JWT must not register");
        }catch(FamilyFailure e){ok("expired JWT must reauthorize",e.kind==FamilyFailure.Kind.AUTH);}
        Rpc missing=new Rpc(base,a,"missingSessionToken");
        ok("both schemas reject JWT without a surviving session row",!FamilyProtocol.device(missing,noSession,token));
        Rpc outsider=new Rpc(base,users.getJSONObject("outsider"),"token");
        ok("different account has no membership or stale family selection",outsider.list().rows.length()==0);
        try{
            outsider.change(fid,"Не должно сохраниться",null,false,false);
            throw new AssertionError("outsider wrote an alias");
        }catch(FamilyFailure e){ok("different account cannot submit stale family form",e.kind==FamilyFailure.Kind.MEMBERSHIP);}
        ok("personal alias on second family isolated",result(first.change(other,"Другая QA",first.version(other),false,false),"ok")
            &&"Повтор QA".equals(first.member(fid).getString("alias")));
        first.rpc("chef_leave_family_v2",FamilyProtocol.args("p_family",other));
        try{first.member(other);throw new AssertionError("revoked family remains accessible");}
        catch(FamilyFailure e){ok("left family no longer accessible",e.kind==FamilyFailure.Kind.MEMBERSHIP);}
        String code=new JSONTokener(peer.rpc("chef_family_code_v3",FamilyProtocol.args("p_family",other,"p_rotate",false))).nextValue().toString().replace("-","");
        JSONObject joined=new JSONObject(first.rpc("chef_join_by_code_v3",FamilyProtocol.args("p_code",code)));
        ok("rejoin preserves common name but not prior alias",result(joined,"joined")&&first.member(other).isNull("alias"));
        System.out.println("PASS Android matrix schema="+fixture.getString("mode"));
    }
}
