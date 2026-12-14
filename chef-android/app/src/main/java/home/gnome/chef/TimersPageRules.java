package home.gnome.chef;

import java.util.*;

/** A projection of ChefTimers, never a second countdown or alarm. */
final class TimersPageRules {
    private TimersPageRules() {}
    static final long MAX_MILLIS=604800000L;
    static final int HISTORY_PREVIEW=2;
    static final class Entry {
        final String key;
        final long end,left,total;
        final CookingState.TimerPhase phase;
        Entry(String key,long end,long left,long total,boolean paused,boolean acknowledged) {
            this.key=key;this.end=end;this.left=left;this.total=total;
            phase=CookingState.phase(end>0,paused,left,acknowledged,false);
        }
        boolean pending(){return phase==CookingState.TimerPhase.EXPIRED||CookingState.active(phase);}
        boolean longer(){return PhotoTimerState.longBody(phase,0,total,left);}
    }
    static int rank(CookingState.TimerPhase p){
        switch(p){case EXPIRED:return 0;case RUNNING:return 1;case PAUSED:return 2;default:return 3;}
    }
    static List<Entry> pending(Collection<Entry> all){
        List<Entry> result=new ArrayList<>();
        for(Entry e:all)if(e.pending())result.add(e);
        result.sort((a,b)->{
            int cmp=Integer.compare(rank(a.phase),rank(b.phase));if(cmp!=0)return cmp;
            if(a.phase==CookingState.TimerPhase.EXPIRED)cmp=Long.compare(b.end,a.end);
            else if(a.phase==CookingState.TimerPhase.RUNNING)cmp=Long.compare(a.end,b.end);
            else cmp=Long.compare(a.left,b.left);
            return cmp==0?a.key.compareTo(b.key):cmp;
        });
        return result;
    }
    static String historyId(String key,long end){return key+":"+end;}
    static boolean recordable(long end,long recorded){return end>0&&end!=recorded;}
    static int visibleHistory(int count,boolean expanded){return expanded?count:Math.min(count,HISTORY_PREVIEW);}
    static long duration(long hours,long minutes,long seconds){
        if(hours<0||hours>168||minutes<0||minutes>59||seconds<0||seconds>59)throw new IllegalArgumentException();
        long result=(hours*3600+minutes*60+seconds)*1000;
        if(result<1000||result>MAX_MILLIS)throw new IllegalArgumentException();
        return result;
    }
    static final class Layout {
        final int image,clockWidth,clockHeight;
        final boolean stacked;
        Layout(int available,float fontScale,boolean longer){
            int room=Math.max(1,available-24);
            image=available>=560?96:available>=380?76:64;
            clockWidth=Math.min(room,longer?(available>=560?245:220):(available>=560?172:148));
            clockHeight=Math.max(48,Math.round(clockWidth*(longer?233f/907:230f/584)));
            stacked=fontScale>1.18f||room-image-clockWidth-16<108;
        }
    }
}
