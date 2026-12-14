package home.gnome.chef;

import java.util.*;
import java.util.function.Function;

/** Persistence-independent rules. The Activity is responsible only for JSON and UI adapters. */
final class MealPlanData {
    private MealPlanData(){}
    static final class Entry {
        final String uid,source,date;
        final int recipe,prepared,consumed,ready;
        Entry(String uid,String source,String date,int recipe,int prepared,int consumed){this(uid,source,date,recipe,prepared,consumed,-1);}
        Entry(String uid,String source,String date,int recipe,int prepared,int consumed,int ready){
            this.uid=uid;this.source=source;this.date=date;this.recipe=recipe;this.prepared=prepared;this.consumed=consumed;this.ready=ready;
        }
    }
    static Entry find(List<Entry> all,String uid){
        if(uid.isEmpty())return null;
        for(Entry e:all)if(uid.equals(e.uid))return e;return null;
    }
    static long allocated(List<Entry> all,String source,String excluding){
        if(source.isEmpty())return 0;
        long total=0;for(Entry e:all)if(source.equals(e.source)&&!excluding.equals(e.uid))total+=Math.max(0,e.prepared);return total;
    }
    static boolean canResume(String requested,String active){return !requested.isEmpty()&&requested.equals(active);}
    private static boolean chronological(Entry root,Entry serving){return MealPlanRules.chronological(root.date,serving.date)&&(!root.date.equals(serving.date)||root.ready<0||serving.ready<0||root.ready<=serving.ready);}
    static String validate(List<Entry> all,Entry candidate){
        if(candidate.uid.isEmpty()||candidate.prepared<1||candidate.prepared>60)return "Количество порций должно быть от 1 до 60.";
        if(!candidate.source.isEmpty()){
            Entry root=find(all,candidate.source);
            if(root==null||!root.source.isEmpty()||root.recipe!=candidate.recipe||root.uid.equals(candidate.uid))return "Исходное приготовление не найдено.";
            if(!chronological(root,candidate))return "Употребление должно быть не раньше приготовления.";
            if(!MealPlanRules.portionsValid(root.prepared,root.consumed,allocated(all,root.uid,candidate.uid)+candidate.prepared))return "Недостаточно свободных приготовленных порций.";
        }else{
            if(!MealPlanRules.portionsValid(candidate.prepared,candidate.consumed,allocated(all,candidate.uid,"")))return "Уменьшите распределённые порции или увеличьте объём приготовления.";
            for(Entry e:all)if(candidate.uid.equals(e.source)&&!chronological(candidate,e))return "Нельзя перенести приготовление позже связанных приёмов пищи.";
        }return "";
    }
    static <T> List<T> replace(List<T> old,String uid,T replacement,Function<T,String> identity){
        ArrayList<T> result=new ArrayList<>();
        for(T e:old)if(uid.isEmpty()||!uid.equals(identity.apply(e)))result.add(e);
        if(replacement!=null)result.add(replacement);return result;
    }
    static final class ShoppingKey {
        final String source,week,date;
        ShoppingKey(String source,String week,String date){this.source=source;this.week=week;this.date=date;}
    }
    static String uid(String source){
        String[] parts=source.split(":",-1);return parts.length==4&&"plan".equals(parts[1])?parts[2]:"";
    }
    static <T> List<T> reconcile(List<T> old,List<T> generated,Set<String> scopedUids,String week,String date,Function<T,ShoppingKey> key){
        HashSet<String> sources=new HashSet<>();
        ArrayList<T> result=new ArrayList<>();
        for(T row:generated)sources.add(key.apply(row).source);
        for(T row:old){
            ShoppingKey k=key.apply(row);
            if(k.week.isEmpty()){result.add(row);continue;} // manual and independently selected recipes
            boolean inScope=date.isEmpty()?week.equals(k.week):date.equals(k.date);
            // A moved preparation owns the same UID even if its week and ingredient set changed.
            if(!inScope)inScope=scopedUids.contains(uid(k.source));
            if(!inScope&&!sources.contains(k.source))result.add(row);
        }
        HashSet<String> seen=new HashSet<>();
        for(T row:generated)if(seen.add(key.apply(row).source))result.add(row);
        return result;
    }
    static boolean keepChecked(boolean checked,String oldName,String oldAmount,String name,String amount){
        return checked&&Objects.equals(oldName,name)&&Objects.equals(oldAmount,amount);
    }
    static String amount(String raw,double factor,boolean scalable){
        if(!scalable||factor==1||!Double.isFinite(factor)||factor<=0)return raw;
        boolean approximate=raw.startsWith("≈");
        Quantity.Value v=Quantity.value(approximate?raw.substring(1).trim():raw);
        if(v==null)return raw; // unquantified, "to taste" or ambiguous: preserve source
        double low=v.low*factor,high=v.high*factor;
        if(!Double.isFinite(low)||!Double.isFinite(high))return raw;
        return (approximate?"≈ ":"")+Quantity.format(low)+(v.low==v.high?"":"–"+Quantity.format(high))+" "+v.unit+v.suffix;
    }
    static final class Need {
        final String product,name,amount;
        Need(String product,String name,String amount){this.product=product;this.name=name;this.amount=amount;}
    }
    private static final class Total {
        final String product,name,unit,suffix;
        double low,high;
        Total(Need n,String unit,String suffix){product=n.product;name=n.name;this.unit=unit;this.suffix=suffix;}
        Need value(){return new Need(product,name,Quantity.format(low)+(low==high?"":"–"+Quantity.format(high))+" "+unit+suffix);}
    }
    /** Aggregate only explicit product identities and compatible numeric units.
        Preserve the per-recipe rows in storage so existing shopping removal/check logic remains valid. */
    static List<Need> totals(List<Need> input){
        ArrayList<Need> result=new ArrayList<>();
        LinkedHashMap<String,Total> totals=new LinkedHashMap<>();
        for(Need n:input){
            Quantity.Value v=Quantity.value(n.amount);
            if(n.product.isEmpty()||v==null){result.add(n);continue;}
            String unit=v.unit.toLowerCase(Locale.ROOT).replaceAll("\\s+","");double scale=1;
            if(unit.equals("кг")){unit="г";scale=1000;}
            else if(unit.equals("л")){unit="мл";scale=1000;}
            else if(unit.startsWith("зубчик"))unit="зубчик";
            if(unit.equals("ч.л."))unit="ч. л.";if(unit.equals("ст.л."))unit="ст. л.";
            String key=n.product+"\u001f"+unit+"\u001f"+v.suffix;
            Total t=totals.get(key);if(t==null){t=new Total(n,unit,v.suffix);totals.put(key,t);}
            t.low+=v.low*scale;t.high+=v.high*scale;
        }
        for(Total total:totals.values())result.add(total.value());return result;
    }
}
