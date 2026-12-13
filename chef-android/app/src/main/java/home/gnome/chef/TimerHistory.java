package home.gnome.chef;

import android.content.SharedPreferences;
import org.json.*;
import java.util.*;

/** Confirmed completion snapshots, independent from the persisted cooking timer. */
final class TimerHistory {
    private static final String PREFIX="timer:history:";
    private static final String RECORDED="timer:history-recorded:";
    private TimerHistory(){}
    static final class Record {
        final String id,key,label;
        final int recipe;
        final long end;
        Record(String id,String key,String label,int recipe,long end){
            this.id=id;this.key=key;this.label=label;this.recipe=recipe;this.end=end;
        }
    }
    // Called in the SAME preference transaction as acknowledgement, from every entry point.
    static void record(SharedPreferences prefs,SharedPreferences.Editor edit,String key){
        long end=prefs.getLong("timer:end:"+key,0);
        if(!TimersPageRules.recordable(end,prefs.getLong(RECORDED+key,0)))return;
        JSONObject data=new JSONObject();
        try{
            data.put("key",key).put("end",end).put("label",prefs.getString("timer:label:"+key,"Кухонный таймер"))
                .put("recipe",prefs.getInt("timer:recipe:"+key,-1));
        }catch(JSONException impossible){throw new IllegalStateException(impossible);}
        edit.putString(PREFIX+TimersPageRules.historyId(key,end),data.toString()).putLong(RECORDED+key,end);
    }
    static List<Record> read(SharedPreferences prefs){
        // Import acknowledged timers from older releases once, never resurrect cleared history.
        Map<String,?> snapshot=prefs.getAll();
        SharedPreferences.Editor migration=null;
        for(Map.Entry<String,?> e:snapshot.entrySet())if(e.getKey().startsWith("timer:acknowledged:")&&Boolean.TRUE.equals(e.getValue())){
            String key=e.getKey().substring("timer:acknowledged:".length());
            long end=prefs.getLong("timer:end:"+key,0);
            if(end>0&&end<=System.currentTimeMillis()&&TimersPageRules.recordable(end,prefs.getLong(RECORDED+key,0))){
                if(migration==null)migration=prefs.edit();record(prefs,migration,key);
            }
        }
        if(migration!=null){migration.apply();snapshot=prefs.getAll();}
        ArrayList<Record> result=new ArrayList<>();
        for(Map.Entry<String,?> e:snapshot.entrySet())if(e.getKey().startsWith(PREFIX)&&e.getValue() instanceof String){
            try{
                JSONObject o=new JSONObject((String)e.getValue());
                long end=o.getLong("end");String key=o.getString("key");
                if(end>0&&!key.isEmpty())result.add(new Record(e.getKey().substring(PREFIX.length()),key,
                    o.optString("label","Кухонный таймер"),o.optInt("recipe",-1),end));
            }catch(JSONException ignored){}
        }
        result.sort((a,b)->{int cmp=Long.compare(b.end,a.end);return cmp==0?a.id.compareTo(b.id):cmp;});
        return result;
    }
    static void clear(SharedPreferences prefs){
        SharedPreferences.Editor edit=prefs.edit();
        for(Record record:read(prefs))edit.remove(PREFIX+record.id);
        // Keep RECORDED markers and every timer:end, timer:acknowledged and cooking/step key.
        edit.apply();
    }
}
