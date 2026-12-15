package home.gnome.chef;

/** Section identity only. No UI, preferences or cooking/session mutations. */
final class NavigationSection {
    static final int HOME=0, RECIPES=1, COOK=2, PLAN=3, PROFILE=4;
    private NavigationSection(){}

    static int activeIndex(String screen,String shoppingOrigin){
        if("shopping".equals(screen))return activeIndex(shoppingReturn(shoppingOrigin),null);
        if(screen==null)return RECIPES; // render() defaults to the catalog.
        switch(screen){
            case "home":
            case "pantry":
                return HOME;
            case "catalog":
            case "categories":
            case "recipe":
            case "recipeSteps":
            case "calculator":
                return RECIPES;
            case "cook":
            case "cookTimer":
            case "cookComplete":
            case "timers":
                return COOK;
            case "plan":
                return PLAN;
            case "profile":
            case "memberCatalog":
                return PROFILE;
            default:
                return RECIPES;
        }
    }

    /** Preserve a valid parent, including recipe/plan context; never recurse to shopping. */
    static String shoppingReturn(String origin){
        if(origin==null)return "home";
        switch(origin){
            case "recipeSteps":
                return "recipe";
            case "home":
            case "catalog":
            case "categories":
            case "recipe":
            case "calculator":
            case "plan":
            case "profile":
            case "pantry":
            case "timers":
            case "cook":
            case "cookComplete":
                return origin;
            // memberCatalog is intentionally restored as profile after process recreation.
            case "memberCatalog":
                return "profile";
            // A timer notification screen is transient; return to the cooking session.
            case "cookTimer":
                return "cook";
            default:
                return "home";
        }
    }
}
