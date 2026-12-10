package home.gnome.chef;
import java.util.Arrays;
public final class PlanMathTest {
    public static void main(String[] args){
        if(PlanMath.minutes("≈ 2 ч 30 мин")!=150||PlanMath.minutes("40–45 мин")!=45||PlanMath.minutes("≈ 1–1,5 ч")!=90||PlanMath.minutes("—")!=0||PlanMath.minutes("≈ 30 мин")!=30)throw new AssertionError("duration parser");
        if(!Arrays.equals(PlanMath.allocate(150,new int[]{0,0,0,120,10,0}),new int[]{5,5,5,120,10,5}))throw new AssertionError("meat");
        if(!Arrays.equals(PlanMath.allocate(30,new int[]{0,0,20,5}),new int[]{2,3,20,5}))throw new AssertionError("rice");
        System.out.println("PlanMath tests passed");
    }
}
