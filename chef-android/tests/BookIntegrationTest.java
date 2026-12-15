package home.gnome.chef;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONObject;

public final class BookIntegrationTest {
    private static int cases;
    static void check(boolean value, String test) {
        if (!value) throw new AssertionError(test);
        cases++;
    }
    public static void main(String[] args) throws Exception {
        BookRefreshPolicy.PollOwner owner = new BookRefreshPolicy.PollOwner();
        List<String> removed = new ArrayList<>();
        Runnable old = () -> removed.add("old");
        Runnable replacement = () -> removed.add("new");
        owner.claim(old);
        owner.claim(old);
        check(removed.isEmpty(), "Repeated start does not detach existing Activity");
        owner.claim(replacement);
        owner.release(old);
        check(removed.equals(List.of("old")), "Recreated Activity owns the sole listener");
        owner.release(replacement);
        owner.release(replacement);
        check(removed.equals(List.of("old","new")), "Pause and destroy detach once");

        BookRefreshPolicy.Flight flight = new BookRefreshPolicy.Flight();
        List<Boolean> results = new ArrayList<>();
        Consumer<Boolean> receiver = results::add;
        check(flight.join(receiver), "First listener starts load");
        check(!flight.join(receiver), "Recreated Activity shares pending load");
        check(!flight.join(receiver), "Network callback does not queue another load");
        flight.complete().forEach(callback -> callback.accept(false));
        check(results.equals(List.of(false,false,false)), "Failed flight reports failure to all");
        check(flight.join(receiver), "Following check retries after failure");
        flight.complete().forEach(callback -> callback.accept(true));
        check(results.get(3), "Successful retry reports success");
        check(BookRefreshPolicy.advances("", "next", "", "", 0), "Legacy schema without recorded ref");
        check(BookRefreshPolicy.advances("old", "next", "ahead", "old", 0), "Descendant accepted");
        check(!BookRefreshPolicy.advances("current", "old", "behind", "old", 1), "Stale rejected");
        check(!BookRefreshPolicy.advances("current", "parallel", "diverged", "older", 1), "Divergence rejected");
        check(!BookRefreshPolicy.advances("current", "current", "ahead", "current", 0), "Same ref with changed manifest rejected");

        JSONArray input = new JSONArray();
        for (int id=1; id<=14; id++) {
            JSONObject recipe = new JSONObject(PartialArtworkTest.record().toString()
                    .replace("013", String.format(java.util.Locale.ROOT, "%03d", id))
                    .replace("13-1-1", id+"-1-1"));
            recipe.put("id",id).put("category","Выпечка").put("title",id==14
                    ? "Очень длинное название четырнадцатого рецепта для проверки строки" : "Рецепт "+id);
            if (id<11) recipe.remove("artworkException"); // ART-04 never waives legacy recipes.
            input.put(recipe);
        }
        JSONArray thirteen = new JSONArray(input.toString());
        thirteen.remove(13);
        JSONArray verified = RecipeCatalogNormalize.normalize(thirteen,null,null,new JSONObject());
        JSONArray updated = RecipeCatalogNormalize.normalize(input,verified,null,new JSONObject());
        check(verified.length()==13 && updated.length()==14 && updated.getJSONObject(13).getInt("id")==14,
                "Fourteenth appears without mutating previous book");
        check(CatalogPageRules.slots(13,2)==14 && CatalogPageRules.slots(14,2)==14,
                "Odd last row and subsequent even row");
        input.getJSONObject(13).remove("artworkException");
        boolean failed=false;
        try {RecipeCatalogNormalize.normalize(input,verified,null,new JSONObject());}
        catch(Exception rejected) {failed=true;}
        check(failed && verified.length()==13,"Undeclared missing artwork keeps previous catalog intact");
        check(verified.getJSONObject(12).getInt("id")==13, "ART-04 preserves recipe 013");
        System.out.println("Book integration PASS: "+cases+" cases");
    }
}
