package home.gnome.chef;
public class DeliveryGateTest {
    static void check(boolean value){if(!value)throw new AssertionError();}
    public static void main(String[] args){
        DeliveryGate g=new DeliveryGate();
        int t=g.next();
        check(g.accepts(t,true,true,"a","a"));
        check(!g.accepts(t,true,true,"a","b"));
        check(!g.accepts(t,true,false,"a","a"));
        check(!g.accepts(t,false,true,"a","a"));
        g.next();check(!g.accepts(t,true,true,"a","a"));
        String id=java.util.UUID.randomUUID().toString();
        check(DeliveryGate.allowTap("nonce","nonce",id));
        check(!DeliveryGate.allowTap("","",id));
        check(!DeliveryGate.allowTap("nonce","other",id));
        check(!DeliveryGate.allowTap("nonce","nonce","bad"));
        check(DeliveryGate.sameRecipe(1,"a",1,"a"));
        check(!DeliveryGate.sameRecipe(1,"a",2,"a"));
        check(!DeliveryGate.sameRecipe(1,"a",1,"b"));
        check(!DeliveryGate.sameRecipe(1001,"a",1001,"a"));
        System.out.println("DeliveryGate PASS");
    }
}
