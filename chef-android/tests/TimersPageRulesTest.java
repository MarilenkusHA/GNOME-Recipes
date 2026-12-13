package home.gnome.chef;

import java.util.*;

public final class TimersPageRulesTest {
    private static int checks;
    private static void check(boolean value,String label){checks++;if(!value)throw new AssertionError(label);}
    private static TimersPageRules.Entry entry(String key,long end,long left,long total,boolean paused,boolean ack){
        return new TimersPageRules.Entry(key,end,left,total,paused,ack);
    }
    public static void main(String[] args){
        long now=100000;
        TimersPageRules.Entry running=entry("r",now+5000,5000,10000,false,false);
        TimersPageRules.Entry paused=entry("p",now+7000,7000,10000,true,false);
        TimersPageRules.Entry expired=entry("e",now,0,10000,false,false);
        TimersPageRules.Entry newer=entry("e2",now+1,0,10000,false,false);
        TimersPageRules.Entry done=entry("d",now,0,10000,false,true);
        TimersPageRules.Entry none=entry("missing",0,0,0,false,false);
        check(running.phase==CookingState.TimerPhase.RUNNING,"running");
        check(paused.phase==CookingState.TimerPhase.PAUSED,"paused");
        check(entry("p",now+7000,7000,10000,false,false).phase==CookingState.TimerPhase.RUNNING,"resume");
        check(expired.pending()&&expired.phase==CookingState.TimerPhase.EXPIRED,"no automatic history");
        check(!done.pending()&&done.phase==CookingState.TimerPhase.ACKNOWLEDGED,"acknowledge");
        check(!none.pending(),"no phantom card");
        List<TimersPageRules.Entry> order=TimersPageRules.pending(Arrays.asList(paused,running,done,expired,newer,none,
                entry("soon",now+1000,1000,1000,false,false)));
        check(order.size()==5,"pending count");
        check(order.get(0)==newer&&order.get(1)==expired,"multiple expirations newest first");
        check(order.get(2).key.equals("soon")&&order.get(3)==running&&order.get(4)==paused,"sorting");
        check(TimersPageRules.recordable(now,0)&&!TimersPageRules.recordable(now,now),"history idempotence");
        check(TimersPageRules.recordable(now+1,now),"later completion");
        check(!TimersPageRules.historyId("e",now).equals(TimersPageRules.historyId("e",now+1)),"repeat independent");
        check(TimersPageRules.visibleHistory(4,false)==2&&TimersPageRules.visibleHistory(4,true)==4,"history expand/collapse");
        check(TimersPageRules.visibleHistory(0,false)==0,"clear history");
        check(entry("manual-test",now+1000,1000,1000,false,false).pending(),"standalone");
        check(CookingState.canOpenTimer(5,5,true)&&!CookingState.canOpenTimer(6,5,true)&&!CookingState.canOpenTimer(5,5,false),"specific step only, no route mutation");
        check(CookingState.remaining(now+10000,null,now+3000)==7000&&CookingState.remaining(now+10000,5000L,now+50000)==5000,"restoration");
        check(entry("long",now+3601000,1000,3601000,false,false).longer(),"stable long body");
        check(PhotoTimerState.time(3601000).equals("01:00:01"),"hour digits");
        check(TimersPageRules.duration(168,0,0)==TimersPageRules.MAX_MILLIS,"max duration");
        check(TimersPageRules.duration(0,0,1)==1000,"min duration");
        for(long[] v:new long[][]{{0,0,0},{168,0,1},{0,60,0},{0,0,-1}}){
            boolean rejected=false;try{TimersPageRules.duration(v[0],v[1],v[2]);}catch(IllegalArgumentException e){rejected=true;}check(rejected,"bad duration");
        }
        for(int w:new int[]{320,360,390,412,600,840})for(float scale:new float[]{1,1.3f,2})for(boolean longer:new boolean[]{false,true}){
            TimersPageRules.Layout fit=new TimersPageRules.Layout(w-18,scale,longer);
            check(fit.clockWidth<=w-18-24&&fit.clockHeight>=48,"clock fits "+w);
            check(fit.stacked||w-18-24-fit.image-fit.clockWidth-16>=108,"copy column fits "+w);
            if(scale>1.18f)check(fit.stacked,"large font layout");
        }
        System.out.println("PASS "+checks+" timer page rules");
    }
}
