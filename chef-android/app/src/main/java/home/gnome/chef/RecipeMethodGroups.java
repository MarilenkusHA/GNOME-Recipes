package home.gnome.chef;
import org.json.*;
import java.util.*;

/** Review adapter using the editor 3.2.1 condition algebra (OR of AND clauses). */
final class RecipeMethodGroups {
    private RecipeMethodGroups(){}
    static JSONArray groups(JSONObject recipe){
        JSONArray result=new JSONArray(), actual=recipe.optJSONArray("methodGroups");
        if(actual==null||actual.length()==0)return result;
        JSONArray methods=recipe.optJSONArray("methods");
        if(methods!=null&&methods.length()>0){
            JSONArray options=new JSONArray();
            try{
                for(int i=0;i<methods.length();i++){JSONObject m=methods.optJSONObject(i);if(m!=null)options.put(new JSONObject().put("id",m.optString("id")).put("title",m.optString("title")));}
                if(options.length()>0)result.put(new JSONObject().put("id","legacy-method").put("title","Исходный способ приготовления")
                    .put("required",true).put("defaultOptionId",options.getJSONObject(0).optString("id")).put("options",options));
            }catch(JSONException e){throw new IllegalArgumentException(e);}
        }
        for(int i=0;i<actual.length();i++)result.put(actual.opt(i));
        return result;
    }
    static JSONObject option(JSONObject group,String id){
        JSONArray options=group.optJSONArray("options");
        for(int j=0;options!=null&&j<options.length();j++){JSONObject o=options.optJSONObject(j);if(o!=null&&id.equals(o.optString("id")))return o;}
        return null;
    }
    static JSONObject selection(JSONObject recipe,JSONObject saved){
        JSONObject result=new JSONObject();JSONArray groups=groups(recipe);
        for(int i=0;i<groups.length();i++){
            JSONObject g=groups.optJSONObject(i);if(g==null)continue;String id=g.optString("id");
            Object value=saved.has(id)?saved.opt(id):g.opt("defaultOptionId");
            if(value==null&&g.optBoolean("required")&&g.optJSONArray("options")!=null&&g.optJSONArray("options").length()==1)
                value=g.optJSONArray("options").optJSONObject(0).optString("id");
            try{result.put(id,value instanceof String&&option(g,(String)value)!=null?value:JSONObject.NULL);}catch(JSONException e){throw new IllegalArgumentException(e);}
        }return result;
    }
    static boolean compatible(JSONObject recipe,JSONObject selected){
        JSONArray groups=groups(recipe);
        for(int i=0;i<groups.length();i++){
            JSONObject g=groups.optJSONObject(i);if(g==null)return false;
            String id=g.optString("id");if(selected.isNull(id))continue;
            JSONObject option=option(g,selected.optString(id));if(option==null)return false;
            JSONArray exclusions=option.optJSONArray("excludes");
            for(int j=0;exclusions!=null&&j<exclusions.length();j++){
                JSONObject x=exclusions.optJSONObject(j);if(x==null)return false;
                if(x.optString("optionId").equals(selected.optString(x.optString("groupId"))))return false;
            }
        }return true;
    }
    static boolean ready(JSONObject recipe,JSONObject selected){
        JSONArray groups=groups(recipe);
        for(int i=0;i<groups.length();i++){JSONObject g=groups.optJSONObject(i);if(g==null||g.optBoolean("required")&&selected.isNull(g.optString("id")))return false;}
        return compatible(recipe,selected);
    }
    static boolean matches(JSONObject element,JSONObject selected){
        if(element==null)return false;
        if(!element.has("conditions")||element.isNull("conditions"))return true;
        JSONArray clauses=element.optJSONArray("conditions");if(clauses==null)return false;
        if(clauses.length()==0)return true;
        for(int i=0;i<clauses.length();i++){
            JSONObject clause=clauses.optJSONObject(i);if(clause==null||clause.length()==0)continue;boolean match=true;
            for(Iterator<String> it=clause.keys();it.hasNext();){
                String key=it.next();JSONArray options=clause.optJSONArray(key);boolean found=false;
                Object actual=selected.opt(key);
                for(int j=0;options!=null&&j<options.length();j++){
                    Object expected=options.opt(j);
                    if(selected.has(key)&&Objects.equals(actual,expected)){found=true;break;}
                }
                if(!found){match=false;break;}
            }
            if(match)return true;
        }return false;
    }
    static boolean legacyStep(JSONObject recipe,JSONObject selected,JSONObject step){
        JSONArray methods=recipe.optJSONArray("methods");
        if(methods==null||methods.length()==0)return true;
        for(int i=0;i<methods.length();i++){JSONObject m=methods.optJSONObject(i);
            if(m==null||!m.optString("id").equals(selected.optString("legacy-method")))continue;
            JSONArray ids=m.optJSONArray("routeStepIds");for(int j=0;ids!=null&&j<ids.length();j++)if(step.optString("id").equals(ids.optString(j)))return true;
            return false;
        }return false;
    }
    static JSONObject quantity(JSONObject element,JSONObject selected){
        if(element==null)return null;
        JSONArray variants=element.optJSONArray("quantityVariants");JSONObject found=null;
        for(int i=0;variants!=null&&i<variants.length();i++){JSONObject v=variants.optJSONObject(i);
            if(v!=null&&matches(v,selected)){if(found!=null)return null;found=v.optJSONObject("quantity");}}
        return found==null?element.optJSONObject("quantity"):found;
    }
    static List<String> labels(JSONObject recipe,JSONObject selected){
        ArrayList<String> values=new ArrayList<>();JSONArray groups=groups(recipe);
        for(int i=0;i<groups.length();i++){JSONObject g=groups.optJSONObject(i);if(g==null)continue;
            JSONObject o=option(g,selected.optString(g.optString("id")));if(o!=null)values.add(o.optString("title"));}
        return values;
    }
    static List<String> equipment(JSONObject recipe,JSONObject selected,List<JSONObject> steps){
        LinkedHashSet<String> values=new LinkedHashSet<>();append(values,recipe.optJSONArray("commonEquipment32"));
        JSONArray groups=groups(recipe);
        for(int i=0;i<groups.length();i++){JSONObject g=groups.optJSONObject(i);if(g==null)continue;
            JSONObject o=option(g,selected.optString(g.optString("id")));if(o!=null)append(values,o.optJSONArray("equipment"));}
        for(JSONObject s:steps)append(values,s.optJSONArray("equipment"));
        return new ArrayList<>(values);
    }
    private static void append(Set<String> values,JSONArray source){
        for(int i=0;source!=null&&i<source.length();i++){String v=source.optString(i);if(!v.isEmpty())values.add(v);}
    }
    static String duration(JSONObject recipe,JSONObject selected,List<JSONObject> steps){
        JSONArray estimates=recipe.optJSONArray("routeEstimates32");JSONArray groups=groups(recipe);
        for(int i=0;estimates!=null&&i<estimates.length();i++){
            JSONObject row=estimates.optJSONObject(i),s=row==null?null:row.optJSONObject("selectedMethods");if(s==null)continue;boolean equal=true;
            for(int j=0;j<groups.length();j++){JSONObject g=groups.optJSONObject(j);if(g==null){equal=false;break;}String key=g.optString("id");
                if(!Objects.equals(s.opt(key),selected.opt(key))){equal=false;break;}}
            if(equal){JSONObject t=row.optJSONObject("time");if(t!=null){
                if(!t.isNull("totalMinutes"))return minutes(t.optDouble("totalMinutes"),t.optDouble("totalMinutes"),t.optBoolean("estimated"));
                if(!t.isNull("minMinutes")&&!t.isNull("maxMinutes"))return minutes(t.optDouble("minMinutes"),t.optDouble("maxMinutes"),true);
            }}
        }
        if(steps.isEmpty())return "";
        double min=0,max=0;
        for(JSONObject step:steps){JSONObject timing=step.optJSONObject("timing");if(timing==null)return "";
            if("included".equals(timing.optString("mode"))){
                boolean owner=false;for(JSONObject s:steps){JSONObject t=s.optJSONObject("timing");if(s.optString("id").equals(timing.optString("includedIn"))&&t!=null&&"sequential".equals(t.optString("mode")))owner=true;}
                if(!owner)return "";continue;
            }
            JSONObject elapsed=timing.optJSONObject("elapsedSeconds");if(!"sequential".equals(timing.optString("mode"))||elapsed==null)return "";
            double low=elapsed.optDouble("min"),high=elapsed.optDouble("max");if(!Double.isFinite(low)||!Double.isFinite(high)||low<0||high<low)return "";
            min+=low;max+=high;
        }return minutes(min/60,max/60,true);
    }
    private static String minutes(double low,double high,boolean approx){
        if(!Double.isFinite(low)||!Double.isFinite(high)||low<0||high<low)return "";
        String a=Quantity.format(low),b=Quantity.format(high);return (approx?"≈ ":"")+a+(a.equals(b)?"":"–"+b)+" мин";
    }
}
