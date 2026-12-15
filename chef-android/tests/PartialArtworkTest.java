package home.gnome.chef;
import org.json.*;
import java.util.*;

public final class PartialArtworkTest {
    static void need(boolean ok){if(!ok)throw new AssertionError();}
    static JSONObject record()throws Exception{
        return new JSONObject("{\"id\":13,\"title\":\"Test\",\"category\":\"Домашняя выпечка\",\"markdown\":\"Test\",\"cookingTime\":\"20 мин\",\"catalogLabel\":\"Test\",\"catalogIcon\":\"pot\",\"yieldLabel\":\"2\",\"difficulty\":\"Легко\",\"recipeTip\":\"Tip\",\"basePortions\":2,\"ingredients\":[{\"group\":\"Тесто\",\"name\":\"Мука\",\"quantity\":\"100 г\"}],\"notes\":[],\"dishImage\":null,\"ingredientImage\":null,\"stepGroups\":[{\"title\":\"Общие\",\"alternative\":false,\"steps\":[{\"id\":\"13-1-1\",\"title\":\"Step\",\"text\":\"Instruction\",\"image\":null,\"timers\":[{\"label\":\"Timer\",\"minSeconds\":60,\"maxSeconds\":60}],\"advice\":[{\"type\":\"tip\",\"text\":\"Tip\"}]}]}],\"artworkException\":{\"version\":1,\"reason\":\"image_generation_quota_exhausted\",\"scope\":\"account_global\",\"observedAt\":\"2026-12-15T08:00:00Z\",\"missingPaths\":[\"recipes/photos/013.webp\",\"recipes/ingredients/013.webp\",\"recipes/images/013/13-1-1.webp\"]}}");
    }
    static void rejected(JSONObject r,JSONObject files)throws Exception{
        boolean failed=false;try{RecipeCatalogNormalize.normalize(new JSONArray().put(r),null,null,files);}catch(Exception e){failed=true;}need(failed);
    }
    public static void main(String[] args)throws Exception{
        JSONObject r=record(),files=new JSONObject();
        JSONArray normalized=RecipeCatalogNormalize.normalize(new JSONArray().put(r),null,null,files);
        need(normalized.length()==1&&normalized.getJSONObject(0).getJSONArray("groups").getJSONObject(0).getJSONArray("steps").getJSONObject(0).getJSONArray("timers").length()==1);
        JSONObject partial=record();partial.put("dishImage","recipes/photos/013.webp");files.put("recipes/photos/013.webp",new JSONObject());
        partial.getJSONObject("artworkException").put("missingPaths",new JSONArray().put("recipes/ingredients/013.webp").put("recipes/images/013/13-1-1.webp"));
        need(RecipeCatalogNormalize.normalize(new JSONArray().put(partial),normalized,null,files).length()==1);
        JSONObject noMarker=record();noMarker.remove("artworkException");rejected(noMarker,new JSONObject());
        JSONObject bad=record();bad.getJSONObject("artworkException").put("scope","batch");rejected(bad,new JSONObject());
        rejected(record(),files);
        JSONObject complete=record();complete.remove("artworkException");complete.put("dishImage","recipes/photos/013.webp").put("ingredientImage","recipes/ingredients/013.webp");
        complete.getJSONArray("stepGroups").getJSONObject(0).getJSONArray("steps").getJSONObject(0).put("image","recipes/images/013/13-1-1.webp");
        files.put("recipes/ingredients/013.webp",new JSONObject()).put("recipes/images/013/13-1-1.webp",new JSONObject());
        need(RecipeCatalogNormalize.normalize(new JSONArray().put(complete),normalized,null,files).length()==1);
        JSONObject product=record();product.getJSONArray("ingredients").getJSONObject(0).put("image","recipes/images/013/ingredient-"+"a".repeat(64)+".webp");rejected(product,new JSONObject());
        JSONObject legacy=new JSONObject(complete.toString());legacy.remove("ingredientImage");need(RecipeCatalogNormalize.normalize(new JSONArray().put(legacy),null,null,files).length()==1);
        System.out.println("ART-04 Android: zero, partial, manual completion, rejected unmarked and invalid exceptions PASS");
    }
}
