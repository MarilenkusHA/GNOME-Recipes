package home.gnome.chef;
import java.util.*;
public final class CatalogPageRulesTest {
    static int checks=0;
    static void check(boolean ok,String label){checks++;if(!ok)throw new AssertionError(label);}
    static CatalogPageRules.Entry<String> item(int id,String name,String search,String category,String difficulty,String equipment,String time,boolean favorite,boolean quick,long opens){
        return new CatalogPageRules.Entry<>(name,id,name,search,List.of(category),difficulty,List.of(equipment),time,favorite,quick,opens);
    }
    static List<Integer> ids(List<CatalogPageRules.Entry<String>> e){List<Integer> out=new ArrayList<>();for(var v:e)out.add(v.id);return out;}
    public static void main(String[] args){
        var a=item(1,"Рёбрышки","мёд горчица","Мясные блюда","Средне","Духовка","≈ 1–1,5 ч",true,false,4);
        var b=item(2,"Хачапури","сыр мука","Выпечка","Легко","Сковорода","25 мин",false,true,9);
        var c=item(3,"Белый хлеб","мука молоко","Выпечка","Легко","Хлебопечка","—",true,false,0);
        var d=item(4,"Паста","креветки сыр","Паста","Легко","Плита","30 мин",true,true,9);
        var all=List.of(a,b,c,d);var f=CatalogPageRules.Filters.empty();
        var charlotte=item(13,"Шарлотка с карамелизированными яблоками","яблоки корица","Домашняя выпечка","Средне","Духовка","45 мин",false,false,0);
        var found=CatalogPageRules.select(List.of(a,b,c,d,charlotte),"шарлотка","",f,2);
        check(ids(found).equals(List.of(13)),"published recipe 013 remains searchable");
        for(int cols=1;cols<=4;cols++)check(CatalogPageRules.initialLimit(found.size(),cols,0)==1&&CatalogPageRules.slots(found.size(),cols)==cols,"single result and placeholder widths");
        check(ids(CatalogPageRules.select(all,"РЕБР","",f,2)).equals(List.of(1)),"case, ё/е, part title");
        check(ids(CatalogPageRules.select(all,"МЕД ГОРЧ","",f,2)).equals(List.of(1)),"ingredient tokens");
        check(ids(CatalogPageRules.select(all,"сыр","Выпечка",f,2)).equals(List.of(2)),"category plus query");
        check(ids(CatalogPageRules.select(all,"мука","Выпечка",f,2)).equals(List.of(2,3)),"unknown time visible");
        check(ids(CatalogPageRules.select(all,"","",f.time(30),2)).equals(List.of(2,4)),"active time restriction");
        check(ids(CatalogPageRules.select(all,"","",f.time(89),2)).equals(List.of(2,4)),"range upper bound");
        check(ids(CatalogPageRules.select(all,"","",f.time(90),2)).equals(List.of(1,2,4)),"range endpoint");
        check(ids(CatalogPageRules.select(all,"сыр","",f.time(30).difficulty("Легко").equipment("Плита").favorite(true),2)).equals(List.of(4)),"combined restrictions");
        check(ids(CatalogPageRules.select(all,"","",f.favorite(true),2)).equals(List.of(1,3,4)),"favorites");
        check(ids(CatalogPageRules.select(all,"","",f.quick(true),2)).equals(List.of(2,4)),"existing quick collection");
        check(ids(CatalogPageRules.select(all,"","",f,0)).equals(List.of(2,4,1,3)),"popularity stable ties");
        check(ids(CatalogPageRules.select(all,"","",f,1)).equals(List.of(3,4,1,2)),"Russian alphabet");
        check(ids(CatalogPageRules.select(all,"","",f,2)).equals(List.of(1,2,3,4)),"book order");
        check(CatalogPageRules.select(all,"нет такого","",f,2).isEmpty(),"empty");
        check(CatalogPageRules.empty(true,false).equals("Здесь появятся любимые рецепты"),"empty favorites");
        check(CatalogPageRules.empty(true,true).equals("По вашему запросу ничего не найдено"),"empty combination");
        check(CatalogPageRules.minutes("≈ 3 ч 20 мин")==200,"mixed units");
        check(CatalogPageRules.minutes("40–45 мин")==45,"minutes interval");
        check(CatalogPageRules.minutes("1 ч – 1 ч 30 мин")==90,"explicit endpoints");
        check(CatalogPageRules.minutes("1–1,5 ч")==90,"decimal interval");
        check(CatalogPageRules.minutes("1 ч 30–40 мин")==100,"mixed units with minute interval");
        check(CatalogPageRules.minutes("45–20 мин")==null,"inverted range");
        check(CatalogPageRules.minutes("по готовности")==null,"no invented value");
        check(CatalogPageRules.minutes("20 мин + охлаждение")==null,"incomplete total");
        var saved=f.time(60).difficulty("Легко").equipment("Плита").favorite(true).quick(true);
        var restored=CatalogPageRules.Filters.restore(saved.snapshot());
        check(Arrays.equals(saved.snapshot(),restored.snapshot())&&restored.active()==5,"saved state");
        check(f.active()==0&&saved.time(0).active()==4,"draft does not mutate applied filters");
        check(CatalogPageRules.Filters.restore(new String[]{"bad"}).active()==0,"invalid state");
        check(CatalogPageRules.order(99)==0,"invalid sort");
        check(CatalogPageRules.columns(282,1)==1&&CatalogPageRules.columns(342,1)==2&&CatalogPageRules.columns(582,1)==3&&CatalogPageRules.columns(822,1)==4,"adaptive columns");
        check(CatalogPageRules.columns(342,1.6f)==1,"accessibility");
        for(int cols=1;cols<=4;cols++)for(int n=0;n<40;n++){int slots=CatalogPageRules.slots(n,cols);check(slots%cols==0&&slots>=n&&slots-n<cols,"odd rows");}
        check(CatalogPageRules.initialLimit(500,2,0)==16&&CatalogPageRules.nextLimit(500,2,16)==32,"bounded incremental loading");
        check(CatalogPageRules.initialLimit(500,2,80)==80&&CatalogPageRules.initialLimit(3,2,80)==3,"restore loaded rows");
        var view=new CatalogPageRules.ViewState("МУКА","Выпечка",saved,2,450,24,3,28,true);
        var viewRestored=CatalogPageRules.ViewState.restore(view.snapshot());
        check(viewRestored!=null&&Arrays.equals(view.snapshot(),viewRestored.snapshot()),"entire catalog view state roundtrip");
        check(viewRestored.scrollY==450&&viewRestored.loaded==24&&viewRestored.anchor==3&&viewRestored.offset==28&&viewRestored.fromCatalog,"scroll anchor and recipe return");
        check(CatalogPageRules.ViewState.restore(new String[]{"broken"})==null,"invalid full state");
        check(CatalogPageRules.anchorIndex(CatalogPageRules.select(all,"","",f,0),3)==3,"anchor after popularity sort");
        check(CatalogPageRules.anchorIndex(CatalogPageRules.select(all,"","",f,1),3)==0,"anchor after alphabet sort");
        check(CatalogPageRules.anchorIndex(CatalogPageRules.select(all,"","",f.time(30),2),3)==-1,"removed anchor falls back");
        System.out.println("CATALOG PAGE RULES PASS: "+checks+" checks");
    }
}
