package home.gnome.chef;
import java.util.Locale;

final class RecipePageRules {
    private RecipePageRules() {}
    static String normalized(String text) {
        return text.toLowerCase(Locale.ROOT).replace('ё','е').trim().replaceAll("\\s+"," ");
    }
    // Old catalog: split only an explicit one-of marker, never "или по вкусу".
    static String[] legacyAlternatives(String name,String quantity) {
        if(!normalized(quantity).contains("(один вариант)"))return new String[0];
        String[] parts=name.trim().split("(?iu)\\s+или\\s+");
        if(parts.length<2)return new String[0];
        for(int i=0;i<parts.length;i++){
            parts[i]=parts[i].trim();
            if(parts[i].isEmpty())return new String[0];
            parts[i]=parts[i].substring(0,1).toUpperCase(new Locale("ru"))+parts[i].substring(1);
            for(int j=0;j<i;j++)if(normalized(parts[j]).equals(normalized(parts[i])))return new String[0];
        }
        return parts;
    }
    static String amount(String raw,double factor,boolean scalable,boolean alternative) {
        String value=alternative?raw.replaceFirst("(?iu)\\s*\\(один вариант\\)\\s*$","").trim():raw;
        if(!scalable||factor==1||!Quantity.valid(factor))return value;
        String scaled=Quantity.scale(value,factor);
        if(scaled!=null)return scaled;
        if(value.startsWith("≈")){
            scaled=Quantity.scale(value.substring(1).trim(),factor);
            if(scaled!=null)return "≈ "+scaled;
        }
        // Never reinterpret ambiguous dual quantities or to-taste expressions.
        return value;
    }
    static String compactAmount(String raw) {
        String compact=raw.replaceFirst("(?iu)\\s*\\((?:\\d+(?:[.,]\\d+)?\\s+кружк[^()]*)\\)\\s*$","").trim();
        if(!compact.equals(raw)&&Quantity.value(compact)!=null)return compact;
        compact=raw.replaceFirst("(?iu)\\s+или по вкусу\\s*$","").trim();
        if(!compact.equals(raw)&&Quantity.value(compact)!=null)return compact;
        return raw;
    }
    static String steps(int n) {
        int mod=n%100, last=n%10;
        return n+" "+(mod>=11&&mod<=14?"шагов":last==1?"шаг":last>=2&&last<=4?"шага":"шагов");
    }
}
