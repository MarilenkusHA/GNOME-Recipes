package home.gnome.chef;
import android.content.SharedPreferences;
import java.util.*;
import org.json.JSONObject;

/** Applies a validated transition atomically; does not rewrite unrelated preferences. */
final class CookingSessionPrefs {
    private final SharedPreferences prefs;
    CookingSessionPrefs(SharedPreferences prefs){this.prefs=prefs;}
    Map<String,?> state(){return prefs.getAll();}
    // Parsed records are cached by their persisted raw value; mutations invalidate automatically.
    private final Map<Integer,String> rawCache=new HashMap<>();
    private final Map<Integer,JSONObject> recordCache=new HashMap<>(),recipeCache=new HashMap<>();
    boolean has(int id){return id>0&&(prefs.getInt("cooking:recipe",-1)==id||prefs.contains(CookingSessions.key(id)));}
    JSONObject record(int id){
        Object value=prefs.getAll().get(CookingSessions.key(id));
        String raw=value instanceof String?(String)value:null;
        if(raw==null){rawCache.remove(id);recordCache.remove(id);recipeCache.remove(id);return null;}
        if(!raw.equals(rawCache.get(id))){
            JSONObject record=CookingSessions.record(Collections.singletonMap(CookingSessions.key(id),raw),id);
            rawCache.put(id,raw);recordCache.put(id,record);recipeCache.put(id,CookingSessions.snapshot(record));
        }return recordCache.get(id);
    }
    JSONObject recipe(int id){record(id);return recipeCache.get(id);}
    Object field(int id,String key){
        if(prefs.getInt("cooking:recipe",-1)==id)return prefs.getAll().get(key);
        JSONObject r=record(id);return r==null?null:r.optJSONObject("fields").opt(key);
    }
    Object setting(int id,String key,Object fallback){
        JSONObject r=record(id);if(r==null)return fallback;
        Object v=r.optJSONObject("settings").opt(key);return v==null||v==JSONObject.NULL?fallback:v;
    }
    private interface Transition { boolean run(Map<String,Object> state); }
    private boolean transact(Transition transition){
        Map<String,?> before=prefs.getAll();Map<String,Object> after=new HashMap<>(before);
        if(!transition.run(after))return false;
        SharedPreferences.Editor edit=prefs.edit();boolean changed=false;
        for(String k:before.keySet())if(!after.containsKey(k)){edit.remove(k);changed=true;}
        for(Map.Entry<String,Object> e:after.entrySet()){
            String k=e.getKey();Object value=e.getValue();if(Objects.equals(before.get(k),value))continue;
            if(value instanceof String)edit.putString(k,(String)value);
            else if(value instanceof Integer)edit.putInt(k,(Integer)value);
            else if(value instanceof Long)edit.putLong(k,(Long)value);
            else if(value instanceof Boolean)edit.putBoolean(k,(Boolean)value);
            else return false;
            changed=true;
        }return !changed||edit.commit();
    }
    private String token(){return UUID.randomUUID().toString();}
    boolean checkpoint(JSONObject recipe,boolean touch,boolean migrate){return transact(p->CookingSessions.checkpoint(p,recipe,System.currentTimeMillis(),token(),touch,migrate));}
    boolean activate(int recipe,JSONObject current){return transact(p->CookingSessions.activate(p,recipe,current,System.currentTimeMillis(),token()));}
    boolean prepareNew(int recipe,JSONObject current){return transact(p->CookingSessions.prepareNew(p,recipe,current,System.currentTimeMillis(),token()));}
    String finish(int recipe,String expected,JSONObject current,boolean cooked){
        String[] result={null};return transact(p->{result[0]=CookingSessions.finish(p,recipe,expected,current,System.currentTimeMillis(),token(),cooked);return result[0]!=null;})?result[0]:null;
    }
}
