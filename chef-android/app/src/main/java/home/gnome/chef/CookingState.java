package home.gnome.chef;
import java.util.*;
import org.json.*;

/** Pure UI/session rules. No independent clock, persistence or alarm scheduler. */
final class CookingState {
    private CookingState(){}
    enum TimerPhase { IDLE, RUNNING, PAUSED, EXPIRED, ACKNOWLEDGED }
    static long remaining(long end,Long paused,long now){return Math.max(0,paused==null?end-now:paused);}
    static int progress(long left,long total){return left<=0?0:total<=0?10000:(int)Math.max(0,Math.min(10000,Math.round(10000.0*left/total)));}
    static TimerPhase phase(boolean exists,boolean paused,long left,boolean acknowledged,boolean stale){
        if(!exists||stale)return TimerPhase.IDLE;
        if(left<=0)return acknowledged?TimerPhase.ACKNOWLEDGED:TimerPhase.EXPIRED;
        return paused?TimerPhase.PAUSED:TimerPhase.RUNNING;
    }
    static boolean stale(long end,long left,long sessionStart){return end>0&&left<=0&&sessionStart>0&&end<sessionStart;}
    static boolean canAcknowledge(boolean exists,long left){return exists&&left<=0;}
    static boolean active(TimerPhase p){return p==TimerPhase.RUNNING||p==TimerPhase.PAUSED;}
    static boolean canStart(TimerPhase p){return p==TimerPhase.IDLE;}
    static int position(List<String> ids,String focused,Set<String> completed){
        if(ids.isEmpty())return -1;int i=ids.indexOf(focused);
        if(i>=0)return i;
        for(i=0;i<ids.size();i++)if(!completed.contains(ids.get(i)))return i;
        return ids.size()-1;
    }
    static int target(int current,int count,int delta){
        if(count<=0||current<0||current>=count)return -1;
        return Math.max(0,Math.min(count-1,current+delta));
    }
    static boolean last(int position,int count){return count>0&&position==count-1;}
    static boolean canOpenTimer(int activeRecipe,int timerRecipe,boolean stepVisible){
        return activeRecipe==timerRecipe&&timerRecipe>0&&stepVisible;
    }
    static String character(String type){
        switch(type){
            case "warning":return "warning.png";
            case "waiting":return "waiting.webp";
            case "success":return "success.webp";
            default:return "tip.webp";
        }
    }
    static String heading(String type){
        switch(type){
            case "warning":return "Обрати внимание";
            case "waiting":return "Пока ждём";
            case "success":return "Отлично получилось!";
            default:return "Совет Гнома";
        }
    }
    static final class Advice {
        final String type,text;
        Advice(String type,String text){this.type=type;this.text=text;}
    }
    private static void adviceValue(List<Advice> out,Object value,JSONObject selection,boolean success){
        if(value instanceof JSONArray){
            JSONArray a=(JSONArray)value;for(int i=0;i<a.length();i++)adviceValue(out,a.opt(i),selection,success);
            return;
        }
        if(!(value instanceof JSONObject))return;
        JSONObject a=(JSONObject)value;
        if(a.optBoolean("disabled")||!RecipeMethodGroups.matches(a,selection))return;
        String type=a.optString("type"),text=a.isNull("text")?"":a.optString("text").trim();
        if(text.isEmpty()||success&&!"success".equals(type)||!success&&!Arrays.asList("tip","warning","waiting").contains(type))return;
        if(out.stream().noneMatch(x->x.type.equals(type)&&x.text.equals(text)))out.add(new Advice(type,text));
    }
    private static void addLevel(List<Advice> out,JSONObject source,String legacy,JSONObject selected){
        if(source==null)return;
        if(source.has("advice"))adviceValue(out,source.opt("advice"),selected,false);
        else{
            String text=source.isNull(legacy)?"":source.optString(legacy).trim();
            if(!text.isEmpty()&&out.stream().noneMatch(x->x.text.equals(text)))out.add(new Advice("tip",text));
        }
    }
    static List<Advice> advice(JSONObject recipe,JSONObject step,JSONObject selection){
        ArrayList<Advice> out=new ArrayList<>(),general=new ArrayList<>();addLevel(out,step,"tip",selection);addLevel(general,recipe,"recipeTip",selection);
        boolean individual=out.stream().anyMatch(x->x.type.equals("tip"));
        for(Advice x:general)if((!individual||!x.type.equals("tip"))&&out.stream().noneMatch(y->y.type.equals(x.type)&&y.text.equals(x.text)))out.add(x);
        // Keep all actual advice, warnings first; never replace warning with timer status.
        out.sort(Comparator.comparingInt(a->a.type.equals("warning")?0:a.type.equals("tip")?1:2));
        return out;
    }
    static List<Advice> success(JSONObject recipe,JSONObject selected){
        ArrayList<Advice> out=new ArrayList<>();adviceValue(out,recipe.opt("successAdvice"),selected,true);return out;
    }
    static List<Integer> timerIndices(JSONObject step,JSONObject selected){
        ArrayList<Integer> out=new ArrayList<>();
        if(!RecipeMethodGroups.actionable(step))return out;
        JSONArray ts=step.optJSONArray("timers");
        for(int i=0;ts!=null&&i<ts.length();i++){
            JSONObject t=ts.optJSONObject(i);if(t!=null&&t.optInt("minSeconds")>0&&RecipeMethodGroups.matches(t,selected))out.add(i);
        }
        return out;
    }
    static List<JSONObject> included(List<JSONObject> logical,String ownerId){
        ArrayList<JSONObject> out=new ArrayList<>();
        for(JSONObject s:logical){
            JSONObject timing=s.optJSONObject("timing");
            if(timing!=null&&"included".equals(timing.optString("mode"))&&ownerId.equals(timing.optString("includedIn")))out.add(s);
        }
        return out;
    }
}
