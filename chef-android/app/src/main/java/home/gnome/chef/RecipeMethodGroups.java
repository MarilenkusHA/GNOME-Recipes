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
            JSONArray options=g.optJSONArray("options");
            if(g.optBoolean("required")&&options!=null&&options.length()==1&&option(g,String.valueOf(value))==null){JSONObject sole=options.optJSONObject(0);if(sole!=null)value=sole.optString("id");}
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

    static final class Transitions {
        final List<JSONObject> choices=new ArrayList<>();
        boolean truncated;
        int visited,minimum=Integer.MAX_VALUE;
    }
    static Transitions alternatives(JSONObject recipe,JSONObject before,String groupId,String optionId){
        Transitions result=new Transitions();
        JSONArray groups=groups(recipe);
        boolean found=false;
        for(int i=0;i<groups.length();i++){
            JSONObject g=groups.optJSONObject(i);
            if(g!=null&&groupId.equals(g.optString("id"))&&(optionId==null?!g.optBoolean("required"):option(g,optionId)!=null))found=true;
        }
        if(found)walk(recipe,groups,0,new JSONObject(),before,groupId,optionId,result);
        return result;
    }
    private static void walk(JSONObject recipe,JSONArray groups,int index,JSONObject partial,JSONObject before,String fixed,String target,Transitions result){
        if(result.truncated)return;
        if(++result.visited>10000){result.truncated=true;result.choices.clear();return;}
        if(index==groups.length()){
            if(!ready(recipe,partial))return;
            int changes=0;
            for(int i=0;i<groups.length();i++){
                String key=groups.optJSONObject(i).optString("id");
                if(!Objects.equals(before.opt(key),partial.opt(key)))changes++;
            }
            if(changes>result.minimum)return;
            if(changes<result.minimum){result.minimum=changes;result.choices.clear();}
            try{result.choices.add(new JSONObject(partial.toString()));}catch(JSONException e){throw new IllegalArgumentException(e);}
            return;
        }
        JSONObject g=groups.optJSONObject(index);if(g==null)return;
        String id=g.optString("id");
        ArrayList<Object> candidates=new ArrayList<>();
        if(id.equals(fixed))candidates.add(target==null?JSONObject.NULL:target);
        else{
            if(!g.optBoolean("required"))candidates.add(JSONObject.NULL);
            JSONArray opts=g.optJSONArray("options");
            for(int j=0;opts!=null&&j<opts.length();j++){JSONObject o=opts.optJSONObject(j);if(o!=null)candidates.add(o.optString("id"));}
        }
        for(Object value:candidates){
            try{partial.put(id,value);}catch(JSONException e){throw new IllegalArgumentException(e);}
            // Compatible handles not-yet-set keys as null. Final selection is checked again.
            if(compatible(recipe,partial))walk(recipe,groups,index+1,partial,before,fixed,target,result);
            partial.remove(id);
            if(result.truncated)return;
        }
    }
    static ArrayList<JSONObject> logicalSteps(JSONObject recipe,JSONObject selected){
        ArrayList<JSONObject> steps=new ArrayList<>();
        if(!ready(recipe,selected))return steps;
        JSONArray groups=recipe.optJSONArray("groups");if(groups==null)groups=recipe.optJSONArray("stepGroups");
        for(int i=0;groups!=null&&i<groups.length();i++){
            JSONObject g=groups.optJSONObject(i);
            if(g==null||!matches(g,selected)||!g.isNull("methodId")&&!g.optString("methodId").equals(selected.optString("legacy-method")))continue;
            JSONArray ss=g.optJSONArray("steps");
            for(int j=0;ss!=null&&j<ss.length();j++){
                JSONObject step=ss.optJSONObject(j);
                if(step!=null&&matches(step,selected)&&legacyStep(recipe,selected,step))steps.add(step);
            }
        }
        return steps;
    }
    static ArrayList<JSONObject> activeSteps(JSONObject recipe,JSONObject selected){
        ArrayList<JSONObject> steps=logicalSteps(recipe,selected);steps.removeIf(s->!actionable(s));return steps;
    }
    static boolean sessionAllowsChange(int cookingRecipe,int recipeId){return cookingRecipe!=recipeId;}
    static boolean sessionAllowsStart(int cookingRecipe,int recipeId){return cookingRecipe==-1||cookingRecipe==recipeId;}
    static JSONObject legacySelection(JSONObject recipe,JSONObject saved,int oldVariant){
        if(saved.has("legacy-method"))return saved;
        JSONArray old=recipe.optJSONArray("methods");
        if(old!=null&&old.length()>0){
            JSONObject m=old.optJSONObject(Math.max(0,Math.min(old.length()-1,oldVariant)));
            if(m!=null)try{saved.put("legacy-method",m.optString("id"));}catch(JSONException e){throw new IllegalArgumentException(e);}
        }
        return saved;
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

    static boolean actionable(JSONObject step){
        JSONObject timing=step.optJSONObject("timing");
        return timing==null||!"included".equals(timing.optString("mode"));
    }
    private static void validateConditions(Object value,Map<String,JSONObject> groups,List<String> errors){
        if(value instanceof JSONArray){
            JSONArray a=(JSONArray)value;for(int i=0;i<a.length();i++)validateConditions(a.opt(i),groups,errors);
        }else if(value instanceof JSONObject){
            JSONObject node=(JSONObject)value;
            if(node.has("conditions")&&!node.isNull("conditions")){
                JSONArray clauses=node.optJSONArray("conditions");
                if(clauses==null)errors.add("Некорректные условия");
                else for(int i=0;i<clauses.length();i++){
                    JSONObject clause=clauses.optJSONObject(i);
                    if(clause==null||clause.length()==0){errors.add("Пустое условие");continue;}
                    for(Iterator<String> it=clause.keys();it.hasNext();){
                        String id=it.next();JSONObject g=groups.get(id);JSONArray opts=clause.optJSONArray(id);
                        if(g==null||opts==null||opts.length()==0){errors.add("Потерянная ссылка условия: "+id);continue;}
                        Set<String> seen=new HashSet<>();
                        for(int j=0;j<opts.length();j++){
                            Object option=opts.opt(j);
                            if(option==JSONObject.NULL){if(g.optBoolean("required"))errors.add("Null в обязательной группе: "+id);}
                            else if(!(option instanceof String)||option(g,String.valueOf(option))==null)errors.add("Неизвестный вариант: "+id);
                            if(!seen.add(String.valueOf(option)))errors.add("Повтор варианта условия: "+id);
                        }
                    }
                }
            }
            for(Iterator<String> it=node.keys();it.hasNext();){String key=it.next();if(!"conditions".equals(key))validateConditions(node.opt(key),groups,errors);}
        }
    }
    private static void checkQuantity(JSONObject item,JSONObject selected,List<String> errors){
        JSONArray variants=item.optJSONArray("quantityVariants");int count=0;
        for(int i=0;variants!=null&&i<variants.length();i++){JSONObject v=variants.optJSONObject(i);if(v!=null&&matches(v,selected)){count++;if(v.optJSONObject("quantity")==null)errors.add("Нет количества: "+item.optString("name"));}}
        if(count>1)errors.add("Конфликт количества: "+item.optString("name"));
    }
    static List<String> routeErrors(JSONObject recipe,JSONObject selected,List<JSONObject> logical){
        LinkedHashSet<String> unique=new LinkedHashSet<>();ArrayList<String> errors=new ArrayList<>();
        JSONArray groups=groups(recipe);Map<String,JSONObject> known=new HashMap<>();
        for(int i=0;i<groups.length();i++){
            JSONObject g=groups.optJSONObject(i);if(g==null||g.optString("id").isEmpty()||known.put(g.optString("id"),g)!=null){errors.add("Некорректная группа способов");continue;}
            JSONArray opts=g.optJSONArray("options");Set<String> ids=new HashSet<>();
            if(opts==null||opts.length()==0)errors.add("Нет вариантов группы: "+g.optString("title"));
            for(int j=0;opts!=null&&j<opts.length();j++){JSONObject o=opts.optJSONObject(j);if(o==null||o.optString("id").isEmpty()||!ids.add(o.optString("id")))errors.add("Повтор или пустой вариант");}
        }
        validateConditions(recipe,known,errors);
        if(!ready(recipe,selected))errors.add("Выбери совместимые способы");
        if(logical.isEmpty())errors.add("Пустой маршрут");
        Map<String,JSONObject> steps=new LinkedHashMap<>();Set<String> operations=new HashSet<>(),timers=new HashSet<>(),ingredients=new HashSet<>();
        JSONArray details=recipe.optJSONArray("ingredientDetails");
        for(int i=0;details!=null&&i<details.length();i++){
            JSONObject d=details.optJSONObject(i);if(d==null||!matches(d,selected))continue;
            ingredients.add(d.optString("id"));checkQuantity(d,selected,errors);
            JSONArray options=d.optJSONArray("alternatives32");if(options==null)options=d.optJSONArray("alternatives");
            int count=0;
            for(int j=0;options!=null&&j<options.length();j++){JSONObject o=options.optJSONObject(j);if(o!=null&&matches(o,selected)){count++;checkQuantity(o,selected,errors);}}
            if(options!=null&&options.length()>0&&count==0&&d.optBoolean("required",true))errors.add("Нет доступной альтернативы: "+d.optString("name"));
        }
        for(JSONObject s:logical){
            String id=s.optString("id"),op=s.optString("operationKey");
            if(id.isEmpty()||steps.put(id,s)!=null)errors.add("Повтор или пустой шаг: "+id);
            if(!op.isEmpty()&&!operations.add(op))errors.add("Повтор операции: "+op);
            JSONArray refs=s.optJSONArray("ingredientIds");
            for(int j=0;refs!=null&&j<refs.length();j++)if(!ingredients.contains(refs.optString(j)))errors.add("Шаг ссылается на скрытый ингредиент: "+s.optString("title"));
            JSONArray ts=s.optJSONArray("timers");
            for(int j=0;ts!=null&&j<ts.length();j++){JSONObject t=ts.optJSONObject(j);if(t==null||!matches(t,selected))continue;
                String tid=t.optString("id");if(tid.isEmpty()||!timers.add(tid))errors.add("Повтор или пустой ID таймера: "+tid);
                if(!actionable(s))errors.add("Включённая операция содержит отдельный таймер");
            }
        }
        for(JSONObject s:logical)if(!actionable(s)){
            JSONObject timing=s.optJSONObject("timing"),owner=steps.get(timing.optString("includedIn")),t=owner==null?null:owner.optJSONObject("timing");
            if(t==null||!"sequential".equals(t.optString("mode")))errors.add("Нет видимого основного шага включённой операции");
        }
        JSONArray required=recipe.optJSONArray("requiredOperations");
        for(int i=0;required!=null&&i<required.length();i++){JSONObject r=required.optJSONObject(i);if(r!=null&&matches(r,selected)&&!operations.contains(r.optString("key")))errors.add("Нет обязательной операции: "+r.optString("key"));}
        JSONArray overview=recipe.optJSONArray("overview");ArrayList<String> covered=new ArrayList<>();
        for(int i=0;overview!=null&&i<overview.length();i++){
            JSONObject o=overview.optJSONObject(i);if(o==null||!matches(o,selected)||!o.isNull("methodId")&&!o.optString("methodId").equals(selected.optString("legacy-method")))continue;
            JSONArray ids=o.optJSONArray("stepIds");for(int j=0;ids!=null&&j<ids.length();j++)if(steps.containsKey(ids.optString(j)))covered.add(ids.optString(j));
        }
        if(!covered.equals(new ArrayList<>(steps.keySet())))errors.add("Обзор не покрывает маршрут в правильном порядке");
        unique.addAll(errors);return new ArrayList<>(unique);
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
