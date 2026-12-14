package home.gnome.chef;

import java.util.Calendar;
import java.util.TimeZone;

public final class MealPlanRulesTest {
    private static void check(boolean value,String label){if(!value)throw new AssertionError(label);}
    private static Calendar day(int y,int m,int d,String zone){
        Calendar c=Calendar.getInstance(TimeZone.getTimeZone(zone));c.clear();c.set(y,m-1,d,0,0);return c;
    }
    public static void main(String[] args){
        Calendar sunday=day(2027,1,3,"Europe/Paris");
        check(MealPlanRules.date(MealPlanRules.monday(sunday)).equals("2026-12-28"),"year crossing");
        check(MealPlanRules.date(MealPlanRules.plusDays(sunday,1)).equals("2027-01-04"),"next week");
        check(MealPlanRules.date(MealPlanRules.plusDays(day(2026,3,28,"Europe/Paris"),2)).equals("2026-03-30"),"DST civil days");
        check(MealPlanRules.date(MealPlanRules.plusDays(day(2026,1,31,"Asia/Tokyo"),1)).equals("2026-02-01"),"month crossing");
        check(MealPlanRules.portionsValid(8,4,4),"allocated portions");
        check(!MealPlanRules.portionsValid(8,4,5),"over-allocation");
        check(!MealPlanRules.portionsValid(7,4,4),"source shrink");
        check(MealPlanRules.portionsValid(8,0,8),"all portions distributed");
        check(!MealPlanRules.portionsValid(8,4,-1),"invalid allocation");
        check(MealPlanRules.chronological("2026-12-31","2027-01-01"),"cross-week leftovers");
        check(!MealPlanRules.chronological("2027-01-01","2026-12-31"),"no consumption before preparation");
        Calendar deadline=day(2026,12,14,"Europe/Paris");deadline.set(Calendar.MINUTE,20);
        check(MealPlanRules.start(deadline.getTimeInMillis(),80)==deadline.getTimeInMillis()-4800000L,"previous day start");
        check(MealPlanRules.start(1000,0)==-1,"unknown duration");
        check(MealPlanRules.reminderAllowed(false,true,2000,1000),"future reminder");
        check(!MealPlanRules.reminderAllowed(true,true,2000,1000),"no leftover reminder");
        check(!MealPlanRules.reminderAllowed(false,false,2000,1000),"optional reminder");
        check(!MealPlanRules.reminderAllowed(false,true,1000,1000),"expired reminder");
        check(MealPlanRules.servings(1).equals("1 порция"),"one");
        check(MealPlanRules.servings(4).equals("4 порции"),"few");
        check(MealPlanRules.servings(12).equals("12 порций"),"teens");
        check(MealPlanRules.servings(21).equals("21 порция"),"compound");
        System.out.println("PASS MealPlanRules (21 assertions)");
    }
}
