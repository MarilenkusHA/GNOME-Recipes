package home.gnome.chef;
import java.util.*;
public final class PhotoTimerStateTest{
    static int count;static void check(boolean yes,String label){count++;if(!yes)throw new AssertionError(label);}
    static void same(Object a,Object b,String label){check(Objects.equals(a,b),label+": "+a+" != "+b);}
    public static void main(String[] args){
        CookingState.TimerPhase idle=CookingState.TimerPhase.IDLE,running=CookingState.TimerPhase.RUNNING,paused=CookingState.TimerPhase.PAUSED,expired=CookingState.TimerPhase.EXPIRED,ack=CookingState.TimerPhase.ACKNOWLEDGED;
        same(PhotoTimerState.action(idle),PhotoTimerState.Action.START,"idle");
        same(PhotoTimerState.action(running),PhotoTimerState.Action.PAUSE,"running");
        same(PhotoTimerState.action(paused),PhotoTimerState.Action.RESUME,"paused");
        same(PhotoTimerState.action(expired),PhotoTimerState.Action.ACKNOWLEDGE,"expired");
        same(PhotoTimerState.action(ack),PhotoTimerState.Action.NONE,"ack");
        same(PhotoTimerState.time(0),"00:00","zero");same(PhotoTimerState.time(-1),"00:00","negative");
        same(PhotoTimerState.time(1),"00:01","ceil");same(PhotoTimerState.time(600000),"10:00","ten minutes");
        same(PhotoTimerState.time(3599000),"59:59","short last");same(PhotoTimerState.time(3599999),"01:00:00","ceil boundary");
        same(PhotoTimerState.time(3600000),"01:00:00","hour");same(PhotoTimerState.time(5400000),"01:30:00","bread");
        same(PhotoTimerState.time(604800000),"168:00:00","seven days");
        check(PhotoTimerState.longBody(idle,5400000,0,0),"long idle");
        check(PhotoTimerState.longBody(running,5400000,5400000,3599000),"long below hour");
        check(PhotoTimerState.longBody(paused,5400000,5400000,3000),"long paused");
        check(PhotoTimerState.longBody(expired,5400000,5400000,0),"long expired");
        check(!PhotoTimerState.longBody(idle,600000,5400000,0),"stale previous duration ignored");
        check(PhotoTimerState.longBody(running,600000,0,5400000),"old deadline restoration");
        check(PhotoTimerState.longBody(running,600000,3700000,1000),"extension retains long");
        check(CookingState.remaining(10000,null,4000)==6000&&CookingState.remaining(10000,3000L,50000)==3000,"real deadline and paused restore");
        Map<String,CookingState.TimerPhase> states=new LinkedHashMap<>();states.put("a",idle);states.put("b",running);states.put("c",expired);
        same(PhotoTimerState.select(states,"",null),"c","expired priority");
        same(PhotoTimerState.select(states,"b",null),"b","notification exact");
        same(PhotoTimerState.select(states,"b",Collections.emptySet()),"c","new expiry visible");
        same(PhotoTimerState.select(states,"b",Collections.singleton("c")),"b","explicit choice stays");
        same(PhotoTimerState.pending(states),3,"multi count");states.put("c",ack);
        same(PhotoTimerState.select(states,"c",Collections.singleton("c")),"b","ack hides and selects next");
        same(PhotoTimerState.pending(states),2,"one acknowledged");
        states.put("a",ack);states.put("b",ack);
        same(PhotoTimerState.select(states,"b",Collections.emptySet()),"","hide all");same(PhotoTimerState.pending(states),0,"empty");
        check(PhotoTimerState.animateWatch(true,true,true),"launch");check(!PhotoTimerState.animateWatch(true,true,false),"animations disabled");
        check(!PhotoTimerState.animateWatch(false,true,true),"restore not replay");check(!PhotoTimerState.animateWatch(true,false,true),"no animation without timer");
        for(int dp:new int[]{320,360,390,412,600}){
            int photo=dp-18;
            PhotoTimerState.Size a=PhotoTimerState.size(photo,false),b=PhotoTimerState.size(photo,true);
            check(a.width<=photo-12&&b.width<=photo-12,"fits "+dp);
            check(a.height>=48&&b.height>=48,"touch height "+dp);
            check(PhotoTimerState.buttonTouchWidth(a.width,1,false)>=48&&PhotoTimerState.buttonTouchWidth(b.width,1,true)>=48,"touch width "+dp);
            check(b.width>a.width,"long body "+dp);
            check(a.width-PhotoTimerState.buttonTouchWidth(a.width,1,false)<=Math.round(a.width*.682f),"full short button target "+dp);
            check(b.width-PhotoTimerState.buttonTouchWidth(b.width,1,true)<=Math.round(b.width*.783f),"full long button target "+dp);
            check(Math.abs(b.width/(double)b.height-907.0/233)<.08,"long aspect "+dp);
            if(dp>=390)check(a.width/(double)photo>=.38&&a.width/(double)photo<=.42,"short width "+dp);
        }
        same(PhotoTimerState.SEGMENTS[0],0x3f,"zero segments");same(PhotoTimerState.SEGMENTS[8],0x7f,"all segments");
        same(new HashSet<Integer>(){{for(int n:PhotoTimerState.SEGMENTS)add(n);}}.size(),10,"distinct digits");
        System.out.println("PASS PhotoTimerStateTest: "+count+" assertions");
    }
}
