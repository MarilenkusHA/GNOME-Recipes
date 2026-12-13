package home.gnome.chef;
import android.content.SharedPreferences;
import java.util.*;
import org.json.JSONObject;

/** Applies a validated transition atomically; does not rewrite unrelated preferences. */
final class CookingSessionPrefs {
    private final SharedPreferences prefs;
    CookingSessionPrefs(SharedPreferences prefs){this.prefs=prefs;}
    Map<String,?> state(){return prefs.getAll();}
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
