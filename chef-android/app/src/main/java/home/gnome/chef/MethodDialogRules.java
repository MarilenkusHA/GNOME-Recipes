package home.gnome.chef;
import org.json.*;
import java.util.*;

/** Draft-only method projection. Does not write preferences or change the recipe. */
final class MethodDialogRules {
    private MethodDialogRules(){}
    static JSONObject copy(JSONObject value){try{return new JSONObject(value.toString());}catch(JSONException e){throw new IllegalArgumentException(e);}}
    static boolean structured(JSONObject recipe){JSONArray a=recipe.optJSONArray("methodGroups"),b=recipe.optJSONArray("methods");return a!=null&&a.length()>0||b!=null&&b.length()>0;}
    static boolean nativeGroups(JSONObject recipe){JSONArray a=recipe.optJSONArray("methodGroups");return a!=null&&a.length()>0;}
    static String key(String owner,int recipeId){return "methodDialog:v1:"+(owner.isEmpty()?"local":"account:"+owner)+":"+recipeId;}
    static JSONArray stepGroups(JSONObject recipe){JSONArray g=recipe.optJSONArray("groups");return g==null?recipe.optJSONArray("stepGroups"):g;}
    static boolean sameGroup(JSONObject a,JSONObject b){
        if(a==b)return true;if(a==null||b==null)return false;
        String id=a.optString("id");if(!id.isEmpty())return id.equals(b.optString("id"));
        JSONArray as=a.optJSONArray("steps"),bs=b.optJSONArray("steps");JSONObject x=as==null?null:as.optJSONObject(0),y=bs==null?null:bs.optJSONObject(0);
        return x!=null&&y!=null&&!x.optString("id").isEmpty()&&x.optString("id").equals(y.optString("id"));
    }
    static JSONObject legacyModel(JSONObject recipe,String[] labels,int[] indices){
        JSONObject model=new JSONObject();JSONArray options=new JSONArray(),groups=recipe.optJSONArray("groups");if(groups==null)groups=recipe.optJSONArray("stepGroups");
        try{
            for(int i=0;i<labels.length&&i<indices.length;i++){
                JSONObject group=groups==null?null:groups.optJSONObject(indices[i]);if(group==null)continue;
                String stable=group.optString("id");if(stable.isEmpty()){JSONArray steps=group.optJSONArray("steps");JSONObject first=steps==null?null:steps.optJSONObject(0);stable=first==null?"":first.optString("id");}
                if(!stable.isEmpty())options.put(new JSONObject().put("id",stable).put("title",labels[i]).put("routeIndex",i));
            }
            JSONArray result=new JSONArray();if(options.length()>0)result.put(new JSONObject().put("id","legacy-route").put("title","Способ приготовления").put("required",true).put("defaultOptionId",options.getJSONObject(0).getString("id")).put("options",options));
            model.put("methodGroups",result);
        }catch(JSONException e){throw new IllegalArgumentException(e);}
        return model;
    }
    static int route(JSONObject model,JSONObject selected,int fallback){
        JSONObject group=RecipeMethodGroups.groups(model).optJSONObject(0),option=group==null?null:RecipeMethodGroups.option(group,selected.optString("legacy-route"));
        return option==null?fallback:option.optInt("routeIndex",fallback);
    }
    static JSONObject legacyInitial(JSONObject model,int route){
        JSONObject selected=new JSONObject(),group=RecipeMethodGroups.groups(model).optJSONObject(0);JSONArray options=group==null?null:group.optJSONArray("options");
        for(int i=0;options!=null&&i<options.length();i++){JSONObject o=options.optJSONObject(i);if(o!=null&&o.optInt("routeIndex",-1)==route)try{selected.put("legacy-route",o.optString("id"));}catch(JSONException e){throw new IllegalArgumentException(e);}}
        return initial(model,selected);
    }
    static JSONObject initial(JSONObject model,JSONObject saved){
        JSONObject result=RecipeMethodGroups.selection(model,saved);JSONArray groups=RecipeMethodGroups.groups(model);
        for(int i=0;i<groups.length();i++){JSONObject g=groups.optJSONObject(i);JSONArray options=g==null?null:g.optJSONArray("options");
            if(options!=null&&options.length()==1){JSONObject o=options.optJSONObject(0);if(o!=null)try{result.put(g.optString("id"),o.optString("id"));}catch(JSONException e){throw new IllegalArgumentException(e);}}}
        return result;
    }
    static boolean needsChoice(JSONObject model){JSONArray groups=RecipeMethodGroups.groups(model);for(int i=0;i<groups.length();i++){JSONObject g=groups.optJSONObject(i);JSONArray options=g==null?null:g.optJSONArray("options");if(options!=null&&options.length()>1)return true;}return false;}
    static JSONObject change(JSONObject before,String group,String option){try{return copy(before).put(group,option==null?JSONObject.NULL:option);}catch(JSONException e){throw new IllegalArgumentException(e);}}
    static final class Combinations{final List<JSONObject> values=new ArrayList<>();int visits;boolean truncated;}
    static Combinations combinations(JSONObject model){Combinations result=new Combinations();walk(model,RecipeMethodGroups.groups(model),0,new JSONObject(),result);return result;}
    private static void walk(JSONObject model,JSONArray groups,int index,JSONObject partial,Combinations result){
        if(result.truncated)return;if(++result.visits>10000){result.truncated=true;result.values.clear();return;}
        if(index==groups.length()){if(RecipeMethodGroups.ready(model,partial))result.values.add(copy(partial));return;}
        JSONObject g=groups.optJSONObject(index);if(g==null)return;String id=g.optString("id");JSONArray options=g.optJSONArray("options");if(options==null||options.length()==0)return;
        if(!g.optBoolean("required")&&options.length()>1)choose(model,groups,index,partial,result,id,JSONObject.NULL);
        for(int i=0;i<options.length();i++){JSONObject o=options.optJSONObject(i);if(o!=null&&!o.optString("id").isEmpty())choose(model,groups,index,partial,result,id,o.optString("id"));}
    }
    private static void choose(JSONObject model,JSONArray groups,int index,JSONObject partial,Combinations result,String id,Object value){
        try{partial.put(id,value);}catch(JSONException e){throw new IllegalArgumentException(e);}
        if(RecipeMethodGroups.compatible(model,partial))walk(model,groups,index+1,partial,result);partial.remove(id);
    }
    static JSONObject preview(JSONObject model,JSONObject saved){
        JSONObject initial=initial(model,saved);if(RecipeMethodGroups.ready(model,initial))return initial;
        JSONObject best=null;int distance=Integer.MAX_VALUE;
        for(JSONObject candidate:combinations(model).values){int d=0;for(Iterator<String> it=initial.keys();it.hasNext();){String k=it.next();if(!initial.isNull(k)&&!Objects.equals(initial.opt(k),candidate.opt(k)))d++;}if(d<distance){distance=d;best=candidate;}}
        return best==null?initial:best;
    }
    static List<JSONObject> transitions(JSONObject model,JSONObject before,String group,String option){
        ArrayList<JSONObject> best=new ArrayList<>();int distance=Integer.MAX_VALUE;Object target=option==null?JSONObject.NULL:option;
        for(JSONObject candidate:combinations(model).values){if(!Objects.equals(target,candidate.opt(group)))continue;int d=0;for(Iterator<String> it=candidate.keys();it.hasNext();){String k=it.next();if(!Objects.equals(candidate.opt(k),before.opt(k)))d++;}if(d<distance){distance=d;best.clear();}if(d==distance)best.add(candidate);}
        return best;
    }
    static boolean valid(JSONObject recipe,JSONObject model,JSONObject selection){
        if(!RecipeMethodGroups.ready(model,selection))return false;if(!structured(recipe)){
            JSONArray groups=stepGroups(recipe);boolean[] flags=new boolean[groups==null?0:groups.length()];
            for(int i=0;i<flags.length;i++){JSONObject g=groups.optJSONObject(i);flags[i]=g!=null&&g.optBoolean("alternative");}
            int selected=route(model,selection,0);for(int i=0;i<flags.length;i++){JSONObject g=groups.optJSONObject(i);JSONArray steps=g==null?null:g.optJSONArray("steps");if(CookingRoute.visible(recipe.optInt("id"),flags,selected,i)&&steps!=null&&steps.length()>0)return true;}return false;
        }
        List<JSONObject> logical=RecipeMethodGroups.logicalSteps(recipe,selection);if(RecipeMethodGroups.activeSteps(recipe,selection).isEmpty())return false;
        if(nativeGroups(recipe))return RecipeMethodGroups.routeErrors(recipe,selection,logical).isEmpty();
        JSONArray methods=recipe.optJSONArray("methods");Set<String> seen=new LinkedHashSet<>();
        for(JSONObject s:logical)if(s.optString("id").isEmpty()||!seen.add(s.optString("id")))return false;
        for(int i=0;methods!=null&&i<methods.length();i++){JSONObject m=methods.optJSONObject(i);if(m==null||!m.optString("id").equals(selection.optString("legacy-method")))continue;JSONArray ids=m.optJSONArray("routeStepIds");if(ids==null||ids.length()!=logical.size())return false;for(int j=0;j<ids.length();j++)if(!ids.optString(j).equals(logical.get(j).optString("id")))return false;return true;}return false;
    }
    static boolean shoppingDepends(JSONObject recipe){
        if(!structured(recipe))return false;Combinations all=combinations(recipe);if(all.truncated||all.values.isEmpty())return true;String first=null;
        for(JSONObject selected:all.values){String s=shoppingSignature(recipe,selected);if(first==null)first=s;else if(!first.equals(s))return true;}return false;
    }
    static String shoppingSignature(JSONObject recipe,JSONObject selected){
        JSONArray items=recipe.optJSONArray("ingredients"),details=recipe.optJSONArray("ingredientDetails"),out=new JSONArray();
        for(int i=0;items!=null&&i<items.length();i++){JSONObject item=items.optJSONObject(i),detail=details==null?null:details.optJSONObject(i);
            if(item==null||!RecipeMethodGroups.matches(item,selected)||!item.optBoolean("shopping",true))continue;
            if(detail!=null&&(!RecipeMethodGroups.matches(detail,selected)||!detail.optBoolean("shopping",true)))continue;
            JSONArray row=new JSONArray().put(i).put(item.optString("name")).put(item.optString("quantity"));
            JSONObject quantity=RecipeMethodGroups.quantity(detail,selected);if(quantity!=null)row.put(quantity.toString());
            JSONArray choices=detail==null?null:detail.optJSONArray("alternatives32");if(choices==null&&detail!=null)choices=detail.optJSONArray("alternatives");
            for(int j=0;choices!=null&&j<choices.length();j++){JSONObject option=choices.optJSONObject(j);if(option==null||!RecipeMethodGroups.matches(option,selected)||!option.optBoolean("shopping",true))continue;row.put(option.optString("productId",option.optString("name")));JSONObject q=RecipeMethodGroups.quantity(option,selected);if(q!=null)row.put(q.toString());}
            out.put(row);
        }return out.toString();
    }
    static boolean owns(JSONObject row,int recipeId){return row!=null&&row.optString("source").matches(java.util.regex.Pattern.quote(recipeId+":")+"[0-9]+");}
    static boolean sameProduct(JSONObject a,JSONObject b){return a!=null&&b!=null&&a.optString("name").equals(b.optString("name"))&&a.optString("quantity").equals(b.optString("quantity"));}
    static boolean shoppingConflict(JSONArray old,JSONArray desired,int recipeId){
        Map<String,JSONObject> bySource=new HashMap<>();for(int i=0;i<desired.length();i++){JSONObject row=desired.optJSONObject(i);if(row!=null)bySource.put(row.optString("source"),row);}Set<String> seen=new HashSet<>();
        for(int i=0;i<old.length();i++){JSONObject row=old.optJSONObject(i);if(owns(row,recipeId)&&(!seen.add(row.optString("source"))||!sameProduct(row,bySource.get(row.optString("source")))))return true;}return false;
    }
    static JSONArray reconcile(JSONArray old,JSONArray desired,int recipeId){
        JSONArray result=new JSONArray();Map<String,JSONObject> next=new LinkedHashMap<>();
        for(int i=0;i<desired.length();i++){JSONObject row=desired.optJSONObject(i);if(row!=null)next.put(row.optString("source"),row);}
        for(int i=0;i<old.length();i++){JSONObject row=old.optJSONObject(i);if(!owns(row,recipeId)){result.put(old.opt(i));continue;}
            JSONObject wanted=next.remove(row.optString("source"));if(sameProduct(row,wanted))result.put(row);else if(wanted!=null){JSONObject updated=copy(row);try{updated.put("name",wanted.optString("name")).put("quantity",wanted.optString("quantity")).put("checked",false);}catch(JSONException e){throw new IllegalArgumentException(e);}result.put(updated);}
        }for(JSONObject row:next.values())result.put(row);return result;
    }
    static int dialogWidth(int widthDp){return Math.max(0,Math.min(540,widthDp-24));}
    static int imageWidth(int widthDp){return Math.min(86,Math.max(52,(dialogWidth(widthDp)-56)/4));}
}
