package home.gnome.chef;
import java.util.Arrays;
public final class CookingRouteTest {
    static void expect(int id,boolean[] groups,int variant,int... expected){
        int[] actual=new int[groups.length];int n=0;
        for(int i=0;i<groups.length;i++)if(CookingRoute.visible(id,groups,variant,i))actual[n++]=i;
        if(!Arrays.equals(Arrays.copyOf(actual,n),expected))throw new AssertionError("recipe "+id+" variant "+variant);
    }
    public static void main(String[] args){
        expect(2,new boolean[]{false,true},0,0);
        expect(2,new boolean[]{false,true},1,1);
        for(int id:new int[]{3,4,12,99}){
            expect(id,new boolean[]{false,true,true,false},0,0,1,3);
            expect(id,new boolean[]{false,true,true,false},1,0,2,3);
            expect(id,new boolean[]{false,true,true,false},99,0,1,3);
        }
        expect(10,new boolean[]{false,false},0,0,1);
        expect(11,new boolean[]{false},0,0);
        expect(98,new boolean[]{false,true,true,true,false},2,0,3,4);
        System.out.println("Cooking route tests passed");
    }
}
