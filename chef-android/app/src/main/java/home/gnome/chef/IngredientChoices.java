package home.gnome.chef;

import java.util.*;
import org.json.*;

/** Additive v1 groups; no name/index heuristics or review assets. */
final class IngredientChoices {
    private IngredientChoices(){}
    static boolean present(JSONObject recipe){return recipe.has("ingredientChoices");}
    interface Icons { boolean contains(String icon); }
    interface Selection { String get(String group); }
    static String id(JSONObject o,String key)throws JSONException{
        Object v=o.get(key);
        if(!(v instanceof String)||!((String)v).matches("[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}"))throw new JSONException("Invalid "+key);
        return (String)v;
    }
    static String text(JSONObject o,String key,int max)throws JSONException{
        Object v=o.get(key);
        if(!(v instanceof String)||((String)v).trim().isEmpty()||((String)v).length()>max)throw new JSONException("Invalid "+key);
        return (String)v;
    }
    static void keys(JSONObject o,String... allowed)throws JSONException{
        Set<String> a=new HashSet<>(Arrays.asList(allowed));
        Iterator<String> it=o.keys();while(it.hasNext())if(!a.contains(it.next()))throw new JSONException("Unsupported ingredient choice field");
    }
    static boolean integer(Object o,int n){return o instanceof Number&&((Number)o).doubleValue()==n;}
    static void validate(JSONObject recipe,Icons icons)throws JSONException{
        if(!present(recipe))return;
        JSONObject c=recipe.getJSONObject("ingredientChoices");keys(c,"version","recipeId","groups");
        int rid=recipe.getInt("id");
        if(!integer(c.get("version"),1)||!integer(c.get("recipeId"),rid))throw new JSONException("Unsupported ingredient choices version or recipe");
        if(recipe.optInt("basePortions",0)<1)throw new JSONException("Missing basePortions");
        JSONArray groups=c.getJSONArray("groups");if(groups.length()<1||groups.length()>100)throw new JSONException("Choice groups");
        Set<String> gids=new HashSet<>(),oids=new HashSet<>(),products=new HashSet<>();
        // V1 is additive, not a mapping onto legacy rows. Reject known identity collisions.
        for(String field:new String[]{"ingredients","ingredientDetails"}){
            JSONArray rows=recipe.optJSONArray(field);
            for(int i=0;rows!=null&&i<rows.length();i++){
                JSONObject row=rows.getJSONObject(i);
                String product=row.optString("productId","");
                if(!row.isNull("productId")&&!product.isEmpty())products.add(product);
                JSONArray alternatives=row.optJSONArray("alternatives"),alternatives32=row.optJSONArray("alternatives32");
                if((alternatives!=null&&alternatives.length()>0)||(alternatives32!=null&&alternatives32.length()>0)||
                    RecipePageRules.legacyAlternatives(row.optString("name"),row.optString("quantity")).length>0||
                    RecipePageRules.normalized(row.optString("name")).contains("(по желанию)")||
                    RecipePageRules.normalized(row.optString("quantity")).equals("по желанию"))
                    throw new JSONException("Legacy optional or alternative needs explicit migration");
            }
        }
        for(int i=0;i<groups.length();i++){
            JSONObject g=groups.getJSONObject(i);keys(g,"id","mode","default","options");
            if(!gids.add(id(g,"id")))throw new JSONException("Duplicate group ID");
            String mode=text(g,"mode",12);boolean optional="optional".equals(mode);
            JSONArray opts=g.getJSONArray("options");Object def=g.get("default");
            if(optional?opts.length()!=1||def!=JSONObject.NULL:!"one".equals(mode)||opts.length()<2||opts.length()>20||!(def instanceof String))
                throw new JSONException("Invalid choice group");
            Set<String> local=new HashSet<>();
            for(int j=0;j<opts.length();j++){
                JSONObject o=opts.getJSONObject(j);keys(o,"id","productId","iconKey","name","quantity","group","shopping");
                String oid=id(o,"id"),pid=id(o,"productId"),icon=id(o,"iconKey");
                if(!local.add(oid)||!oids.add(oid)||!products.add(pid))throw new JSONException("Duplicate choice ID or product");
                if(!icon.matches("[a-z][a-z0-9_]{0,63}")||!icons.contains(icon))throw new JSONException("Unknown choice icon");
                text(o,"name",200);text(o,"quantity",200);text(o,"group",200);
                if(!(o.get("shopping") instanceof Boolean))throw new JSONException("Invalid shopping flag");
            }
            if(!optional&&!local.contains(def))throw new JSONException("Unknown default");
        }
    }
    static JSONArray groups(JSONObject recipe){
        JSONObject c=recipe.optJSONObject("ingredientChoices");
        JSONArray g=c==null?null:c.optJSONArray("groups");
        return g==null?new JSONArray():g;
    }
    static boolean optional(JSONObject g){return "optional".equals(g.optString("mode"));}
    static String selected(JSONObject g,String saved){
        JSONArray options=g.optJSONArray("options");
        for(int i=0;options!=null&&i<options.length();i++){
            JSONObject o=options.optJSONObject(i);if(o!=null&&o.optString("id").equals(saved))return saved;
        }
        return optional(g)?"":g.optString("default","");
    }
    static String key(int recipe,String account,String group){
        return "recipeUi:choice:"+recipe+":ic1:"+(account.isEmpty()?"local":account)+":"+group;
    }
    static String amount(JSONObject option,double factor){return MealPlanData.amount(option.optString("quantity"),factor,true);}
    static JSONObject freeze(JSONObject recipe,String account,Map<String,?> prefs,JSONObject plan)throws JSONException{
        JSONObject result=new JSONObject();JSONArray gs=groups(recipe);
        for(int i=0;i<gs.length();i++){
            JSONObject group=gs.getJSONObject(i);String id=group.getString("id"),key=key(recipe.getInt("id"),account,id);
            Object local=prefs.get(key);
            String value=local instanceof String?(String)local:"";
            if(plan!=null)value=plan.optString(key,value);
            result.put(id,selected(group,value));
        }
        return result;
    }
    static JSONArray project(JSONObject recipe,Selection state,double factor,boolean shopping)throws JSONException{
        JSONArray result=new JSONArray(),gs=groups(recipe);
        for(int i=0;i<gs.length();i++){
            JSONObject g=gs.getJSONObject(i);String group=g.getString("id");
            String selected=selected(g,state.get(group));
            JSONArray options=g.getJSONArray("options");
            for(int j=0;j<options.length();j++){
                JSONObject o=options.getJSONObject(j);
                if(!selected.equals(o.getString("id"))||(shopping&&!o.getBoolean("shopping")))continue;
                result.put(new JSONObject(o.toString()).put("quantity",amount(o,factor)).put("choiceGroup",group)
                    .put("source",recipe.getInt("id")+":ic1:"+group).put("scalable",true));
            }
        }
        return result;
    }
    /** Only replace explicitly owned choice rows. Never touch plan or manual rows. */
    static JSONArray reconcile(JSONArray old,JSONArray desired,int recipe)throws JSONException{
        String prefix=recipe+":ic1:";
        Map<String,JSONObject> next=new LinkedHashMap<>();
        for(int i=0;i<desired.length();i++){
            JSONObject row=desired.getJSONObject(i);String source=row.getString("source");
            if(!source.startsWith(prefix)||next.put(source,row)!=null)throw new JSONException("Invalid choice source");
        }
        JSONArray result=new JSONArray();
        for(int i=0;i<old.length();i++){
            JSONObject row=old.optJSONObject(i);
            if(row==null||!row.optString("source").startsWith(prefix)||!row.optString("planWeek").isEmpty()){
                result.put(old.get(i));continue;
            }
            JSONObject wanted=next.remove(row.optString("source"));
            if(wanted==null)continue;
            boolean unchanged=row.optString("productId").equals(wanted.optString("productId"))&&row.optString("name").equals(wanted.optString("name"))&&row.optString("quantity").equals(wanted.optString("quantity"));
            result.put(new JSONObject(row.toString()).put("name",wanted.getString("name")).put("quantity",wanted.getString("quantity"))
                .put("productId",wanted.getString("productId")).put("checked",unchanged&&row.optBoolean("checked")));
        }
        for(JSONObject row:next.values())result.put(row);
        return result;
    }
}
