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
        String value=(String)v;
        if(!"iconKey".equals(key)&&("constructor".equals(value)||"prototype".equals(value)))throw new JSONException("Reserved "+key);
        return value;
    }
    static String text(JSONObject o,String key,int max)throws JSONException{
        Object v=o.get(key);
        if(!(v instanceof String))throw new JSONException("Invalid "+key);
        String value=(String)v;
        if(value.codePointCount(0,value.length())>max||value.codePoints().allMatch(cp->Character.isWhitespace(cp)||Character.isSpaceChar(cp)||cp==0xFEFF))throw new JSONException("Invalid "+key);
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
        if(!integer(recipe.get("id"),rid)||rid<=0||!integer(c.get("version"),1)||!integer(c.get("recipeId"),rid))throw new JSONException("Unsupported ingredient choices version or recipe");
        Object portions=recipe.get("basePortions");
        if(!(portions instanceof Number)||!integer(portions,recipe.optInt("basePortions",0))||recipe.optInt("basePortions",0)<1)
            throw new JSONException("Missing or invalid basePortions");
        for(String field:new String[]{"methodGroups","methods"}){
            JSONArray method=recipe.optJSONArray(field);
            if(recipe.has(field)&&!recipe.isNull(field)&&method==null)throw new JSONException("Invalid structured methods");
            if(method!=null&&method.length()>0&&!ConditionalInstructions.present(recipe))throw new JSONException("Choice groups with methods need explicit compatibility");
        }
        JSONArray base=recipe.getJSONArray("ingredients"),details=recipe.optJSONArray("ingredientDetails");
        if(recipe.has("ingredientDetails")&&!recipe.isNull("ingredientDetails")&&details==null)throw new JSONException("Invalid ingredientDetails");
        if(details!=null){
            if(details.length()!=base.length())throw new JSONException("Legacy detail mapping");
            for(int i=0;i<base.length();i++){
                JSONObject item=base.getJSONObject(i),detail=details.getJSONObject(i);
                JSONObject q=detail.optJSONObject("quantity");
                if(!item.getString("name").equals(detail.optString("name"))||
                    q!=null&&!item.getString("quantity").equals(q.optString("raw",item.getString("quantity"))))
                    throw new JSONException("Legacy detail mismatch");
            }
        }
        JSONArray groups=c.getJSONArray("groups");if(groups.length()<1||groups.length()>40)throw new JSONException("Choice groups");
        Set<String> gids=new HashSet<>(),oids=new HashSet<>(),products=new HashSet<>(),baseNames=new HashSet<>();
        // V1 is additive, not a mapping onto legacy rows. Reject known identity collisions.
        for(String field:new String[]{"ingredients","ingredientDetails"}){
            JSONArray rows=recipe.optJSONArray(field);
            for(int i=0;rows!=null&&i<rows.length();i++){
                JSONObject row=rows.getJSONObject(i);
                String product=row.optString("productId","");
                if(!row.isNull("productId")&&!product.isEmpty())products.add(product);
                if(!row.isNull("id")&&!row.optString("id").isEmpty())products.add(row.optString("id"));
                baseNames.add(collisionName(row.optString("name")));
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
                if(baseNames.contains(collisionName(text(o,"name",200))))throw new JSONException("Ambiguous ordinary ingredient; explicit mapping required");
                text(o,"quantity",200);text(o,"group",200);
                if(!(o.get("shopping") instanceof Boolean))throw new JSONException("Invalid shopping flag");
            }
            if(!optional&&!local.contains(def))throw new JSONException("Unknown default");
        }
        CombinedRecipeRules.validate(recipe);
    }
    static String collisionName(String name){
        return RecipePageRules.normalized(name).replaceFirst("\\s*\\([^)]*\\)\\s*$","").trim();
    }
    static JSONArray groups(JSONObject recipe){
        if(!present(recipe))return new JSONArray();
        JSONObject c=recipe.optJSONObject("ingredientChoices");
        JSONArray g=c==null?null:c.optJSONArray("groups");
        if(g==null||g.length()<1||g.length()>40||!integer(c.opt("version"),1)||!integer(c.opt("recipeId"),recipe.optInt("id")))
            throw new IllegalStateException("Unsupported ingredient choices");
        return g;
    }
    /** A migration never assigns a row by name or position. An unchanged row
     * is retained verbatim; a removed row needs an explicit stable identity. */
    static void validateTransition(JSONObject previous,JSONObject next)throws JSONException{
        if(previous==null||present(previous)||!present(next))return;
        JSONArray old=previous.getJSONArray("ingredients"),now=next.getJSONArray("ingredients");
        Set<String> options=new HashSet<>();
        JSONArray gs=groups(next);
        for(int i=0;i<gs.length();i++){
            JSONArray opts=gs.getJSONObject(i).getJSONArray("options");
            for(int j=0;j<opts.length();j++){
                JSONObject o=opts.getJSONObject(j);options.add(o.getString("id")+"\u0000"+o.getString("productId"));
            }
        }
        boolean[] used=new boolean[now.length()];
        Set<String> removed=new HashSet<>();
        for(int i=0;i<old.length();i++){
            JSONObject row=old.getJSONObject(i);boolean retained=false;
            for(int j=0;j<now.length();j++)if(!used[j]&&PersonalWorkshop.same(row,now.getJSONObject(j))){used[j]=true;retained=true;break;}
            if(retained)continue;
            String id=row.optString("id",""),product=row.optString("productId","");
            String key=id+"\u0000"+product;
            if(id.isEmpty()||product.isEmpty()||!options.contains(key)||!removed.add(key))
                throw new JSONException("Ambiguous legacy ingredient migration for recipe "+next.optInt("id")+": stable row and product IDs required");
        }
    }
    static String owner(String account){return account.isEmpty()?"local":"account:"+account;}
    static boolean owned(JSONObject record,String field,String account){
        return record!=null&&record.has(field)&&owner(account).equals(record.optString(field));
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
                    .put("source",recipe.getInt("id")+":ic1:"+group).put("choiceOption",o.getString("id")).put("scalable",true));
            }
        }
        return result;
    }
    static JSONArray ordinary(JSONObject recipe,double factor,boolean shopping)throws JSONException{return ordinary(recipe,null,factor,shopping);}
    static JSONArray ordinary(JSONObject recipe,JSONObject methods,double factor,boolean shopping)throws JSONException{
        boolean mixed=CombinedRecipeRules.mixed(recipe);
        if(mixed)CombinedRecipeRules.requireRoute(recipe,methods);
        JSONArray result=new JSONArray(),base=recipe.getJSONArray("ingredients"),details=recipe.optJSONArray("ingredientDetails");
        for(int i=0;i<base.length();i++){
            JSONObject row=base.getJSONObject(i),detail=details==null?null:details.getJSONObject(i);
            if(mixed&&(!RecipeMethodGroups.matches(row,methods)||detail!=null&&!RecipeMethodGroups.matches(detail,methods)))continue;
            if(shopping&&(!row.optBoolean("shopping",true)||detail!=null&&detail.has("shopping")&&!detail.optBoolean("shopping",false)))continue;
            String name=row.getString("name");
            if(shopping&&RecipePageRules.normalized(name).equals("вода от варки пасты"))continue;
            JSONObject q=detail==null?null:mixed?RecipeMethodGroups.quantity(detail,methods):detail.optJSONObject("quantity");
            boolean scalable=q==null||q.optBoolean("scalable",true);
            String raw=mixed&&q!=null?q.optString("raw",row.getString("quantity")):row.getString("quantity"),amount=MealPlanData.amount(raw,factor,scalable);
            String[] names=RecipePageRules.ingredientNames(name,amount);
            for(int part=0;part<names.length;part++){
                String rowId=row.optString("id","");
                String stable=rowId.matches("[A-Za-z0-9][A-Za-z0-9_-]{0,63}")?"baseid:"+rowId+":"+part:"base:"+i+":"+part;
                JSONObject identity=detail==null?row:detail;
                String product=identity.isNull("productId")?"":identity.optString("productId","");
                JSONObject value=new JSONObject().put("name",names[part]).put("quantity",amount).put("group",row.optString("group","Ингредиенты"))
                    .put("productId",names.length==1?product:"").put("scalable",scalable).put("index",i)
                    .put("baseSource",stable).put("source",recipe.getInt("id")+":"+stable);
                if(names.length==1&&row.has("image"))value.put("image",row.optString("image"));
                result.put(value);
            }
        }
        return result;
    }
    static JSONArray projectRecipe(JSONObject recipe,Selection state,double factor,boolean shopping)throws JSONException{return projectRecipe(recipe,null,state,factor,shopping);}
    static JSONArray projectRecipe(JSONObject recipe,JSONObject methods,Selection state,double factor,boolean shopping)throws JSONException{
        JSONArray result=ordinary(recipe,methods,factor,shopping),options=project(recipe,state,factor,shopping);
        for(int i=0;i<options.length();i++)result.put(options.getJSONObject(i));
        return result;
    }
    /** Preserve MealPlanData.uid's four colon-separated components. */
    static String planSuffix(JSONObject ingredient,int index){
        return ingredient.has("choiceGroup")?"ic1-"+ingredient.optString("choiceGroup"):
            ingredient.has("baseSource")?ingredient.optString("baseSource").replace(':','-'):String.valueOf(ingredient.optInt("index",index));
    }
    /** Explicitly replace this recipe's generated rows, including old numeric sources.
     * Never infer a legacy option from a title/position or touch plan/manual rows. */
    static boolean owns(JSONObject row,int recipe){
        if(row==null||!row.optString("planWeek").isEmpty())return false;
        String prefix=java.util.regex.Pattern.quote(recipe+":");
        return row.optString("source").matches(prefix+"(?:[0-9]+|base:[0-9]+:[0-9]+|baseid:[A-Za-z0-9][A-Za-z0-9_-]{0,63}:[0-9]+|ic1:[a-zA-Z0-9][a-zA-Z0-9_-]{0,63})");
    }
    static JSONArray reconcile(JSONArray old,JSONArray desired,int recipe)throws JSONException{
        Map<String,JSONObject> next=new LinkedHashMap<>();
        for(int i=0;i<desired.length();i++){
            JSONObject row=desired.getJSONObject(i);String source=row.getString("source");
            if(!owns(row,recipe)||next.put(source,row)!=null)throw new JSONException("Invalid recipe source");
        }
        JSONArray result=new JSONArray();
        for(int i=0;i<old.length();i++){
            JSONObject row=old.optJSONObject(i);
            if(!owns(row,recipe)){
                result.put(old.get(i));continue;
            }
            JSONObject wanted=next.remove(row.optString("source"));
            if(wanted==null)continue;
            boolean unchanged=row.optString("choiceOption").equals(wanted.optString("choiceOption"))&&row.optString("productId").equals(wanted.optString("productId"))&&row.optString("name").equals(wanted.optString("name"))&&row.optString("quantity").equals(wanted.optString("quantity"));
            JSONObject updated=new JSONObject(wanted.toString());
            if(unchanged&&row.has("id"))updated.put("id",row.getString("id"));
            updated.put("checked",unchanged&&row.optBoolean("checked"));
            result.put(updated);
        }
        for(JSONObject row:next.values())result.put(row);
        return result;
    }
}
