package home.gnome.chef;
import java.util.*;
import org.json.*;

public final class PersonalRecipeDeleteTest {
    private static int checks;
    static void check(boolean value,String what){checks++;if(!value)throw new AssertionError(what);}
    static void denied(JSONArray rows,String uuid,Map<String,?> p)throws Exception{
        String before=rows.toString();
        try{PersonalRecipeDelete.remove(rows,uuid,p);throw new AssertionError("deletion permitted");}
        catch(IllegalStateException expected){check(rows.toString().equals(before),"denied must preserve source");}
    }
    public static void main(String[] args)throws Exception{
        JSONArray legacy=new JSONArray().put(new JSONObject().put("id",1000).put("title","Same").put("userPhoto","original"))
            .put(new JSONObject().put("id",1001).put("title","Same"));
        JSONArray rows=PersonalRecipeDelete.migrate(legacy);
        String a=rows.getJSONObject(0).getString(PersonalRecipeDelete.UUID_KEY), b=rows.getJSONObject(1).getString(PersonalRecipeDelete.UUID_KEY);
        check(!a.equals(b),"distinct ids");check(rows.getJSONObject(0).getInt("id")==1000,"legacy numeric id");
        check(rows.getJSONObject(0).getString("userPhoto").equals("original"),"photo preserved");
        check(!legacy.getJSONObject(0).has(PersonalRecipeDelete.UUID_KEY),"source preserved");
        check(PersonalRecipeDelete.migrate(rows).toString().equals(rows.toString()),"stable migration");
        check(PersonalRecipeDelete.owns(rows,rows.getJSONObject(0)),"own");
        check(!PersonalRecipeDelete.owns(rows,new JSONObject().put("id",1000).put("title","Same")),"foreign numeric collision");
        check(!PersonalRecipeDelete.owns(rows,new JSONObject(rows.getJSONObject(0).toString()).put("title","Foreign")),"mismatched content");
        check(PersonalRecipeDelete.find(rows,a).getInt("id")==1000,"exact UUID");
        Map<String,Object> p=new HashMap<>();
        p.put("journal","keep");p.put("shopping","keep");
        JSONArray kept=PersonalRecipeDelete.remove(rows,a,p);
        check(kept.length()==1&&kept.getJSONObject(0).getString(PersonalRecipeDelete.UUID_KEY).equals(b),"same names unaffected");
        check(rows.length()==2,"preview/cancel leaves input unchanged");
        denied(kept,a,p);
        check(PersonalRecipeDelete.remove(kept,b,p).length()==0,"last recipe");
        int high=PersonalRecipeDelete.maximum(rows,999);
        check(PersonalRecipeDelete.nextId(new JSONArray(),high)==1002,"no reuse after deleting all");
        p.put("cooking:recipe",1000);denied(rows,a,p);p.remove("cooking:recipe");
        p.put("cooking:recipe",1001);p.put(CookingSessions.key(1000),"{}");denied(rows,a,p);
        p.remove(CookingSessions.key(1000));check(PersonalRecipeDelete.blocked(p,1000).isEmpty(),"another active recipe alone does not block");p.remove("cooking:recipe");
        p.put("timer:recipe:x",1000);p.put("timer:end:x",1L);denied(rows,a,p);
        p.put("timer:paused:x",1000L);denied(rows,a,p);
        p.remove("timer:paused:x");p.put("timer:acknowledged:x",true);
        check(PersonalRecipeDelete.remove(rows,a,p).length()==1,"acknowledged history preserved");
        p.put("plan:v2:2026-12-13","[{\"recipe\":1000}]");denied(rows,a,p);p.remove("plan:v2:2026-12-13");
        p.put("plan:pool:2026-12-14","[{\"recipe\":1000}]");denied(rows,a,p);p.remove("plan:pool:2026-12-14");
        p.put("plan:2026-12-13",1000);denied(rows,a,p);p.remove("plan:2026-12-13");
        p.put("plan:v2:bad","broken");denied(rows,a,p);p.remove("plan:v2:bad");
        check(p.get("journal").equals("keep")&&p.get("shopping").equals("keep"),"unrelated data");
        JSONArray conflict=new JSONArray(rows.toString()).put(new JSONObject(rows.getJSONObject(0).toString()));
        denied(conflict,a,p);
        check(PersonalRecipeDelete.flags(1000).contains("favorite:1000")&&!PersonalRecipeDelete.flags(1000).contains("favorite:1001"),"scoped flags");
        System.out.println("PersonalRecipeDelete: "+checks+" checks PASS");
    }
}
