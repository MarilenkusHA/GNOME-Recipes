package home.gnome.chef;

/** UI thread only. Invalidate callbacks after account changes, pause or navigation. */
final class DeliveryGate {
    private int generation;
    int next(){return ++generation;}
    boolean accepts(int ticket,boolean foreground,boolean signedIn,String requested,String current){
        return ticket==generation&&foreground&&signedIn&&!requested.isEmpty()&&requested.equals(current);
    }
    static boolean allowTap(String expected,String supplied,String id){
        return expected!=null&&!expected.isEmpty()&&expected.equals(supplied)&&id!=null
            &&id.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}");
    }
    static boolean sameRecipe(int wanted,String title,int localId,String localTitle){
        return wanted>0&&wanted<1000&&wanted==localId&&title!=null&&!title.isEmpty()&&title.equals(localTitle);
    }
}
