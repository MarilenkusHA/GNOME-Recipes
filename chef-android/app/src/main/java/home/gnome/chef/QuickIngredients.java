package home.gnome.chef;
import org.json.*;
/** Read-only presentation values. The amount is already resolved by the cooking projection. */
final class QuickIngredients {
    private QuickIngredients(){}
    static JSONObject row(String group,String name,String quantity)throws JSONException{
        return new JSONObject().put("group",group).put("name",name).put("quantity",quantity);
    }
    static JSONArray projectChoices(JSONObject recipe,JSONObject methods,IngredientChoices.Selection selection,double factor)throws JSONException{
        return IngredientChoices.projectRecipe(recipe,methods,selection,factor,false);
    }
    static String originalYield(JSONObject r){String v=r.optString("yieldLabel","");return v.isEmpty()?"Исходное количество":v;}
}
