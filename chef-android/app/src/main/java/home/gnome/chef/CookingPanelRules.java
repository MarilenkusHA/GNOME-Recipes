package home.gnome.chef;

/** Presentation and routing only. No timer, scheduler, preference writes, or session creation. */
final class CookingPanelRules {
    private CookingPanelRules(){}
    enum Destination { COOK, TIMERS, QUIET, CHOOSE }
    static Destination timer(String session,String timerSession,int owner,boolean recipeAvailable,boolean routeReady){
        return owner>0&&session!=null&&!session.isEmpty()&&session.equals(timerSession)&&recipeAvailable&&routeReady?Destination.COOK:Destination.TIMERS;
    }
    static Destination central(int pending,int sessions,Destination single){
        if(pending>1)return Destination.TIMERS;
        if(pending==1)return single==Destination.COOK?Destination.COOK:Destination.TIMERS;
        return sessions>1?Destination.CHOOSE:sessions==1?Destination.COOK:Destination.QUIET;
    }
    static int height(int width,float scale){
        return Math.max(width<340?80:66,Math.round(66*Math.max(1f,Math.min(scale,2f))));
    }
    static int controls(int width,float scale){
        // Reserve the same two target widths in every timer phase.
        return Math.min(Math.max(48,width-48),Math.max(48,Math.min(Math.round(116*Math.max(1f,Math.min(scale,1.35f))),Math.round(width*.44f))));
    }
    static boolean stackedControl(int controlWidth,float scale){return controlWidth<Math.round(109*Math.max(1f,Math.min(scale,1.35f)));}
    static boolean repeatAllowed(CookingState.TimerPhase phase,boolean explicit,boolean sameRun,boolean sameOwner){
        return explicit&&sameRun&&sameOwner&&phase==CookingState.TimerPhase.ACKNOWLEDGED;
    }
    static boolean canResume(boolean available,boolean sameSession,boolean lockedOrSingle,boolean hasSteps){
        return available&&sameSession&&lockedOrSingle&&hasSteps;
    }
}
