package home.gnome.chef;
import java.util.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.io.*;
import org.json.*;

public final class StableUpgradeTest {
    static JSONArray cases=new JSONArray();static int failures;
    interface Action{void run()throws Exception;}
    static void ok(String name,boolean pass)throws JSONException{
        cases.put(new JSONObject().put("case",name).put("expected",true).put("actual",pass).put("result",pass?"PASS":"FAIL"));
        if(!pass)failures++;
        System.out.println((pass?"PASS ":"FAIL ")+name);
    }
    static Map<String,Object> prefs(JSONObject data)throws JSONException{
        Map<String,Object> result=new HashMap<>();
        for(Iterator<String> it=data.keys();it.hasNext();){String k=it.next();Object v=data.get(k);
            if(v instanceof Number&&(k.startsWith("timer:end:")||k.startsWith("timer:duration:")||k.startsWith("timer:paused:")||k.equals("cooking:startedAt")||k.equals(CookingSessions.LAST)))v=((Number)v).longValue();
            result.put(k,v);}
        return result;
    }
    static JSONObject decode(JSONObject state)throws Exception{
        return RecipeCacheDecode.read(new ByteArrayInputStream(state.toString().getBytes(StandardCharsets.UTF_8)));
    }
    static void run(String[] args)throws Exception{
        JSONObject fixture=new JSONObject(Files.readString(Path.of(args[0])));
        ok("pinned-stable-source","ed4ab19b9edb92109078c48b8dfa709e6211fba7".equals(fixture.getString("sourceSha")));
        Map<String,Object> original=prefs(fixture.getJSONObject("prefs")),p=new HashMap<>(original);
        long now=StableUpgradeFixture.NOW;
        ok("two-stable-records",CookingSessions.ids(p).size()==2&&CookingSessions.current(p)==2);
        ok("old-cache-decode-offline",PersonalWorkshop.same(fixture.getJSONObject("cache"),decode(fixture.getJSONObject("cache"))));
        boolean interrupted=false;try{RecipeCacheDecode.read(new ByteArrayInputStream("{\"recipes\":[".getBytes(StandardCharsets.UTF_8)));}catch(Exception expected){interrupted=true;}
        ok("interrupted-cache-reopen-rejects-truncation",interrupted&&decode(fixture.getJSONObject("cache")).getJSONArray("recipes").length()==2);
        ok("upgrade-checkpoint",CookingSessions.checkpoint(p,null,now+3000,"must-not-replace",false,true));
        ok("settings-and-journal-not-cleared",Boolean.TRUE.equals(p.get("profile:dark"))&&p.get("shopping").equals(original.get("shopping"))&&p.get("favorite:1").equals(true)&&p.get(PersonalWorkshop.PREFIX+StableUpgradeFixture.SOURCE).equals(original.get(PersonalWorkshop.PREFIX+StableUpgradeFixture.SOURCE)));
        Map<String,Object> once=new HashMap<>(p);
        ok("repeat-upgrade-idempotent",CookingSessions.checkpoint(p,null,now+4000,"new-id",false,true)&&p.equals(once));
        Map<String,Object> interruptedCopy=new HashMap<>(original);
        CookingSessions.checkpoint(interruptedCopy,null,now+5000,"unused",false,true);
        Map<String,Object> resumed=new HashMap<>(original);
        ok("discarded-transaction-retry",CookingSessions.checkpoint(resumed,null,now+6000,"retry",false,true)&&resumed.equals(once));
        ok("return-inactive-first",CookingSessions.activate(p,1,null,now+7000,"unused")&&"stable-a".equals(CookingSessions.sessionId(p,1))&&"1-3".equals(p.get("cooking:focus")));
        ok("frozen-stable-settings","1".equals(CookingSessions.setting(p,1,"factor",""))&&"choice1".equals(((JSONObject)CookingSessions.setting(p,1,"choices",null)).optString("recipeUi:choice:1:milk")));
        ok("three-dish-timers-independent",CookingSessions.owns(p,"1-3:0",1)&&CookingSessions.owns(p,"1-3:1",1)&&CookingSessions.owns(p,"2-2:0",2)&&!CookingSessions.owns(p,"manual",1));
        long left=CookingState.remaining((Long)p.get("timer:end:1-3:0"),null,now+61000);
        ok("expired-while-closed",CookingState.phase(true,false,left,false,false)==CookingState.TimerPhase.EXPIRED);
        ok("paused-remains-paused",CookingState.remaining((Long)p.get("timer:end:1-3:1"),(Long)p.get("timer:paused:1-3:1"),now+700000)==32000L);
        ok("stale-checkmark-not-new-run",!LiveRules.accepts("run-new","run-a",false)&&!LiveRules.accepts("run-a","run-a",true));
        Map<String,List<Object>> confirmation=CookingSessions.pendingTimerRevisions(p,1,"1-3");
        ok("active-timers-require-decision",confirmation.size()==2);
        p.put("timer:run:1-3:0","run-new");
        ok("late-confirmation-rejected",!confirmation.equals(CookingSessions.pendingTimerRevisions(p,1,"1-3")));
        ok("unacknowledged-repeat-blocked",!CookingSessions.canStartTimer(p,"1-3:0",1));
        p.put("timer:acknowledged:1-3:0",true);
        ok("explicit-repeat-allowed",CookingSessions.canStartTimer(p,"1-3:0",1));
        String second=(String)p.get(CookingSessions.key(2));
        Object independent=p.get("timer:end:manual"),otherEnd=p.get("timer:end:2-2:0");
        ok("finish-first-only",CookingSessions.finish(p,1,"stable-a",null,now+70000,"unused",true)!=null&&!CookingSessions.has(p,1)&&CookingSessions.has(p,2));
        ok("other-record-and-timers-preserved",second.equals(p.get(CookingSessions.key(2)))&&independent.equals(p.get("timer:end:manual"))&&otherEnd.equals(p.get("timer:end:2-2:0")));
        Map<String,Object> damaged=new HashMap<>(original);damaged.put(CookingSessions.key(2),"SYNTHETIC corrupt JSON");
        ok("bad-selected-record-not-overwritten",!CookingSessions.checkpoint(damaged,null,now+10000,"bad",false,true)&&"SYNTHETIC corrupt JSON".equals(damaged.get(CookingSessions.key(2))));
        ok("good-dish-recoverable-despite-corrupt-selected-record",CookingSessions.activate(damaged,1,null,now+11000,"unused")&&CookingSessions.current(damaged)==1);
        JSONObject preserved=CookingSessions.json(damaged.get(CookingSessions.recoveryKey(2)));
        ok("damaged-raw-and-projection-preserved","SYNTHETIC corrupt JSON".equals(damaged.get(CookingSessions.key(2)))&&"stable-b".equals(preserved.optString(CookingSessions.ID))&&"2-2".equals(preserved.optString("cooking:focus"))&&otherEnd.equals(damaged.get("timer:end:2-2:0")));
        ok("damaged-session-not-replaced",!CookingSessions.prepareNew(damaged,2,null,now+12000,"bad"));
        Map<String,Object> beforeFail=new HashMap<>(damaged);
        ok("failed-activation-transaction-unchanged",!CookingSessions.activate(damaged,2,null,now+13000,"bad")&&damaged.equals(beforeFail));
        int[] calls={0};
        PersonalWorkshop journal=new PersonalWorkshop(StableUpgradeFixture.store(p),(owner,name,params)->{
            FamilyProtocol.requireLegacyPersonalSubmitAllowed(name,FamilyProtocol.args(params));
            calls[0]++;throw new IOException("SYNTHETIC offline");
        });
        String source=StableUpgradeFixture.SOURCE,owner=StableUpgradeFixture.OWNER;
        String old=(String)p.get(PersonalWorkshop.PREFIX+source);
        boolean denied=false;try{journal.submit(owner,source);}catch(FamilyFailure e){denied=e.kind==FamilyFailure.Kind.UNBOUND_REQUEST;}
        ok("legacy-family-without-id-not-sent",denied&&calls[0]==0&&old.equals(p.get(PersonalWorkshop.PREFIX+source)));
        boolean offline=false;try{journal.submit(owner,StableUpgradeFixture.PUBLIC);}catch(IOException e){offline=true;}
        ok("offline-public-queue-preserved",offline&&calls[0]==1&&original.get(PersonalWorkshop.PREFIX+StableUpgradeFixture.PUBLIC).equals(p.get(PersonalWorkshop.PREFIX+StableUpgradeFixture.PUBLIC)));
        boolean foreign=false;try{journal.submit(StableUpgradeFixture.OTHER,source);}catch(IllegalStateException e){foreign=true;}
        ok("other-account-cannot-replay-owner-queue",foreign&&calls[0]==1&&old.equals(p.get(PersonalWorkshop.PREFIX+source)));
        JSONObject raw=new JSONObject(Files.readString(Path.of(args[1]))).getJSONArray("recipes").getJSONObject(0);
        JSONObject mixed=ConditionalInstructionsTest.normalize(raw,null),methods=CombinedCompatibilityTest.methods("mixer","airfryer");
        List<JSONObject> steps=CombinedRecipeRules.requireRoute(mixed,methods);
        ok("exact-focus-or-explicit-block",CookingSessions.focusAvailable("906-airfryer",steps)&&!CookingSessions.focusAvailable("906-deleted",steps)&&!CookingSessions.focusAvailable("906-manual",steps));
        JSONObject oldRaw=new JSONObject(raw.toString());oldRaw.remove("ingredientChoices");oldRaw.remove("conditionalInstructions");
        boolean rollback=false;try{ConditionalInstructionsTest.normalize(oldRaw,new JSONArray().put(mixed));}catch(Exception expected){rollback=true;}
        ok("old-catalog-cannot-silently-remove-contract",rollback&&PersonalWorkshop.same(mixed,ConditionalInstructionsTest.reload(mixed)));
    }
    public static void main(String[] args)throws Exception{
        Path out=Path.of(args[2]);
        try{run(args);}catch(Exception|AssertionError e){failures++;cases.put(new JSONObject().put("case","unexpected").put("expected","no error").put("actual",e.toString()).put("result","FAIL"));e.printStackTrace();}
        finally{Files.createDirectories(out.getParent());Files.writeString(out,new JSONObject().put("cases",cases).put("failed",failures).toString(2));}
        System.out.println("StableUpgrade: "+cases.length()+" cases, "+failures+" failures");
        if(failures!=0)throw new AssertionError("Stable upgrade failed");
    }
}
