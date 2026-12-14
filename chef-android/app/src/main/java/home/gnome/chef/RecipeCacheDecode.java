package home.gnome.chef;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

/** Shared disk decode/semantic gate used by AtomicFile startup and JVM reopen tests. */
final class RecipeCacheDecode {
    static JSONObject read(InputStream input)throws Exception{
        ByteArrayOutputStream data=new ByteArrayOutputStream();byte[] buffer=new byte[8192];int count;
        while((count=input.read(buffer))!=-1){
            if(data.size()+count>64*1024*1024)throw new IOException("Cache size");
            data.write(buffer,0,count);
        }
        JSONObject state=new JSONObject(new String(data.toByteArray(),StandardCharsets.UTF_8));
        validate(state);
        return state;
    }
    static void validate(JSONObject state)throws JSONException{
        JSONArray recipes=state.getJSONArray("recipes");JSONObject art=state.getJSONObject("art");
        for(int i=0;i<recipes.length();i++){
            JSONObject recipe=recipes.getJSONObject(i);
            IngredientChoices.validate(recipe,key->art.has("art/product_icons/"+key+".webp"));
            ConditionalInstructions.validate(recipe);
        }
    }
}
