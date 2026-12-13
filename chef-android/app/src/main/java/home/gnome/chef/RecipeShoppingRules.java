package home.gnome.chef;
import org.json.*;
final class RecipeShoppingRules {
    private RecipeShoppingRules(){}
    // Work on a copy. Fail closed if a stale dialog or duplicate source could affect another purchase.
    static JSONArray replace(JSONArray original,String source,String id,String oldName,String name,String amount){
        if(source==null||!source.matches("[0-9]+:[0-9]+")||id==null||id.isEmpty())return null;
        try{
            JSONArray copy=new JSONArray(original.toString());JSONObject match=null;int sources=0;
            for(int i=0;i<copy.length();i++){
                JSONObject row=copy.optJSONObject(i);if(row==null||!source.equals(row.optString("source")))continue;
                sources++;
                if(id.equals(row.optString("id"))&&oldName.equals(row.optString("name")))match=row;
            }
            if(sources!=1||match==null)return null;
            match.put("name",name).put("quantity",amount).put("checked",false);return copy;
        }catch(JSONException e){return null;}
    }
}
