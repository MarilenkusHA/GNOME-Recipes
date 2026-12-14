package home.gnome.chef;
import org.json.*;
import java.nio.file.*;
public final class QuickIngredientsTest {
    static void eq(Object a,Object b){if(!a.equals(b))throw new AssertionError(a+" != "+b);}
    public static void main(String[] args)throws Exception{
        JSONObject row=QuickIngredients.row("Для теста","Очень длинное название","150 г");eq(row.getString("quantity"),"150 г");eq(row.getString("group"),"Для теста");
        eq(QuickIngredients.row("","Соль","по вкусу").getString("quantity"),"по вкусу");
        JSONArray many=new JSONArray();for(int i=0;i<35;i++)many.put(QuickIngredients.row("Группа "+i/10,"Продукт "+i,"150 г"));eq(many.length(),35);
        eq(QuickIngredients.originalYield(new JSONObject()),"Исходное количество");
        JSONObject fixture=new JSONObject(Files.readString(Path.of(args[0])));
        JSONArray catalog=fixture.getJSONArray("recipes");JSONObject fish=null,optional=null;
        for(int i=0;i<catalog.length();i++){JSONObject r=catalog.getJSONObject(i);if(r.getInt("id")==911)fish=r;if(r.getInt("id")==903)optional=r;}
        JSONArray selected=QuickIngredients.projectChoices(fish,null,g->"fish",1.5);
        boolean found=false;for(int i=0;i<selected.length();i++){JSONObject item=selected.getJSONObject(i);if(item.optString("name").equals("Крабовые палочки"))throw new AssertionError("unselected crab");if(item.optString("name").equals("Красная рыба")){found=true;eq(item.getString("quantity"),"225 г");}}
        if(!found)throw new AssertionError("selected fish absent");
        JSONArray off=QuickIngredients.projectChoices(optional,null,g->"",1.5);
        for(int i=0;i<off.length();i++)if(off.getJSONObject(i).optString("name").equals("Грецкие орехи"))throw new AssertionError("disabled walnut");
        System.out.println("TZ16 read-only ingredients, selected fish and optional off PASS");
    }
}
