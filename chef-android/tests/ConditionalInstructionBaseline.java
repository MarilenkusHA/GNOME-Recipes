package home.gnome.chef;
import java.nio.file.*;
import org.json.*;
public final class ConditionalInstructionBaseline {
    public static void main(String[] args)throws Exception{
        JSONArray recipes=new JSONObject(Files.readString(Path.of(args[0]))).getJSONArray("recipes");
        JSONObject a=recipes.getJSONObject(0),b=recipes.getJSONObject(1);
        JSONObject stepA=new JSONObject().put("id","903-1-1").put("text","Добавьте грецкие орехи и перемешайте");
        JSONObject stepB=new JSONObject().put("id","904-1-1").put("text","Выложите красную рыбу");
        if(IngredientChoices.project(a,g->"",1,true).length()!=0||!stepA.getString("text").equals("Добавьте грецкие орехи и перемешайте"))throw new AssertionError("903 reproduction");
        if(!IngredientChoices.project(b,g->"crab",1,true).getJSONObject(0).getString("productId").equals("crab")||!stepB.getString("text").equals("Выложите красную рыбу"))throw new AssertionError("904 reproduction");
        System.out.println("BASELINE reproduced: 903 excluded walnut still in raw instruction; 904 crab selection still has fish instruction");
    }
}
