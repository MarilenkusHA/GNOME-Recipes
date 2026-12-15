package home.gnome.chef;

import org.json.*;
import java.io.IOException;
import java.util.*;

/** Pure candidate parser. No filesystem/network mutations or review metadata. */
final class RecipeCatalogNormalize {
    private static JSONObject byId(JSONArray array,int id){
        if(array!=null)for(int i=0;i<array.length();i++){JSONObject r=array.optJSONObject(i);if(r!=null&&r.optInt("id")==id)return r;}
        return null;
    }
    static boolean validProductImage(int id,String path,JSONObject files){
        return path.matches("recipes/images/"+String.format(Locale.ROOT,"%03d",id)+"/ingredient-[a-f0-9]{64}\\.webp")&&files.has(path);
    }
    static String productArt(String path){
        if(!path.matches("recipes/images/[0-9]{3}/ingredient-[a-f0-9]{64}\\.webp"))return null;
        return "recipe_images/"+path.substring("recipes/images/".length(),path.length()-5);
    }
    static void validateAuthorChoices(int id,JSONArray ingredients,JSONObject files)throws Exception{
        Set<String> groups=new HashSet<>();
        for(int i=0;i<ingredients.length();i++){
            JSONObject row=ingredients.getJSONObject(i);
            if(!row.has("choiceOptions")&&!row.has("choiceGroupId"))continue;
            String group=row.getString("choiceGroupId");JSONArray options=row.getJSONArray("choiceOptions");
            if(!group.matches("[A-Za-z0-9][A-Za-z0-9_-]{0,63}")||!groups.add(group)||options.length()<2||options.length()>20)throw new IOException("invalid authored choice group");
            ArrayList<String> names=new ArrayList<>();Set<String> seen=new HashSet<>();
            for(int j=0;j<options.length();j++){
                JSONObject option=options.getJSONObject(j);String name=option.getString("name"),quantity=option.getString("quantity");
                if(name.trim().isEmpty()||quantity.trim().isEmpty()||name.matches("(?isu).*\\s+или\\s+.*")||!seen.add(RecipePageRules.normalized(name)))throw new IOException("invalid authored choice option");
                if(option.has("image")&&(!(option.opt("image") instanceof String)||!validProductImage(id,option.optString("image"),files)))throw new IOException("choice option image");
                names.add(name);
            }
            if(!row.getString("name").equals(String.join(" или ",names))||!row.getString("quantity").endsWith("(один вариант)"))throw new IOException("authored choice legacy mirror");
        }
    }
    static JSONArray normalize(JSONArray raw,JSONArray previous,JSONArray bundled,JSONObject files)throws Exception{
        JSONArray result=new JSONArray();Set<Integer> ids=new HashSet<>();Set<String> steps=new HashSet<>();
        if(raw.length()==0||raw.length()>999)throw new IOException("recipe count");
        for(int i=0;i<raw.length();i++){
            JSONObject src=raw.getJSONObject(i);int id=src.getInt("id");
            if(id<1||id>=1000||!ids.add(id))throw new IOException("recipe ID");
            JSONObject old=byId(previous,id);if(old==null)old=byId(bundled,id);
            String md=src.getString("markdown");
            JSONObject r=new JSONObject(src.toString());
            r.put("sourceMarkdown",md);r.put("groups",src.getJSONArray("stepGroups"));
            boolean unchanged=old!=null&&md.equals(old.optString("sourceMarkdown"));
            JSONArray ingredients=src.optJSONArray("ingredients");
            if(ingredients==null&&unchanged&&!IngredientChoices.present(src)&&!IngredientChoices.present(old))ingredients=old.getJSONArray("ingredients");
            if(ingredients==null||ingredients.length()==0)throw new IOException("structured ingredients needed for "+id);
            for(int j=0;j<ingredients.length();j++){JSONObject p=ingredients.getJSONObject(j);if(p.getString("name").trim().isEmpty())throw new IOException("ingredient");p.getString("quantity");if(!IngredientChoices.present(src)||p.has("group"))p.getString("group");}
            validateAuthorChoices(id,ingredients,files);
            r.put("ingredients",ingredients);
            // Reject before committing any new snapshot; v1 does not inherit stale metadata.
            IngredientChoices.validate(r,key->files.has("recipes/product-icons/"+key+".webp"));
            IngredientChoices.validateTransition(old,r);
            ConditionalInstructions.validate(r);
            ConditionalInstructions.validateTransition(old,r);
            CombinedRecipeRules.validateTransition(old,r);
            JSONArray notes=src.optJSONArray("notes");
            if(notes==null&&unchanged)notes=old.optJSONArray("notes");
            if(notes==null)notes=new JSONArray();
            r.put("notes",notes);
            for(String key:new String[]{"title","category","cookingTime","catalogLabel","catalogIcon","yieldLabel","difficulty"})if(src.getString(key).trim().isEmpty())throw new IOException(key);
            if(src.has("recipeTip")&&!(src.opt("recipeTip") instanceof String))throw new IOException("recipeTip type");
            src.getInt("basePortions");
            for(int j=0;j<ingredients.length();j++){JSONObject item=ingredients.getJSONObject(j);if(item.has("image")&&(!(item.opt("image") instanceof String)||!validProductImage(id,item.optString("image"),files)))throw new IOException("ingredient image");}
            JSONArray groups=r.getJSONArray("groups");if(groups.length()==0)throw new IOException("groups");
            String num=String.format(Locale.ROOT,"%03d",id);
            Set<String> waived=PartialArtwork.missing(src,files);
            for(int g=0;g<groups.length();g++){
                JSONArray ss=groups.getJSONObject(g).getJSONArray("steps");if(ss.length()==0)throw new IOException("steps");
                for(int j=0;j<ss.length();j++){
                    JSONObject step=ss.getJSONObject(j);String sid=step.getString("id");
                    if(!sid.matches(id+"-[0-9A-Za-z-]+")||!steps.add(sid))throw new IOException("step ID");
                    step.getString("text");step.getString("title");
                    String path=step.optString("image","");
                    if(!step.isNull("image")&&!path.isEmpty()){
                        if(!path.equals("recipes/images/"+num+"/"+sid+".webp")||!files.has(path))throw new IOException("missing step image");
                    }else if(id>=11&&!waived.contains("recipes/images/"+num+"/"+sid+".webp"))throw new IOException("missing step image");
                    JSONArray timers=step.getJSONArray("timers");for(int k=0;k<timers.length();k++){JSONObject timer=timers.getJSONObject(k);int lo=timer.getInt("minSeconds"),hi=timer.getInt("maxSeconds");if(lo<=0||hi<lo)throw new IOException("timer");}
                }
            }
            if(id>=11){
                String photo="recipes/photos/"+num+".webp", still="recipes/ingredients/"+num+".webp";
                if(!waived.contains(photo)&&(!photo.equals(src.optString("dishImage"))||!files.has(photo)))throw new IOException("missing dish artwork");
                if(src.has("ingredientImage")&&!src.isNull("ingredientImage")&&!src.optString("ingredientImage").isEmpty()&&(!still.equals(src.optString("ingredientImage"))||!files.has(still)))throw new IOException("invalid legacy ingredient artwork");
            }
            result.put(r);
        }
        if(previous!=null)for(int i=0;i<previous.length();i++){int id=previous.getJSONObject(i).getInt("id");if(id<1000&&!ids.contains(id))throw new IOException("recipe deletion requires migration");}
        return result;
    }
}
