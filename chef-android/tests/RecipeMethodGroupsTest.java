package home.gnome.chef;
import org.json.*;
import java.util.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;

public final class RecipeMethodGroupsTest {
    static void expect(boolean v,String label){if(!v)throw new AssertionError(label);}
    static JSONObject obj(String s)throws Exception{return new JSONObject(s);}
    static List<String> ids(List<JSONObject> steps){ArrayList<String> out=new ArrayList<>();for(JSONObject s:steps)out.add(s.optString("id"));return out;}
    static void equal(Object a,Object b,String label){expect(Objects.equals(a,b),label+": "+a+" != "+b);}
    public static void main(String[] args)throws Exception{
        JSONObject recipe=obj(Files.readString(Path.of(args[0]),StandardCharsets.UTF_8));
        String[] kn={"manual","mixer","breadmaker"}, bk={"oven","airfryer"};
        int count=0;
        for(String k:kn)for(String b:bk){
            JSONObject selected=new JSONObject().put("kneading",k).put("baking",b);
            JSONObject restored=RecipeMethodGroups.selection(recipe,obj(selected.toString()));
            equal(restored.getString("kneading"),k,"saved kneading");equal(restored.getString("baking"),b,"saved baking");
            List<JSONObject> logical=RecipeMethodGroups.logicalSteps(recipe,restored),active=RecipeMethodGroups.activeSteps(recipe,restored);
            equal(RecipeMethodGroups.routeErrors(recipe,restored,logical),Collections.emptyList(),"route validation");
            List<String> expected=new ArrayList<>(Arrays.asList("demo-prep","demo-"+k));
            if(!k.equals("breadmaker"))expected.add("demo-rise");
            expected.addAll(Arrays.asList("demo-shape","demo-proof","demo-"+b,"demo-cool"));
            equal(ids(active),expected,"active steps");
            expect(ids(logical).contains("demo-included-rise")==k.equals("breadmaker"),"included operation");
            ArrayList<Integer> timers=new ArrayList<>();
            for(JSONObject s:active){JSONArray ts=s.getJSONArray("timers");for(int i=0;i<ts.length();i++){JSONObject t=ts.getJSONObject(i);if(RecipeMethodGroups.matches(t,restored))timers.add(t.getInt("minSeconds"));}}
            ArrayList<Integer> expectedTimers=new ArrayList<>(Arrays.asList(120,k.equals("manual")?300:k.equals("mixer")?240:900));
            if(!k.equals("breadmaker"))expectedTimers.add(600);
            expectedTimers.addAll(Arrays.asList(180,300,b.equals("oven")?480:360,240));
            equal(timers,expectedTimers,"timers");
            int mins=expectedTimers.stream().mapToInt(Integer::intValue).sum()/60;
            equal(RecipeMethodGroups.duration(recipe,restored,logical),"≈ "+mins+" мин","duration");
            JSONArray details=recipe.getJSONArray("ingredientDetails");
            equal(RecipeMethodGroups.quantity(details.getJSONObject(1),restored).getString("raw"),b.equals("oven")?"200 г":"150 г","conditional flour");
            expect(RecipeMethodGroups.matches(details.getJSONObject(2),restored)==k.equals("mixer"),"conditional oil");
            equal(RecipeMethodGroups.equipment(recipe,restored,active),Arrays.asList("Кухонные весы",k.equals("manual")?"Миска":k.equals("mixer")?"Тестомес":"Хлебопечка",b.equals("oven")?"Духовка":"Аэрогриль"),"equipment");
            System.out.println("PASS "+k+" + "+b+": "+active.size()+" steps, "+mins+" min, timers="+timers);count++;
        }
        equal(count,6,"all six");
        // Both valid combinations are separated by an incompatible intermediate state.
        JSONObject dependent=obj("{\"methodGroups\":[{\"id\":\"a\",\"required\":true,\"options\":[{\"id\":\"a1\",\"excludes\":[{\"groupId\":\"b\",\"optionId\":\"b2\"}]},{\"id\":\"a2\",\"excludes\":[{\"groupId\":\"b\",\"optionId\":\"b1\"}]}]},{\"id\":\"b\",\"required\":true,\"options\":[{\"id\":\"b1\"},{\"id\":\"b2\"}]},{\"id\":\"c\",\"required\":true,\"options\":[{\"id\":\"c1\"},{\"id\":\"c2\"}]}]}");
        JSONObject old=obj("{\"a\":\"a1\",\"b\":\"b1\",\"c\":\"c2\"}");
        JSONObject invalid=obj("{\"a\":\"a2\",\"b\":\"b1\",\"c\":\"c2\"}");
        expect(!RecipeMethodGroups.compatible(dependent,invalid),"intermediate incompatible");
        RecipeMethodGroups.Transitions transition=RecipeMethodGroups.alternatives(dependent,old,"a","a2");
        expect(!transition.truncated&&transition.choices.size()==1,"one minimal transition");
        JSONObject next=transition.choices.get(0);
        equal(next.getString("b"),"b2","dependent change");equal(next.getString("c"),"c2","unrelated preserved");
        equal(old.getString("a"),"a1","original unchanged before confirmation");
        RecipeMethodGroups.Transitions reverse=RecipeMethodGroups.alternatives(dependent,next,"b","b1");
        equal(reverse.choices.get(0).getString("a"),"a1","reverse");
        JSONObject mixed=obj("{\"methods\":[{\"id\":\"legacyA\"},{\"id\":\"legacyB\"}],\"methodGroups\":[{\"id\":\"extra\",\"required\":true,\"options\":[{\"id\":\"x\"}]}]}");
        JSONObject migrated=RecipeMethodGroups.selection(mixed,RecipeMethodGroups.legacySelection(mixed,new JSONObject(),1));
        equal(migrated.getString("legacy-method"),"legacyB","legacy migration");equal(migrated.getString("extra"),"x","sole required option");
        expect(!RecipeMethodGroups.sessionAllowsChange(11,11)&&!RecipeMethodGroups.sessionAllowsStart(11,901)&&RecipeMethodGroups.sessionAllowsStart(11,11),"session lock");
        JSONArray purchases=new JSONArray("[{\"id\":\"manual\",\"source\":\"manual\",\"name\":\"Крабовые палочки\",\"quantity\":\"50 г\",\"checked\":true},{\"id\":\"other\",\"source\":\"3:0\",\"name\":\"Крабовые палочки\",\"quantity\":\"90 г\"},{\"id\":\"choice\",\"source\":\"11:5\",\"name\":\"Крабовые палочки\",\"quantity\":\"100 г\",\"checked\":true}]");
        JSONArray replaced=RecipeShoppingRules.replace(purchases,"11:5","choice","Крабовые палочки","Красная рыба","100 г");
        expect(replaced!=null,"replacement");
        equal(replaced.getJSONObject(0).toString(),purchases.getJSONObject(0).toString(),"manual preserved");equal(replaced.getJSONObject(1).toString(),purchases.getJSONObject(1).toString(),"other recipe preserved");
        equal(replaced.getJSONObject(2).getString("name"),"Красная рыба","new name");equal(replaced.getJSONObject(2).getString("id"),"choice","id preserved");
        expect(!replaced.getJSONObject(2).getBoolean("checked")&&purchases.getJSONObject(2).getBoolean("checked"),"original unchanged");
        expect(RecipeShoppingRules.replace(purchases,"11:5","stale","Крабовые палочки","Красная рыба","100 г")==null,"stale refused");
        expect(RecipeShoppingRules.replace(purchases,"manual","manual","Крабовые палочки","Красная рыба","100 г")==null,"manual refused");
        purchases.put(new JSONObject().put("source","11:5").put("id","duplicate"));
        expect(RecipeShoppingRules.replace(purchases,"11:5","choice","Крабовые палочки","Красная рыба","100 г")==null,"duplicate source refused");
        System.out.println("PASS transitions both directions, migration, session guard and shopping isolation");
    }
}
