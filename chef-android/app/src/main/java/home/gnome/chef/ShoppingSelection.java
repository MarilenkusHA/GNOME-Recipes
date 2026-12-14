package home.gnome.chef;

/** Recipe shopping rows have a positive numeric recipe prefix;
 * manual and unknown sources must survive recipe-only removal.
 */
final class ShoppingSelection {
    static final int ALL_RECIPES=-1;
    static int recipeId(String source){
        if(source==null)return 0;
        int colon=source.indexOf(':');
        if(colon<=0)return 0;
        try{
            int id=Integer.parseInt(source.substring(0,colon));
            return id>0?id:0;
        }catch(NumberFormatException ignored){return 0;}
    }
    static boolean remove(String source,int selection){
        int id=recipeId(source);
        return id>0&&(selection==ALL_RECIPES||selection==id);
    }
}
