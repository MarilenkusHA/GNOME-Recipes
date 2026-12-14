package home.gnome.chef;
import java.nio.file.*;
import java.util.*;
import org.json.*;

public final class IngredientChoicesTest {
    static int checks;
    static void ok(boolean v,String s){checks++;if(!v)throw new AssertionError(s);}
    interface Action{void run()throws Exception;}
    static void bad(Action a,String s)throws Exception{try{a.run();}catch(JSONException expected){ok(true,s);return;}throw new AssertionError(s);}
    static JSONObject copy(JSONObject r)throws Exception{return new JSONObject(r.toString());}
    static JSONObject group(JSONObject r)throws Exception{return IngredientChoices.groups(r).getJSONObject(0);}
    static JSONObject option(JSONObject r,int i)throws Exception{return group(r).getJSONArray("options").getJSONObject(i);}
    static JSONObject find(JSONArray list,int id)throws Exception{for(int i=0;i<list.length();i++)if(list.getJSONObject(i).getInt("id")==id)return list.getJSONObject(i);throw new AssertionError("recipe "+id);}
    static JSONObject findName(JSONArray list,String name)throws Exception{for(int i=0;i<list.length();i++)if(list.getJSONObject(i).getString("name").equals(name))return list.getJSONObject(i);throw new AssertionError(name);}
    static JSONArray project(JSONObject r,String selected,double f,boolean shopping)throws Exception{return IngredientChoices.project(r,g->selected,f,shopping);}
    public static void main(String[] args)throws Exception{
        JSONObject fixture=new JSONObject(Files.readString(Path.of(args[0])));
        JSONArray catalog=fixture.getJSONArray("recipes"),icons=fixture.getJSONArray("icons");
        Set<String> registry=new HashSet<>();for(int i=0;i<icons.length();i++)registry.add(icons.getString(i));
        IngredientChoices.Icons known=registry::contains;
        JSONObject optional=find(catalog,903),one=find(catalog,911);
        for(int i=0;i<catalog.length();i++)IngredientChoices.validate(catalog.getJSONObject(i),known);
        ok(project(optional,"",1,true).length()==0,"optional off");
        ok(project(optional,"walnut",1,true).getJSONObject(0).getString("quantity").equals("30–40 г"),"optional on");
        ok(project(optional,"walnut",2,true).getJSONObject(0).getString("quantity").equals("60–80 г"),"double range");
        ok(project(optional,"walnut",1,true).getJSONObject(0).getString("quantity").equals("30–40 г"),"return to original amount");
        ok(project(optional,"removed",1,true).length()==0,"removed optional stays off");
        ok(project(one,"",1,true).getJSONObject(0).getString("name").equals("Крабовые палочки"),"one default");
        ok(project(one,"fish",2,true).getJSONObject(0).getString("quantity").equals("300 г"),"one own amount");
        ok(project(one,"removed",1,true).getJSONObject(0).getString("id").equals("crab"),"deleted variant defaults");
        JSONObject reorder=copy(one);JSONArray reversed=new JSONArray().put(option(one,1)).put(option(one,0));group(reorder).put("options",reversed);
        ok(project(reorder,"fish",1,true).getJSONObject(0).getString("id").equals("fish"),"reorder stable");
        JSONObject three=copy(one);group(three).getJSONArray("options").put(copy(option(one,1)).put("id","tofu").put("productId","tofu").put("iconKey","tofu"));
        IngredientChoices.validate(three,known);ok(project(three,"tofu",1,true).length()==1,"three options");
        JSONObject noShopping=copy(optional);option(noShopping,0).put("shopping",false);IngredientChoices.validate(noShopping,known);
        ok(project(noShopping,"walnut",1,true).length()==0&&project(noShopping,"walnut",1,false).length()==1,"shopping false only excludes purchase");
        JSONObject empty=copy(one);group(empty).put("options",new JSONArray());bad(()->IngredientChoices.validate(empty,known),"empty group");
        JSONObject unknown=copy(one);group(unknown).put("default","missing");bad(()->IngredientChoices.validate(unknown,known),"unknown default");
        JSONObject duplicate=copy(one);option(duplicate,1).put("id","crab");bad(()->IngredientChoices.validate(duplicate,known),"duplicate option ID");
        JSONObject duplicateGroup=copy(one);IngredientChoices.groups(duplicateGroup).put(group(duplicateGroup));bad(()->IngredientChoices.validate(duplicateGroup,known),"duplicate group ID");
        JSONObject wrong=copy(optional);wrong.getJSONObject("ingredientChoices").put("recipeId",999);bad(()->IngredientChoices.validate(wrong,known),"wrong recipe");
        JSONObject future=copy(optional);future.getJSONObject("ingredientChoices").put("version",2);bad(()->IngredientChoices.validate(future,known),"future version");
        JSONObject type=copy(optional);option(type,0).put("shopping","true");bad(()->IngredientChoices.validate(type,known),"strict boolean");
        JSONObject unknownIcon=copy(optional);option(unknownIcon,0).put("iconKey","missing");bad(()->IngredientChoices.validate(unknownIcon,known),"unknown icon");
        JSONObject overlap=copy(optional);overlap.getJSONArray("ingredients").put(new JSONObject().put("productId","walnut").put("name","Existing walnut"));bad(()->IngredientChoices.validate(overlap,known),"known overlap");
        JSONObject unsupported=copy(optional);option(unsupported,0).put("stepId","903-1-1");bad(()->IngredientChoices.validate(unsupported,known),"unsupported conditional mapping");
        ok(optional.getJSONArray("ingredients").length()==2,"salt and pepper remain independent");
        ok(RecipePageRules.toTaste("по вкусу")&&IngredientChoices.amount(new JSONObject().put("quantity","по вкусу"),2).equals("по вкусу"),"to taste unchanged");
        Map<String,Object> prefs=new HashMap<>();prefs.put(IngredientChoices.key(903,"A","extras"),"walnut");prefs.put(IngredientChoices.key(911,"A","filling"),"fish");prefs.put(IngredientChoices.key(903,"B","extras"),"");
        JSONObject first=IngredientChoices.freeze(optional,"A",prefs,null),second=IngredientChoices.freeze(one,"A",prefs,null);
        prefs.put(IngredientChoices.key(903,"A","extras"),"");
        ok(first.getString("extras").equals("walnut")&&second.getString("filling").equals("fish"),"two frozen recipes");
        ok(IngredientChoices.freeze(optional,"B",prefs,null).getString("extras").equals(""),"account isolation");
        ok(IngredientChoices.freeze(optional,"A",prefs,null).getString("extras").equals(""),"new opening current choice");
        JSONObject plan=new JSONObject().put(IngredientChoices.key(911,"A","filling"),"crab");
        ok(IngredientChoices.freeze(one,"A",prefs,plan).getString("filling").equals("crab"),"plan frozen choice");
        JSONArray manual=new JSONArray().put(new JSONObject().put("id","manual").put("name","Рыба").put("quantity","5 г")).put(new JSONObject().put("id","plan").put("source","911:plan:uid:ic1:filling").put("planWeek","test"));
        JSONArray saved=IngredientChoices.reconcile(manual,project(one,"crab",1,true),911);
        JSONArray changed=IngredientChoices.reconcile(saved,project(one,"fish",1,true),911);
        ok(changed.length()==3&&changed.getJSONObject(0).toString().equals(manual.getJSONObject(0).toString())&&changed.getJSONObject(1).toString().equals(manual.getJSONObject(1).toString()),"manual and plan preserved");
        ok(changed.getJSONObject(2).getString("name").equals("Красная рыба")&&changed.getJSONObject(2).getString("quantity").equals("150 г"),"replace only source");
        JSONArray optionalSaved=IngredientChoices.reconcile(manual,project(optional,"walnut",1,true),903);
        ok(IngredientChoices.reconcile(optionalSaved,project(optional,"",1,true),903).length()==2,"remove optional contribution only");
        JSONArray legacy=new JSONObject(Files.readString(Path.of(args[1]))).getJSONArray("recipes");
        for(int i=0;i<legacy.length();i++){JSONObject r=legacy.getJSONObject(i);IngredientChoices.validate(r,known);ok(project(r,"",1,true).length()==0,"legacy unchanged "+r.getInt("id"));}
        JSONObject r3=copy(find(legacy,3)),r4=find(legacy,4),r11=copy(find(legacy,11));
        JSONArray ingredients=r3.getJSONArray("ingredients");int idx=-1;for(int i=0;i<ingredients.length();i++)if(ingredients.getJSONObject(i).getString("name").equals("Грецкие орехи (по желанию)"))idx=i;
        ok(idx>=0,"003 old optional row exists");ingredients.remove(idx);
        r3.put("ingredientChoices",copy(optional.getJSONObject("ingredientChoices")).put("recipeId",3));IngredientChoices.validate(r3,known);
        ok(project(r3,"walnut",1,true).length()==1,"003 explicit test-only migration");
        ok(findName(r4.getJSONArray("ingredients"),"Грецкие орехи").getString("quantity").equals("40 г"),"004 unchanged");
        JSONArray old11=r11.getJSONArray("ingredients");int alt=-1;for(int i=0;i<old11.length();i++){JSONObject row=old11.getJSONObject(i);if(RecipePageRules.legacyAlternatives(row.getString("name"),row.getString("quantity")).length==2)alt=i;}
        ok(alt>=0,"011 legacy one-of preserved");old11.remove(alt);
        r11.put("ingredientChoices",copy(one.getJSONObject("ingredientChoices")).put("recipeId",11));IngredientChoices.validate(r11,known);
        ok(project(r11,"fish",1,true).length()==1&&project(r11,"fish",1,true).getJSONObject(0).getString("id").equals("fish"),"011 explicit test-only migration");
        JSONArray beforeMigration=new JSONArray().put(new JSONObject().put("id","manual").put("name","Соль").put("quantity","по вкусу"))
            .put(new JSONObject().put("id","old").put("source","911:1").put("name","Крабовые палочки").put("quantity","100 г"))
            .put(new JSONObject().put("id","plan").put("source","911:plan:x:1").put("name","Рыба").put("planWeek","test"));
        JSONArray refresh=IngredientChoices.reconcile(beforeMigration,IngredientChoices.projectRecipe(one,x->"fish",1,true),911);
        ok(refresh.length()==4,"old positional contribution replaced by complete new recipe");
        ok(refresh.getJSONObject(0).getString("id").equals("manual")&&refresh.getJSONObject(1).getString("id").equals("plan"),"explicit refresh preserves manual and plan");
        int selectedCount=0;for(int i=0;i<refresh.length();i++)if(refresh.getJSONObject(i).optString("source").equals("911:ic1:filling"))selectedCount++;
        ok(selectedCount==1,"one group contribution, no legacy duplicate");
        JSONArray plain=IngredientChoices.projectRecipe(optional,x->"",2,true);
        ok(plain.length()==2&&plain.getJSONObject(0).getString("quantity").equals("по вкусу")&&plain.getJSONObject(1).getString("name").equals("Перец"),"salt pepper independent in projection");
        // Exercise the real synchronizer candidate parser, with a synthetic ordinary
        // raw recipe + manifest entries; no Android or review assets in the JVM.
        JSONObject raw=copy(optional).put("markdown","test-only").put("title","Synthetic")
            .put("category","Test").put("cookingTime","10 мин").put("catalogLabel","Test").put("catalogIcon","test")
            .put("yieldLabel","4 порции").put("difficulty","easy").put("recipeTip","Test")
            .put("dishImage","recipes/photos/903.webp").put("ingredientImage","recipes/ingredients/903.webp")
            .put("stepGroups",new JSONArray().put(new JSONObject().put("title","Test").put("steps",new JSONArray()
            .put(new JSONObject().put("id","903-1-1").put("title","Test").put("text","Mix").put("image","recipes/images/903/903-1-1.webp").put("timers",new JSONArray())))));
        JSONObject files=new JSONObject().put("recipes/photos/903.webp",true).put("recipes/ingredients/903.webp",true)
            .put("recipes/images/903/903-1-1.webp",true).put("recipes/product-icons/walnut.webp",true);
        JSONArray cache=RecipeCatalogNormalize.normalize(new JSONArray().put(raw),null,null,files);
        ok(cache.getJSONObject(0).getJSONObject("ingredientChoices").getInt("version")==1,"actual synced raw contract retained");
        ok(IngredientChoices.projectRecipe(cache.getJSONObject(0),x->"walnut",2,true).length()==3,"normal sync without review metadata");
        String snapshot=cache.toString();
        JSONObject wrongSync=copy(raw);wrongSync.getJSONObject("ingredientChoices").put("version",2);
        bad(()->RecipeCatalogNormalize.normalize(new JSONArray().put(wrongSync),cache,null,files),"reject unsupported update");
        ok(cache.toString().equals(snapshot),"candidate failure keeps previous snapshot");
        JSONObject noStructured=copy(raw);noStructured.remove("ingredients");
        try{RecipeCatalogNormalize.normalize(new JSONArray().put(noStructured),cache,null,files);throw new AssertionError("stale ingredients accepted");}
        catch(java.io.IOException expected){ok(true,"v1 requires explicit ordinary ingredients");}
        JSONObject plainRaw=copy(raw);plainRaw.remove("ingredientChoices");
        JSONArray normal=RecipeCatalogNormalize.normalize(new JSONArray().put(plainRaw),null,null,files);
        ok(!normal.getJSONObject(0).has("ingredientChoices")&&normal.getJSONObject(0).getJSONArray("ingredients").length()==2,"legacy raw still accepted");
        JSONObject downgraded=copy(plainRaw);downgraded.remove("ingredients");
        try{RecipeCatalogNormalize.normalize(new JSONArray().put(downgraded),cache,null,files);throw new AssertionError("v1 downgrade reused old ingredients");}
        catch(java.io.IOException expected){ok(true,"downgrade needs explicit ordinary ingredients");}
        JSONObject fromPlan=project(one,"fish",1,true).getJSONObject(0);
        String planSource="911:plan:dish-a:"+IngredientChoices.planSuffix(fromPlan,0);
        ok(MealPlanData.uid(planSource).equals("dish-a"),"choice plan source keeps UID");
        String baseSource="911:plan:dish-a:"+IngredientChoices.planSuffix(IngredientChoices.ordinary(one,1,true).getJSONObject(0),0);
        ok(MealPlanData.uid(baseSource).equals("dish-a")&&!baseSource.equals(planSource),"ordinary plan source keeps UID");
        List<JSONObject> oldPlan=Arrays.asList(new JSONObject().put("source",planSource).put("planWeek","old").put("planDate","old-day"),
            new JSONObject().put("source",baseSource).put("planWeek","old").put("planDate","old-day"),
            new JSONObject().put("id","manual"));
        JSONObject moved=new JSONObject().put("source",baseSource).put("planWeek","new").put("planDate","new-day");
        List<JSONObject> refreshed=MealPlanData.reconcile(oldPlan,Collections.singletonList(moved),Collections.singleton("dish-a"),"new","new-day",
            row->new MealPlanData.ShoppingKey(row.optString("source"),row.optString("planWeek"),row.optString("planDate")));
        ok(refreshed.size()==2&&refreshed.get(0).optString("id").equals("manual")&&refreshed.get(1)==moved,"moved plan removes obsolete optional contribution");
        // Exercise real session records and process-state restoration, not
        // just the standalone freeze function.
        JSONObject firstRecipe=cache.getJSONObject(0);
        JSONObject secondRecipe=copy(one).put("groups",new JSONArray().put(new JSONObject().put("steps",new JSONArray().put(new JSONObject().put("id","911-1-1")))));
        Map<String,Object> state=new HashMap<>();
        state.put("cloud:owner","A");
        state.put(IngredientChoices.key(903,"A","extras"),"walnut");
        state.put(IngredientChoices.key(903,"B","extras"),"");
        state.put(IngredientChoices.key(911,"A","filling"),"crab");
        ok(CookingSessions.prepareNew(state,903,null,1000,"one"),"prepare first recipe");
        state.put("cooking:recipe",903);state.put("cooking:recipeSnapshot",firstRecipe.toString());state.put("cooking:startedAt",1000L);
        ok(CookingSessions.checkpoint(state,null,1000,"one",true,false),"persist first recipe");
        ok(CookingSessions.prepareNew(state,911,null,2000,"two"),"prepare second recipe");
        state.put("cooking:recipe",911);state.put("cooking:recipeSnapshot",secondRecipe.toString());state.put("cooking:startedAt",2000L);
        state.put("cooking:planUid","dish-a");
        state.put("cooking:planIngredientChoices",new JSONObject().put(IngredientChoices.key(911,"A","filling"),"fish").toString());
        ok(CookingSessions.checkpoint(state,null,2000,"two",true,false),"persist second recipe from plan");
        state.put(IngredientChoices.key(903,"A","extras"),"");
        state.put("cloud:owner","B");
        Map<String,Object> reopened=new HashMap<>(state);
        ok(CookingSessions.activate(reopened,903,null,3000,"ignored"),"restore first offline");
        JSONObject frozen1=(JSONObject)CookingSessions.setting(reopened,903,"ingredientChoicesV1",null);
        ok(frozen1.getString("extras").equals("walnut"),"first choice remains frozen across account and preference change");
        ok(!((JSONObject)CookingSessions.setting(reopened,903,"choices",null)).has(IngredientChoices.key(903,"B","extras")),"other account preference not in legacy settings");
        ok(CookingSessions.activate(reopened,911,null,4000,"ignored"),"restore second offline");
        JSONObject frozen2=(JSONObject)CookingSessions.setting(reopened,911,"ingredientChoicesV1",null);
        ok(frozen2.getString("filling").equals("fish"),"plan choice remains frozen after switch");
        JSONObject frozenRecipe=CookingSessions.snapshot(CookingSessions.record(reopened,903));
        ok(project(frozenRecipe,frozen1.getString("extras"),2,true).getJSONObject(0).getString("quantity").equals("60–80 г"),"actual stored recipe and choice retain amount");
        System.out.println("IngredientChoices: "+checks+" checks PASS");
    }
}
