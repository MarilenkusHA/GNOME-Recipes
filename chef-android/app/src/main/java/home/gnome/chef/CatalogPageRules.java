package home.gnome.chef;

import java.text.Collator;
import java.util.*;
import java.util.regex.*;

/** Catalog-only pure Java rules. No network, Android state, or recipe mutations. */
final class CatalogPageRules {
    private CatalogPageRules(){}
    static String key(String s){return s==null?"":s.toLowerCase(Locale.ROOT).replace('ё','е').trim().replaceAll("\\s+"," ");}
    static boolean known(String s){String k=key(s);return !k.isEmpty()&&!Arrays.asList("—","-","null","не указано","неизвестно","скоро").contains(k);}
    static int order(int value){return value>=0&&value<=2?value:0;}
    static int columns(int width,float scale){if(width<300||scale>1.45f)return 1;if(width>=760&&scale<=1.2f)return 4;if(width>=540&&scale<=1.3f)return 3;return 2;}
    static int initialLimit(int count,int columns,int previous){return Math.min(count,Math.max(columns*8,previous));}
    static int nextLimit(int count,int columns,int loaded){return Math.min(count,loaded+columns*8);}
    static int slots(int count,int columns){return count<=0?0:((count+columns-1)/columns)*columns;}
    static String countLabel(int n){int last=n%10,tail=n%100;return n+" "+(tail>=11&&tail<=14?"рецептов":last==1?"рецепт":last>=2&&last<=4?"рецепта":"рецептов");}
    static String empty(boolean favorites,boolean narrowed){return favorites&&!narrowed?"Здесь появятся любимые рецепты":"По вашему запросу ничего не найдено";}
    // Conservative upper endpoint; unknown text is never converted to an invented time.
    private static final String NUM="[0-9]+(?:[.,][0-9]+)?";
    private static final Pattern PART=Pattern.compile("("+NUM+")(?:\\s*[-–—]\\s*("+NUM+"))?\\s*(ч(?:ас(?:а|ов)?)?\\.?|мин(?:ут(?:а|ы)?)?\\.?|сек(?:унд(?:а|ы)?)?\\.?)");
    static Integer minutes(String raw){
        String s=key(raw).replaceFirst("^(?:≈|~|около|примерно|до)\\s*","").trim();
        if(!known(s)||s.isEmpty())return null;
        // Handle explicit endpoints (1 ч – 1 ч 30 мин), otherwise ranges of a single unit.
        String[] ends=s.split("\\s*[-–—]\\s*",-1);
        if(ends.length==2&&PART.matcher(ends[0]).find()&&PART.matcher(ends[1]).find()){
            Integer lo=minutes(ends[0]),hi=minutes(ends[1]);if(lo!=null&&hi!=null)return lo<=hi?hi:null;
        }
        Matcher m=PART.matcher(s);double total=0;int end=0;boolean seen=false;Set<Character> units=new HashSet<>();
        while(m.find()){
            if(!s.substring(end,m.start()).trim().isEmpty())return null;
            double lo=Double.parseDouble(m.group(1).replace(',','.')),hi=m.group(2)==null?lo:Double.parseDouble(m.group(2).replace(',','.'));
            char u=m.group(3).charAt(0);if(!units.add(u)||hi<lo)return null;
            total+=hi*(u=='ч'?60:u=='с'?1d/60:1);end=m.end();seen=true;
        }
        return seen&&s.substring(end).trim().isEmpty()&&total>0&&total<=10080?(int)Math.ceil(total):null;
    }
    static final class Filters {
        final int maxMinutes;final String difficulty,equipment;final boolean favorites,quick;
        Filters(int time,String difficulty,String equipment,boolean favorites,boolean quick){
            maxMinutes=Math.max(0,time);this.difficulty=difficulty==null?"":difficulty;this.equipment=equipment==null?"":equipment;this.favorites=favorites;this.quick=quick;
        }
        static Filters empty(){return new Filters(0,"","",false,false);}
        int active(){return (maxMinutes>0?1:0)+(difficulty.isEmpty()?0:1)+(equipment.isEmpty()?0:1)+(favorites?1:0)+(quick?1:0);}
        boolean narrowed(){return maxMinutes>0||!difficulty.isEmpty()||!equipment.isEmpty()||quick;}
        Filters time(int n){return new Filters(n,difficulty,equipment,favorites,quick);}
        Filters difficulty(String s){return new Filters(maxMinutes,s,equipment,favorites,quick);}
        Filters equipment(String s){return new Filters(maxMinutes,difficulty,s,favorites,quick);}
        Filters favorite(boolean b){return new Filters(maxMinutes,difficulty,equipment,b,quick);}
        Filters quick(boolean b){return new Filters(maxMinutes,difficulty,equipment,favorites,b);}
        String[] snapshot(){return new String[]{String.valueOf(maxMinutes),difficulty,equipment,String.valueOf(favorites),String.valueOf(quick)};}
        static Filters restore(String[] s){try{return s!=null&&s.length==5?new Filters(Integer.parseInt(s[0]),s[1],s[2],Boolean.parseBoolean(s[3]),Boolean.parseBoolean(s[4])):empty();}catch(RuntimeException e){return empty();}}
    }
    static final class ViewState {
        final String query,category;final Filters filters;final int order,scrollY,loaded,anchor,offset;final boolean fromCatalog;
        ViewState(String query,String category,Filters filters,int order,int scrollY,int loaded,int anchor,int offset,boolean fromCatalog){
            this.query=query==null?"":query;this.category=category==null?"":category;this.filters=filters;this.order=CatalogPageRules.order(order);
            this.scrollY=Math.max(0,scrollY);this.loaded=Math.max(0,loaded);this.anchor=anchor;this.offset=offset;this.fromCatalog=fromCatalog;
        }
        String[] snapshot(){
            String[] v=filters.snapshot();return new String[]{query,category,String.valueOf(order),String.valueOf(scrollY),String.valueOf(loaded),String.valueOf(anchor),String.valueOf(offset),String.valueOf(fromCatalog),v[0],v[1],v[2],v[3],v[4]};
        }
        static ViewState restore(String[] s){
            try{if(s!=null&&s.length==13)return new ViewState(s[0],s[1],Filters.restore(Arrays.copyOfRange(s,8,13)),Integer.parseInt(s[2]),Integer.parseInt(s[3]),Integer.parseInt(s[4]),Integer.parseInt(s[5]),Integer.parseInt(s[6]),Boolean.parseBoolean(s[7]));}catch(RuntimeException ignored){}
            return null;
        }
    }
    static <T> int anchorIndex(List<Entry<T>> entries,int id){for(int i=0;i<entries.size();i++)if(entries.get(i).id==id)return i;return -1;}
    static final class Entry<T>{
        final T value;final int id;final String title,search,difficulty,timeLabel;final Set<String> categories,equipment;final Integer minutes;final boolean favorite,quick;final long opens;
        Entry(T value,int id,String title,String searchable,Collection<String> categories,String difficulty,Collection<String> equipment,String timeLabel,boolean favorite,boolean quick,long opens){
            this.value=value;this.id=id;this.title=title;search=key(title+" "+searchable);this.categories=normalized(categories);this.difficulty=difficulty;this.equipment=normalized(equipment);this.timeLabel=timeLabel;minutes=minutes(timeLabel);this.favorite=favorite;this.quick=quick;this.opens=opens;
        }
    }
    static Set<String> normalized(Collection<String> a){Set<String> out=new LinkedHashSet<>();for(String v:a)if(known(v))out.add(key(v));return out;}
    static <T> List<Entry<T>> select(List<Entry<T>> entries,String query,String category,Filters filters,int sort){
        String q=key(query),cat=key(category),difficulty=key(filters.difficulty),equipment=key(filters.equipment);
        List<Entry<T>> out=new ArrayList<>();
        outer:for(Entry<T> e:entries){
            for(String token:q.split(" "))if(!e.search.contains(token))continue outer;
            if(!cat.isEmpty()&&!e.categories.contains(cat))continue;
            if(filters.maxMinutes>0&&(e.minutes==null||e.minutes>filters.maxMinutes))continue;
            if(!difficulty.isEmpty()&&!difficulty.equals(key(e.difficulty)))continue;
            if(!equipment.isEmpty()&&!e.equipment.contains(equipment))continue;
            if(filters.favorites&&!e.favorite||filters.quick&&!e.quick)continue;
            out.add(e);
        }
        if(order(sort)==0)out.sort(Comparator.comparingLong((Entry<T> e)->e.opens).reversed());
        else if(order(sort)==1){Collator c=Collator.getInstance(new Locale("ru"));out.sort((a,b)->c.compare(a.title,b.title));}
        return out;
    }
}
