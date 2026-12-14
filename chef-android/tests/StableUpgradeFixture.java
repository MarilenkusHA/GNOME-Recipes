package home.gnome.chef;
import java.util.*;
import java.nio.file.*;
import org.json.*;

/** SYNTHETIC only. Executed with pinned 0.1.88 CookingSessions and PersonalWorkshop first on classpath. */
public final class StableUpgradeFixture {
    static final String OWNER="20000000-0000-0000-0000-000000000001",OTHER="20000000-0000-0000-0000-000000000002",
        SOURCE="30000000-0000-0000-0000-000000000001",PUBLIC="30000000-0000-0000-0000-000000000002",
        REQUEST="40000000-0000-0000-0000-000000000001";
    static final long NOW=1800000000000L;
    static PersonalWorkshop.Store store(Map<String,Object> p){return new PersonalWorkshop.Store(){
        public String read(String source){return (String)p.get(PersonalWorkshop.PREFIX+source);}
        public void write(String source,String value){p.put(PersonalWorkshop.PREFIX+source,value);}
    };}
    public static void main(String[] args)throws Exception{
        Map<String,Object> p=new HashMap<>();
        p.put("cloud:owner",OWNER);p.put("profile:dark",true);p.put("profile:nameConfigured",true);
        p.put("favorite:1",true);p.put("shopping","[{\"id\":\"SYNTHETIC\",\"checked\":true}]");
        p.put("pantry","[]");
        CookingSessionsTest.begin(p,1,"1-3","{\"kneading\":\"manual\"}",NOW,"stable-a");
        CookingSessionsTest.timer(p,"1-3:0",1,NOW+60000,"run-a");
        CookingSessionsTest.timer(p,"1-3:1",1,NOW+120000,"run-b");
        p.put("timer:paused:1-3:1",32000L);
        CookingSessionsTest.begin(p,2,"2-2","{\"cooking\":\"pan\"}",NOW+1000,"stable-b");
        CookingSessionsTest.timer(p,"2-2:0",2,NOW+90000,"run-c");
        CookingSessionsTest.timer(p,"manual",0,NOW+150000,"run-independent");
        PersonalWorkshop old=new PersonalWorkshop(store(p),(owner,name,params)->{throw new AssertionError("offline fixture must not call transport");});
        old.stage(OWNER,SOURCE,REQUEST,new JSONObject().put("visibility","family").put("title","SYNTHETIC"));
        old.stage(OWNER,PUBLIC,"40000000-0000-0000-0000-000000000002",new JSONObject().put("visibility","public").put("title","SYNTHETIC"));
        if(!CookingSessions.checkpoint(p,null,NOW+2000,"unused",false,false))throw new AssertionError("stable checkpoint");
        JSONObject cache=new JSONObject().put("version","0123456789012345678901234567890123456789").put("apkVersion",90)
            .put("recipes",new JSONArray().put(CookingSessionsTest.recipe(1)).put(CookingSessionsTest.recipe(2)))
            .put("art",new JSONObject()).put("iconRules",new JSONObject());
        Path target=Path.of(args[0]);Files.createDirectories(target.getParent());
        Files.writeString(target,new JSONObject().put("sourceSha","ed4ab19b9edb92109078c48b8dfa709e6211fba7").put("prefs",new JSONObject(p)).put("cache",cache).toString(2));
        System.out.println("SYNTHETIC stable 0.1.88 fixture created by legacy session and journal code");
    }
}
