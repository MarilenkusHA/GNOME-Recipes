package home.gnome.chef;
import java.util.*;

public final class CookingPanelRulesTest {
    private static int checks=0;
    private static void check(boolean value,String label){checks++;if(!value)throw new AssertionError(label);}
    public static void main(String[] args){
        CookingState.TimerPhase idle=CookingState.TimerPhase.IDLE,run=CookingState.TimerPhase.RUNNING,pause=CookingState.TimerPhase.PAUSED,expired=CookingState.TimerPhase.EXPIRED,ack=CookingState.TimerPhase.ACKNOWLEDGED;
        check(CookingState.phase(false,false,0,false,false)==idle,"before start");
        check(CookingState.phase(true,false,1000,false,false)==run,"running");
        check(CookingState.phase(true,true,1000,false,false)==pause,"pause");
        check(CookingState.phase(true,false,0,false,false)==expired,"expiry");
        check(CookingState.phase(true,false,0,true,false)==ack,"confirmed on restore");
        check(CookingState.phase(true,false,0,true,true)==idle,"new session permits old timer");
        Map<String,CookingState.TimerPhase> states=new LinkedHashMap<>();
        check(PhotoTimerState.select(states,"",null).isEmpty(),"no timer");
        states.put("step:0",idle);check(PhotoTimerState.select(states,"",null).equals("step:0"),"idle visible");
        states.put("step:0",run);check(PhotoTimerState.select(states,"",null).equals("step:0"),"active visible on return");
        states.put("step:0",pause);check(PhotoTimerState.action(pause)==PhotoTimerState.Action.RESUME,"continue");
        states.put("step:0",expired);check(PhotoTimerState.action(expired)==PhotoTimerState.Action.ACKNOWLEDGE,"ack action");
        states.put("step:0",ack);check(PhotoTimerState.select(states,"",null).isEmpty(),"progress after ack");
        check(PhotoTimerState.action(ack)==PhotoTimerState.Action.NONE,"no duplicate acknowledgement");
        states.put("step:1",run);check(PhotoTimerState.select(states,"step:0",null).equals("step:1"),"additional timer retained");
        states.put("step:0",expired);check(PhotoTimerState.select(states,"step:1",Collections.emptySet()).equals("step:0"),"new expiry surfaces");
        check(!CookingPanelRules.repeatAllowed(ack,false,true,true),"no automatic restart");
        check(!CookingPanelRules.repeatAllowed(ack,true,false,true),"stale dialog");
        check(!CookingPanelRules.repeatAllowed(ack,true,true,false),"different session");
        check(!CookingPanelRules.repeatAllowed(run,true,true,true),"no duplicate start");
        check(CookingPanelRules.repeatAllowed(ack,true,true,true),"explicit repeat");
        check(PhotoTimerState.time(3600000).equals("01:00:00"),"over one hour");
        check(PhotoTimerState.longBody(run,0,7200000,2000),"long body stable");
        CookingPanelRules.Destination cook=CookingPanelRules.Destination.COOK,timers=CookingPanelRules.Destination.TIMERS,quiet=CookingPanelRules.Destination.QUIET;
        check(CookingPanelRules.timer("session-a","session-a",5,true,true)==cook,"matching saved recipe");
        check(CookingPanelRules.timer("session-a","session-b",9,true,true)==timers,"protect other session");
        check(CookingPanelRules.timer("session-a","",-1,true,true)==timers,"manual");
        check(CookingPanelRules.timer("session-a","session-a",5,false,true)==timers,"missing recipe");
        check(CookingPanelRules.timer("session-a","session-a",5,true,false)==timers,"unsafe route");
        check(CookingPanelRules.central(0,0,false)==quiet,"idle");
        check(CookingPanelRules.central(0,1,true)==cook,"one dish");
        check(CookingPanelRules.central(1,1,true)==cook,"one timer");
        check(CookingPanelRules.central(1,0,false)==timers,"manual only");
        check(CookingPanelRules.central(2,1,true)==cook,"two timers one dish");
        check(CookingPanelRules.central(1,1,false)==CookingPanelRules.Destination.CHOOSE,"unavailable session");
        check(CookingPanelRules.canResume(true,true,true,true),"ready");
        check(!CookingPanelRules.canResume(true,true,false,true),"unlocked method");
        check(!CookingPanelRules.canResume(true,false,true,true),"different owner");
        check(!CookingPanelRules.canResume(false,true,true,true),"removed");
        check(!CookingPanelRules.canResume(true,true,true,false),"no route");
        for(int width:new int[]{280,302,342,393,582,822})for(float scale:new float[]{1f,1.3f,1.8f,2f}){
            int content=width-68,controls=CookingPanelRules.controls(content,scale);
            check(controls>=48&&content-controls>=48,"touch target "+width+"/"+scale);
            check(CookingPanelRules.height(width,scale)>=66,"panel height "+width+"/"+scale);
        }
        check(CookingState.position(Arrays.asList("a","b","c"),"c",Collections.singleton("a"))==2,"return saved step not timer step");
        System.out.println("TZ13 CookingPanelRules: "+checks+" checks PASS");
    }
}
