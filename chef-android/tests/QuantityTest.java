package home.gnome.chef;
public final class QuantityTest {
    private static void eq(String expected,String actual){if(!java.util.Objects.equals(expected,actual))throw new AssertionError(expected+" != "+actual);}
    public static void main(String[] args){
        eq("675 г",Quantity.scale("450 г",1.5));
        eq("1,8–2,1 кг",Quantity.scale("1,2–1,4 кг",1.5));
        eq("1 ч. л.",Quantity.scale("½ ч. л.",2));
        eq("3 ч. л. без горки",Quantity.scale("1,5 ч. л. без горки",2));
        eq(null,Quantity.scale("по вкусу",2));
        eq(null,Quantity.scale("1 стакан, примерно 180–200 г",2));
        eq(null,Quantity.scale("½ ч. л. или по вкусу",2));
        eq(null,Quantity.scale("450 г",Double.NaN));
        if(Quantity.single("1,2–1,4 кг")!=null)throw new AssertionError("range cannot be anchor");
    }
}
