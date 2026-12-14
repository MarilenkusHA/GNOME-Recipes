package home.gnome.chef;
import java.util.*;
import java.nio.file.*;
import java.io.*;
import org.json.*;

public final class CombinedCompatibilityTest {
    static JSONArray report=new JSONArray();static int failures;
    static final String A="10000000-0000-0000-0000-000000000001",B="10000000-0000-0000-0000-000000000002",U="20000000-0000-0000-0000-000000000001",V="20000000-0000-0000-0000-000000000002",D="30000000-0000-0000-0000-000000000001";
    interface Checked{void run()throws Exception;}
    static void result(String name,Object expected,Object actual)throws JSONException{
        boolean pass=PersonalWorkshop.same(expected,actual);
        report.put(new JSONObject().put("case",name).put("expected",expected).put("actual",actual).put("result",pass?"PASS":"FAIL"));
        if(!pass){failures++;System.out.println("FAIL "+name+": "+actual);}else System.out.println("PASS "+name);
    }
    static void ok(String name,boolean pass)throws JSONException{result(name,true,pass);}
    static void reject(String name,Checked action)throws Exception{try{action.run();result(name,"reject","accepted");}catch(JSONException expected){result(name,"reject","reject");}}
    static JSONObject cp(JSONObject r)throws JSONException{return new JSONObject(r.toString());}
    static JSONObject methods(String knead,String heat)throws JSONException{return new JSONObject().put("kneading",knead).put("baking",heat);}
    static JSONObject byStep(JSONObject r,String id)throws JSONException{
        JSONArray groups=MethodDialogRules.stepGroups(r);for(int i=0;i<groups.length();i++){JSONArray steps=groups.getJSONObject(i).getJSONArray("steps");for(int j=0;j<steps.length();j++){JSONObject s=steps.getJSONObject(j);if(id.equals(s.getString("id")))return s;}}throw new JSONException("Unknown step");
    }
    static JSONObject byProduct(JSONArray rows,String id)throws JSONException{for(int i=0;i<rows.length();i++){JSONObject row=rows.getJSONObject(i);if(id.equals(row.optString("productId")))return row;}return null;}
    static JSONArray ids(List<JSONObject> steps)throws JSONException{JSONArray a=new JSONArray();for(JSONObject s:steps)a.put(s.getString("id"));return a;}
    static JSONArray expectedIds(String knead,String heat){JSONArray ids=new JSONArray().put("906-prep").put("906-"+knead);if(!knead.equals("breadmaker"))ids.put("906-rise");return ids.put("906-shape").put("906-proof").put("906-"+heat).put("906-cool");}
    static void matrix(JSONObject recipe)throws Exception{
        for(String knead:List.of("manual","mixer","breadmaker"))for(String heat:List.of("oven","airfryer"))for(boolean on:List.of(false,true)){
            String name=knead+"/"+heat+"/"+(on?"on":"off");JSONObject m=methods(knead,heat);
            IngredientChoices.Selection c=g->on?"walnut":"";
            List<JSONObject> active=CombinedRecipeRules.requireRoute(recipe,m);
            result(name+"-stable-route-ids",expectedIds(knead,heat),ids(active));
            boolean invariant=true,detail=true,overview=true,advice=true,warnings=true;
            for(JSONObject base:active){
                String id=base.getString("id"),mark="TEST "+id+(on?" ON":" OFF");
                JSONObject rendered=ConditionalInstructions.step(recipe,base,m,c);
                JSONObject original=cp(rendered).put("text",base.getString("text"));
                invariant&=PersonalWorkshop.same(base,original)&&CookingState.timerIndices(base,m).equals(CookingState.timerIndices(rendered,m));
                detail&=rendered.getString("text").equals(base.getString("text")+"\n\n"+mark+" text.");
                overview&=ConditionalInstructions.overview(recipe,base,m,c).equals(mark);
                String tip=ConditionalInstructions.tip(recipe,base,m,c);
                List<CookingState.Advice> projected=ConditionalInstructions.advice(recipe,base,m,c);
                advice&=tip.equals(on?mark+" tip.":"")&&projected.stream().anyMatch(x->x.text.equals(mark+" tip."))==on;
                if(id.endsWith("-prep"))warnings&=projected.stream().anyMatch(x->x.type.equals("warning")&&x.text.equals("SYNTHETIC mandatory warning"))&&projected.stream().anyMatch(x->x.text.equals("SYNTHETIC base advice"));
            }
            ok(name+"-exact-detail-and-speech-source",detail);ok(name+"-overview",overview);ok(name+"-tip-and-mandatory-advice",advice&&warnings);ok(name+"-same-timer-image-step-identity",invariant);
            JSONArray purchases=IngredientChoices.projectRecipe(recipe,m,c,1,true),scaled=IngredientChoices.projectRecipe(recipe,m,c,2,true);
            JSONObject flour=byProduct(purchases,"wheat_flour"),flour2=byProduct(scaled,"wheat_flour");
            ok(name+"-route-filter-purchases",byProduct(purchases,"vegetable_oil")!=null==knead.equals("mixer")&&byProduct(purchases,"walnut")!=null==on&&byProduct(purchases,"water")!=null);
            result(name+"-route-quantity",heat.equals("oven")?"200 г":"150 г",flour.getString("quantity"));
            result(name+"-scaled-route-quantity",heat.equals("oven")?"400 г":"300 г",flour2.getString("quantity"));
            if(on)ok(name+"-scaled-choice",byProduct(scaled,"walnut").getString("quantity").contains("60")&&byProduct(scaled,"walnut").getString("quantity").contains("80"));
            JSONArray old=new JSONArray().put(new JSONObject().put("source","manual:1").put("checked",true)).put(new JSONObject().put("source","906:plan:x:1").put("planWeek","test").put("checked",true));
            for(int i=0;i<purchases.length();i++)old.put(cp(purchases.getJSONObject(i)).put("checked",true).put("id","old-"+i));
            JSONArray next=IngredientChoices.reconcile(old,purchases,906);
            ok(name+"-shopping-reconcile",next.length()==old.length()&&next.getJSONObject(0).getBoolean("checked")&&next.getJSONObject(1).getBoolean("checked")&&next.getJSONObject(2).getBoolean("checked"));
        }
    }
    static void invalid(String name,JSONObject r)throws Exception{
        reject(name+"-normalize",()->ConditionalInstructionsTest.normalize(r,null));
        reject(name+"-disk",()->ConditionalInstructionsTest.reload(r));
    }
    static void start(Map<String,Object> p,JSONObject r,JSONObject m,String id,String choice,long time)throws Exception{
        int recipe=r.getInt("id");if(!CookingSessions.prepareNew(p,recipe,null,time,id))throw new AssertionError("prepare "+recipe);
        p.put("cooking:recipe",recipe);p.put("cooking:recipeSnapshot",r.toString());p.put("cooking:methodRecipe",recipe);p.put("cooking:startedAt",time);p.put("cooking:selectedMethods",m.toString());
        p.put(IngredientChoices.key(recipe,U,"extras"),choice);
        if(!CookingSessions.checkpoint(p,null,time,id,true,false))throw new AssertionError("checkpoint "+recipe);
    }
    static void run(String[] args)throws Exception{
        JSONObject fixture=new JSONObject(Files.readString(Path.of(args[0])));
        JSONArray source=fixture.getJSONArray("recipes");JSONObject raw=source.getJSONObject(0),onlyRaw=source.getJSONObject(1);
        JSONObject r=ConditionalInstructionsTest.normalize(raw,null),only=ConditionalInstructionsTest.normalize(onlyRaw,null);
        ok("valid-combined-normalize-and-disk",CombinedRecipeRules.mixed(r)&&PersonalWorkshop.same(r,ConditionalInstructionsTest.reload(r)));
        ok("six-compatible-method-combinations",MethodDialogRules.combinations(r).values.size()==6);
        matrix(r);
        JSONObject onlyMethod=new JSONObject().put("kneading","breadmaker");
        ok("breadmaker-only-no-other-device-options",MethodDialogRules.combinations(only).values.size()==1&&!MethodDialogRules.needsChoice(only)&&CombinedRecipeRules.ready(only,onlyMethod));
        ok("breadmaker-only-no-manual-or-oven",!CombinedRecipeRules.ready(only,new JSONObject().put("kneading","manual"))&&!CombinedRecipeRules.ready(only,methods("breadmaker","oven")));
        result("breadmaker-only-route",new JSONArray().put("907-prep").put("907-breadmaker").put("907-cool"),CombinedRecipeRules.stepIds(only,onlyMethod));
        reject("wrong-route-step-no-conditional-fallback",()->ConditionalInstructions.step(r,byStep(r,"906-mixer"),methods("manual","oven"),g->"walnut"));
        reject("old-overload-cannot-project-combined-without-route",()->ConditionalInstructions.step(r,byStep(r,"906-prep"),g->"walnut"));
        reject("unknown-route-option",()->CombinedRecipeRules.requireRoute(r,methods("deleted","oven")));
        JSONObject bad=cp(raw);bad.remove("conditionalInstructions");invalid("missing-explicit-combined-contract",bad);
        bad=cp(raw);bad.getJSONObject("conditionalInstructions").put("safeBase",false);invalid("unsafe-base",bad);
        bad=cp(raw);bad.getJSONObject("conditionalInstructions").getJSONArray("steps").getJSONObject(0).put("stepId","906-deleted");invalid("deleted-rule-step",bad);
        bad=cp(raw);bad.getJSONObject("conditionalInstructions").getJSONArray("steps").getJSONObject(0).put("stepId","906-included-rise");invalid("conditional-included-operation-ambiguous",bad);
        bad=cp(raw);bad.getJSONObject("conditionalInstructions").getJSONArray("steps").getJSONObject(0).getJSONArray("branches").remove(1);invalid("incomplete-choice-matrix",bad);
        bad=cp(raw);bad.getJSONArray("ingredients").getJSONObject(0).put("id","wrong");invalid("ambiguous-ingredient-row-detail",bad);
        bad=cp(raw);bad.getJSONArray("overview").getJSONObject(0).getJSONArray("stepIds").put("906-missing");invalid("unknown-overview-reference",bad);
        bad=cp(raw);bad.getJSONArray("methodGroups").getJSONObject(0).getJSONArray("options").getJSONObject(0).put("excludes",new JSONArray().put(new JSONObject().put("groupId","baking").put("optionId","deleted")));invalid("unknown-method-exclusion",bad);
        JSONObject renamed=new JSONObject(raw.toString().replace("906-manual","906-manual-renamed"));
        reject("silent-route-id-replacement-on-update",()->ConditionalInstructionsTest.normalize(renamed,new JSONArray().put(r)));
        Map<String,Object> p=new HashMap<>();p.put("cloud:owner",U);p.put(FamilySelection.key(U),A);
        JSONObject m=methods("mixer","airfryer");start(p,r,m,"session-a","walnut",1000L);
        p.put("cooking:focus","906-airfryer");p.put("cooking:position",5);p.put("timer:recipe:906-airfryer:0",906);p.put("timer:session:906-airfryer:0","session-a");p.put("timer:end:906-airfryer:0",60000L);p.put("timer:paused:906-airfryer:0",10000L);
        ok("checkpoint-initial-route-and-timer",CookingSessions.checkpoint(p,null,1100L,"unused",true,false));
        JSONObject record=CookingSessions.record(p,906),meta=record.getJSONObject("settings").getJSONObject("combinedRouteV1");
        ok("frozen-contract-version-methods-and-choice",meta.getInt("version")==1&&meta.getInt("ingredientVersion")==1&&meta.getInt("instructionVersion")==1&&PersonalWorkshop.same(meta.getJSONObject("methods"),m)&&record.getJSONObject("settings").getJSONObject("ingredientChoicesV1").getString("extras").equals("walnut"));
        String saved=String.valueOf(p.get(CookingSessions.key(906)));p.put(FamilySelection.key(U),B);
        ok("family-switch-does-not-touch-active-session",saved.equals(p.get(CookingSessions.key(906)))&&CookingSessions.owns(p,"906-airfryer:0",906));
        JSONObject familyA=FamilyProtocol.args("id",A,"name","Synthetic A","role","owner","owner_id",U);
        JSONObject familyB=FamilyProtocol.args("id",B,"name","Synthetic B","role","member","owner_id",V);
        FamilyProtocol.Snapshot membership=new FamilyProtocol.Snapshot(new JSONArray().put(familyA).put(familyB),true);
        FamilyProtocol.Transport transport=new FamilyProtocol.Transport(){public String rpc(String name,JSONObject body)throws Exception{return FamilyProtocol.args("delivery",D,"family",A,"family_name","Synthetic A","kind","public","id",907).toString();}public JSONArray legacyFamilies(){throw new AssertionError("no legacy");}};
        JSONObject delivery=FamilyProtocol.inbox(transport,membership,D);
        CookingFamilyBridge.ReturnPoint point=CookingFamilyBridge.capture(p,U,906,delivery.getInt("id"));
        ok("other-family-delivery-does-not-reassign-family",delivery.getString("family").equals(A)&&p.get(FamilySelection.key(U)).equals(B)&&point!=null);
        start(p,only,onlyMethod,"session-b","",2000L);
        p.put("cooking:focus","907-breadmaker");ok("checkpoint-second-active-session",CookingSessions.checkpoint(p,null,2100L,"unused",true,false));
        Map<String,Object> reopened=new HashMap<>(p);reopened.put(IngredientChoices.key(906,U,"extras"),"");
        ok("two-concurrent-sessions-after-restart",CookingSessions.ids(reopened).size()==2&&CookingFamilyBridge.canReturn(point,reopened,U));
        ok("return-to-original-session",CookingSessions.activate(reopened,906,null,3000L,"unused")&&reopened.get("cooking:focus").equals("906-airfryer"));
        JSONObject frozen=(JSONObject)CookingSessions.setting(reopened,906,"ingredientChoicesV1",null);
        ok("frozen-route-and-product-not-overwritten",frozen.getString("extras").equals("walnut")&&PersonalWorkshop.same(CookingSessions.json(reopened.get("cooking:selectedMethods")),m)&&CookingSessions.owns(reopened,"906-airfryer:0",906)&&reopened.get("timer:paused:906-airfryer:0").equals(10000L));
        ok("return-timer-route-exact-session",CookingSessions.route(reopened,"906-airfryer:0",true,true)==CookingPanelRules.Destination.COOK);
        JSONObject snap=CookingSessions.snapshot(CookingSessions.record(reopened,906));
        ok("reopened-text-still-correct",ConditionalInstructions.step(snap,byStep(snap,"906-airfryer"),m,g->frozen.optString(g)).getString("text").contains("906-airfryer ON text."));
        boolean denied=false;try{FamilyProtocol.inbox(transport,new FamilyProtocol.Snapshot(new JSONArray().put(familyB),true),D);}catch(FamilyFailure e){denied=e.kind==FamilyFailure.Kind.MEMBERSHIP;}
        ok("revoked-family-delivery-denied-independent-cook-kept",denied&&CookingSessions.owns(reopened,"906-airfryer:0",906)&&CombinedRecipeRules.sessionAccessible(CookingSessions.record(reopened,906),U));
        ok("logout-late-private-response-denied",!FamilySelection.accepts(1,2,U,U,false,true));
        ok("different-account-return-denied",!CookingFamilyBridge.canReturn(point,reopened,V)&&!CombinedRecipeRules.sessionAccessible(CookingSessions.record(reopened,906),V));
        Map<String,Object> foreign=new HashMap<>(reopened);foreign.put("cloud:owner",V);
        ok("foreign-combined-activation-rejected",!CookingSessions.activate(foreign,907,null,4000L,"unused"));
        Map<String,Object> corrupted=new HashMap<>(reopened);corrupted.put("cooking:selectedMethods",methods("manual","oven").toString());
        ok("modified-frozen-route-checkpoint-rejected",!CookingSessions.checkpoint(corrupted,null,5000L,"unused",true,false));
        JSONObject tampered=cp(CookingSessions.record(reopened,906));
        JSONObject frozenChoices=tampered.getJSONObject("settings").getJSONObject("ingredientChoicesV1");
        String choiceKey=frozenChoices.keys().next();Object oldChoice=frozenChoices.get(choiceKey);
        frozenChoices.put(choiceKey,oldChoice.equals("off")?"on":"off");
        ok("modified-frozen-product-choice-rejected",!CombinedRecipeRules.sessionAccessible(tampered,U));
        String oldRecord=String.valueOf(reopened.get(CookingSessions.key(906)));
        JSONObject badUpdate=cp(raw);badUpdate.getJSONObject("conditionalInstructions").getJSONArray("steps").getJSONObject(0).put("stepId","906-gone");
        reject("invalid-candidate-before-cache-change",()->ConditionalInstructionsTest.normalize(badUpdate,new JSONArray().put(r)));
        ok("invalid-candidate-preserves-session-and-timer",oldRecord.equals(reopened.get(CookingSessions.key(906)))&&CookingSessions.owns(reopened,"906-airfryer:0",906));
    }
    public static void main(String[] args)throws Exception{
        Path out=Path.of(args[1]);try{run(args);}catch(Exception|AssertionError e){failures++;report.put(new JSONObject().put("case","unexpected").put("expected","no error").put("actual",e.toString()).put("result","FAIL"));e.printStackTrace();}
        finally{Files.createDirectories(out.getParent());Files.writeString(out,new JSONObject().put("cases",report).put("failed",failures).toString(2));}
        System.out.println("CombinedCompatibility: "+report.length()+" cases, "+failures+" failures");if(failures!=0)throw new AssertionError("CombinedCompatibility failed");
    }
}
