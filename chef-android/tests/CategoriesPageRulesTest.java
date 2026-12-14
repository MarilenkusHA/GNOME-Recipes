package home.gnome.chef;

import java.util.*;

public final class CategoriesPageRulesTest {
    private static int checks=0;
    private static void check(boolean value,String name){checks++;if(!value)throw new AssertionError(name);}
    private static List<String> keys(List<CategoriesPageRules.Match> matches){
        List<String> result=new ArrayList<>();for(CategoriesPageRules.Match m:matches)result.add(m.tile.key);return result;
    }
    private static CatalogPageRules.Entry<Integer> entry(int id,String title,String... categories){
        return new CatalogPageRules.Entry<>(id,id,title,"",Arrays.asList(categories),"",Collections.emptyList(),"",false,false,0);
    }
    public static void main(String[] args){
        List<CatalogPageRules.Entry<Integer>> book=Arrays.asList(
            entry(1,"Пирог с мёдом","Выпечка","Десерты","Духовка"),
            entry(2,"Курица на сковороде","Мясные блюда","Основные блюда","Сковорода"),
            entry(3,"Суп овощной","Супы"));
        List<CategoriesPageRules.Match> all=CategoriesPageRules.search("",book);
        check(all.size()==16,"all including empty");
        check(new HashSet<>(keys(all)).size()==16,"unique keys");
        check(keys(all).equals(Arrays.asList("soups","main_dishes","salads","meat","seafood","pasta","breakfast","baking","desserts","drinks","air_fryer","oven","frying_pan","bread_maker","steamer","mixer")),"approved order");
        check(all.stream().filter(m->!m.tile.equipment).count()==10,"10 dishes");
        check(all.stream().filter(m->m.tile.equipment).count()==6,"6 tools");
        List<CategoriesPageRules.Match> baking=CategoriesPageRules.search("  ВЫПЕЧКА  ",book);
        check(baking.size()==1&&baking.get(0).tile.category.equals("Выпечка"),"baking alias");
        check(baking.get(0).catalogQuery.isEmpty(),"category opens whole");
        check(keys(CategoriesPageRules.search("  МЁДОМ  ",book)).equals(Arrays.asList("baking","desserts","oven")),"recipe multi-membership and normalization");
        for(CategoriesPageRules.Match m:CategoriesPageRules.search("пирог",book)){
            check(m.catalogQuery.equals("пирог"),"recipe query passed");
            check(CatalogPageRules.select(book,m.catalogQuery,m.tile.category,CatalogPageRules.Filters.empty(),0).size()==1,"catalog compatibility");
        }
        check(CategoriesPageRules.search("    ",book).size()==16,"clear");
        check(CategoriesPageRules.search("несуществующий",book).isEmpty(),"empty");
        check(CategoriesPageRules.slots(3,2)==4&&CategoriesPageRules.slots(1,3)==3,"odd/incomplete row");
        check(CategoriesPageRules.columns(false,300,1f)==1&&CategoriesPageRules.columns(false,340,1f)==2&&CategoriesPageRules.columns(false,391,1f)==2,"phone fallback after 20dp content padding");
        check(CategoriesPageRules.columns(true,300,1f)==2&&CategoriesPageRules.columns(true,340,1f)==3&&CategoriesPageRules.columns(true,391,1f)==3&&CategoriesPageRules.columns(true,391,1.3f)==2,"equipment font fallback");
        List<CatalogPageRules.Entry<Integer>> ingredientOnly=Collections.singletonList(new CatalogPageRules.Entry<>(4,4,"Торт","корица",Collections.singletonList("Десерты"),"",Collections.emptyList(),"",false,false,0));
        check(CategoriesPageRules.search("корица",ingredientOnly).isEmpty(),"preserve title-only category search");
        CategoriesPageRules.State state=new CategoriesPageRules.State();state.open("  пирог",183);
        CategoriesPageRules.State restored=new CategoriesPageRules.State();restored.restore(state.snapshot());
        check(restored.query.equals("  пирог")&&restored.scrollY==183,"return query and scroll");
        check(restored.consumeReturn()&&!restored.consumeReturn(),"return once");
        restored.reset();check(restored.query.isEmpty()&&restored.scrollY==0&&!restored.consumeReturn(),"fresh entry");
        check(NavigationSection.activeIndex("categories","home")==NavigationSection.RECIPES,"active recipes");
        System.out.println("CategoriesPageRules: "+checks+" checks PASS");
    }
}
