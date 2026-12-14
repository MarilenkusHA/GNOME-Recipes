package home.gnome.chef;
import java.util.*;
import java.nio.file.*;
import java.io.*;
import org.json.*;
public final class ConditionalInstructionsTest {
    static JSONArray report=new JSONArray();static int failures;
    interface Action{void run()throws Exception;}
    static void result(String name,Object expected,Object actual)throws Exception{
        boolean pass=PersonalWorkshop.same(expected,actual);
        report.put(new JSONObject().put("case",name).put("expected",expected).put("actual",actual).put("result",pass?"PASS":"FAIL"));
        if(!pass)failures++;
    }
    static void ok(String name,boolean pass)throws Exception{result(name,true,pass);}
    static void bad(String name,Action a)throws Exception{try{a.run();result(name,"reject","accepted");}catch(JSONException expected){result(name,"reject","reject");}}
    static JSONObject cp(JSONObject r)throws Exception{return new JSONObject(r.toString());}
    static JSONObject find(JSONArray a,int id)throws Exception{for(int i=0;i<a.length();i++)if(a.getJSONObject(i).getInt("id")==id)return a.getJSONObject(i);throw new AssertionError();}
    static JSONObject step(JSONObject r)throws Exception{return MethodDialogRules.stepGroups(r).getJSONObject(0).getJSONArray("steps").getJSONObject(0);}
    static JSONObject ext(JSONObject r)throws Exception{return r.getJSONObject("conditionalInstructions");}
    static JSONObject rule(JSONObject r)throws Exception{return ext(r).getJSONArray("steps").getJSONObject(0);}
    static JSONArray branches(JSONObject r)throws Exception{return rule(r).getJSONArray("branches");}
    static IngredientChoices.Selection select(JSONObject s){return g->s.isNull(g)?"":s.optString(g,"");}
    static JSONObject raw(JSONObject source)throws Exception{
        JSONObject r=cp(source);int id=r.getInt("id");
        return r.put("markdown","Safe test base only").put("title","Test "+id).put("category","Test").put("cookingTime","10 мин").put("catalogLabel","Test").put("catalogIcon","test").put("yieldLabel","4 порции").put("difficulty","easy").put("recipeTip","Проверьте готовность.").put("dishImage","recipes/photos/"+id+".webp").put("ingredientImage","recipes/ingredients/"+id+".webp");
    }
    static Set<String> icons=new HashSet<>(Arrays.asList("walnut","fish","crab","cheese"));
    static JSONObject manifest(JSONObject r)throws Exception{
        int id=r.getInt("id");JSONObject f=new JSONObject().put("recipes/photos/"+id+".webp",true).put("recipes/ingredients/"+id+".webp",true).put("recipes/images/"+id+"/"+id+"-1-1.webp",true);
        JSONArray groups=MethodDialogRules.stepGroups(r);
        for(int i=0;i<groups.length();i++){
            JSONArray steps=groups.getJSONObject(i).getJSONArray("steps");
            for(int j=0;j<steps.length();j++)f.put(steps.getJSONObject(j).getString("image"),true);
        }
        for(String icon:icons)f.put("recipes/product-icons/"+icon+".webp",true);return f;
    }
    static JSONObject normalize(JSONObject source,JSONArray previous)throws Exception{
        JSONObject r=raw(source);return RecipeCatalogNormalize.normalize(new JSONArray().put(r),previous,null,manifest(r)).getJSONObject(0);
    }
    static JSONObject cache(JSONObject r)throws Exception{
        JSONObject art=new JSONObject();for(String icon:icons)art.put("art/product_icons/"+icon+".webp",new JSONObject());
        return new JSONObject().put("recipes",new JSONArray().put(r)).put("art",art);
    }
    static JSONObject reload(JSONObject r)throws Exception{
        Path p=Files.createTempFile("conditional-cache",".json");
        try{Files.writeString(p,cache(r).toString());try(InputStream in=Files.newInputStream(p)){return RecipeCacheDecode.read(in).getJSONArray("recipes").getJSONObject(0);}}
        finally{Files.deleteIfExists(p);}
    }
    static void invalid(String name,JSONObject r)throws Exception{
        bad(name+"-normalize",()->normalize(r,null));bad(name+"-disk",()->reload(r));
    }
    static void run(String[] args)throws Exception{
        JSONObject fixture=new JSONObject(Files.readString(Path.of(args[1]))),source=new JSONObject(Files.readString(Path.of(args[0])));
        JSONArray recipes=fixture.getJSONArray("recipes"),originals=source.getJSONArray("recipes");
        JSONObject a=find(recipes,903),b=find(recipes,904);
        for(JSONObject r:Arrays.asList(a,b)){
            JSONObject original=find(originals,r.getInt("id"));
            ok("exact-v1-"+r.getInt("id"),PersonalWorkshop.same(r.getJSONObject("ingredientChoices"),original.getJSONObject("ingredientChoices")));
            ok("exact-base-"+r.getInt("id"),PersonalWorkshop.same(r.getJSONArray("ingredients"),original.getJSONArray("ingredients")));
        }
        JSONArray tests=fixture.getJSONArray("cases");
        for(int i=0;i<tests.length();i++){
            JSONObject t=tests.getJSONObject(i),r=normalize(find(recipes,t.getInt("recipeId")),null);
            String name=t.getInt("recipeId")+"-"+t.getJSONObject("selection");
            IngredientChoices.Selection selection=select(t.getJSONObject("selection"));
            JSONObject base=step(r),rendered=ConditionalInstructions.step(r,base,selection);
            result(name+"-overview",t.getString("overview"),ConditionalInstructions.overview(r,base,selection));
            result(name+"-detail",t.getString("text"),rendered.getString("text"));
            result(name+"-speech",t.getString("speech"),rendered.getString("text"));
            result(name+"-tip",t.isNull("tip")?"":t.getString("tip"),ConditionalInstructions.tip(r,base,selection));
            List<CookingState.Advice> tips=ConditionalInstructions.advice(r,base,new JSONObject(),selection);
            ok(name+"-warning",tips.stream().anyMatch(x->"warning".equals(x.type)&&x.text.equals("Соблюдайте чистоту рабочих поверхностей.")));
            ok(name+"-tip-visibility",tips.stream().anyMatch(x->x.text.equals(t.optString("tip")))==!t.isNull("tip"));
            JSONObject unchanged=cp(rendered);unchanged.put("text",base.getString("text"));
            ok(name+"-step-invariants",PersonalWorkshop.same(unchanged,base)&&CookingState.timerIndices(rendered,new JSONObject()).equals(CookingState.timerIndices(base,new JSONObject())));
            JSONObject disk=reload(r);result(name+"-disk",t.getString("text"),ConditionalInstructions.step(disk,step(disk),selection).getString("text"));
            JSONArray purchases=IngredientChoices.project(r,selection,1,true);
            JSONArray doubled=IngredientChoices.project(r,selection,2,true);
            String expected=t.getInt("recipeId")==903?(t.getJSONObject("selection").isNull("extras")?"":"30–40 г"):t.getJSONObject("selection").optString("filling").equals("fish")?"120 г":"80 г";
            result(name+"-purchase",expected,purchases.length()==0?"":purchases.getJSONObject(0).getString("quantity"));
            String expectedDouble=expected.equals("30–40 г")?"60–80 г":expected.equals("120 г")?"240 г":expected.equals("80 г")?"160 г":"";
            result(name+"-double",expectedDouble,doubled.length()==0?"":doubled.getJSONObject(0).getString("quantity"));
            ok(name+"-salt-pepper",IngredientChoices.ordinary(r,1,true).length()==2);
        }
        JSONObject x=cp(a);ext(x).put("version",2);invalid("unknown-version",x);
        x=cp(a);ext(x).put("safeBase",false);invalid("unsafe-base",x);
        x=cp(a);ext(x).remove("safeBase");invalid("missing-base-attestation",x);
        x=cp(a);step(x).put("text"," ");invalid("missing-base-text",x);
        x=cp(a);rule(x).put("stepId","903-99");invalid("bad-step",x);
        x=cp(a);ext(x).getJSONArray("steps").put(cp(rule(x)));invalid("duplicate-step",x);
        x=cp(a);rule(x).getJSONArray("groups").put("missing");invalid("bad-group",x);
        x=cp(a);rule(x).getJSONArray("groups").put("extras");invalid("duplicate-group",x);
        x=cp(a);branches(x).remove(0);invalid("missing-off",x);
        x=cp(b);branches(x).getJSONObject(1).getJSONObject("when").put("filling","fish");invalid("duplicate-combination",x);
        x=cp(b);branches(x).getJSONObject(1).getJSONObject("when").put("filling","missing");invalid("bad-option",x);
        x=cp(a);branches(x).getJSONObject(0).getJSONObject("when").put("extras","");invalid("off-must-be-null",x);
        x=cp(a);branches(x).getJSONObject(0).put("timers",new JSONArray());invalid("timer-change",x);
        x=cp(a);branches(x).getJSONObject(0).put("tip",false);invalid("tip-type",x);
        x=cp(a);x.remove("ingredientChoices");invalid("no-choice-contract",x);
        x=cp(a);x.put("conditionalInstructions",JSONObject.NULL);invalid("explicit-null",x);
        JSONObject legacy=cp(a);legacy.remove("conditionalInstructions");JSONObject lr=normalize(legacy,null);
        JSONObject oldStep=step(lr);
        ok("legacy-no-extension",ConditionalInstructions.step(lr,oldStep,g->"")==oldStep);
        JSONObject multi=cp(a);JSONObject extra=cp(IngredientChoices.groups(b).getJSONObject(0));IngredientChoices.groups(multi).put(extra);
        rule(multi).getJSONArray("groups").put("filling");JSONArray combinations=new JSONArray();
        for(int i=0;i<2;i++)for(String filling:new String[]{"fish","crab"}){
            JSONObject branch=cp(branches(a).getJSONObject(i));branch.getJSONObject("when").put("filling",filling);
            branch.put("text","Авторская инструкция "+i+" "+filling);combinations.put(branch);
        }
        rule(multi).put("branches",combinations);JSONObject mr=normalize(multi,null);
        for(int i=0;i<2;i++)for(String filling:new String[]{"fish","crab"}){
            final int mode=i;String expected="Авторская инструкция "+i+" "+filling;
            ok("two-groups-"+i+filling,ConditionalInstructions.step(mr,step(mr),g->g.equals("extras")?(mode==0?"":"walnut"):filling).getString("text").endsWith(expected));
        }
        JSONObject sharedMatrix=fixture.getJSONObject("matrix"),matrix=normalize(sharedMatrix.getJSONObject("recipe"),null);
        JSONArray matrixCases=sharedMatrix.getJSONArray("cases");
        for(int i=0;i<matrixCases.length();i++){
            JSONObject row=matrixCases.getJSONObject(i);IngredientChoices.Selection selection=select(row.getJSONObject("selection"));
            String label="shared-matrix-"+i;
            result(label+"-overview",row.getString("overview"),ConditionalInstructions.overview(matrix,step(matrix),selection));
            result(label+"-text",row.getString("text"),ConditionalInstructions.step(matrix,step(matrix),selection).getString("text"));
            result(label+"-tip",row.isNull("tip")?"":row.getString("tip"),ConditionalInstructions.tip(matrix,step(matrix),selection));
            JSONArray buys=IngredientChoices.project(matrix,selection,1,true),pairs=new JSONArray();
            for(int j=0;j<buys.length();j++)pairs.put(new JSONArray().put(buys.getJSONObject(j).getString("productId")).put(buys.getJSONObject(j).getString("quantity")));
            result(label+"-purchases",row.getJSONArray("purchases"),pairs);
            JSONArray steps=MethodDialogRules.stepGroups(matrix).getJSONObject(0).getJSONArray("steps");
            List<String> ids=new ArrayList<>();for(int j=0;j<steps.length();j++)ids.add(steps.getJSONObject(j).getString("id"));
            int next=CookingState.target(0,ids.size(),1),back=CookingState.target(next,ids.size(),-1);
            ok(label+"-navigation",ids.equals(Arrays.asList("905-1-1","905-1-2"))&&next==1&&back==0&&
                ConditionalInstructions.step(matrix,steps.getJSONObject(next),selection).getString("text").equals("Переложите готовое блюдо на тарелку.")&&
                ConditionalInstructions.step(matrix,steps.getJSONObject(back),selection).getString("text").equals(row.getString("text")));
        }
        JSONObject ar=normalize(a,null),br=normalize(b,null);
        result("stale-plan-choice-not-defaulted","removed",ConditionalInstructions.planChoice(br,IngredientChoices.groups(br).getJSONObject(0),"removed"));
        result("new-plan-default","fish",ConditionalInstructions.planChoice(br,IngredientChoices.groups(br).getJSONObject(0),""));
        JSONObject corruptFrozen=cp(br);ext(corruptFrozen).put("version",2);
        ok("unsupported-frozen-contract",!ConditionalInstructions.validFrozen(corruptFrozen,new JSONObject().put("filling","fish")));
        ok("stale-selection-denied",!ConditionalInstructions.validSelection(br,g->"removed"));
        bad("stale-text-blocked",()->ConditionalInstructions.step(br,step(br),g->"removed"));
        JSONObject changed=cp(b);IngredientChoices.groups(changed).getJSONObject(0).put("default","crab");
        bad("silent-default-change",()->normalize(changed,new JSONArray().put(br)));
        JSONObject swapped=cp(b);IngredientChoices.groups(swapped).getJSONObject(0).getJSONArray("options").getJSONObject(0).put("productId","cheese");
        bad("silent-product-change",()->normalize(swapped,new JSONArray().put(br)));
        bad("silent-extension-removal",()->normalize(legacy,new JSONArray().put(ar)));
        Map<String,Object> p=new HashMap<>();p.put("cloud:owner","A");p.put(IngredientChoices.key(903,"A","extras"),"walnut");
        CookingSessions.prepareNew(p,903,null,1000,"a");p.put("cooking:recipe",903);p.put("cooking:recipeSnapshot",ar.toString());p.put("cooking:startedAt",1000L);p.put("cooking:selectedMethods","{\"kneading\":\"manual\",\"cooking\":\"oven\"}");
        ok("start-A",CookingSessions.checkpoint(p,null,1000,"a",true,false));
        p.put("timer:recipe:903-1-1:0",903);p.put("timer:session:903-1-1:0","a");p.put("timer:end:903-1-1:0",61000L);p.put("timer:paused:903-1-1:0",20000L);
        p.put(IngredientChoices.key(903,"A","extras"),"");p.put(IngredientChoices.key(904,"A","filling"),"crab");
        CookingSessions.prepareNew(p,904,null,2000,"b");p.put("cooking:recipe",904);p.put("cooking:recipeSnapshot",br.toString());p.put("cooking:startedAt",2000L);
        ok("start-B",CookingSessions.checkpoint(p,null,2000,"b",true,false));
        Map<String,Object> before=new HashMap<>(p);JSONObject invalid=cp(a);ext(invalid).put("version",7);
        bad("invalid-update",()->normalize(invalid,new JSONArray().put(ar)));ok("invalid-update-keeps-session",before.equals(p));
        Map<String,Object> reopened=new HashMap<>(p);
        ok("restore-A",CookingSessions.activate(reopened,903,null,3000,"unused"));
        JSONObject frozen=CookingSessions.snapshot(CookingSessions.record(reopened,903)),choices=(JSONObject)CookingSessions.setting(reopened,903,"ingredientChoicesV1",null);
        ok("frozen-A",ConditionalInstructions.step(frozen,step(frozen),g->choices.optString(g)).getString("text").contains("измельчённые грецкие орехи"));
        ok("paused-timer",CookingSessions.owns(reopened,"903-1-1:0",903)&&reopened.get("timer:paused:903-1-1:0").equals(20000L));
        ok("method-state-unchanged",reopened.get("cooking:selectedMethods").equals("{\"kneading\":\"manual\",\"cooking\":\"oven\"}"));
        ok("restore-B",CookingSessions.activate(reopened,904,null,4000,"unused"));
        JSONObject frozenB=CookingSessions.snapshot(CookingSessions.record(reopened,904)),choicesB=(JSONObject)CookingSessions.setting(reopened,904,"ingredientChoicesV1",null);
        ok("frozen-B",ConditionalInstructions.step(frozenB,step(frozenB),g->choicesB.optString(g)).getString("text").contains("крабовые палочки"));
        ok("frozen-missing-denied",!ConditionalInstructions.validFrozen(br,new JSONObject()));
        ok("frozen-one-empty-denied",!ConditionalInstructions.validFrozen(br,new JSONObject().put("filling","")));
        ok("frozen-valid",ConditionalInstructions.validFrozen(br,choicesB));
        Map<String,Object> stale=new HashMap<>();
        stale.put("cloud:owner","A");stale.put(IngredientChoices.key(904,"A","filling"),"removed");
        stale.put("cooking:recipe",904);stale.put("cooking:recipeSnapshot",br.toString());stale.put("cooking:startedAt",1000L);
        ok("stale-checkpoint-denied",!CookingSessions.checkpoint(stale,null,1000,"bad",true,false)&&CookingSessions.record(stale,904)==null);
    }
    public static void main(String[] args)throws Exception{
        Path out=Path.of(args[2]);
        try{run(args);}catch(Exception|AssertionError e){failures++;report.put(new JSONObject().put("case","unexpected").put("expected","no error").put("actual",e.toString()).put("result","FAIL"));e.printStackTrace();}
        finally{Files.createDirectories(out.getParent());Files.writeString(out,new JSONObject().put("cases",report).put("failed",failures).toString(2));}
        System.out.println("ConditionalInstructions: "+report.length()+" cases, "+failures+" failures");
        if(failures!=0)throw new AssertionError("conditional instructions failed");
    }
}
