package home.gnome.chef;
import org.json.*;
import java.io.IOException;
import java.util.*;

final class PartialArtwork {
    private static void need(boolean ok,String message)throws IOException{if(!ok)throw new IOException(message);}
    static Set<String> missing(JSONObject recipe,JSONObject files)throws Exception{
        Set<String> missing=new HashSet<>();
        if(!recipe.has("artworkException"))return missing;
        JSONObject e=recipe.getJSONObject("artworkException");
        int id=recipe.getInt("id");
        need(id>=11&&e.getInt("version")==1&&"image_generation_quota_exhausted".equals(e.getString("reason"))&&"account_global".equals(e.getString("scope")),"invalid artwork exception");
        need(e.getString("observedAt").matches(".+T.+(Z|[+-][0-9]{2}:[0-9]{2})"),"invalid quota timestamp");
        String n=String.format(Locale.ROOT,"%03d",id);
        slot(recipe,"dishImage","recipes/photos/"+n+".webp",files,missing);
        slot(recipe,"ingredientImage","recipes/ingredients/"+n+".webp",files,missing);
        JSONArray groups=recipe.getJSONArray("stepGroups");
        for(int i=0;i<groups.length();i++){
            JSONArray steps=groups.getJSONObject(i).getJSONArray("steps");
            for(int j=0;j<steps.length();j++){
                JSONObject step=steps.getJSONObject(j);
                slot(step,"image","recipes/images/"+n+"/"+step.getString("id")+".webp",files,missing);
            }
        }
        JSONArray declared=e.getJSONArray("missingPaths");Set<String> listed=new HashSet<>();
        for(int i=0;i<declared.length();i++)need(listed.add(declared.getString(i)),"duplicate missing artwork");
        need(listed.equals(missing),"incorrect missing artwork list");
        if(e.has("missingIngredientIcons")){
            JSONArray icons=e.getJSONArray("missingIngredientIcons"),rows=recipe.getJSONArray("ingredients");Set<Integer> indices=new HashSet<>();
            for(int i=0;i<icons.length();i++){
                JSONObject icon=icons.getJSONObject(i);int row=icon.getInt("row");String p=icon.getString("path");
                need(row>=0&&row<rows.length()&&indices.add(row)&&p.matches("recipes/images/"+n+"/ingredient-[a-f0-9]{64}\\.webp")&&rows.getJSONObject(row).isNull("image")&&!files.has(p),"invalid missing ingredient icon");
                missing.add(p);
            }
        }
        need(!missing.isEmpty(),"empty artwork exception");
        return missing;
    }
    private static void slot(JSONObject holder,String key,String expected,JSONObject files,Set<String> missing)throws Exception{
        if(holder.isNull(key)){need(!files.has(expected),"missing artwork already in manifest");missing.add(expected);}
        else need(expected.equals(holder.getString(key))&&files.has(expected),"missing or wrong artwork path");
    }
}
