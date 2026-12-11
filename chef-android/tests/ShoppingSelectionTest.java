package home.gnome.chef;
public final class ShoppingSelectionTest {
    private static void expect(boolean expected,String source,int selected){
        if(ShoppingSelection.remove(source,selected)!=expected)throw new AssertionError(source+" / "+selected);
    }
    public static void main(String[] args){
        expect(true,"4:0",4);
        expect(true,"4:plan:uid:2",4);
        expect(false,"40:0",4);
        expect(false,"7:0",4);
        expect(true,"7:0",ShoppingSelection.ALL_RECIPES);
        expect(true,"1000:plan:uid:1",ShoppingSelection.ALL_RECIPES);
        for(String source:new String[]{"manual","",null,"other:1","0:0","-3:0","9999999999999:0"}){
            expect(false,source,ShoppingSelection.ALL_RECIPES);
            expect(false,source,4);
        }
        System.out.println("Shopping selection tests passed");
    }
}
