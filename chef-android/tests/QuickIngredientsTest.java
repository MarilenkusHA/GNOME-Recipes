package home.gnome.chef;
import org.json.*;
public final class QuickIngredientsTest {
    static void eq(Object a,Object b){if(!a.equals(b))throw new AssertionError(a+" != "+b);}
    public static void main(String[] args)throws Exception{
        JSONObject row=QuickIngredients.row("Для теста","Очень длинное название","150 г");eq(row.getString("quantity"),"150 г");eq(row.getString("group"),"Для теста");
        eq(QuickIngredients.row("","Соль","по вкусу").getString("quantity"),"по вкусу");
        JSONArray many=new JSONArray();for(int i=0;i<35;i++)many.put(QuickIngredients.row("Группа "+i/10,"Продукт "+i,"150 г"));eq(many.length(),35);
        eq(QuickIngredients.originalYield(new JSONObject()),"Исходное количество");
        System.out.println("TZ16 read-only ingredients values PASS");
    }
}
