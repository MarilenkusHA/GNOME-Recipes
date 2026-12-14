package home.gnome.chef;
import java.util.Map;
import org.json.JSONObject;

/** Temporary public-delivery navigation, never an authorization grant or family selection. */
final class CookingFamilyBridge {
    static final class ReturnPoint{
        final int recipe,deliveredRecipe;final String account,session;
        ReturnPoint(int recipe,int deliveredRecipe,String account,String session){this.recipe=recipe;this.deliveredRecipe=deliveredRecipe;this.account=account;this.session=session;}
    }
    static ReturnPoint capture(Map<String,?> p,String account,int recipe,int delivered){
        JSONObject r=CookingSessions.record(p,recipe);
        if(r==null||!accessible(r,account))return null;
        return new ReturnPoint(recipe,delivered,account,r.optString("id"));
    }
    static boolean canReturn(ReturnPoint point,Map<String,?> p,String account){
        if(point==null||!point.account.equals(account))return false;
        JSONObject r=CookingSessions.record(p,point.recipe);
        return r!=null&&point.session.equals(r.optString("id"))&&accessible(r,account);
    }
    private static boolean accessible(JSONObject record,String account){
        JSONObject r=CookingSessions.snapshot(record);
        return r!=null&&(!IngredientChoices.present(r)||IngredientChoices.owned(record.optJSONObject("settings"),"ingredientChoicesOwner",account))&&CombinedRecipeRules.sessionAccessible(record,account);
    }
}
