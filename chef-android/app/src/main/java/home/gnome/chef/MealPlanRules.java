package home.gnome.chef;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;

/** Pure JVM rules for the local meal planner. Dates are civil dates, not UTC instants. */
final class MealPlanRules {
    private MealPlanRules(){}
    static String servings(int n){
        int one=n%10, last=n%100;
        if(last>=11&&last<=14)return n+" порций";
        return n+(one==1?" порция":one>=2&&one<=4?" порции":" порций");
    }
    static String date(Calendar day){
        SimpleDateFormat format=new SimpleDateFormat("yyyy-MM-dd",Locale.ROOT);
        format.setTimeZone(day.getTimeZone());
        return format.format(day.getTime());
    }
    static Calendar monday(Calendar day){
        Calendar result=(Calendar)day.clone();
        result.add(Calendar.DATE,-(result.get(Calendar.DAY_OF_WEEK)+5)%7);
        return result;
    }
    static Calendar plusDays(Calendar day,int count){
        Calendar result=(Calendar)day.clone();
        result.add(Calendar.DATE,count);
        return result;
    }
    static boolean portionsValid(int prepared,int consumed,long linked){
        return prepared>0&&consumed>=0&&linked>=0&&(long)consumed+linked<=prepared;
    }
    static boolean chronological(String cooked,String served){
        return cooked!=null&&served!=null&&!cooked.isEmpty()&&!served.isEmpty()&&cooked.compareTo(served)<=0;
    }
    static long start(long deadline,int minutes){
        return minutes>0?deadline-minutes*60000L:-1L;
    }
    static boolean reminderAllowed(boolean leftover,boolean enabled,long start,long now){
        return !leftover&&enabled&&start>now;
    }
}
