package home.gnome.chef;
import org.json.*;
import java.util.*;

final class PersonalRecipeDelete {
    static final String UUID_KEY="localRecipeUuid", HIGH_WATER="personalRecipes:maxUsedId";
    static JSONArray migrate(JSONArray source) throws JSONException {
        JSONArray copy=new JSONArray(source.toString());
        for(int i=0;i<copy.length();i++){
            JSONObject row=copy.getJSONObject(i);
            if(!row.has(UUID_KEY)||row.isNull(UUID_KEY)||row.optString(UUID_KEY).isEmpty())
                row.put(UUID_KEY,UUID.randomUUID().toString());
        }
        return copy;
    }
    static boolean validUuid(String id){
        try{return UUID.fromString(id).toString().equals(id);}catch(IllegalArgumentException ex){return false;}
    }
    static JSONObject find(JSONArray source,String uuid){
        if(!validUuid(uuid))return null;
        JSONObject found=null;Set<Integer> ids=new HashSet<>();Set<String> uuids=new HashSet<>();
        for(int i=0;i<source.length();i++){
            JSONObject row=source.optJSONObject(i);
            if(row==null||row.optInt("id",-1)<=0||!ids.add(row.optInt("id"))||
                !validUuid(row.optString(UUID_KEY))||!uuids.add(row.optString(UUID_KEY)))return null;
            if(uuid.equals(row.optString(UUID_KEY)))found=row;
        }
        return found;
    }
    static boolean owns(JSONArray source,JSONObject row){
        if(row==null)return false;
        JSONObject match=find(source,row.optString(UUID_KEY));
        return match!=null&&match.optInt("id")==row.optInt("id")&&match.toString().equals(row.toString());
    }
    static int maximum(JSONArray rows,int previous){
        int max=Math.max(999,previous);
        for(int i=0;i<rows.length();i++){JSONObject row=rows.optJSONObject(i);if(row!=null)max=Math.max(max,row.optInt("id"));}
        return max;
    }
    static int nextId(JSONArray rows,int previous){return Math.addExact(maximum(rows,previous),1);}
    static String blocked(Map<String,?> prefs,int id){
        if(Integer.valueOf(id).equals(prefs.get("cooking:recipe")))return "Сначала завершите или отмените приготовление этого рецепта.";
        for(Map.Entry<String,?> entry:prefs.entrySet()){
            String key=entry.getKey();
            if(key.startsWith("timer:recipe:")&&Integer.valueOf(id).equals(entry.getValue())){
                String timer=key.substring("timer:recipe:".length());
                Object end=prefs.get("timer:end:"+timer);
                if(end instanceof Number&&((Number)end).longValue()>0&&!Boolean.TRUE.equals(prefs.get("timer:acknowledged:"+timer)))
                    return "Сначала завершите или подтвердите таймер этого рецепта.";
            }
            if(key.matches("plan:\\d{4}-\\d{2}-\\d{2}")&&Integer.valueOf(id).equals(entry.getValue()))
                return "Сначала уберите блюдо из плана питания.";
            if(key.startsWith("plan:v2:")||key.startsWith("plan:pool:")){
                try{
                    JSONArray entries=new JSONArray((String)entry.getValue());
                    for(int i=0;i<entries.length();i++)if(entries.getJSONObject(i).optInt("recipe",-1)==id)
                        return "Сначала уберите блюдо из плана питания.";
                }catch(Exception invalid){return "Не удалось безопасно проверить план питания.";}
            }
        }
        return "";
    }
    static JSONArray remove(JSONArray source,String uuid,Map<String,?> prefs)throws JSONException{
        JSONObject row=find(source,uuid);
        if(row==null)throw new IllegalStateException("Рецепт отсутствует или обнаружен конфликт идентификаторов.");
        String block=blocked(prefs,row.getInt("id"));
        if(!block.isEmpty())throw new IllegalStateException(block);
        JSONArray result=new JSONArray();
        for(int i=0;i<source.length();i++){JSONObject current=source.getJSONObject(i);if(!uuid.equals(current.optString(UUID_KEY)))result.put(current);}
        return result;
    }
    static List<String> flags(int id){
        ArrayList<String> keys=new ArrayList<>();
        for(String prefix:new String[]{"favorite:","profile:family:","portions:base:","portions:target:","factor:","appliedFactor:","duration:"})keys.add(prefix+id);
        return keys;
    }
}
