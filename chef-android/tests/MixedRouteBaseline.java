package home.gnome.chef;
import java.nio.file.*;
import org.json.*;
/** Run with the pinned pre-integration IngredientChoices.class FIRST on the classpath. */
public final class MixedRouteBaseline {
    public static void main(String[] args)throws Exception{
        JSONObject fixture=new JSONObject(Files.readString(Path.of(args[0]))).getJSONArray("recipes").getJSONObject(0);
        String actual="accepted";try{IngredientChoices.validate(fixture,k->true);}catch(JSONException expected){actual=expected.getMessage();}
        String expected="Choice groups with methods need explicit compatibility";
        boolean pass=expected.equals(actual);Path out=Path.of(args[1]);Files.createDirectories(out.getParent());
        Files.writeString(out,new JSONArray().put(new JSONObject().put("case","pinned-14.2-mixed-rejection").put("expected",expected).put("actual",actual).put("result",pass?"PASS":"FAIL")).toString(2));
        if(!pass)throw new AssertionError(actual);
        System.out.println("PASS baseline: actual pinned 14.2 validator rejects valid synthetic combined fixture");
    }
}
