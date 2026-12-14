package home.gnome.chef;
import java.util.*;
import org.json.*;

/** One record per recipe. Legacy cooking:* is the selected record's working projection.
 * Timer state stays in the existing timer:* keys; session IDs establish ownership. */
final class CookingSessions {
    static final String PREFIX="cookingSession:v1:", ID="cooking:sessionId", LAST="cooking:lastActive";
    private CookingSessions(){}
    static String key(int recipe){return PREFIX+recipe;}
    static int integer(Object v,int fallback){return v instanceof Number?((Number)v).intValue():fallback;}
    static long number(Object v,long fallback){return v instanceof Number?((Number)v).longValue():fallback;}
    static String string(Object v,String fallback){return v instanceof String?(String)v:fallback;}
    static int current(Map<String,?> p){return integer(p.get("cooking:recipe"),-1);}
    static JSONObject json(Object v){try{return new JSONObject(string(v,"{}"));}catch(JSONException bad){return new JSONObject();}}
    static boolean has(Map<String,?> p,int recipe){return recipe>0&&(current(p)==recipe||p.containsKey(key(recipe)));}
    static JSONObject record(Map<String,?> p,int recipe){
        JSONObject r=json(p.get(key(recipe)));
        JSONObject fields=r.optJSONObject("fields");
        if(recipe<=0||r.optInt("version")!=1||r.optInt("recipe")!=recipe||r.optString("id").isEmpty()||fields==null||
                r.optJSONObject("settings")==null||r.optJSONObject("steps")==null)return null;
        return fields.optInt("cooking:recipe",-1)==recipe&&r.optString("id").equals(fields.optString(ID))&&snapshot(r)!=null?r:null;
    }
    static JSONObject snapshot(JSONObject r){
        if(r==null||r.optJSONObject("fields")==null)return null;
        JSONObject s=json(r.optJSONObject("fields").opt("cooking:recipeSnapshot"));
        return s.optInt("id",-1)==r.optInt("recipe",-2)?s:null;
    }
    static Object field(Map<String,?> p,int recipe,String name){
        if(current(p)==recipe)return p.get(name);
        JSONObject r=record(p,recipe);return r==null?null:r.optJSONObject("fields").opt(name);
    }
    static Object setting(Map<String,?> p,int recipe,String name,Object fallback){
        JSONObject r=record(p,recipe);if(r==null)return fallback;
        Object v=r.optJSONObject("settings").opt(name);return v==null||v==JSONObject.NULL?fallback:v;
    }
    static String sessionId(Map<String,?> p,int recipe){return string(field(p,recipe,ID),"");}
    static Set<String> stepIds(JSONObject recipe){
        Set<String> out=new LinkedHashSet<>();if(recipe==null)return out;
        JSONArray groups=MethodDialogRules.stepGroups(recipe);
        for(int i=0;groups!=null&&i<groups.length();i++){
            JSONObject g=groups.optJSONObject(i);JSONArray steps=g==null?null:g.optJSONArray("steps");
            for(int j=0;steps!=null&&j<steps.length();j++){
                JSONObject step=steps.optJSONObject(j);if(step!=null&&!step.optString("id").isEmpty())out.add(step.optString("id"));
            }
        }return out;
    }
    static String stepOf(String key){int index=key.lastIndexOf(':');return index<0?"":key.substring(0,index);}
    static boolean owns(Map<String,?> p,String timer,int recipe){
        String id=sessionId(p,recipe);
        return recipe>0&&!id.isEmpty()&&integer(p.get("timer:recipe:"+timer),-1)==recipe&&id.equals(p.get("timer:session:"+timer));
    }
    static CookingPanelRules.Destination route(Map<String,?> p,String timer,boolean available,boolean ready){
        int owner=integer(p.get("timer:recipe:"+timer),-1);
        boolean saved=record(p,owner)!=null;
        return CookingPanelRules.timer(sessionId(p,owner),string(p.get("timer:session:"+timer),""),owner,available,saved&&ready);
    }
    static boolean canStartTimer(Map<String,?> p,String key,int owner){
        if(owner<=0)return !p.containsKey("timer:end:"+key);
        if(current(p)!=owner||record(p,owner)==null||sessionId(p,owner).isEmpty())return false;
        return number(p.get("timer:end:"+key),0)<=0||Boolean.TRUE.equals(p.get("timer:acknowledged:"+key));
    }
    static boolean pendingFor(Map<String,?> p,int recipe){
        for(String k:p.keySet())if(k.startsWith("timer:end:")){
            String timer=k.substring(10);
            if(integer(p.get("timer:recipe:"+timer),-1)==recipe&&number(p.get(k),0)>0&&!Boolean.TRUE.equals(p.get("timer:acknowledged:"+timer)))return true;
        }return false;
    }
    static List<String> pendingKeys(Map<String,?> p,int recipe,String step){
        List<String> result=new ArrayList<>();
        for(String key:ownedTimers(p,recipe)){
            if(step!=null&&!step.equals(stepOf(key)))continue;
            if(!Boolean.TRUE.equals(p.get("timer:acknowledged:"+key)))result.add(key);
        }
        return result;
    }
    static List<String> ownedTimers(Map<String,?> p,int recipe){
        List<String> keys=new ArrayList<>();for(String k:p.keySet())if(k.startsWith("timer:end:")&&owns(p,k.substring(10),recipe))keys.add(k.substring(10));return keys;
    }
    static List<Integer> ids(Map<String,?> p){
        List<Integer> result=new ArrayList<>();
        for(String k:p.keySet())if(k.startsWith(PREFIX))try{
            int id=Integer.parseInt(k.substring(PREFIX.length()));if(record(p,id)!=null)result.add(id);
        }catch(NumberFormatException ignored){}
        result.sort((a,b)->{int cmp=Long.compare(number(field(p,b,LAST),0),number(field(p,a,LAST),0));return cmp!=0?cmp:Integer.compare(a,b);});return result;
    }
    static boolean checkpoint(Map<String,Object> p,JSONObject fallback,long now,String newId,boolean touch,boolean migrate){
        int recipe=current(p);if(recipe<=0)return true;
        JSONObject saved=json(p.get("cooking:recipeSnapshot"));
        if(saved.optInt("id",-1)!=recipe){if(fallback==null||fallback.optInt("id",-1)!=recipe)return false;saved=fallback;}
        if(stepIds(saved).isEmpty())return false;
        String id=string(p.get(ID),"");boolean first=id.isEmpty();JSONObject previous=record(p,recipe);
        if(p.containsKey(key(recipe))&&(previous==null||!id.equals(previous.optString("id"))))return false;
        if(first){id=newId;if(id==null||id.isEmpty())return false;}
        long started=number(p.get("cooking:startedAt"),0),last=number(p.get(LAST),started>0?started:now);
        if(touch)last=now;
        try{
            JSONObject fields=new JSONObject(),settings=previous==null?new JSONObject():previous.optJSONObject("settings"),steps=new JSONObject();
            for(Map.Entry<String,Object> e:p.entrySet())if(e.getKey().startsWith("cooking:"))fields.put(e.getKey(),e.getValue());
            fields.put("cooking:recipe",recipe).put(ID,id).put(LAST,last).put("cooking:recipeSnapshot",saved.toString());
            if(previous==null){
                settings.put("base",integer(p.get("portions:base:"+recipe),saved.optInt("basePortions",0)));
                settings.put("factor",string(p.get("appliedFactor:"+recipe),"1"));
                settings.put("variant",integer(p.get("variant:"+recipe),0));
                JSONObject choices=new JSONObject();
                for(Map.Entry<String,Object> e:p.entrySet())if(e.getKey().startsWith("recipeUi:choice:"+recipe+":")&&!e.getKey().startsWith("recipeUi:choice:"+recipe+":ic1:"))choices.put(e.getKey(),e.getValue());
                settings.put("choices",choices);
                if(IngredientChoices.present(saved)){
                    JSONObject plan=fields.has("cooking:planUid")?json(fields.opt("cooking:planIngredientChoices")):null;
                    String account=string(p.get("cloud:owner"),"");
                    // During migration, an old unowned snapshot is not attributed to the current account.
                    if(!migrate){
                        JSONObject candidate=saved;
                        if(!ConditionalInstructions.validSelection(candidate,g->{
                            String key=IngredientChoices.key(recipe,account,g),value=string(p.get(key),"");
                            return plan==null?value:plan.optString(key,value);
                        }))return false;
                        settings.put("ingredientChoicesOwner",IngredientChoices.owner(account));
                        settings.put("ingredientChoicesV1",IngredientChoices.freeze(saved,account,p,plan));
                        if(CombinedRecipeRules.mixed(saved))settings.put("combinedRouteV1",CombinedRecipeRules.freeze(saved,json(fields.opt("cooking:selectedMethods")),settings.getJSONObject("ingredientChoicesV1"),settings.getString("ingredientChoicesOwner")));
                    }
                }
            }
            if(CombinedRecipeRules.mixed(saved)&&!CombinedRecipeRules.frozenValid(saved,settings,json(fields.opt("cooking:selectedMethods"))))return false;
            for(String step:stepIds(saved))steps.put(step,Boolean.TRUE.equals(p.get("step:"+step)));
            JSONObject r=new JSONObject().put("version",1).put("recipe",recipe).put("id",id).put("fields",fields).put("settings",settings).put("steps",steps);
            p.put("cooking:recipeSnapshot",saved.toString());p.put(ID,id);p.put(LAST,last);p.put(key(recipe),r.toString());
            if(record(p,recipe)==null)return false;
            if(first&&migrate&&started>0){
                Set<String> known=stepIds(saved);
                for(String k:new ArrayList<>(p.keySet()))if(k.startsWith("timer:end:")){
                    String timer=k.substring(10);long end=number(p.get(k),0),duration=number(p.get("timer:duration:"+timer),0);
                    if(!p.containsKey("timer:session:"+timer)&&integer(p.get("timer:recipe:"+timer),-1)==recipe&&known.contains(stepOf(timer))
                            &&duration>0&&end-duration>=started)p.put("timer:session:"+timer,id);
                }
            }return true;
        }catch(JSONException bad){return false;}
    }
    private static void clearProjection(Map<String,Object> p){p.keySet().removeIf(k->k.startsWith("cooking:"));}
    private static void restore(Map<String,Object> p,JSONObject r,long now,boolean touch){
        JSONObject fields=r.optJSONObject("fields"),steps=r.optJSONObject("steps");clearProjection(p);
        for(Iterator<String> it=fields.keys();it.hasNext();){
            String key=it.next();Object value=fields.opt(key);
            if(value instanceof Number){
                if(key.equals("cooking:recipe")||key.equals("cooking:methodRecipe")||key.equals("cooking:planRoute")||key.equals("cooking:planPortions")||key.equals("cooking:position"))value=((Number)value).intValue();
                else value=((Number)value).longValue();
            }
            if(value!=null&&value!=JSONObject.NULL)p.put(key,value);
        }
        for(Iterator<String> it=steps.keys();it.hasNext();){String key=it.next();p.put("step:"+key,steps.optBoolean(key));}
        if(touch)p.put(LAST,now);
    }
    // A corrupt selected record must not block an independently valid dish. Preserve the
    // raw record and working projection for explicit recovery; never guess its identity.
    static String recoveryKey(int recipe){return "cookingRecovery:v1:"+recipe;}
    private static boolean preserveDamagedProjection(Map<String,Object> p){
        int id=current(p);
        if(id<=0||!p.containsKey(key(id))||record(p,id)!=null)return false;
        try{
            JSONObject copy=new JSONObject();
            for(String k:p.keySet())if(k.startsWith("cooking:")||k.startsWith("step:"+id+"-"))copy.put(k,p.get(k));
            String backup=recoveryKey(id);
            if(p.containsKey(backup)&&!PersonalWorkshop.same(json(p.get(backup)),copy))return false;
            p.put(backup,copy.toString());return true;
        }catch(JSONException invalid){return false;}
    }
    static boolean focusAvailable(String saved,List<JSONObject> steps){
        return saved.isEmpty()||steps.stream().anyMatch(s->saved.equals(s.optString("id")));
    }
    static Map<String,List<Object>> pendingTimerRevisions(Map<String,?> p,int recipe,String step){
        Map<String,List<Object>> result=new TreeMap<>();
        for(String timer:pendingKeys(p,recipe,step))
            result.put(timer,Arrays.asList(p.get("timer:run:"+timer),p.get("timer:end:"+timer),p.get("timer:paused:"+timer),p.get("timer:duration:"+timer),p.get("timer:session:"+timer)));
        return result;
    }
    static boolean activate(Map<String,Object> p,int recipe,JSONObject currentFallback,long now,String newId){
        Map<String,Object> next=new HashMap<>(p);
        if(!checkpoint(next,currentFallback,now,newId,false,false)){
            // Do not publish partial mutations from a failed checkpoint.
            next=new HashMap<>(p);
            if(recipe==current(p)||!preserveDamagedProjection(next))return false;
        }
        JSONObject target=record(next,recipe);if(target==null||!CombinedRecipeRules.sessionAccessible(target,string(next.get("cloud:owner"),"")))return false;
        restore(next,target,now,true);
        if(!checkpoint(next,snapshot(target),now,newId,true,false))return false;
        p.clear();p.putAll(next);return true;
    }
    static boolean prepareNew(Map<String,Object> p,int recipe,JSONObject currentFallback,long now,String newId){
        if(recipe<=0||has(p,recipe)||pendingFor(p,recipe))return false;
        if(!checkpoint(p,currentFallback,now,newId,false,false))return false;
        clearProjection(p);return true;
    }
    static String finish(Map<String,Object> p,int recipe,String expected,JSONObject currentFallback,long now,String newId,boolean cooked){
        if(!checkpoint(p,currentFallback,now,newId,false,false))return null;
        JSONObject r=record(p,recipe);if(r==null||!r.optString("id").equals(expected))return null;
        String plan=r.optJSONObject("fields").optString("cooking:planUid","");
        if(cooked){p.put("recipe:cooked:"+recipe,now);if(!plan.isEmpty())completePlan(p,plan,recipe,now);}
        p.remove(key(recipe));
        if(current(p)==recipe){
            clearProjection(p);for(String step:stepIds(snapshot(r)))p.remove("step:"+step);
            for(int remaining:ids(p)){
                JSONObject next=record(p,remaining);
                if(CombinedRecipeRules.sessionAccessible(next,string(p.get("cloud:owner"),""))){
                    restore(p,next,now,false);break;
                }
            }
        }return plan;
    }
    private static void completePlan(Map<String,Object> p,String uid,int recipe,long now){
        for(String key:new ArrayList<>(p.keySet()))if(key.startsWith("plan:v2:")){
            try{JSONArray list=new JSONArray(string(p.get(key),"[]"));
                for(int i=0;i<list.length();i++){
                    JSONObject e=list.optJSONObject(i);
                    if(e!=null&&uid.equals(e.optString("uid"))&&e.optInt("recipe",-1)==recipe){e.put("cookedAt",now);p.put(key,list.toString());return;}
                }
            }catch(JSONException ignored){}
        }
    }
}
