package home.gnome.chef;
import java.util.regex.*;
final class PlanMath {
    static int minutes(String value){
        if(value==null)return 0;
        String s=value.toLowerCase(java.util.Locale.ROOT).replace(',','.').replace('–','-').replace('—','-');
        Matcher m=Pattern.compile("(\\d+(?:\\.\\d+)?)(?:\\s*-\\s*(\\d+(?:\\.\\d+)?))?\\s*(ч(?:ас(?:а|ов)?)?|мин(?:ут(?:а|ы)?)?|сек(?:унд(?:а|ы)?)?)").matcher(s);
        double total=0;
        while(m.find()){
            double n=Double.parseDouble(m.group(1));if(m.group(2)!=null)n=Math.max(n,Double.parseDouble(m.group(2)));
            String unit=m.group(3);total+=unit.startsWith("ч")?60*n:unit.startsWith("сек")?n/60:n;
        }
        return (int)Math.ceil(total);
    }
    // Preserve known timer lengths, allocate remaining estimated time to untimed steps.
    static int[] allocate(int total,int[] known){
        int[] result=known.clone();int fixed=0,unknown=0;
        for(int n:known){fixed+=n;if(n==0)unknown++;}
        int remaining=Math.max(unknown,total-fixed);
        for(int i=0;i<result.length;i++)if(result[i]==0){result[i]=remaining/unknown;remaining-=result[i];unknown--;}
        return result;
    }
}
