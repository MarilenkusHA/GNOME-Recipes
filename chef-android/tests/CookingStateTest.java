package home.gnome.chef;
import java.util.*;
import java.nio.file.*;
import org.json.*;
public final class CookingStateTest {
    static void check(boolean yes,String label){if(!yes)throw new AssertionError(label);}
    static void eq(Object a,Object b,String label){check(Objects.equals(a,b),label+": "+a+" != "+b);}
    static JSONObject obj(String s)throws Exception{return new JSONObject(s);}
    public static void main(String[] args)throws Exception{
        eq(CookingState.remaining(10000,null,4000),6000L,"running deadline");
        eq(CookingState.remaining(10000,6000L,20000),6000L,"paused after background");
        eq(CookingState.remaining(10000,null,20000),0L,"expired after background");
        eq(CookingState.progress(6000,10000),6000,"progress");eq(CookingState.progress(12000,10000),10000,"progress clamped");
        eq(CookingState.phase(false,false,0,false,false),CookingState.TimerPhase.IDLE,"idle");
        eq(CookingState.phase(true,false,6000,false,false),CookingState.TimerPhase.RUNNING,"running");
        eq(CookingState.phase(true,true,6000,false,false),CookingState.TimerPhase.PAUSED,"paused");
        eq(CookingState.phase(true,false,0,false,false),CookingState.TimerPhase.EXPIRED,"expired");
        eq(CookingState.phase(true,false,0,true,false),CookingState.TimerPhase.ACKNOWLEDGED,"ack");
        eq(CookingState.phase(true,false,60000,false,false),CookingState.TimerPhase.RUNNING,"extended expired");
        check(CookingState.stale(1000,0,2000)&&!CookingState.stale(3000,1000,2000),"previous timer isolated");
        eq(CookingState.phase(true,false,0,true,true),CookingState.TimerPhase.IDLE,"new session idle");
        check(!CookingState.canStart(CookingState.TimerPhase.RUNNING)&&!CookingState.canStart(CookingState.TimerPhase.PAUSED)&&CookingState.canStart(CookingState.TimerPhase.IDLE),"no duplicate start");
        check(!CookingState.canAcknowledge(true,1)&&CookingState.canAcknowledge(true,0)&&!CookingState.canAcknowledge(false,0),"ack only expired");
        List<String> ids=Arrays.asList("a","b","c");Set<String> done=new HashSet<>(Arrays.asList("a"));
        eq(CookingState.position(ids,"",done),1,"resume first unfinished");eq(CookingState.position(ids,"c",done),2,"saved focus");
        eq(CookingState.position(ids,"missing",done),1,"missing focus fallback");eq(CookingState.position(ids,"a",done),0,"explicit previous");
        eq(CookingState.target(0,3,-1),0,"first");eq(CookingState.target(2,3,1),2,"last");check(CookingState.last(2,3),"completion");
        check(CookingState.canOpenTimer(5,5,true)&&!CookingState.canOpenTimer(-1,5,true)&&!CookingState.canOpenTimer(5,7,true)&&!CookingState.canOpenTimer(5,5,false),"notification session ownership");
        JSONObject legacy=obj("{\"recipeTip\":\"общий совет\"}"),empty=new JSONObject(),selection=new JSONObject();
        eq(CookingState.advice(legacy,empty,selection).get(0).text,"общий совет","legacy");
        eq(CookingState.advice(empty,empty,selection).size(),0,"no advice no block");
        JSONObject step=obj("{\"advice\":[{\"type\":\"tip\",\"text\":\"секрет\"},{\"type\":\"waiting\",\"text\":\"ждём\"},{\"type\":\"warning\",\"text\":\"важно\"}]}");
        List<CookingState.Advice> advice=CookingState.advice(legacy,step,selection);
        eq(advice.size(),3,"individual advice replaces generic tip");check(advice.stream().noneMatch(x->x.text.equals("общий совет")),"no duplicated general tip");
        JSONObject warningOnly=obj("{\"advice\":[{\"type\":\"warning\",\"text\":\"важно\"}]}");eq(CookingState.advice(legacy,warningOnly,selection).size(),2,"warning preserves general fallback");eq(advice.get(0).type,"warning","warning priority");
        eq(CookingState.character("tip"),"tip.webp","tip");eq(CookingState.character("warning"),"warning.png","warning");eq(CookingState.character("waiting"),"waiting.webp","waiting");eq(CookingState.character("success"),"success.webp","success");
        eq(CookingState.advice(obj("{\"advice\":null,\"recipeTip\":\"old\"}"),empty,selection).size(),0,"explicit null");
        JSONObject conditional=obj("{\"advice\":{\"type\":\"warning\",\"text\":\"only oven\",\"conditions\":[{\"baking\":[\"oven\"]}]}}");
        eq(CookingState.advice(empty,conditional,obj("{\"baking\":\"airfryer\"}")).size(),0,"hidden advice");
        eq(CookingState.advice(empty,conditional,obj("{\"baking\":\"oven\"}")).size(),1,"visible advice");
        JSONObject mult=obj("{\"timers\":[{\"minSeconds\":10},{\"minSeconds\":20,\"conditions\":[{\"baking\":[\"oven\"]}]},{\"minSeconds\":30}]}");
        eq(CookingState.timerIndices(mult,obj("{\"baking\":\"airfryer\"}")),Arrays.asList(0,2),"stable timer indices");
        eq(CookingState.timerIndices(empty,selection),Collections.emptyList(),"no timers");
        JSONObject demo=obj(Files.readString(Path.of(args[0])));
        int routes=0;
        for(String k:Arrays.asList("manual","mixer","breadmaker"))for(String b:Arrays.asList("oven","airfryer")){
            JSONObject selected=new JSONObject().put("kneading",k).put("baking",b);
            List<JSONObject> logical=RecipeMethodGroups.logicalSteps(demo,selected),steps=RecipeMethodGroups.activeSteps(demo,selected);
            eq(steps.size(),k.equals("breadmaker")?6:7,"numbered steps");
            int expected=0,actual=0;for(JSONObject s:steps){check(RecipeMethodGroups.actionable(s),"no included action");expected+=s.getJSONArray("timers").length();actual+=CookingState.timerIndices(s,selected).size();}
            eq(expected,actual,"active timers");eq(CookingState.included(logical,"demo-breadmaker").size(),k.equals("breadmaker")?1:0,"included under owner");
            eq(CookingState.advice(demo,steps.get(0),selected).size(),1,"demo actual advice");
            eq(CookingState.success(demo,selected).get(0).type,"success","success advice");routes++;
        }
        eq(routes,6,"routes");System.out.println("PASS cooking phase, deadline restore, progress, navigation, session ownership, four characters, advice conditions, timer indices and six routes");
    }
}
