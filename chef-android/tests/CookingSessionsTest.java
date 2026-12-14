package home.gnome.chef;
import java.util.*;
import org.json.*;

public final class CookingSessionsTest {
    private static int checks;
    static void check(boolean value,String label){checks++;if(!value)throw new AssertionError(label);}
    static JSONObject recipe(int id)throws Exception{
        JSONArray steps=new JSONArray();for(int i=1;i<=5;i++)steps.put(new JSONObject().put("id",id+"-"+i).put("timers",new JSONArray().put(new JSONObject().put("minSeconds",60))));
        return new JSONObject().put("id",id).put("basePortions",4).put("groups",new JSONArray().put(new JSONObject().put("steps",steps)));
    }
    static void begin(Map<String,Object> p,int id,String focus,String method,long now,String token)throws Exception{
        check(CookingSessions.prepareNew(p,id,null,now,token),"prepare "+id);
        p.put("cooking:recipe",id);p.put("cooking:recipeSnapshot",recipe(id).toString());p.put("cooking:startedAt",now);
        p.put("cooking:methodRecipe",id);p.put("cooking:selectedMethods",method);p.put("cooking:focus",focus);
        p.put("cooking:position",Integer.parseInt(focus.split("-")[1])-1);
        p.put("step:"+id+"-1",true);p.put("appliedFactor:"+id,""+id);p.put("recipeUi:choice:"+id+":milk","choice"+id);
        check(CookingSessions.checkpoint(p,null,now,token,true,false),"create "+id);
    }
    static void timer(Map<String,Object> p,String key,int owner,long end,String run){
        check(CookingSessions.canStartTimer(p,key,owner),"can start "+key);
        p.put("timer:recipe:"+key,owner);p.put("timer:session:"+key,CookingSessions.sessionId(p,owner));p.put("timer:end:"+key,end);
        p.put("timer:duration:"+key,60000L);p.put("timer:run:"+key,run);
    }
    public static void main(String[] args)throws Exception{
        Map<String,Object> p=new HashMap<>();
        p.put("cooking:recipe",1);p.put("cooking:recipeSnapshot",recipe(1).toString());p.put("cooking:startedAt",1000L);
        p.put("cooking:focus","1-3");p.put("cooking:position",2);p.put("cooking:methodRecipe",1);p.put("cooking:selectedMethods","{\"kneading\":\"manual\"}");
        p.put("cooking:planUid","plan-a");p.put("cooking:planPortions",6);p.put("cooking:planIngredientChoices","{\"milk\":\"oat\"}");
        p.put("step:1-1",true);p.put("step:1-2",true);p.put("appliedFactor:1","1.5");p.put("recipeUi:choice:1:milk","oat");
        p.put("timer:recipe:1-3:0",1);p.put("timer:end:1-3:0",61000L);p.put("timer:duration:1-3:0",60000L);p.put("timer:run:1-3:0","legacy-run");
        p.put("timer:recipe:9-1:0",9);p.put("timer:end:9-1:0",90000L);
        check(CookingSessions.checkpoint(p,recipe(1),2000,"session-a",false,true),"migration");
        check(CookingSessions.owns(p,"1-3:0",1),"migrated timer link");
        check(!CookingSessions.owns(p,"9-1:0",9),"no fabricated session");
        check(CookingSessions.checkpoint(p,null,3000,"different",false,true),"idempotent migration");
        check(CookingSessions.ids(p).equals(Arrays.asList(1)),"no duplicate");
        check(CookingSessions.sessionId(p,1).equals("session-a"),"stable ID");
        begin(p,2,"2-2","{\"cooking\":\"pan\"}",4000,"session-b");
        timer(p,"2-2:0",2,64000,"run-b");p.put("timer:paused:2-2:0",32000L);
        check(CookingSessions.ids(p).equals(Arrays.asList(2,1)),"two independent processes");
        begin(p,3,"3-4","{\"kneading\":\"mixer\",\"cooking\":\"oven\"}",5000,"session-c");
        timer(p,"3-4:0",3,65000,"run-c");
        check(CookingSessions.ids(p).equals(Arrays.asList(3,2,1)),"three independent processes");
        check(CookingSessions.owns(p,"1-3:0",1),"inactive timer owner");
        check(CookingSessions.route(p,"1-3:0",true,true)==CookingPanelRules.Destination.COOK,"real route to inactive owner");
        check(CookingSessions.route(p,"2-2:0",true,true)==CookingPanelRules.Destination.COOK,"paused inactive owner");
        check(CookingSessions.route(p,"1-3:0",false,true)==CookingPanelRules.Destination.TIMERS,"missing recipe fallback");
        check(CookingSessions.route(p,"9-1:0",true,true)==CookingPanelRules.Destination.TIMERS,"unbound old timer");
        check(CookingSessions.route(p,"manual",true,true)==CookingPanelRules.Destination.TIMERS,"manual fallback");
        for(int count=0;count<=3;count++)check(CookingPanelRules.central(count,CookingSessions.ids(p).size(),true)==CookingPanelRules.Destination.TIMERS,"multiple dishes open timers independent of timer count");
        Map<String,Object> group=new HashMap<>(p);
        check(CookingSessions.activate(group,1,null,5100,"unused"),"return before starting second timer");
        timer(group,"1-3:1",1,72000,"second");timer(group,"1-4:0",1,74000,"later");
        group.put("timer:acknowledged:1-3:1",true);
        check(CookingSessions.pendingKeys(group,1,"1-3").equals(Collections.singletonList("1-3:0")),"only unconfirmed timers from this step");
        check(CookingSessions.pendingKeys(group,2,null).equals(Collections.singletonList("2-2:0")),"paused owner");
        check(CookingSessions.pendingKeys(group,1,null).size()==2,"finish selects owner across steps");
        group.put("timer:session:1-4:0","old");
        check(CookingSessions.pendingKeys(group,1,null).equals(Collections.singletonList("1-3:0")),"exclude stale timer");
        String oldLink=(String)p.get("timer:session:1-3:0");p.put("timer:session:1-3:0","obsolete-session");
        check(CookingSessions.route(p,"1-3:0",true,true)==CookingPanelRules.Destination.TIMERS,"wrong UUID");
        p.put("timer:session:1-3:0",oldLink);
        check(CookingSessions.activate(p,1,null,6000,"ignored"),"return from inactive timer");
        check(p.get("cooking:focus").equals("1-3"),"first focus");
        check(p.get("cooking:position").equals(2),"first position");
        check(p.get("cooking:selectedMethods").equals("{\"kneading\":\"manual\"}"),"first method");
        check(p.get("cooking:planPortions").equals(6),"plan portions");
        check(p.get("cooking:planIngredientChoices").equals("{\"milk\":\"oat\"}"),"plan alternatives");
        check(Boolean.TRUE.equals(p.get("step:1-2")),"completed steps");
        check(p.get("timer:paused:2-2:0").equals(32000L),"independent pause");
        check(p.get("timer:end:3-4:0").equals(65000L),"third deadline untouched");
        p.put("appliedFactor:1","8");p.put("recipeUi:choice:1:milk","changed");
        check(CookingSessions.setting(p,1,"factor","").equals("1.5"),"frozen factor");
        check(((JSONObject)CookingSessions.setting(p,1,"choices",null)).optString("recipeUi:choice:1:milk").equals("oat"),"frozen alternatives");
        check(CookingSessions.activate(p,2,null,7000,"ignored"),"return second");
        check(p.get("cooking:focus").equals("2-2"),"second focus");
        check(p.get("cooking:selectedMethods").equals("{\"cooking\":\"pan\"}"),"second method");
        check(!p.containsKey("cooking:planUid"),"plan does not leak");
        check(!CookingSessions.prepareNew(p,1,null,8000,"bad"),"no duplicate start");
        p.put("timer:acknowledged:1-3:0",true);
        Map<String,Object> restored=new HashMap<>(p);
        check(CookingSessions.activate(restored,1,null,9000,"ignored"),"restart restoration");
        check(Boolean.TRUE.equals(restored.get("timer:acknowledged:1-3:0")),"background acknowledgement retained");
        check(!CookingSessions.canStartTimer(restored,"3-4:0",1),"cannot overwrite other timer");
        check(CookingSessions.canStartTimer(restored,"1-3:0",1),"explicit repeat possible");
        check(CookingSessions.activate(restored,3,null,10000,"ignored"),"third resume");
        check(restored.get("cooking:focus").equals("3-4"),"third focus");
        check(restored.get("cooking:selectedMethods").equals("{\"kneading\":\"mixer\",\"cooking\":\"oven\"}"),"third methods");
        restored.put("plan:v2:2026-12-13","[{\"uid\":\"plan-a\",\"recipe\":1},{\"uid\":\"plan-b\",\"recipe\":2}]");
        check(CookingSessions.finish(restored,1,"session-a",null,11000,"ignored",true).equals("plan-a"),"complete inactive plan");
        check(!CookingSessions.has(restored,1)&&CookingSessions.has(restored,2)&&CookingSessions.has(restored,3),"only target removed");
        check(CookingSessions.current(restored)==3,"other selected unchanged");
        JSONArray plan=new JSONArray((String)restored.get("plan:v2:2026-12-13"));
        check(plan.getJSONObject(0).optLong("cookedAt")==11000,"linked plan complete");
        check(!plan.getJSONObject(1).has("cookedAt"),"other plan unchanged");
        check(CookingSessions.finish(restored,3,"wrong",null,12000,"ignored",false)==null,"stale identity");
        check(CookingSessions.finish(restored,3,"session-c",null,12000,"ignored",false).equals(""),"finish current");
        check(CookingSessions.current(restored)==2,"last remaining selected");
        check(restored.get("timer:paused:2-2:0").equals(32000L),"remaining timer not touched");
        check(CookingSessions.pendingFor(restored,3),"orphan timer preserved");
        check(!CookingSessions.prepareNew(restored,3,null,13000,"new"),"cannot silently replace orphan timer");
        check(CookingSessions.record(restored,99)==null,"missing recipe");
        check(!CookingSessions.owns(restored,"manual",2),"manual unbound");
        check(CookingSessions.has(restored,2),"deletion guard");
        check(LiveRules.accepts("run-b","stale",false)==false,"stale notification");
        check(!LiveRules.accepts("run-b","run-b",true),"acknowledged notification");
        check(CookingSessions.route(restored,"3-4:0",true,true)==CookingPanelRules.Destination.TIMERS,"finished session no fake route");
        Map<String,Object> malformed=new HashMap<>();malformed.put("cooking:recipe",7);malformed.put("cooking:focus","old");
        check(!CookingSessions.checkpoint(malformed,null,1,"new",false,true),"invalid legacy migration fails safely");
        check(malformed.get("cooking:focus").equals("old")&&!malformed.containsKey(CookingSessions.key(7)),"legacy not cleared");
        Map<String,Object> corrupt=new HashMap<>();corrupt.put(CookingSessions.key(7),"invalid json");
        check(CookingSessions.has(corrupt,7)&&CookingSessions.record(corrupt,7)==null,"damaged record still blocks deletion");
        check(!CookingSessions.prepareNew(corrupt,7,null,1,"new"),"damaged record not silently overwritten");
        System.out.println("TZ13.1 CookingSessions: "+checks+" checks PASS");
    }
}
