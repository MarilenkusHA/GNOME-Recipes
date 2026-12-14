package home.gnome.chef;

import org.json.*;
import java.util.*;

/** Durable, account-scoped client protocol for personal workshop requests.
 * Store writes must be synchronous and durable before any transport call. */
final class PersonalWorkshop {
    static final String PREFIX="personalWorkshop:v1:";
    interface Store { String read(String source); void write(String source,String value)throws Exception; }
    interface Transport { String call(String owner,String name,Object... args)throws Exception; }
    final Store store;
    final Transport transport;
    PersonalWorkshop(Store store,Transport transport){this.store=store;this.transport=transport;}

    static void uuid(String value){if(!PersonalRecipeDelete.validUuid(value))throw new IllegalArgumentException("Invalid UUID");}
    static boolean same(Object a,Object b){
        if(a==b)return true;
        if(a instanceof JSONObject&&b instanceof JSONObject){
            JSONObject x=(JSONObject)a,y=(JSONObject)b;
            if(x.length()!=y.length())return false;
            Iterator<String> keys=x.keys();
            while(keys.hasNext()){String k=keys.next();if(!y.has(k)||!same(x.opt(k),y.opt(k)))return false;}
            return true;
        }
        if(a instanceof JSONArray&&b instanceof JSONArray){
            JSONArray x=(JSONArray)a,y=(JSONArray)b;
            if(x.length()!=y.length())return false;
            for(int i=0;i<x.length();i++)if(!same(x.opt(i),y.opt(i)))return false;
            return true;
        }
        return a!=null&&a.equals(b);
    }
    JSONObject read(String source)throws JSONException{
        uuid(source);
        String raw=store.read(source);
        if(raw==null||raw.isEmpty())return null;
        JSONObject j=new JSONObject(raw);
        if(!source.equals(j.getString("source"))||!PersonalRecipeDelete.validUuid(j.getString("owner")))
            throw new IllegalStateException("Повреждён журнал личного рецепта.");
        j.getJSONArray("submissions");j.getJSONArray("links");
        return j;
    }
    JSONObject journal(String owner,String source)throws JSONException{
        uuid(owner);uuid(source);
        JSONObject j=read(source);
        if(j==null)return new JSONObject().put("owner",owner).put("source",source).put("submissions",new JSONArray()).put("links",new JSONArray());
        if(!owner.equals(j.getString("owner")))throw new IllegalStateException("Войдите в аккаунт, которому принадлежат заявки этого рецепта.");
        return j;
    }
    void save(JSONObject j)throws Exception{store.write(j.getString("source"),j.toString());}
    static JSONObject pending(JSONObject j)throws JSONException{
        if(j==null)return null;
        JSONArray list=j.getJSONArray("submissions");
        JSONObject pending=null;
        for(int i=0;i<list.length();i++){
            JSONObject row=list.getJSONObject(i);
            if(!row.has("id")){if(pending!=null)throw new IllegalStateException("Conflicting requests");pending=row;}
        }
        return pending;
    }
    static boolean locked(JSONObject j){return j!=null&&(j.has("deleteVersion")||j.has("receipt")||j.has("pendingLink"));}
    JSONObject stage(String owner,String source,String request,JSONObject data)throws Exception{return stage(owner,source,request,data,null);}
    JSONObject stage(String owner,String source,String request,JSONObject data,String family)throws Exception{
        uuid(request);if(family!=null&&"family".equals(data.optString("visibility")))uuid(family);
        JSONObject j=journal(owner,source);
        if(locked(j))throw new IllegalStateException("Сначала завершите предыдущую операцию с рецептом.");
        JSONObject pending=pending(j);
        if(pending!=null){
            if(!request.equals(pending.getString("request"))||!same(data,pending.getJSONObject("payload"))||(family!=null&&!family.equals(pending.optString("family",null))))
                throw new IllegalStateException("Сначала повторите незавершённую отправку.");
        }else{
            JSONObject row=new JSONObject().put("request",request).put("payload",new JSONObject(data.toString()));if(family!=null)row.put("family",family);j.getJSONArray("submissions").put(row);
            save(j);
        }
        return j;
    }
    JSONObject submit(String owner,String source)throws Exception{
        JSONObject j=journal(owner,source),row=pending(j);
        if(locked(j)||row==null)throw new IllegalStateException("Нет незавершённой отправки.");
        JSONObject result=new JSONObject(row.has("family")?transport.call(owner,"chef_workshop_personal_submit_v2","p_family",row.getString("family"),"p_source",source,"p_request",row.getString("request"),"p_data",row.getJSONObject("payload")):transport.call(owner,"chef_workshop_personal_submit","p_source",source,"p_request",row.getString("request"),"p_data",row.getJSONObject("payload")));
        uuid(result.getString("id"));
        row.put("id",result.getString("id"));row.remove("payload");save(j);
        return result;
    }
    void stageLink(String owner,String source,String id)throws Exception{
        uuid(id);JSONObject j=journal(owner,source);
        if(j.has("deleteVersion")||j.has("receipt")||pending(j)!=null)throw new IllegalStateException("Сначала завершите предыдущую операцию.");
        if(j.has("pendingLink")&&!id.equals(j.getString("pendingLink")))throw new IllegalStateException("Сначала повторите предыдущую привязку.");
        j.put("pendingLink",id);save(j);
    }
    boolean link(String owner,String source)throws Exception{
        JSONObject j=journal(owner,source);String id=j.getString("pendingLink");
        String raw=transport.call(owner,"chef_workshop_personal_link","p_source",source,"p_id",id).trim();
        if(!"true".equals(raw)&&!"false".equals(raw))throw new IllegalStateException("Не подтверждена привязка.");
        j.remove("pendingLink");
        if("true".equals(raw)){
            JSONArray links=j.getJSONArray("links");boolean seen=false;
            for(int i=0;i<links.length();i++)if(id.equals(links.getString(i)))seen=true;
            if(!seen)links.put(id);
        }
        save(j);return "true".equals(raw);
    }
    static void validateVersion(JSONArray version)throws JSONException{
        Set<String> ids=new HashSet<>(),requests=new HashSet<>();
        for(int i=0;i<version.length();i++){
            JSONObject row=version.getJSONObject(i);
            String id=row.getString("id"),request=row.getString("request_id"),status=row.getString("status"),visibility=row.getString("visibility");
            uuid(id);uuid(request);
            if(!ids.add(id)||!requests.add(request)||row.getString("updated_at").isEmpty()||
                !Arrays.asList("received","review","needs_info","rejected","withdrawn","published").contains(status)||
                !Arrays.asList("family","public").contains(visibility)||
                !(row.get("ready") instanceof Boolean)||!(row.get("withdraw") instanceof Boolean))
                throw new IllegalStateException("Неизвестное состояние заявки.");
            boolean active=Arrays.asList("received","review","needs_info").contains(status);
            if(row.getBoolean("withdraw")!=(active&&!row.getBoolean("ready")))
                throw new IllegalStateException("Противоречивое состояние заявки.");
        }
    }
    JSONObject preview(String owner,String source)throws Exception{
        journal(owner,source);
        JSONObject r=new JSONObject(transport.call(owner,"chef_workshop_personal_preview","p_source",source));
        if(!source.equals(r.getString("source_uuid")))throw new IllegalStateException("Не подтверждён источник.");
        if("preview".equals(r.getString("result"))){
            if(!same(r.getJSONArray("version"),r.getJSONArray("items")))throw new IllegalStateException("Не подтверждена версия.");
            validateVersion(r.getJSONArray("version"));
        }else if(!"confirmed".equals(r.getString("result")))throw new IllegalStateException("Неизвестный ответ.");
        return r;
    }
    void intent(String owner,String source,JSONArray version)throws Exception{
        JSONObject j=journal(owner,source);
        if(j.has("pendingLink")||j.has("receipt"))throw new IllegalStateException("Сначала завершите предыдущую операцию.");
        validateVersion(version);
        if(j.has("deleteVersion")&&!same(j.getJSONArray("deleteVersion"),version))
            throw new IllegalStateException("Сначала проверьте предыдущее намерение.");
        j.put("deleteVersion",new JSONArray(version.toString()));save(j);
    }
    static void verifyReceipt(JSONObject receipt,String source,JSONArray version)throws JSONException{
        if(!"confirmed".equals(receipt.getString("result"))||!source.equals(receipt.getString("source_uuid"))||
            !same(version,receipt.getJSONArray("version")))throw new IllegalStateException("Отзыв не подтверждён для этой версии.");
        validateVersion(version);
        Set<String> expected=new HashSet<>(),actual=new HashSet<>();
        JSONArray preserved=new JSONArray();
        for(int i=0;i<version.length();i++){
            JSONObject item=version.getJSONObject(i);
            if(item.getBoolean("withdraw"))expected.add(item.getString("id"));else preserved.put(item);
        }
        if(!same(preserved,receipt.getJSONArray("preserved")))throw new IllegalStateException("Не подтверждено сохранение решений.");
        JSONArray ids=receipt.getJSONArray("withdrawn_ids");
        for(int i=0;i<ids.length();i++)if(!actual.add(ids.getString(i)))throw new IllegalStateException("Повтор ID в подтверждении.");
        if(!expected.equals(actual))throw new IllegalStateException("Отзыв подтверждён не полностью.");
    }
    /** Always read server state first, including on retry after process death. */
    JSONObject finish(String owner,String source)throws Exception{
        JSONObject j=journal(owner,source);JSONArray version=j.getJSONArray("deleteVersion");
        if(j.has("receipt")){
            JSONObject r=j.getJSONObject("receipt");verifyReceipt(r,source,version);return r;
        }
        JSONObject r=preview(owner,source);
        if("preview".equals(r.getString("result"))){
            JSONArray latest=r.getJSONArray("version");
            if(!same(version,latest)){
                j.remove("deleteVersion");save(j);
                return r.put("result","conflict");
            }
            r=new JSONObject(transport.call(owner,"chef_workshop_personal_confirm","p_source",source,"p_version",version));
            if(!source.equals(r.getString("source_uuid")))throw new IllegalStateException("Не подтверждён источник.");
            if("conflict".equals(r.getString("result"))){
                if(!same(r.getJSONArray("version"),r.getJSONArray("items")))throw new IllegalStateException("Не подтверждена версия.");
                validateVersion(r.getJSONArray("version"));
                j.remove("deleteVersion");save(j);return r;
            }
        }
        verifyReceipt(r,source,version);
        j.put("receipt",r);save(j);return r;
    }
    static boolean hasWork(JSONObject j)throws JSONException{
        return j!=null&&(j.getJSONArray("submissions").length()>0||j.getJSONArray("links").length()>0||locked(j));
    }
}
