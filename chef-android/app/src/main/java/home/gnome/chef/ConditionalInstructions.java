package home.gnome.chef;
import java.util.*;
import org.json.*;

/** Author-written complete conditional fragments. Base action, structured warnings,
 * timing, images and step identity never change. No recipe-provided executable logic. */
final class ConditionalInstructions {
    static final String FIELD="conditionalInstructions";
    static boolean present(JSONObject r){return r.has(FIELD);}
    static Map<String,Set<String>> states(JSONObject r)throws JSONException{
        Map<String,Set<String>> out=new LinkedHashMap<>();
        JSONArray gs=IngredientChoices.groups(r);
        for(int i=0;i<gs.length();i++){
            JSONObject g=gs.getJSONObject(i);Set<String> options=new LinkedHashSet<>();
            if(IngredientChoices.optional(g))options.add("");
            JSONArray a=g.getJSONArray("options");
            for(int j=0;j<a.length();j++)options.add(a.getJSONObject(j).getString("id"));
            out.put(g.getString("id"),options);
        }
        return out;
    }
    static String combination(JSONObject when,List<String> groups,Map<String,Set<String>> states)throws JSONException{
        if(when.length()!=groups.size())throw new JSONException("Incomplete conditional combination");
        JSONArray key=new JSONArray();
        for(String g:groups){
            Object v=when.get(g);String id=v==JSONObject.NULL?"":v instanceof String?(String)v:null;
            if(id==null||!states.get(g).contains(id)||id.isEmpty()&&v!=JSONObject.NULL)throw new JSONException("Unknown conditional option");
            key.put(id);
        }
        return key.toString();
    }
    static void validate(JSONObject r)throws JSONException{
        if(!present(r))return;
        if(!IngredientChoices.present(r))throw new JSONException("Conditional instructions require ingredientChoices");
        JSONObject ext=r.getJSONObject(FIELD);
        IngredientChoices.keys(ext,"version","recipeId","safeBase","steps");
        if(!IngredientChoices.integer(ext.get("version"),1)||!IngredientChoices.integer(ext.get("recipeId"),r.getInt("id"))||
            !Boolean.TRUE.equals(ext.get("safeBase")))throw new JSONException("Unsupported instructions or unsafe legacy base");
        Map<String,Set<String>> states=states(r);
        Map<String,JSONObject> steps=new HashMap<>();
        JSONArray gs=MethodDialogRules.stepGroups(r);
        if(gs==null)throw new JSONException("Missing steps");
        for(int i=0;i<gs.length();i++){
            JSONArray ss=gs.getJSONObject(i).getJSONArray("steps");
            for(int j=0;j<ss.length();j++){
                JSONObject step=ss.getJSONObject(j);
                if(steps.put(step.getString("id"),step)!=null)throw new JSONException("Duplicate step");
            }
        }
        JSONArray rules=ext.getJSONArray("steps");Set<String> ids=new HashSet<>();
        if(rules.length()==0||rules.length()>steps.size())throw new JSONException("Conditional step count");
        for(int i=0;i<rules.length();i++){
            JSONObject rule=rules.getJSONObject(i);IngredientChoices.keys(rule,"stepId","groups","branches");
            String id=rule.getString("stepId");JSONObject step=steps.get(id);
            if(step==null||!ids.add(id))throw new JSONException("Unknown or duplicate conditional step");
            IngredientChoices.text(step,"title",200);IngredientChoices.text(step,"text",4000);
            JSONArray refs=rule.getJSONArray("groups");List<String> groups=new ArrayList<>();int combinations=1;
            if(refs.length()<1||refs.length()>4)throw new JSONException("Conditional group count");
            for(int j=0;j<refs.length();j++){
                Object v=refs.get(j);
                if(!(v instanceof String)||!states.containsKey(v)||groups.contains(v))throw new JSONException("Unknown or duplicate conditional group");
                String group=(String)v;groups.add(group);combinations*=states.get(group).size();
                if(combinations>400)throw new JSONException("Conditional combination limit");
            }
            JSONArray branches=rule.getJSONArray("branches");Set<String> seen=new HashSet<>();
            if(branches.length()!=combinations)throw new JSONException("Missing conditional branch");
            for(int j=0;j<branches.length();j++){
                JSONObject b=branches.getJSONObject(j);IngredientChoices.keys(b,"when","overview","text","tip");
                if(!seen.add(combination(b.getJSONObject("when"),groups,states)))throw new JSONException("Contradictory conditional branches");
                IngredientChoices.text(b,"overview",200);IngredientChoices.text(b,"text",4000);
                if(b.get("tip")!=JSONObject.NULL)IngredientChoices.text(b,"tip",2000);
            }
        }
    }
    /** Existing choice IDs/defaults cannot silently change meaning for saved plans or preferences.
     * Text edits and option/group ordering are allowed. No automatic remapping. */
    static void validateTransition(JSONObject old,JSONObject next)throws JSONException{
        if(old==null||!present(old)&&!present(next))return;
        if(present(old)&&!present(next))throw new JSONException("Conditional instruction removal requires explicit migration");
        if(!IngredientChoices.present(old))return;
        if(!IngredientChoices.present(next))throw new JSONException("Choice removal requires migration");
        if(!identity(old).equals(identity(next)))throw new JSONException("Conditional choice identity changed; explicit migration required");
    }
    static Map<String,Map<String,String>> identity(JSONObject r)throws JSONException{
        Map<String,Map<String,String>> all=new HashMap<>();JSONArray gs=IngredientChoices.groups(r);
        for(int i=0;i<gs.length();i++){
            JSONObject g=gs.getJSONObject(i);Map<String,String> group=new HashMap<>();
            group.put(":mode",g.getString("mode"));group.put(":default",g.isNull("default")?"":g.getString("default"));
            JSONArray opts=g.getJSONArray("options");
            for(int j=0;j<opts.length();j++){JSONObject o=opts.getJSONObject(j);group.put(o.getString("id"),o.getString("productId"));}
            all.put(g.getString("id"),group);
        }
        return all;
    }
    static boolean validSelection(JSONObject r,IngredientChoices.Selection selection){
        if(!present(r))return true;
        try{
            validate(r);
            for(Map.Entry<String,Set<String>> e:states(r).entrySet()){
                String v=selection.get(e.getKey());
                if(v!=null&&!v.isEmpty()&&!e.getValue().contains(v))return false;
            }
            return true;
        }catch(Exception invalid){return false;}
    }
    private static JSONObject branchInternal(JSONObject r,String stepId,IngredientChoices.Selection selection)throws JSONException{
        if(!present(r))return null;
        if(!validSelection(r,selection))throw new JSONException("Unresolved conditional selection");
        JSONArray rules=r.getJSONObject(FIELD).getJSONArray("steps");
        for(int i=0;i<rules.length();i++){
            JSONObject rule=rules.getJSONObject(i);if(!stepId.equals(rule.getString("stepId")))continue;
            Map<String,Set<String>> states=states(r);List<String> refs=new ArrayList<>();JSONObject chosen=new JSONObject();
            JSONArray groups=IngredientChoices.groups(r),ids=rule.getJSONArray("groups");
            for(int j=0;j<ids.length();j++){
                String id=ids.getString(j);refs.add(id);
                for(int k=0;k<groups.length();k++){
                    JSONObject g=groups.getJSONObject(k);if(!id.equals(g.getString("id")))continue;
                    String v=IngredientChoices.selected(g,selection.get(id));chosen.put(id,v.isEmpty()?JSONObject.NULL:v);
                }
            }
            String key=combination(chosen,refs,states);JSONArray branches=rule.getJSONArray("branches");
            for(int j=0;j<branches.length();j++){
                JSONObject b=branches.getJSONObject(j);if(key.equals(combination(b.getJSONObject("when"),refs,states)))return b;
            }
            throw new JSONException("Unresolved conditional branch");
        }
        return null;
    }
    static JSONObject branch(JSONObject r,String stepId,IngredientChoices.Selection selection)throws JSONException{
        if(CombinedRecipeRules.mixed(r))throw new JSONException("Explicit method route required");
        return branchInternal(r,stepId,selection);
    }
    private static JSONObject branchForStep(JSONObject r,JSONObject step,JSONObject methods,IngredientChoices.Selection selection)throws JSONException{
        CombinedRecipeRules.requireStep(r,step,methods);return branchInternal(r,step.getString("id"),selection);
    }
    static String overview(JSONObject r,JSONObject step,IngredientChoices.Selection selection)throws JSONException{return overview(r,step,null,selection);}
    static String overview(JSONObject r,JSONObject step,JSONObject methods,IngredientChoices.Selection selection)throws JSONException{
        JSONObject b=branchForStep(r,step,methods,selection);
        return b==null?step.optString("title"):b.getString("overview");
    }
    static JSONObject step(JSONObject r,JSONObject original,IngredientChoices.Selection selection)throws JSONException{return step(r,original,null,selection);}
    static JSONObject step(JSONObject r,JSONObject original,JSONObject methods,IngredientChoices.Selection selection)throws JSONException{
        JSONObject b=branchForStep(r,original,methods,selection);
        if(b==null)return original;
        JSONObject projected=new JSONObject(original.toString());
        // Mandatory base text is always present. Append a whole author-written fragment.
        projected.put("text",original.getString("text")+"\n\n"+b.getString("text"));
        return projected;
    }
    static String tip(JSONObject r,JSONObject step,IngredientChoices.Selection selection)throws JSONException{return tip(r,step,null,selection);}
    static String tip(JSONObject r,JSONObject step,JSONObject methods,IngredientChoices.Selection selection)throws JSONException{
        JSONObject b=branchForStep(r,step,methods,selection);
        return b==null||b.isNull("tip")?"":b.getString("tip");
    }
    static JSONObject adviceStep(JSONObject r,JSONObject step,IngredientChoices.Selection selection)throws JSONException{return adviceStep(r,step,null,selection);}
    static JSONObject adviceStep(JSONObject r,JSONObject step,JSONObject methods,IngredientChoices.Selection selection)throws JSONException{
        String tip=tip(r,step,methods,selection);
        if(tip.isEmpty())return step;
        JSONObject projected=new JSONObject(step.toString());
        JSONArray advice=new JSONArray();
        Object original=projected.opt("advice");
        if(original instanceof JSONArray)advice=(JSONArray)original;
        else if(original instanceof JSONObject)advice.put(original);
        else if(!projected.has("advice")&&!projected.isNull("tip")&&!projected.optString("tip").trim().isEmpty())
            advice.put(new JSONObject().put("type","tip").put("text",projected.getString("tip")));
        advice.put(new JSONObject().put("type","tip").put("text",tip));
        projected.put("advice",advice);
        return projected;
    }
    static List<CookingState.Advice> advice(JSONObject r,JSONObject step,JSONObject methods,IngredientChoices.Selection selection)throws JSONException{
        return CookingState.advice(r,adviceStep(r,step,methods,selection),methods);
    }
    /** Preserve unknown raw selection for explicit repair; never persist a guessed default. */
    static String planChoice(JSONObject r,JSONObject group,String value){
        if(present(r)&&value!=null&&!value.isEmpty()&&!IngredientChoices.selected(group,value).equals(value))return value;
        return IngredientChoices.selected(group,value);
    }
    static boolean validFrozen(JSONObject r,JSONObject frozen){
        if(!present(r))return true;
        if(frozen==null)return false;
        try{
            validate(r);
            Map<String,Set<String>> all=states(r);
            if(frozen.length()!=all.size())return false;
            for(Map.Entry<String,Set<String>> e:all.entrySet()){
                Object v=frozen.get(e.getKey());
                if(!(v instanceof String)||!e.getValue().contains(v))return false;
            }
            return true;
        }catch(Exception invalid){return false;}
    }
}
