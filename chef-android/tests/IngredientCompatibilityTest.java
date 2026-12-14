package home.gnome.chef;
import org.json.*;
import java.util.*;
import java.nio.file.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

public final class IngredientCompatibilityTest {
    static JSONArray report=new JSONArray();
    static int fails;
    static JSONObject cp(JSONObject o)throws JSONException{return new JSONObject(o.toString());}
    static JSONObject recipe(JSONArray a,int id)throws JSONException{for(int i=0;i<a.length();i++)if(a.getJSONObject(i).getInt("id")==id)return a.getJSONObject(i);throw new JSONException("Missing recipe");}
    static JSONObject group(JSONObject r)throws JSONException{return r.getJSONObject("ingredientChoices").getJSONArray("groups").getJSONObject(0);}
    static JSONObject option(JSONObject r,int i)throws JSONException{return group(r).getJSONArray("options").getJSONObject(i);}
    static void result(String name,Object input,Object expected,Object actual)throws JSONException{
        boolean pass=PersonalWorkshop.same(expected,actual);
        report.put(new JSONObject().put("case",name).put("input",input).put("expected",expected).put("actual",actual).put("result",pass?"PASS":"FAIL"));
        if(!pass)fails++;
    }
    static void check(String name,boolean pass)throws JSONException{result(name,"see scenario",true,pass);}
    static JSONObject manifest(JSONObject raw,Set<String> icons)throws JSONException{
        int id=raw.getInt("id");String num=String.format(Locale.ROOT,"%03d",id);
        JSONObject f=new JSONObject().put("recipes/photos/"+num+".webp",true).put("recipes/ingredients/"+num+".webp",true).put("recipes/images/"+num+"/"+id+"-1-1.webp",true);
        for(String icon:icons)f.put("recipes/product-icons/"+icon+".webp",true);
        return f;
    }
    // Only the envelope required by RecipeSync is supplied. The editor's ingredient rows,
    // groups, IDs, options and quantities remain byte-for-byte in the source fixture.
    static JSONObject raw(JSONObject source)throws JSONException{
        JSONObject r=cp(source);int id=r.getInt("id");String num=String.format(Locale.ROOT,"%03d",id);
        return r.put("markdown","test-only").put("title","Test "+id).put("category","Test").put("cookingTime","10 мин")
            .put("catalogLabel","Test").put("catalogIcon","test").put("yieldLabel","4 порции").put("difficulty","easy").put("recipeTip","Test")
            .put("dishImage","recipes/photos/"+num+".webp").put("ingredientImage","recipes/ingredients/"+num+".webp")
            .put("stepGroups",new JSONArray().put(new JSONObject().put("title","Test").put("steps",new JSONArray().put(new JSONObject()
                .put("id",id+"-1-1").put("title","Test").put("text","Mix").put("image","recipes/images/"+num+"/"+id+"-1-1.webp")
                .put("timers",new JSONArray().put(new JSONObject().put("minSeconds",60).put("maxSeconds",60)))))));
    }
    static JSONArray normalize(JSONObject source,JSONArray previous,Set<String> icons)throws Exception{
        JSONObject r=raw(source);return RecipeCatalogNormalize.normalize(new JSONArray().put(r),previous,null,manifest(r,icons));
    }
    static JSONObject cached(JSONArray rows,Set<String> icons)throws JSONException{
        JSONObject art=new JSONObject();for(String icon:icons)art.put("art/product_icons/"+icon+".webp",new JSONObject());
        return new JSONObject().put("recipes",rows).put("art",art);
    }
    static JSONArray reopen(JSONObject state,Path file)throws Exception{
        Files.writeString(file,state.toString(),StandardCharsets.UTF_8);
        try(InputStream in=Files.newInputStream(file)){return RecipeCacheDecode.read(in).getJSONArray("recipes");}
    }
    static JSONArray pairs(JSONObject r,JSONObject selection,int portions)throws Exception{
        JSONArray rows=IngredientChoices.project(r,g->selection.optString(g,""),(double)portions/r.getInt("basePortions"),true),out=new JSONArray();
        for(int i=0;i<rows.length();i++){JSONObject p=rows.getJSONObject(i);out.put(new JSONArray().put(p.getString("productId")).put(p.getString("quantity")));}
        return out;
    }
    static void validation(String name,JSONObject source,boolean expected,Set<String> icons,Path disk)throws Exception{
        boolean live=true,read=true;
        try{normalize(source,null,icons);}catch(Exception invalid){live=false;}
        try{reopen(cached(new JSONArray().put(source),icons),disk);}catch(Exception invalid){read=false;}
        result(name,source, new JSONObject().put("normalize",expected).put("disk",expected),new JSONObject().put("normalize",live).put("disk",read));
    }
    static JSONObject many(JSONObject sample,int count)throws Exception{
        JSONObject r=cp(sample);JSONArray gs=new JSONArray();
        for(int i=0;i<count;i++){JSONObject o=cp(option(sample,0)).put("id","o"+i).put("productId","p"+i).put("name","Test product "+i);
            gs.put(new JSONObject().put("id","g"+i).put("mode","optional").put("default",JSONObject.NULL).put("options",new JSONArray().put(o)));}
        r.getJSONObject("ingredientChoices").put("groups",gs);return r;
    }
    static JSONArray shopping(JSONObject r,String selected)throws Exception{
        JSONArray rows=IngredientChoices.projectRecipe(r,g->selected,1,true);
        for(int i=0;i<rows.length();i++)rows.getJSONObject(i).put("id",UUID.randomUUID().toString()).put("checked",false);
        return rows;
    }
    static JSONObject source(JSONArray rows,String key)throws Exception{for(int i=0;i<rows.length();i++)if(key.equals(rows.getJSONObject(i).optString("source")))return rows.getJSONObject(i);return null;}
    static void run(String[] args,Path disk)throws Exception{
        JSONObject fixture=new JSONObject(Files.readString(Path.of(args[0])));
        JSONArray recipes=fixture.getJSONArray("recipes"),products=fixture.getJSONArray("products");
        Set<String> icons=new HashSet<>();for(int i=0;i<products.length();i++)icons.add(products.getJSONObject(i).getString("iconKey"));
        JSONObject r903=recipe(recipes,903),r904=recipe(recipes,904);
        for(int i=0;i<recipes.length();i++){
            JSONObject original=recipes.getJSONObject(i);
            validation("shared-"+original.getInt("id"),original,true,icons,disk);
            JSONObject normalized=normalize(original,null,icons).getJSONObject(0);
            check("unchanged-choice-"+original.getInt("id"),PersonalWorkshop.same(original.getJSONObject("ingredientChoices"),normalized.getJSONObject("ingredientChoices")));
            check("unchanged-ordinary-"+original.getInt("id"),PersonalWorkshop.same(original.getJSONArray("ingredients"),normalized.getJSONArray("ingredients")));
        }
        JSONArray cases=fixture.getJSONArray("cases");
        for(int i=0;i<cases.length();i++){
            JSONObject test=cases.getJSONObject(i);JSONObject original=recipe(recipes,test.getInt("recipeId"));
            JSONObject normalized=normalize(original,null,icons).getJSONObject(0);
            JSONObject reloaded=reopen(cached(new JSONArray().put(normalized),icons),disk).getJSONObject(0);
            result(test.getString("id"),test,test.getJSONArray("expected"),pairs(normalized,test.getJSONObject("selection"),test.getInt("portions")));
            result(test.getString("id")+"-disk",test,test.getJSONArray("expected"),pairs(reloaded,test.getJSONObject("selection"),test.getInt("portions")));
        }
        JSONArray variants=fixture.getJSONArray("variants");
        for(int i=0;i<variants.length();i++){
            JSONObject t=variants.getJSONObject(i),r=t.getJSONObject("recipe"),e=t.getJSONObject("expected");boolean valid=e.getBoolean("valid");
            validation(t.getString("id"),r,valid,icons,disk);
            if(valid)result(t.getString("id")+"-projection",t,e.getJSONArray("purchases"),pairs(normalize(r,null,icons).getJSONObject(0),e.getJSONObject("selection"),4));
        }
        for(int size:new int[]{0,1,40,41,100})validation("groups-"+size,many(r903,size),size>=1&&size<=40,icons,disk);
        for(String key:new String[]{"id","productId"})for(int size:new int[]{64,65}){
            JSONObject r=cp(r903);option(r,0).put(key,"a".repeat(size));validation(key+"-"+size,r,size==64,icons,disk);
        }
        for(int size:new int[]{64,65}){JSONObject r=cp(r903);group(r).put("id","a".repeat(size));validation("group-id-"+size,r,size==64,icons,disk);}
        for(String key:new String[]{"id","productId","groupId"})for(String value:new String[]{"has space","a.b","a:b","-start","constructor","prototype"}){
            JSONObject r=cp(r903);if(key.equals("groupId"))group(r).put("id",value);else option(r,0).put(key,value);
            validation(key+"-"+value,r,false,icons,disk);
        }
        for(String key:new String[]{"name","quantity","group"})for(String value:new String[]{"","   ","\u00a0","a".repeat(200),"a".repeat(201),"🥕".repeat(200),"🥕".repeat(201)}){
            JSONObject r=cp(r903);option(r,0).put(key,value);
            validation(key+"-"+value.codePointCount(0,value.length())+"-"+Integer.toHexString(value.isEmpty()?0:value.codePointAt(0)),r,value.codePointCount(0,value.length())==200,icons,disk);
        }
        JSONObject absent=cp(r903);absent.remove("ingredientChoices");
        // Legacy normalizer requires its historical group field. Supply an ordinary legacy envelope.
        for(int i=0;i<absent.getJSONArray("ingredients").length();i++)absent.getJSONArray("ingredients").getJSONObject(i).put("group","Ингредиенты");
        validation("absent",absent,true,icons,disk);
        validation("explicit-null",cp(r903).put("ingredientChoices",JSONObject.NULL),false,icons,disk);
        JSONObject extra=cp(r903);option(extra,0).put("future",true);validation("unapproved-field",extra,false,icons,disk);
        JSONObject dup=cp(r904);option(dup,1).put("productId","fish");validation("duplicate-product",dup,false,icons,disk);
        JSONObject invalidIcon=cp(r903);option(invalidIcon,0).put("iconKey","not_registered");validation("unregistered-icon",invalidIcon,false,icons,disk);
        JSONObject wrongType=cp(r903);option(wrongType,0).put("shopping","true");validation("shopping-string",wrongType,false,icons,disk);
        JSONObject ambiguous=cp(r903);ambiguous.getJSONArray("ingredients").put(new JSONObject().put("name","Грецкие орехи").put("quantity","30–40 г"));
        validation("ambiguous-ordinary-name",ambiguous,false,icons,disk);
        JSONArray legacy=new JSONObject(Files.readString(Path.of(args[1]))).getJSONArray("recipes");
        JSONObject old3=cp(recipe(legacy,3)),new3=cp(old3);JSONArray rows=new3.getJSONArray("ingredients");int index=-1;
        for(int i=0;i<rows.length();i++)if(rows.getJSONObject(i).getString("name").equals("Грецкие орехи (по желанию)"))index=i;
        if(index<0)throw new AssertionError("003 fixture");
        rows.remove(index);new3.put("ingredientChoices",cp(r903.getJSONObject("ingredientChoices")).put("recipeId",3));
        boolean refused=false;try{normalize(new3,new JSONArray().put(old3),icons);}catch(JSONException expected){refused=expected.getMessage().contains("Ambiguous legacy");}
        check("003-unidentified-old-row-refused",refused);
        // Explicit test-only migration proof; no production row assignment.
        old3.getJSONArray("ingredients").getJSONObject(index).put("id","walnut").put("productId","walnut");
        JSONObject migrated=normalize(new3,new JSONArray().put(old3),icons).getJSONObject(0);
        check("003-explicit-stable-migration",pairs(migrated,new JSONObject().put("extras","walnut"),8).getJSONArray(0).getString(1).equals("60–80 г"));
        JSONObject old4=recipe(legacy,4);boolean forty=false;
        for(int i=0;i<old4.getJSONArray("ingredients").length();i++){JSONObject x=old4.getJSONArray("ingredients").getJSONObject(i);if(x.optString("name").equals("Грецкие орехи")&&x.optString("quantity").equals("40 г"))forty=true;}
        check("004-unchanged",forty&&!IngredientChoices.present(old4));
        check("011-legacy",RecipePageRules.legacyAlternatives("Крабовые палочки или красная рыба","≈ 100 г (один вариант)").length==2);
        JSONObject first=normalize(r903,null,icons).getJSONObject(0),second=normalize(r904,null,icons).getJSONObject(0);
        check("salt-pepper",IngredientChoices.projectRecipe(first,g->"",1,true).length()==2);
        Map<String,Object> p=new HashMap<>();p.put("cloud:owner","A");p.put(IngredientChoices.key(903,"A","extras"),"walnut");
        CookingSessions.prepareNew(p,903,null,1000,"one");p.put("cooking:recipe",903);p.put("cooking:recipeSnapshot",first.toString());p.put("cooking:startedAt",1000L);
        check("session-A",CookingSessions.checkpoint(p,null,1000,"one",true,false));
        p.put("timer:recipe:903-1-1:0",903);p.put("timer:session:903-1-1:0","one");p.put("timer:end:903-1-1:0",61000L);
        p.put("timer:duration:903-1-1:0",60000L);p.put("timer:run:903-1-1:0","timer-a");
        CookingSessions.prepareNew(p,904,null,2000,"two");p.put("cooking:recipe",904);p.put("cooking:recipeSnapshot",second.toString());p.put("cooking:startedAt",2000L);
        p.put("cooking:planUid","planned");p.put("cooking:planIngredientChoices",new JSONObject().put(IngredientChoices.key(904,"A","filling"),"crab").toString());
        check("session-plan-A",CookingSessions.checkpoint(p,null,2000,"two",true,false));
        Map<String,Object> before=new HashMap<>(p);
        JSONObject bad=cp(r903);bad.getJSONObject("ingredientChoices").put("version",2);
        try{normalize(bad,new JSONArray().put(first),icons);throw new AssertionError("invalid accepted");}catch(JSONException expected){}
        check("invalid-update-preserves-cooking-and-timer",before.equals(p)&&CookingSessions.owns(p,"903-1-1:0",903));
        p.put("cloud:owner","B");Map<String,Object> reopened=new HashMap<>(p);
        JSONObject settings=CookingSessions.record(reopened,903).getJSONObject("settings");
        check("account-B-denied",!IngredientChoices.owned(settings,"ingredientChoicesOwner","B")&&IngredientChoices.owned(settings,"ingredientChoicesOwner","A"));
        check("account-B-default",IngredientChoices.freeze(first,"B",reopened,null).getString("extras").isEmpty());
        check("unowned-not-adopted",!IngredientChoices.owned(new JSONObject(),"ingredientChoicesOwner","B"));
        JSONObject plan=new JSONObject().put("ingredientChoicesOwner",IngredientChoices.owner("A"));
        check("plan-owner",IngredientChoices.owned(plan,"ingredientChoicesOwner","A")&&!IngredientChoices.owned(plan,"ingredientChoicesOwner","B"));
        check("plan-frozen",((JSONObject)CookingSessions.setting(reopened,904,"ingredientChoicesV1",null)).getString("filling").equals("crab"));
        JSONArray manual=new JSONArray().put(new JSONObject().put("id","manual").put("name","Красная рыба").put("quantity","5 г"))
            .put(new JSONObject().put("id","plan").put("source","904:plan:week:ic1-filling").put("planWeek","week").put("name","Красная рыба"));
        JSONArray added=IngredientChoices.reconcile(manual,shopping(second,"fish"),904);
        JSONObject purchased=source(added,"904:ic1:filling");purchased.put("checked",true);String purchasedId=purchased.getString("id");
        JSONArray repeated=IngredientChoices.reconcile(added,shopping(second,"fish"),904);
        check("repeat-keeps-checked",source(repeated,"904:ic1:filling").optBoolean("checked")&&source(repeated,"904:ic1:filling").getString("id").equals(purchasedId)&&repeated.length()==added.length());
        JSONArray changed=IngredientChoices.reconcile(repeated,shopping(second,"crab"),904);
        check("switch-clears-checked",!source(changed,"904:ic1:filling").optBoolean("checked")&&source(changed,"904:ic1:filling").getString("quantity").equals("80 г"));
        check("manual-and-plan-same-name",PersonalWorkshop.same(manual.getJSONObject(0),changed.getJSONObject(0))&&PersonalWorkshop.same(manual.getJSONObject(1),changed.getJSONObject(1)));
        for(int i=0;i<changed.length();i++)if("904:ic1:filling".equals(changed.getJSONObject(i).optString("source"))){changed.remove(i);break;}
        check("delete-readd",IngredientChoices.reconcile(changed,shopping(second,"crab"),904).length()==added.length());
    }
    public static void main(String[] args)throws Exception{
        Path disk=Files.createTempFile("chef-cache",".json"),out=Path.of(args[2]);
        try{run(args,disk);}catch(Exception|AssertionError e){fails++;report.put(new JSONObject().put("case","unexpected").put("input","test runner").put("expected","no error").put("actual",e.toString()).put("result","FAIL"));e.printStackTrace();}
        finally{Files.deleteIfExists(disk);Files.createDirectories(out.getParent());Files.writeString(out,new JSONObject().put("cases",report).put("failed",fails).toString(2));}
        System.out.println("IngredientCompatibility: "+report.length()+" cases, "+fails+" failures");
        if(fails!=0)throw new AssertionError("compatibility failures");
    }
}
