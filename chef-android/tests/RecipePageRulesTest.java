package home.gnome.chef;
public final class RecipePageRulesTest {
    private static void expect(boolean v,String label){if(!v)throw new AssertionError(label);}
    public static void main(String[] args){
        String[] a=RecipePageRules.legacyAlternatives("Крабовые палочки или красная рыба","≈ 100 г (один вариант)");
        expect(a.length==2&&a[1].equals("Красная рыба"),"explicit legacy choice");
        expect(RecipePageRules.legacyAlternatives("Соль","1 ч. л. или по вкусу").length==0,"not a choice");
        expect(RecipePageRules.legacyAlternatives("А или Б или В","100 г (один вариант)").length==3,"three choices");
        expect(RecipePageRules.legacyAlternatives("А или а","100 г (один вариант)").length==0,"duplicate choices");
        expect(RecipePageRules.amount("≈ 100 г (один вариант)",2,true,true).equals("≈ 200 г"),"approx scale");
        expect(RecipePageRules.amount("≈ 100 г (один вариант)",2,false,true).equals("≈ 100 г"),"no scaling flag");
        expect(RecipePageRules.amount("1 ч. л. или по вкусу",2,true,false).equals("1 ч. л. или по вкусу"),"preserve to taste");
        expect(RecipePageRules.steps(1).equals("1 шаг")&&RecipePageRules.steps(2).equals("2 шага")&&RecipePageRules.steps(11).equals("11 шагов")&&RecipePageRules.steps(21).equals("21 шаг")&&RecipePageRules.steps(22).equals("22 шага"),"Russian plurals");
        expect("product_icons/crab_sticks".equals(RecipePageIcons.path("Крабовые палочки")),"crab icon");
        expect("ingredients/fish".equals(RecipePageIcons.path("Красная рыба")),"fish icon");
        expect(RecipePageIcons.path("Разрыхлитель")==null,"unknown icon is not substituted");
        expect(RecipePageRules.ingredientNames("Соль, чёрный перец","По вкусу").length==2,"two seasonings");
        expect(RecipePageRules.ingredientNames("Соль, перец","по вкусу")[1].equals("Перец"),"pepper retained");
        expect(RecipePageRules.legacyAlternatives("Соль или перец","по вкусу (один вариант)").length==0,"taste before choice");
        expect(RecipePageRules.compactAmount("1 ч. л. или по вкусу").endsWith("по вкусу"),"full amount");
        expect(RecipePageRules.optionalIngredient("Грецкие орехи (по желанию)","30–40 г"),"optional name");
        expect(RecipePageRules.optionalIngredient("Корица","по желанию"),"optional amount");
        expect(RecipePageRules.optionalIngredient("Мёд (ПО ЖЕЛАНИЮ)","1 ч. л."),"optional capitalization");
        expect(!RecipePageRules.optionalIngredient("Соль","по вкусу"),"to taste is not optional");
        expect(!RecipePageRules.optionalIngredient("Сахар","100 г"),"ordinary ingredient");
        expect(RecipePageRules.optionalName("Мёд (по желанию)").equals("Мёд"),"clean shopping name");
        System.out.println("PASS recipe page rules");
    }
}
