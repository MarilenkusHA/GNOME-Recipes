package home.gnome.chef;
import java.util.*;
import org.json.*;

/** Experimental combined contract. Route is resolved first from stable method/step IDs.
 * A conditional fragment is never used to invent a route or change timers/artwork. */
final class CombinedRecipeRules {
    static boolean mixed(JSONObject r){return r!=null&&IngredientChoices.present(r)&&MethodDialogRules.structured(r);}
    static JSONArray methodGroups(JSONObject r){return RecipeMethodGroups.groups(r);}
    static void validate(JSONObject r)throws JSONException{
        if(!mixed(r))return;
        if(!ConditionalInstructions.present(r))throw new JSONException("Choice groups with methods need explicit compatibility");
        ConditionalInstructions.validate(r);
        JSONArray groups=methodGroups(r);Map<String,JSONObject> byId=new LinkedHashMap<>();
        for(int i=0;i<groups.length();i++){
            JSONObject g=groups.getJSONObject(i);String id=IngredientChoices.id(g,"id");
            if(byId.put(id,g)!=null||!(g.get("required") instanceof Boolean))throw new JSONException("Duplicate or invalid method group");
            JSONArray opts=g.getJSONArray("options");Set<String> ids=new HashSet<>();
            if(opts.length()==0||(!g.getBoolean("required")&&opts.length()==1))throw new JSONException("Ambiguous method options");
            for(int j=0;j<opts.length();j++)if(!ids.add(IngredientChoices.id(opts.getJSONObject(j),"id")))throw new JSONException("Duplicate method option");
            if(g.getBoolean("required")&&g.isNull("defaultOptionId")||!g.isNull("defaultOptionId")&&!ids.contains(g.getString("defaultOptionId")))throw new JSONException("Invalid method default");
        }
        for(JSONObject g:byId.values()){
            JSONArray opts=g.getJSONArray("options");
            for(int i=0;i<opts.length();i++){
                JSONObject o=opts.getJSONObject(i);JSONArray excludes=o.optJSONArray("excludes");
                if(o.has("excludes")&&!o.isNull("excludes")&&excludes==null)throw new JSONException("Invalid method exclusion");
                for(int j=0;excludes!=null&&j<excludes.length();j++){
                    JSONObject e=excludes.getJSONObject(j),target=byId.get(e.getString("groupId"));
                    if(target==null||target==g||RecipeMethodGroups.option(target,e.getString("optionId"))==null)throw new JSONException("Unknown method exclusion");
                }
            }
        }
        JSONArray base=r.getJSONArray("ingredients"),details=r.optJSONArray("ingredientDetails");
        Set<String> ingredients=new HashSet<>();
        for(int i=0;i<base.length();i++){
            JSONObject row=base.getJSONObject(i);String id=IngredientChoices.id(row,"id");
            if(!ingredients.add(id)||details!=null&&!id.equals(details.getJSONObject(i).getString("id")))throw new JSONException("Mixed ingredients require explicit matching stable row/detail IDs");
            if(row.has("quantityVariants"))throw new JSONException("Mixed quantity variants require structured ingredient detail");
        }
        Map<String,JSONObject> allSteps=new LinkedHashMap<>();JSONArray gs=MethodDialogRules.stepGroups(r);
        for(int i=0;i<gs.length();i++){
            JSONArray ss=gs.getJSONObject(i).getJSONArray("steps");
            for(int j=0;j<ss.length();j++){
                JSONObject step=ss.getJSONObject(j);String id=step.getString("id");
                if(!id.matches(r.getInt("id")+"-[0-9A-Za-z-]+")||allSteps.put(id,step)!=null)throw new JSONException("Mixed steps require unique stable IDs");
                IngredientChoices.text(step,"title",200);IngredientChoices.text(step,"text",4000);
                if(step.has("methodId")&&!step.isNull("methodId")&&(!byId.containsKey("legacy-method")||RecipeMethodGroups.option(byId.get("legacy-method"),step.getString("methodId"))==null))throw new JSONException("Unknown legacy method step");
                JSONArray ts=step.getJSONArray("timers");Set<String> tids=new HashSet<>();
                for(int k=0;k<ts.length();k++){JSONObject t=ts.getJSONObject(k);String tid=t.getString("id");if(tid.trim().isEmpty()||!tids.add(tid))throw new JSONException("Mixed timers require stable unique IDs");}
            }
        }
        JSONArray overview=r.getJSONArray("overview");
        for(int i=0;i<overview.length();i++){JSONArray ids=overview.getJSONObject(i).getJSONArray("stepIds");for(int j=0;j<ids.length();j++)if(!allSteps.containsKey(ids.getString(j)))throw new JSONException("Unknown overview step ID");}
        MethodDialogRules.Combinations combos=MethodDialogRules.combinations(r);
        if(combos.truncated||combos.values.isEmpty()||combos.values.size()>400)throw new JSONException("Mixed route matrix exceeds safe limit or is empty");
        Set<String> reachable=new HashSet<>();
        for(JSONObject methods:combos.values){
            List<JSONObject> route=requireRoute(r,methods);
            Set<String> visible=new HashSet<>();
            for(int i=0;i<base.length();i++){JSONObject row=base.getJSONObject(i),detail=details==null?null:details.getJSONObject(i);if(RecipeMethodGroups.matches(row,methods)&&(detail==null||RecipeMethodGroups.matches(detail,methods)))visible.add(row.getString("id"));}
            for(JSONObject step:RecipeMethodGroups.logicalSteps(r,methods)){
                JSONArray refs=step.optJSONArray("ingredientIds");
                for(int j=0;refs!=null&&j<refs.length();j++)if(!visible.contains(refs.getString(j)))throw new JSONException("Route refers to unavailable ordinary ingredient");
            }
            for(JSONObject step:route)reachable.add(step.getString("id"));
        }
        JSONArray rules=r.getJSONObject(ConditionalInstructions.FIELD).getJSONArray("steps");
        for(int i=0;i<rules.length();i++)if(!reachable.contains(rules.getJSONObject(i).getString("stepId")))throw new JSONException("Conditional step is not actionable on any allowed route");
    }
    static List<JSONObject> requireRoute(JSONObject r,JSONObject selected)throws JSONException{
        if(!mixed(r))throw new JSONException("Not a combined recipe");
        JSONArray groups=methodGroups(r);
        if(selected==null||selected.length()!=groups.length())throw new JSONException("Missing or stale method IDs");
        for(int i=0;i<groups.length();i++){
            JSONObject g=groups.getJSONObject(i);String id=g.getString("id");Object v=selected.get(id);
            if(v==JSONObject.NULL){if(g.optBoolean("required"))throw new JSONException("Required method missing");}
            else if(!(v instanceof String)||RecipeMethodGroups.option(g,(String)v)==null)throw new JSONException("Unknown method ID");
        }
        if(!MethodDialogRules.valid(r,r,selected))throw new JSONException("Invalid or incompatible method route");
        List<JSONObject> logical=RecipeMethodGroups.logicalSteps(r,selected);
        if(!RecipeMethodGroups.routeErrors(r,selected,logical).isEmpty())throw new JSONException("Ambiguous method route");
        List<JSONObject> steps=RecipeMethodGroups.activeSteps(r,selected);
        if(steps.isEmpty())throw new JSONException("Empty method route");
        return steps;
    }
    static boolean ready(JSONObject r,JSONObject selected){
        if(!mixed(r))return true;
        try{requireRoute(r,selected);return true;}catch(Exception invalid){return false;}
    }
    static void requireStep(JSONObject r,JSONObject step,JSONObject selected)throws JSONException{
        if(!mixed(r))return;
        for(JSONObject actual:requireRoute(r,selected))if(actual.getString("id").equals(step.getString("id"))){
            if(!PersonalWorkshop.same(actual,step))throw new JSONException("Step differs from frozen route");
            return;
        }
        throw new JSONException("Step is outside selected route");
    }
    static JSONArray stepIds(JSONObject r,JSONObject methods)throws JSONException{
        JSONArray ids=new JSONArray();for(JSONObject step:requireRoute(r,methods))ids.put(step.getString("id"));return ids;
    }
    static JSONObject freeze(JSONObject r,JSONObject methods,JSONObject choices,String owner)throws JSONException{
        validate(r);return metadata(r,methods,choices,owner);
    }
    private static JSONObject metadata(JSONObject r,JSONObject methods,JSONObject choices,String owner)throws JSONException{
        if(!ConditionalInstructions.validFrozen(r,choices))throw new JSONException("Unresolved combined choices");
        return new JSONObject().put("version",1).put("recipeId",r.getInt("id")).put("ingredientVersion",1).put("instructionVersion",1)
            .put("owner",owner).put("methods",new JSONObject(methods.toString())).put("choices",new JSONObject(choices.toString())).put("stepIds",stepIds(r,methods));
    }
    static boolean frozenValid(JSONObject r,JSONObject settings,JSONObject methods){
        if(!mixed(r))return true;
        try{
            JSONObject expected=metadata(r,methods,settings.getJSONObject("ingredientChoicesV1"),settings.getString("ingredientChoicesOwner"));
            return PersonalWorkshop.same(expected,settings.getJSONObject("combinedRouteV1"));
        }catch(Exception invalid){return false;}
    }
    static boolean sessionAccessible(JSONObject record,String account){
        if(record==null)return false;
        JSONObject r=CookingSessions.snapshot(record);if(r==null)return false;
        JSONObject settings=record.optJSONObject("settings"),fields=record.optJSONObject("fields");
        return !mixed(r)||IngredientChoices.owned(settings,"ingredientChoicesOwner",account)&&frozenValid(r,settings,CookingSessions.json(fields.opt("cooking:selectedMethods")));
    }
    static void validateTransition(JSONObject old,JSONObject next)throws JSONException{
        if(!mixed(old))return;
        if(!mixed(next))throw new JSONException("Combined route removal requires explicit migration");
        Map<String,String> a=routeIdentity(old),b=routeIdentity(next);
        if(!a.equals(b))throw new JSONException("Combined route IDs changed; explicit migration required");
    }
    private static Map<String,String> routeIdentity(JSONObject r)throws JSONException{
        Map<String,String> out=new TreeMap<>();
        for(JSONObject m:MethodDialogRules.combinations(r).values){
            TreeMap<String,String> keys=new TreeMap<>();for(Iterator<String> it=m.keys();it.hasNext();){String k=it.next();keys.put(k,m.isNull(k)?"":m.getString(k));}
            JSONObject stable=new JSONObject();for(Map.Entry<String,String> e:keys.entrySet())stable.put(e.getKey(),e.getValue());
            out.put(stable.toString(),stepIds(r,m).toString());
        }return out;
    }
}
