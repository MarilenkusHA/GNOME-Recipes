package home.gnome.chef;

import java.util.*;

/** Presentation rules only. ChefTimers remains the only source of time and state. */
final class PhotoTimerState {
    private PhotoTimerState(){}
    static final int[] SEGMENTS={0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f};
    enum Action { START, PAUSE, RESUME, ACKNOWLEDGE, NONE }
    static Action action(CookingState.TimerPhase phase){
        switch(phase){
            case IDLE:return Action.START;
            case RUNNING:return Action.PAUSE;
            case PAUSED:return Action.RESUME;
            case EXPIRED:return Action.ACKNOWLEDGE;
            default:return Action.NONE;
        }
    }
    static long seconds(long milliseconds){
        return milliseconds<=0?0:milliseconds/1000+(milliseconds%1000==0?0:1);
    }
    static String time(long millis){
        long s=seconds(millis);
        return s>=3600?String.format(Locale.ROOT,"%02d:%02d:%02d",s/3600,s/60%60,s%60)
                :String.format(Locale.ROOT,"%02d:%02d",s/60,s%60);
    }
    static boolean longBody(CookingState.TimerPhase phase,long configuredMillis,long durationMillis,long remainingMillis){
        long duration=phase==CookingState.TimerPhase.IDLE?configuredMillis:
                durationMillis>0?Math.max(durationMillis,remainingMillis):Math.max(configuredMillis,remainingMillis);
        return seconds(duration)>=3600;
    }
    static final class Size{
        final int width,height;
        Size(int width,int height){this.width=width;this.height=height;}
    }
    // Preserve the artwork aspect ratio. Short body is approximately 40% on normal phones.
    // Narrow layouts make the right-hand touch target >=48dp a higher priority.
    static Size size(int availableDp,boolean longBody){
        int available=Math.max(1,availableDp-12);
        int shortWidth=Math.min(available,Math.max(144,Math.round(availableDp*.40f)));
        float ratio=longBody?907f/233:584f/230;
        int height=Math.max(48,Math.round(shortWidth*230f/584));
        int width=longBody?Math.min(available,Math.round(height*ratio)):shortWidth;
        return new Size(width,height);
    }
    static int buttonTouchWidth(int width,float density,boolean longBody){
        return Math.min(width,Math.max(Math.round(48*density),Math.round(width*(longBody?.23f:.32f))));
    }
    static boolean visible(CookingState.TimerPhase phase){return phase!=CookingState.TimerPhase.ACKNOWLEDGED;}
    static Set<String> expired(Map<String,CookingState.TimerPhase> states){
        Set<String> out=new LinkedHashSet<>();for(Map.Entry<String,CookingState.TimerPhase> e:states.entrySet())if(e.getValue()==CookingState.TimerPhase.EXPIRED)out.add(e.getKey());return out;
    }
    static String select(Map<String,CookingState.TimerPhase> states,String preferred,Set<String> previouslyExpired){
        // A newly expired timer is surfaced. At first render the explicit notification target wins.
        if(previouslyExpired!=null)for(String key:expired(states))if(!previouslyExpired.contains(key))return key;
        if(preferred!=null&&states.containsKey(preferred)&&visible(states.get(preferred)))return preferred;
        for(CookingState.TimerPhase phase:new CookingState.TimerPhase[]{CookingState.TimerPhase.EXPIRED,CookingState.TimerPhase.RUNNING,CookingState.TimerPhase.PAUSED,CookingState.TimerPhase.IDLE})
            for(Map.Entry<String,CookingState.TimerPhase> e:states.entrySet())if(e.getValue()==phase)return e.getKey();
        return "";
    }
    static int pending(Map<String,CookingState.TimerPhase> states){
        int n=0;for(CookingState.TimerPhase p:states.values())if(visible(p))n++;return n;
    }
    static boolean animateWatch(boolean launch,boolean running,boolean enabled){return launch&&running&&enabled;}
}
