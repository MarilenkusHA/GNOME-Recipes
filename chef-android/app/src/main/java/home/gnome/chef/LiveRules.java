package home.gnome.chef;
import java.util.Locale;

final class LiveRules {
    static final long LIMIT=300000;
    static final int RING=0, QUIET=1, RUN=2, PAUSE=3;
    static boolean banner(String page){
        return !("home".equals(page)||"timers".equals(page)||"cook".equals(page)||"cookTimer".equals(page));
    }
    static int state(long end,long now,boolean paused){
        return paused?PAUSE:end>now?RUN:now-end<LIMIT?RING:QUIET;
    }
    static boolean accepts(String current,String token,boolean closed){
        return !closed && current!=null && current.equals(token);
    }
    static String time(long millis){
        long s=(Math.max(0,millis)+999)/1000;
        return s>=3600?String.format(Locale.ROOT,"%dч%02dм",s/3600,s/60%60):
            String.format(Locale.ROOT,"%02d:%02d",s/60,s%60);
    }
    static int order(int a,int b,long x,long y,String k,String l){
        if(a!=b)return Integer.compare(a,b);
        return x==y?k.compareTo(l):Long.compare(x,y);
    }
}
