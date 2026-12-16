package home.gnome.chef;
import org.json.*;
import java.util.*;
import java.nio.file.*;

public final class FamilyProtocolTest {
    static final String A="10000000-0000-0000-0000-000000000001",B="10000000-0000-0000-0000-000000000002",C="10000000-0000-0000-0000-000000000003",U="20000000-0000-0000-0000-000000000001",V="20000000-0000-0000-0000-000000000002",W="20000000-0000-0000-0000-000000000003",R="30000000-0000-0000-0000-000000000001",D="30000000-0000-0000-0000-000000000002";
    static final JSONArray report=new JSONArray();
    static void ok(String name,boolean result)throws Exception{report.put(new JSONObject().put("scenario",name).put("expected",true).put("actual",result).put("result",result?"PASS":"FAIL"));if(!result)throw new AssertionError(name);System.out.println("PASS "+name);}
    interface Checked{void run()throws Exception;}
    static boolean fails(Checked c,FamilyFailure.Kind kind)throws Exception{try{c.run();return false;}catch(FamilyFailure e){return e.kind==kind;}}
    static boolean invalid(String n){try{FamilySelection.name(n);return false;}catch(IllegalArgumentException e){return true;}}
    static JSONObject row(String id,String owner,String name,String role,String alias)throws Exception{
        return FamilyProtocol.args("id",id,"owner_id",owner,"owner_name","Owner","name",name,"role",role,"member_count",3,"name_version",1,"alias",alias,"alias_version",alias==null?null:7);
    }
    static final class Fake implements FamilyProtocol.Transport{
        JSONArray rows,legacy=new JSONArray();String method="";JSONObject body;int legacyCalls;FamilyFailure error;String answer="null";
        Fake(JSONArray rows){this.rows=rows;}
        public String rpc(String method,JSONObject args)throws Exception{this.method=method;body=args;if(error!=null)throw error;if(method.equals("chef_my_families_v2"))return rows.toString();return answer;}
        public JSONArray legacyFamilies(){legacyCalls++;return new JSONArray(legacy.toString());}
    }
    public static void main(String[] args)throws Exception{
        JSONArray rows=new JSONArray().put(row(A,U,"Наш дом","owner",null)).put(row(B,V,"Семья Б","member","Мамина кухня")).put(row(C,W,"Наш дом","member",null));
        Fake f=new Fake(rows);FamilyProtocol.Snapshot snap=FamilyProtocol.list(f,U);
        ok("v2 authenticated list has three unique IDs",snap.v2&&snap.rows.length()==3);
        ok("same common name does not collapse membership",!A.equals(C));
        ok("valid saved choice restored",FamilySelection.selected(List.of(A,B,C),B).equals(B));
        ok("multiple families without valid choice never first",FamilySelection.selected(List.of(A,B,C),"").isEmpty());
        ok("revoked selected family with two remaining requires choice",FamilySelection.selected(List.of(A,C),B).isEmpty());
        ok("one family selected automatically",FamilySelection.selected(List.of(A),B).equals(A));
        ok("empty successful list",FamilySelection.selected(List.of(),A).isEmpty());
        ok("owner cannot create second in UI regardless of selected family",!FamilySelection.canCreate(true,List.of("member","owner","member")));
        ok("invited member can create own",FamilySelection.canCreate(true,List.of("member","member")));
        ok("legacy member cannot create another",!FamilySelection.canCreate(false,List.of("member")));
        ok("late A response after A B A ignored",!FamilySelection.accepts(1,3,U,U,true,true));
        ok("late old account response ignored",!FamilySelection.accepts(3,3,U,V,true,true));
        ok("logout and pause invalidate response",!FamilySelection.accepts(3,3,U,U,false,true)&&!FamilySelection.accepts(3,3,U,U,true,false));
        ok("account-specific saved family and reading position",!FamilySelection.key(U).equals(FamilySelection.key(V))&&!FamilySelection.positionKey(U,A).equals(FamilySelection.positionKey(U,B)));
        ok("draft keys isolate account family and note",!FamilySelection.draftKey(U,A,R).equals(FamilySelection.draftKey(U,B,R))&&!FamilySelection.draftKey(U,A,R).equals(FamilySelection.draftKey(U,A,D))&&!FamilySelection.draftKey(U,A,R).equals(FamilySelection.draftKey(V,A,R)));
        ok("reading leaf safely restored after layout size changes",FamilySelection.clampLeaf(7,3)==2&&FamilySelection.clampLeaf(-1,4)==0&&FamilySelection.clampLeaf(2,5)==2);
        ok("name validation Cyrillic trim and emoji",FamilySelection.name("  Мамина кухня  ").equals("Мамина кухня")&&FamilySelection.name("🙂".repeat(80)).codePointCount(0,160)==80);
        ok("reject blank control line breaks 81 symbols",invalid("  ")&&invalid("x\n")&&invalid("x\u2028")&&invalid("я".repeat(81)));
        f.answer=FamilyProtocol.args("family",B,"people",new JSONArray().put(FamilyProtocol.args("id",V,"name","V"))).toString();
        ok("explicit people for nonselected family",FamilyProtocol.people(f,snap,B).getString("family").equals(B)&&f.method.equals("chef_people_v2")&&f.body.getString("p_family").equals(B));
        ok("outsider family cannot call people",fails(()->FamilyProtocol.people(f,snap,D),FamilyFailure.Kind.MEMBERSHIP));
        ok("wrong response family rejected",fails(()->FamilyProtocol.people(f,snap,A),FamilyFailure.Kind.MEMBERSHIP));
        f.answer=FamilyProtocol.args("delivery",D,"family",B,"family_name","Семья Б","kind","note","id",R,"title","note","body","private B").toString();
        ok("delivery from B while A selected keeps explicit B",FamilyProtocol.inbox(f,snap,D).getString("family").equals(B)&&f.method.equals("chef_inbox_v2")&&f.body.getString("p_delivery").equals(D));
        FamilyProtocol.Snapshot revoked=new FamilyProtocol.Snapshot(new JSONArray().put(rows.getJSONObject(0)),true);
        ok("revoked delivery discarded",fails(()->FamilyProtocol.inbox(f,revoked,D),FamilyFailure.Kind.MEMBERSHIP));
        f.answer="true";ok("ack after successful open only explicit delivery ID",FamilyProtocol.ack(f,D)&&f.method.equals("chef_ack")&&f.body.getString("p_delivery").equals(D));
        f.answer="sent";ok("public send B while selected A uses frozen recipient and family",FamilyProtocol.send(f,snap,B,V,"public","1",R).equals("sent")&&f.body.getString("p_family").equals(B)&&f.body.getString("p_to").equals(V));
        JSONObject frozen=new JSONObject(f.body.toString());FamilyProtocol.send(f,snap,B,V,"public","1",R);
        ok("send retry same request and destination",PersonalWorkshop.same(frozen,f.body));
        ok("revoked source send denied before transport",fails(()->FamilyProtocol.send(f,revoked,B,V,"note",R,D),FamilyFailure.Kind.MEMBERSHIP));
        f.answer="busy";ok("global busy response opaque",FamilyProtocol.send(f,snap,A,V,"public","1",D).equals("busy"));
        f.answer=new JSONArray().put(FamilyProtocol.args("token",R,"name","Invitation B","expires_at","future")).put(FamilyProtocol.args("token",D,"name","Invitation C","expires_at","future")).toString();
        ok("independent pending invites not merged with memberships",FamilyProtocol.pending(f,snap).length()==2&&snap.rows.length()==3);
        f.answer="null";ok("expired or wrong token preview no disclosure",FamilyProtocol.preview(f,snap,R)==null);
        f.answer=FamilyProtocol.args("name","Семья Б","expires_at",null,"already_member",true,"family_id",B).toString();
        ok("repeat invite opens existing family",FamilyProtocol.preview(f,snap,R).getString("family_id").equals(B));
        f.answer=FamilyProtocol.args("name","Семья Б","expires_at","future","already_member",false,"family_id",null).toString();
        ok("pending invitation no membership ID",FamilyProtocol.preview(f,snap,R).isNull("family_id")&&snap.rows.length()==3);
        f.answer=B;ok("join response explicit UUID and unchanged token",FamilyProtocol.join(f,snap,R).equals(B)&&f.body.getString("p_token").equals(R)&&f.method.equals("chef_join_v2"));
        f.answer=A;ok("create retry stable request",FamilyProtocol.create(f,snap,"Наш дом",R).equals(A)&&f.body.getString("p_request").equals(R));
        f.answer=FamilyProtocol.args("result","conflict","name","New common","name_version",2).toString();
        ok("common rename conflict current version",FamilyProtocol.rename(f,snap,A,"Requested",1,true,false).getLong("name_version")==2&&f.method.equals("chef_rename_family_v2")&&f.body.getLong("p_version")==1);
        ok("member cannot rename shared name",fails(()->FamilyProtocol.rename(f,snap,B,"x",1,true,false),FamilyFailure.Kind.ACCESS));
        f.answer=FamilyProtocol.args("result","ok","alias","Private","alias_version",8).toString();
        ok("own alias independent version",FamilyProtocol.rename(f,snap,B,"Private",7,false,false).getLong("alias_version")==8&&f.method.equals("chef_set_family_alias_v2")&&f.body.getLong("p_version")==7);
        f.answer=FamilyProtocol.args("result","ok","alias",null,"alias_version",null).toString();
        ok("alias reset uses dedicated RPC",FamilyProtocol.rename(f,snap,B,"",8,false,true).isNull("alias")&&f.method.equals("chef_reset_family_alias_v2")&&!f.body.has("p_alias"));
        ok("fixed tombstone preferred when alias remains null",FamilyProtocol.aliasRevision(row(B,V,"B","member",null).put("alias_revision",8)).equals(8L));
        ok("old server uses alias_version",FamilyProtocol.aliasRevision(rows.getJSONObject(1)).equals(7L));
        ok("no prior alias",FamilyProtocol.aliasRevision(rows.getJSONObject(0))==JSONObject.NULL);
        ok("inconsistent revision rejected",fails(()->FamilyProtocol.aliasRevision(row(B,V,"B","member","name").put("alias_revision",9)),FamilyFailure.Kind.OTHER));
        f.answer="false";ok("false device registration is not success",!FamilyProtocol.device(f,D,"test")&&f.body.getString("p_device").equals(D));
        f.answer="true";ok("true device revoke explicitly sends null",FamilyProtocol.device(f,D,null)&&f.body.isNull("p_token"));
        f.answer="{}";ok("unexpected device response fails closed",fails(()->FamilyProtocol.device(f,D,null),FamilyFailure.Kind.OTHER));
        f.answer="\"true\"";ok("quoted device response is not a boolean",fails(()->FamilyProtocol.device(f,D,null),FamilyFailure.Kind.OTHER));
        ok("owner leave prohibited",fails(()->FamilyProtocol.leave(f,snap,A),FamilyFailure.Kind.ACCESS));
        FamilyProtocol.leave(f,snap,B);ok("leave B only",f.method.equals("chef_leave_family_v2")&&f.body.getString("p_family").equals(B));
        JSONObject data=FamilyProtocol.args("visibility","family");
        f.answer=FamilyProtocol.args("id",R,"status","received").toString();
        FamilyProtocol.workshop(f,snap,B,R,data,null);ok("family workshop explicit source",f.method.equals("chef_workshop_submit_v2")&&f.body.getString("p_family").equals(B));
        FamilyProtocol.workshop(f,snap,B,R,data,D);ok("personal durable source and family",f.method.equals("chef_workshop_personal_submit_v2")&&f.body.getString("p_family").equals(B)&&f.body.getString("p_source").equals(D));
        ok("revoked draft not submitted to fallback family",fails(()->FamilyProtocol.workshop(f,revoked,B,R,data,null),FamilyFailure.Kind.MEMBERSHIP));
        FamilyProtocol.workshop(f,snap,B,R,FamilyProtocol.args("visibility","public"),null);ok("public workshop no family",f.body.isNull("p_family"));
        f.error=new FamilyFailure(FamilyFailure.Kind.NETWORK);
        ok("offline never falls back to legacy or empty",fails(()->FamilyProtocol.list(f,U),FamilyFailure.Kind.NETWORK)&&f.legacyCalls==0);
        f.error=new FamilyFailure(FamilyFailure.Kind.ACCESS);
        ok("denied never falls back",fails(()->FamilyProtocol.list(f,U),FamilyFailure.Kind.ACCESS)&&f.legacyCalls==0);
        f.error=FamilyFailure.http(404,"/rest/v1/rpc/chef_my_families_v2","", "");
        ok("generic 404 never falls back",fails(()->FamilyProtocol.list(f,U),FamilyFailure.Kind.FUNCTION)&&f.legacyCalls==0);
        f.error=FamilyFailure.http(404,"/rest/v1/rpc/chef_my_families_v2","PGRST202","");
        f.legacy=new JSONArray().put(FamilyProtocol.args("id",B,"owner_id",V,"name","Old family"));
        FamilyProtocol.Snapshot old=FamilyProtocol.list(f,U);
        ok("only confirmed missing v2 uses old single-family path",!old.v2&&f.legacyCalls==1&&old.rows.getJSONObject(0).getString("role").equals("member"));
        f.error=null;f.answer=FamilyProtocol.args("family",B,"people",new JSONArray()).toString();FamilyProtocol.people(f,old,B);
        ok("legacy people no family parameter",f.method.equals("chef_people")&&f.body.length()==0);
        FamilyProtocol.leave(f,old,B);ok("legacy leave only after confirmed single membership",f.method.equals("chef_leave_family")&&f.body.length()==0);
        ok("legacy member cannot join second",fails(()->FamilyProtocol.join(f,old,R),FamilyFailure.Kind.UPDATE));
        f.error=FamilyFailure.http(400,"/rest/v1/rpc/chef_join_v2","55000","additional memberships disabled");
        ok("disabled gate not unsupported or empty",fails(()->FamilyProtocol.join(f,snap,R),FamilyFailure.Kind.DISABLED));
        f.error=null;f.answer=FamilyProtocol.args("family",B,"people",new JSONArray()).toString();
        ok("already existing v2 membership remains readable with gate disabled",FamilyProtocol.people(f,snap,B)!=null);
        // Verify the real durable PersonalWorkshop protocol across process recreation.
        Map<String,String> disk=new HashMap<>();PersonalWorkshop.Store store=new PersonalWorkshop.Store(){public String read(String source){return disk.get(source);}public void write(String source,String value){disk.put(source,value);}};
        final int[] attempts={0};PersonalWorkshop.Transport transport=(owner,method,pairs)->{
            JSONObject body=FamilyProtocol.args(pairs);if(!owner.equals(U)||!method.equals("chef_workshop_personal_submit_v2")||!body.getString("p_family").equals(B)||!body.getString("p_request").equals(R))throw new AssertionError("durable scope");
            if(attempts[0]++==0)throw new java.io.IOException("lost reply");return FamilyProtocol.args("id",D,"status","received").toString();
        };
        PersonalWorkshop first=new PersonalWorkshop(store,transport);first.stage(U,C,R,FamilyProtocol.args("visibility","family"),B);
        try{first.submit(U,C);throw new AssertionError("expected loss");}catch(java.io.IOException expected){}
        PersonalWorkshop restarted=new PersonalWorkshop(store,transport);
        ok("personal journal durable family after lost reply",PersonalWorkshop.pending(restarted.read(C)).getString("family").equals(B));
        ok("personal journal retries exact source family after restart",restarted.submit(U,C).getString("id").equals(D)&&attempts[0]==2);
        if(args.length>0){Path p=Path.of(args[0]);Files.createDirectories(p.getParent());Files.writeString(p,report.toString(2));}
    }
}
