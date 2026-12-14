package home.gnome.chef;

public final class NavigationSectionTest {
    private static int assertions;
    private static void equal(Object expected,Object actual,String message){
        assertions++;
        if(!expected.equals(actual))throw new AssertionError(message+": expected "+expected+", got "+actual);
    }
    private static void section(int expected,String... screens){
        for(String screen:screens){
            equal(expected,NavigationSection.activeIndex(screen,null),screen);
            equal(expected,NavigationSection.activeIndex(screen,"plan"),screen+" independent of stale shopping origin");
        }
    }
    public static void main(String[] args){
        section(0,"home","pantry");
        section(1,"catalog","categories","recipe","recipeSteps","calculator","unknown");
        section(2,"cook","cookTimer","cookComplete","timers");
        section(3,"plan");
        section(4,"profile","memberCatalog");
        equal(1,NavigationSection.activeIndex(null,null),"default render");
        String[] origins={"home","catalog","categories","recipe","recipeSteps","calculator","plan","profile","pantry","timers","cook","cookComplete"};
        for(String origin:origins){
            equal(origin,NavigationSection.shoppingReturn(origin),"shopping Back to "+origin);
            equal(NavigationSection.activeIndex(origin,null),NavigationSection.activeIndex("shopping",origin),"shopping section "+origin);
        }
        equal("profile",NavigationSection.shoppingReturn("memberCatalog"),"family catalog safe parent");
        equal(4,NavigationSection.activeIndex("shopping","memberCatalog"),"family shopping");
        equal("cook",NavigationSection.shoppingReturn("cookTimer"),"transient timer safe parent");
        equal(2,NavigationSection.activeIndex("shopping","cookTimer"),"timer shopping");
        for(String invalid:new String[]{null,"","shopping","missing"}){
            equal("home",NavigationSection.shoppingReturn(invalid),"invalid shopping origin");
            equal(0,NavigationSection.activeIndex("shopping",invalid),"shopping fallback");
        }
        System.out.println("PASS NavigationSectionTest: "+assertions+" assertions");
    }
}
