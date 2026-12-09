package home.gnome.chef;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.regex.*;

final class Quantity {
    private static final String NUM="(?:\\d+(?:[.,]\\d+)?|[½¼¾⅓⅔])";
    private static final Pattern SIMPLE=Pattern.compile("^("+NUM+")(?:\\s*[–—-]\\s*("+NUM+"))?\\s*(г|кг|мл|л|ч\\.\\s*л\\.|ст\\.\\s*л\\.|шт\\.|зубчик(?:а|ов)?)(\\s+без горки)?$",Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
    static final class Value {
        final double low,high;final String unit,suffix;
        Value(double l,double h,String u,String s){low=l;high=h;unit=u;suffix=s;}
    }
    static double parse(String s){
        switch(s.trim()){
            case "½":return .5;case "¼":return .25;case "¾":return .75;case "⅓":return 1.0/3;case "⅔":return 2.0/3;
            default:return Double.parseDouble(s.trim().replace(',','.'));
        }
    }
    static boolean valid(double n){return Double.isFinite(n)&&n>=.1&&n<=10;}
    static String format(double n){return BigDecimal.valueOf(n).setScale(3,RoundingMode.HALF_UP).stripTrailingZeros().toPlainString().replace('.',',');}
    static Value value(String source){
        Matcher m=SIMPLE.matcher(source.trim());if(!m.matches())return null;
        double low=parse(m.group(1)),high=m.group(2)==null?low:parse(m.group(2));
        if(low<=0||high<low)return null;
        return new Value(low,high,m.group(3),m.group(4)==null?"":m.group(4));
    }
    static Value single(String source){Value v=value(source);return v!=null&&v.low==v.high?v:null;}
    static String scale(String source,double factor){
        if(!valid(factor))return null;
        Value v=value(source);if(v==null)return null;
        return format(v.low*factor)+(v.high!=v.low?"–"+format(v.high*factor):"")+" "+v.unit+v.suffix;
    }
}
