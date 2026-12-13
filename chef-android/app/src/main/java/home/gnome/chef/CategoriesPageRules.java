package home.gnome.chef;

import java.util.*;

/** TZ12: presentation order and search only; catalog membership remains authoritative. */
final class CategoriesPageRules {
    private CategoriesPageRules(){}
    static final class Tile {
        final String key,label,category;
        final boolean equipment;
        Tile(String key,String label,String category,boolean equipment){
            this.key=key;this.label=label;this.category=category;this.equipment=equipment;
        }
    }
    private static Tile dish(String key,String label){return new Tile(key,label,label,false);}
    private static Tile tool(String key,String label){return new Tile(key,label,label,true);}
    static final List<Tile> TILES=Collections.unmodifiableList(Arrays.asList(
        dish("soups","Супы"),dish("main_dishes","Основные блюда"),
        dish("salads","Салаты"),dish("meat","Мясные блюда"),
        dish("seafood","Рыба и морепродукты"),dish("pasta","Паста и лапша"),
        dish("breakfast","Блины и оладьи"),new Tile("baking","Домашняя выпечка","Выпечка",false),
        dish("desserts","Десерты"),dish("drinks","Чай и напитки"),
        tool("air_fryer","Аэрогриль"),tool("oven","Духовка"),tool("frying_pan","Сковорода"),
        tool("bread_maker","Хлебопечка"),tool("steamer","Пароварка"),tool("mixer","Тестомес")
    ));
    static final class Match {
        final Tile tile;
        final String catalogQuery;
        Match(Tile tile,String catalogQuery){this.tile=tile;this.catalogQuery=catalogQuery;}
    }
    private static boolean containsTokens(String text,String q){
        for(String token:q.split(" "))if(!text.contains(token))return false;
        return true;
    }
    static List<Match> search(String raw,List<? extends CatalogPageRules.Entry<?>> entries){
        String q=CatalogPageRules.key(raw);
        List<Match> result=new ArrayList<>();
        for(Tile tile:TILES){
            if(q.isEmpty()||containsTokens(CatalogPageRules.key(tile.label+" "+tile.category),q)){
                result.add(new Match(tile,""));continue;
            }
            String category=CatalogPageRules.key(tile.category);
            for(CatalogPageRules.Entry<?> entry:entries){
                // Preserve title-only category search with catalog normalization and membership.
                if(entry.categories.contains(category)&&containsTokens(CatalogPageRules.key(entry.title),q)){
                    result.add(new Match(tile,q));break;
                }
            }
        }
        return result;
    }
    static int columns(boolean equipment,int width,float scale){
        // width is the inner content width, after 10 dp padding on each side.
        if(equipment)return width<330||scale>1.15f?2:3;
        return width<330||scale>1.15f?1:2;
    }
    static int slots(int count,int columns){return count<=0?0:((count+columns-1)/columns)*columns;}
    static final class State {
        String query="";
        int scrollY=0;
        private boolean fromCategories;
        void reset(){query="";scrollY=0;fromCategories=false;}
        void open(String raw,int y){query=raw==null?"":raw;scrollY=Math.max(0,y);fromCategories=true;}
        boolean consumeReturn(){boolean value=fromCategories;fromCategories=false;return value;}
        String[] snapshot(){return new String[]{query,String.valueOf(scrollY),String.valueOf(fromCategories)};}
        void restore(String[] saved){
            reset();
            if(saved==null||saved.length!=3)return;
            try{query=saved[0]==null?"":saved[0];scrollY=Math.max(0,Integer.parseInt(saved[1]));fromCategories=Boolean.parseBoolean(saved[2]);}
            catch(RuntimeException ignored){reset();}
        }
    }
}
