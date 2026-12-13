package home.gnome.chef;
public class LiveRulesTest {
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args){
        check(LiveRules.time(3599000).equals("59:59"));
        check(LiveRules.time(3600000).equals("1ч00м"));
        check(LiveRules.state(10,9,false)==2);
        check(LiveRules.state(10,10,false)==0);
        check(LiveRules.state(10,300009,false)==0);
        check(LiveRules.state(10,300010,false)==1);
        check(LiveRules.state(10,300010,true)==3);
        check(!LiveRules.accepts("new","old",false));
        check(!LiveRules.accepts("new","new",true));
        check(LiveRules.accepts("new","new",false));
        check(LiveRules.order(0,0,10,20,"z","a")<0);
        check(LiveRules.order(0,1,20,10,"b","a")<0);
        check(LiveRules.order(2,3,2000,5,"z","a")<0);
        check(LiveRules.order(0,0,10,10,"a","b")<0);
        System.out.println("PASS 14 live timer checks");
    }
}
