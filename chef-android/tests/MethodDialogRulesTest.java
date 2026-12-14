package home.gnome.chef;
import org.json.*;
import java.util.*;
import java.nio.file.*;
public final class MethodDialogRulesTest{
    static int count;static void check(boolean yes,String label){count++;if(!yes)throw new AssertionError(label);}
    static JSONObject o(String s)throws Exception{return new JSONObject(s);}
    static JSONObject group(String id,String... options)throws Exception{JSONArray a=new JSONArray();for(String option:options)a.put(new JSONObject().put("id",option).put("title",option));return new JSONObject().put("id",id).put("required",true).put("options",a);}
    static JSONObject model(JSONObject... groups)throws Exception{return new JSONObject().put("methodGroups",new JSONArray(Arrays.asList(groups)));}
    public static void main(String[] args)throws Exception{
        JSONObject empty=new JSONObject(),solo=model(group("baking","steam"));
        check(!MethodDialogRules.needsChoice(empty),"none");
        check(!MethodDialogRules.needsChoice(solo)&&"steam".equals(MethodDialogRules.initial(solo,empty).getString("baking")),"one automatic");
        JSONObject knead=model(group("kneading","manual","mixer","breadmaker")),bake=model(group("baking","oven","airfryer","pan"));
        check(MethodDialogRules.combinations(knead).values.size()==3,"knead only");check(MethodDialogRules.combinations(bake).values.size()==3,"bake only");
        JSONObject nine=model(group("kneading","manual","mixer","breadmaker"),group("baking","oven","airfryer","pan"));
        check(MethodDialogRules.combinations(nine).values.size()==9,"3x3");
        JSONObject saved=o("{\"kneading\":\"manual\",\"baking\":\"oven\"}"),draft=MethodDialogRules.change(saved,"kneading","mixer");
        check("manual".equals(saved.getString("kneading"))&&"oven".equals(draft.getString("baking")),"cancel and independent selection");
        check("manual".equals(MethodDialogRules.initial(nine,saved).getString("kneading")),"repeat");
        JSONObject changed=model(group("kneading","mixer","breadmaker"),group("baking","oven"));
        check(MethodDialogRules.initial(changed,saved).isNull("kneading"),"removed after sync requires choice");check(RecipeMethodGroups.ready(changed,MethodDialogRules.preview(changed,saved)),"valid preview");
        JSONObject a=group("a","a1","a2"),b=group("b","b1","b2");
        a.getJSONArray("options").getJSONObject(0).put("excludes",new JSONArray().put(o("{\"groupId\":\"b\",\"optionId\":\"b2\"}")));
        a.getJSONArray("options").getJSONObject(1).put("excludes",new JSONArray().put(o("{\"groupId\":\"b\",\"optionId\":\"b1\"}")));
        JSONObject linked=model(a,b),old=o("{\"a\":\"a1\",\"b\":\"b1\"}");
        check(!RecipeMethodGroups.compatible(linked,MethodDialogRules.change(old,"a","a2")),"incompatible");List<JSONObject> transitions=MethodDialogRules.transitions(linked,old,"a","a2");
        check(transitions.size()==1&&"b2".equals(transitions.get(0).getString("b"))&&"b1".equals(old.getString("b")),"explicit transition");
        JSONObject demo=o(Files.readString(Path.of(args[0])));check(MethodDialogRules.shoppingDepends(demo),"method-dependent products");for(JSONObject selection:MethodDialogRules.combinations(demo).values)check(MethodDialogRules.valid(demo,demo,selection),"six routes");
        JSONObject stable=o("{\"ingredients\":[{\"name\":\"Мука\",\"quantity\":\"100 г\"}]}");stable.put("methodGroups",nine.getJSONArray("methodGroups"));check(!MethodDialogRules.shoppingDepends(stable),"same ingredients");
        JSONObject legacy=o("{\"groups\":[{\"id\":\"g1\",\"steps\":[{\"id\":\"s1\"}]},{\"id\":\"g2\",\"steps\":[{\"id\":\"s2\"}]}]}");
        JSONObject lm=MethodDialogRules.legacyModel(legacy,new String[]{"Духовка","Аэрогриль"},new int[]{0,1});
        check(MethodDialogRules.route(lm,MethodDialogRules.legacyInitial(lm,1),0)==1,"old route");
        JSONObject reordered=MethodDialogRules.legacyModel(legacy,new String[]{"Аэрогриль","Духовка"},new int[]{1,0});check(MethodDialogRules.route(reordered,MethodDialogRules.legacyInitial(lm,1),1)==0,"stable id after ordering");
        check(!MethodDialogRules.key("account-a",2).equals(MethodDialogRules.key("account-b",2)),"account separation");check(!RecipeMethodGroups.sessionAllowsStart(2,3)&&!RecipeMethodGroups.sessionAllowsChange(2,2),"session protection");
        check(CookingState.canOpenTimer(2,2,true)&&!CookingState.canOpenTimer(2,3,true),"timer ownership");
        JSONArray purchases=new JSONArray("[{\"id\":\"manual\",\"source\":\"manual\",\"name\":\"Мука\",\"quantity\":\"50 г\"},{\"id\":\"other\",\"source\":\"3:0\",\"name\":\"Мука\",\"quantity\":\"25 г\"},{\"id\":\"old\",\"source\":\"2:0\",\"name\":\"Мука\",\"quantity\":\"100 г\",\"checked\":true},{\"id\":\"old2\",\"source\":\"2:1\",\"name\":\"Масло\",\"quantity\":\"10 г\"}]"),desired=new JSONArray("[{\"id\":\"new\",\"source\":\"2:0\",\"name\":\"Мука\",\"quantity\":\"150 г\"}]");
        check(MethodDialogRules.shoppingConflict(purchases,desired,2),"requires consent");JSONArray result=MethodDialogRules.reconcile(purchases,desired,2);
        check(result.length()==3&&result.getJSONObject(0).toString().equals(purchases.getJSONObject(0).toString())&&result.getJSONObject(1).toString().equals(purchases.getJSONObject(1).toString()),"unrelated safe");
        check("old".equals(result.getJSONObject(2).getString("id"))&&"150 г".equals(result.getJSONObject(2).getString("quantity"))&&purchases.length()==4,"atomic copy");
        for(int w:new int[]{320,360,390,412,600})check(MethodDialogRules.dialogWidth(w)<=w-24&&MethodDialogRules.dialogWidth(w)-20-16-30-MethodDialogRules.imageWidth(w)>100,"width "+w);
        check("methods/breadmaker".equals(MethodArtwork.path(o("{\"id\":\"breadmaker\"}"))),"breadmaker art");check(MethodArtwork.path(o("{\"id\":\"unknown\"}")).isEmpty(),"no unrelated icon");
        check(MethodDialogRules.sameGroup(legacy.getJSONArray("groups").getJSONObject(0),MethodDialogRules.copy(legacy).getJSONArray("groups").getJSONObject(0)),"frozen group stable identity");
        JSONObject explicit=o("{\"methods\":[{\"id\":\"m1\",\"title\":\"В духовке\",\"routeStepIds\":[\"s1\"]},{\"id\":\"m2\",\"title\":\"В аэрогриле\",\"routeStepIds\":[\"s2\"]}],\"stepGroups\":[{\"steps\":[{\"id\":\"s1\"}]},{\"steps\":[{\"id\":\"s2\"}]}]}");
        check(MethodDialogRules.needsChoice(explicit),"methods-only choice");
        for(JSONObject selection:MethodDialogRules.combinations(explicit).values)check(MethodDialogRules.valid(explicit,explicit,selection),"methods-only route");
        check(MethodDialogRules.valid(legacy,lm,MethodDialogRules.legacyInitial(lm,1)),"legacy nonempty route");
        check(!MethodDialogRules.valid(new JSONObject(),new JSONObject(),new JSONObject()),"empty route blocked");
        check("Духовка с конвекцией".equals(MethodArtwork.label(o("{\"id\":\"oven\",\"title\":\"Духовка с конвекцией\"}"))),"preserve specific option title");
        JSONObject frozen=MethodDialogRules.copy(demo);
        demo.remove("methodGroups");
        JSONObject combo=o("{\"kneading\":\"breadmaker\",\"baking\":\"oven\"}");
        check(RecipeMethodGroups.activeSteps(frozen,combo).size()==6,"frozen route survives catalog changes");
        System.out.println("PASS MethodDialogRulesTest: "+count+" assertions");
    }
}
