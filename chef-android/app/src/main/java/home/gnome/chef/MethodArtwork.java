package home.gnome.chef;
import java.util.*;
import org.json.*;
final class MethodArtwork {
    private static final Map<String,String> KEYS=new HashMap<>();
    private static final Map<String,String> LABELS=new HashMap<>();
    static{
        add("knead_manual","Вручную","manual","hand","ручной замес","замес вручную");
        add("knead_mixer","В тестомесе","mixer","тестомес","замес в тестомесе");
        add("breadmaker","В хлебопечке","bread_maker","хлебопечка","замес в хлебопечке");
        add("air_fryer","В аэрогриле","airfryer","аэрогриль");
        add("oven","В духовке","духовка");
        add("frying_pan","На сковороде","pan","skillet","сковорода");
        add("multicooker","В мультиварке","multi_cooker","мультиварка");
        add("steamer","На пару","steam","пароварка","в пароварке");
        add("pot","В кастрюле","boil","кастрюля");
        add("grill","На гриле","гриль");
        add("microwave","В микроволновке","микроволновка");
        add("no_heat","Без нагрева","noheat");
    }
    private static String key(String s){return s.toLowerCase(Locale.ROOT).trim().replace('ё','е').replaceAll("\\s+"," ");}
    private static void add(String file,String label,String... aliases){KEYS.put(file,file);KEYS.put(key(label),file);LABELS.put(file,label);for(String s:aliases)KEYS.put(key(s),file);}
    static String file(JSONObject option){if(option==null)return "";String s=KEYS.get(key(option.optString("artworkKey")));if(s==null)s=KEYS.get(key(option.optString("id")));if(s==null)s=KEYS.get(key(option.optString("title")));return s==null?"":s;}
    static String path(JSONObject option){String s=file(option);return s.isEmpty()?"":"methods/"+s;}
    static String label(JSONObject option){
        if(option==null)return "Без выбора";
        String original=option.optString("title",option.optString("id")),known=KEYS.get(key(original));
        return known==null?original:LABELS.getOrDefault(known,original);
    }
    static String existing(JSONObject option){switch(file(option)){
        case "knead_mixer":return "categories/mixer";case "breadmaker":return "categories/bread_maker";case "air_fryer":return "categories/air_fryer";case "oven":return "categories/oven";case "frying_pan":return "categories/frying_pan";case "steamer":return "categories/steamer";default:return "";
    }}
}
