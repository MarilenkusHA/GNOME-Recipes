package home.gnome.chef;
import java.net.*;
import java.net.http.*;
import java.util.*;
import org.json.*;
public final class AndroidLive {
    static final JSONArray report=new JSONArray();
    static void ok(String n,boolean v)throws Exception{if(!v)throw new AssertionError(n);report.put(new JSONObject().put("case",n).put("result","PASS"));}
    static final class Wire implements FamilyProtocol.Transport{
        final String token,base;int legacy=0;Set<String> calls=new TreeSet<>();
        Wire(String token,String base){this.token=token;this.base=base;}
        String req(String path,JSONObject body)throws Exception{
            HttpRequest.Builder b=HttpRequest.newBuilder(URI.create(base+path)).timeout(java.time.Duration.ofSeconds(5)).header("Authorization","Bearer "+token).header("Content-Type","application/json");
            if(body==null)b.GET();else b.POST(HttpRequest.BodyPublishers.ofString(body.toString()));
            HttpResponse<String> res;
            try{res=HttpClient.newHttpClient().send(b.build(),HttpResponse.BodyHandlers.ofString());}
            catch(java.io.IOException e){throw new FamilyFailure(FamilyFailure.Kind.NETWORK);}
            if(res.statusCode()>=400){JSONObject err=new JSONObject(res.body());throw FamilyFailure.http(res.statusCode(),"/rest/v1"+path,err.optString("code"),err.optString("message"));}
            String raw=res.body();return raw.startsWith("\"")?(String)new JSONTokener(raw).nextValue():raw;
        }
        public String rpc(String method,JSONObject body)throws Exception{calls.add(method);return req("/rpc/"+method,body);}
        public JSONArray legacyFamilies()throws Exception{legacy++;return new JSONArray(req("/chef_families?select=id,name,owner_id",null));}
    }
    static String random(){return UUID.randomUUID().toString();}
    static String account(String name){return System.getenv("AUDIT_UID_"+name);}
    static Wire wire(String n){return new Wire(System.getenv("AUDIT_JWT_"+n),"http://127.0.0.1:54330");}
    static FamilyProtocol.Snapshot list(Wire w,String n)throws Exception{return FamilyProtocol.list(w,account(n));}
    static JSONObject data(String scope)throws Exception{return FamilyProtocol.args("visibility",scope,"editorial_consent",true,"public_consent",scope.equals("public"),"title","SYNTHETIC audit","ingredients","test","preparation","test");}
    public static void main(String[] args)throws Exception{
        Wire w=wire("a");
        if(args[0].equals("pre")){
            FamilyProtocol.Snapshot old=list(w,"a");
            ok("real PGRST202 legacy list",!old.v2&&old.rows.length()==1&&w.legacy==1);
            String f=old.rows.getJSONObject(0).getString("id");
            ok("legacy people response",FamilyProtocol.people(w,old,f).getString("family").equals(f));
            ok("legacy pending hidden",FamilyProtocol.pending(w,old).length()==0);
        }else{
            Wire x=wire("ja"),y=wire("jb");
            String f=FamilyProtocol.create(x,list(x,"ja"),"SYNTHETIC same",random()),g=FamilyProtocol.create(y,list(y,"jb"),"SYNTHETIC same",random());
            ok("real create two owners",!f.equals(g));
            String invite=y.rpc("chef_invite",FamilyProtocol.args("p_family",g,"p_email","audit-ja@example.invalid"));
            FamilyProtocol.Snapshot before=list(x,"ja");
            ok("pending separate",before.rows.length()==1&&FamilyProtocol.pending(x,before).length()==1);
            JSONObject preview=FamilyProtocol.preview(x,before,invite);ok("preview no family ID",preview!=null&&preview.isNull("family_id"));
            ok("join real RPC",FamilyProtocol.join(x,before,invite).equals(g));
            FamilyProtocol.Snapshot two=list(x,"ja");
            ok("two memberships, no implicit first",two.v2&&two.rows.length()==2&&x.legacy==0&&FamilySelection.selected(List.of(f,g),"").isEmpty());
            ok("people explicit",FamilyProtocol.people(x,two,g).getString("family").equals(g));
            ok("common rename",FamilyProtocol.rename(x,two,f,"SYNTHETIC renamed",1L,true,false).getString("result").equals("ok"));
            JSONObject alias=FamilyProtocol.rename(x,two,g,"private alias",null,false,false);
            ok("alias private",alias.getString("result").equals("ok")&&FamilyProtocol.member(list(y,"jb").rows,g).isNull("alias"));
            ok("alias reset",FamilyProtocol.rename(x,list(x,"ja"),g,"",alias.getLong("alias_version"),false,true).isNull("alias"));
            String request=random();
            ok("family workshop",new JSONObject(FamilyProtocol.workshop(x,two,g,request,data("family"),null)).getString("status").equals("received"));
            ok("personal workshop",new JSONObject(FamilyProtocol.workshop(x,two,g,random(),data("family"),random())).getString("status").equals("received"));
            ok("public workshop null family",new JSONObject(FamilyProtocol.workshop(x,two,null,random(),data("public"),null)).getString("status").equals("received"));
            ok("send public",FamilyProtocol.send(x,two,g,account("jb"),"public","1",random()).equals("sent"));
            JSONObject inbox=FamilyProtocol.inbox(y,list(y,"jb"),null);
            ok("inbox correct source",inbox.getString("family").equals(g)&&inbox.has("family_name"));
            ok("ack",FamilyProtocol.ack(y,inbox.getString("delivery")));
            FamilyProtocol.leave(x,two,g);ok("leave preserves own",list(x,"ja").rows.length()==1);
            ok("real v2 list original account",list(w,"a").rows.length()==2&&w.legacy==0);
            Wire off=new Wire(System.getenv("AUDIT_JWT_a"),"http://127.0.0.1:1");
            boolean denied=false;try{list(off,"a");}catch(FamilyFailure e){denied=e.kind==FamilyFailure.Kind.NETWORK;}
            ok("offline no legacy downgrade",denied&&off.legacy==0);
        }
        System.out.println(report.toString());
    }
}
