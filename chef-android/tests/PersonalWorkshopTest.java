package home.gnome.chef;
import java.util.*;
import org.json.*;
import java.io.IOException;

public final class PersonalWorkshopTest {
    static int checks;
    static String uid(String name){return UUID.nameUUIDFromBytes(name.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();}
    static final String A=uid("A"),B=uid("B"),S=uid("source");
    static void ok(boolean v,String what){checks++;if(!v)throw new AssertionError(what);}
    interface Action{void run()throws Exception;}
    static void fails(Action a,String what)throws Exception{
        try{a.run();}catch(Exception expected){ok(true,what);return;}
        throw new AssertionError(what);
    }
    static class Disk implements PersonalWorkshop.Store{
        Map<String,String> data=new HashMap<>();
        boolean fail;
        public String read(String s){return data.get(s);}
        public void write(String s,String raw)throws Exception{
            if(fail)throw new IOException("disk unavailable");
            data.put(s,raw);
        }
        Disk restored(){Disk other=new Disk();other.data.putAll(data);return other;}
    }
    static JSONObject data(String v)throws Exception{return new JSONObject().put("title","Same").put("visibility",v).put("editorial_consent",true).put("public_consent","public".equals(v));}
    static JSONObject item(String name,String status,boolean ready)throws Exception{
        return new JSONObject().put("id",uid("id:"+name)).put("request_id",uid(name)).put("status",status).put("visibility","public").put("updated_at","2026-01-01T10:00:00Z").put("ready",ready)
            .put("withdraw",Arrays.asList("received","needs_info","review").contains(status)&&!ready);
    }
    static class Fake implements PersonalWorkshop.Transport{
        final Disk disk;
        String account=A;
        JSONArray version=new JSONArray();
        JSONObject receipt;
        int calls,submits,confirms,links;
        boolean offline,loseSubmit,loseConfirm,race,denyLink,badReceipt;
        Map<String,String> requests=new HashMap<>();
        Fake(Disk disk){this.disk=disk;}
        JSONObject snapshot(String source)throws Exception{return new JSONObject().put("result","preview").put("source_uuid",source).put("version",version).put("items",version);}
        public String call(String owner,String name,Object... args)throws Exception{
            calls++;
            if(!owner.equals(account))throw new IOException("wrong account");
            if(offline)throw new IOException("offline");
            Map<String,Object> p=new HashMap<>();
            for(int i=0;i<args.length;i+=2)p.put((String)args[i],args[i+1]);
            String source=(String)p.get("p_source");if(!S.equals(source))throw new IOException("wrong source");
            if(name.endsWith("_submit")){
                submits++;
                String request=(String)p.get("p_request");
                ok(disk.read(source)!=null&&disk.read(source).contains(request),"submit journal precedes network");
                String id=requests.get(request);
                if(id==null){id=uid(request);requests.put(request,id);version.put(new JSONObject().put("id",id).put("request_id",request).put("status","received")
                    .put("visibility",((JSONObject)p.get("p_data")).getString("visibility")).put("updated_at","2026-01-01T10:00:00Z").put("ready",false).put("withdraw",true));}
                if(loseSubmit){loseSubmit=false;throw new IOException("lost submit response");}
                return new JSONObject().put("id",id).put("status","received").toString();
            }
            if(name.endsWith("_link")){
                links++;ok(disk.read(source).contains((String)p.get("p_id")),"explicit link journal precedes network");
                return denyLink?"false":"true";
            }
            if(name.endsWith("_preview"))return receipt==null?snapshot(source).toString():receipt.toString();
            if(name.endsWith("_confirm")){
                confirms++;ok(disk.read(source).contains("deleteVersion"),"intent precedes confirm");
                if(race){race=false;version.put(item("race","review",true));return snapshot(source).put("result","conflict").toString();}
                if(!PersonalWorkshop.same(version,p.get("p_version")))return snapshot(source).put("result","conflict").toString();
                JSONArray withdrawn=new JSONArray(),preserved=new JSONArray();
                for(int i=0;i<version.length();i++){JSONObject row=version.getJSONObject(i);if(row.getBoolean("withdraw"))withdrawn.put(row.getString("id"));else preserved.put(row);}
                receipt=new JSONObject().put("result","confirmed").put("source_uuid",source).put("version",version).put("withdrawn_ids",withdrawn).put("preserved",preserved);
                if(loseConfirm){loseConfirm=false;throw new IOException("lost confirm response");}
                if(badReceipt)return new JSONObject(receipt.toString()).put("withdrawn_ids",new JSONArray()).toString();
                return receipt.toString();
            }
            throw new IOException("unexpected RPC");
        }
    }
    public static void main(String[] args)throws Exception{
        Disk disk=new Disk();Fake rpc=new Fake(disk);PersonalWorkshop api=new PersonalWorkshop(disk,rpc);
        ok(!PersonalWorkshop.hasWork(api.read(S)),"unlinked local delete without network");
        ok(rpc.calls==0,"no implicit network on unlinked local record");
        disk.fail=true;fails(()->api.stage(A,S,uid("first"),data("family")),"disk error prevents submit");disk.fail=false;
        ok(rpc.calls==0,"journal failure has no network");
        api.stage(A,S,uid("first"),data("family"));
        rpc.loseSubmit=true;fails(()->api.submit(A,S),"lost submission reply");
        ok(PersonalWorkshop.pending(api.read(S)).getString("request").equals(uid("first")),"same request durable");
        fails(()->api.stage(A,S,uid("other"),data("public")),"no second pending request");
        ok(api.submit(A,S).getString("id").equals(uid(uid("first"))),"retry same server ID");
        ok(rpc.requests.size()==1,"no duplicate");
        api.stage(A,S,uid("second"),data("public"));api.submit(A,S);
        ok(api.read(S).getJSONArray("submissions").length()==2,"multiple submissions");
        Disk restored=disk.restored();PersonalWorkshop recovered=new PersonalWorkshop(restored,rpc);
        ok(PersonalWorkshop.same(recovered.read(S),api.read(S)),"serialized backup restores links and owner");
        int calls=rpc.calls;fails(()->recovered.preview(B,S),"different account rejected before RPC");ok(rpc.calls==calls,"foreign account no call");
        rpc.version.put(item("ready","review",true));rpc.version.put(item("published","published",false));
        JSONObject preview=api.preview(A,S);
        ok(!api.read(S).has("deleteVersion"),"preview/cancel does not create intent");
        rpc.offline=true;fails(()->api.preview(A,S),"offline preview fails");rpc.offline=false;
        api.intent(A,S,preview.getJSONArray("version"));
        rpc.offline=true;fails(()->api.finish(A,S),"offline confirm fails");rpc.offline=false;
        ok(api.read(S).has("deleteVersion")&&!api.read(S).has("receipt"),"offline preserves local intent not success");
        rpc.version.put(item("new","received",false));
        ok(api.finish(A,S).getString("result").equals("conflict"),"changed decision before confirm");
        ok(!api.read(S).has("deleteVersion")&&rpc.confirms==0,"conflict requires fresh consent");
        api.intent(A,S,api.preview(A,S).getJSONArray("version"));
        rpc.race=true;ok(api.finish(A,S).getString("result").equals("conflict"),"decision races with confirm");
        ok(!api.read(S).has("receipt"),"no false confirmation");
        api.intent(A,S,api.preview(A,S).getJSONArray("version"));
        rpc.loseConfirm=true;fails(()->api.finish(A,S),"lost response after server commit");
        ok(!api.read(S).has("receipt")&&api.read(S).has("deleteVersion"),"local retained on uncertainty");
        int before=rpc.confirms;
        PersonalWorkshop restarted=new PersonalWorkshop(disk,rpc);
        JSONObject result=restarted.finish(A,S);
        ok(result.getString("result").equals("confirmed")&&result.getJSONArray("withdrawn_ids").length()==3,"restart reconciles confirmed receipt");
        ok(result.getJSONArray("preserved").length()==3,"ready and published preserved");
        ok(rpc.confirms==before,"no repeated confirm after lost response");
        int count=rpc.calls;ok(PersonalWorkshop.same(restarted.finish(A,S),result)&&rpc.calls==count,"stored receipt usable after process death");
        fails(()->restarted.stage(A,S,uid("late"),data("public")),"cannot send after deletion intent confirmed");
        fails(()->restarted.finish(B,S),"cannot complete another account operation");
        JSONObject invalid=new JSONObject(result.toString()).put("withdrawn_ids",new JSONArray());
        fails(()->PersonalWorkshop.verifyReceipt(invalid,S,result.getJSONArray("version")),"incomplete receipt rejected");
        Disk legacy=new Disk();Fake oldRpc=new Fake(legacy);PersonalWorkshop old=new PersonalWorkshop(legacy,oldRpc);
        old.stageLink(A,S,uid("legacy"));
        oldRpc.offline=true;fails(()->old.link(A,S),"legacy link uncertain");oldRpc.offline=false;
        ok(old.read(S).has("pendingLink"),"legacy link journal survives");
        oldRpc.denyLink=true;ok(!old.link(A,S),"foreign or previously linked denied");
        ok(!PersonalWorkshop.hasWork(old.read(S)),"failed link not guessed");
        old.stageLink(A,S,uid("selected"));oldRpc.denyLink=false;
        ok(old.link(A,S)&&old.read(S).getJSONArray("links").getString(0).equals(uid("selected")),"explicit choice only");
        JSONArray bad=new JSONArray().put(item("unknown","unknown",false));
        fails(()->old.intent(A,S,bad),"unknown state fails closed");
        System.out.println("PersonalWorkshop: "+checks+" checks PASS");
    }
}
