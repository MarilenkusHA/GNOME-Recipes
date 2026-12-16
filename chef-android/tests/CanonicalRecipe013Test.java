package home.gnome.chef;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.HexFormat;
import org.json.*;

public final class CanonicalRecipe013Test {
    private static void check(boolean yes,String description){if(!yes)throw new AssertionError(description);}
    private static boolean matches(byte[] bytes,JSONObject metadata)throws Exception{
        MessageDigest sha=MessageDigest.getInstance("SHA-1");
        sha.update(("blob "+bytes.length+"\0").getBytes(StandardCharsets.US_ASCII));
        return bytes.length==metadata.getLong("size")&&HexFormat.of().formatHex(sha.digest(bytes)).equals(metadata.getString("sha"));
    }
    public static void main(String[] args)throws Exception{
        JSONObject manifest=new JSONObject(Files.readString(Path.of(args[0])));
        byte[] source=Files.readAllBytes(Path.of(args[1]));
        JSONObject files=manifest.getJSONObject("files");
        check(matches(source,files.getJSONObject("data.json")),"Pinned catalog hash");
        JSONArray bundled=new JSONObject(Files.readString(Path.of(args[2]))).getJSONArray("recipes");
        JSONArray normalized=RecipeCatalogNormalize.normalize(new JSONArray(new String(source,StandardCharsets.UTF_8)),null,bundled,files);
        JSONObject dish=null;
        for(int i=0;i<normalized.length();i++)if(normalized.getJSONObject(i).getInt("id")==13)dish=normalized.getJSONObject(i);
        check(dish!=null&&"Шарлотка с карамелизированными яблоками".equals(dish.getString("title"))&&"Выпечка".equals(dish.getString("category")),"Actual 013 title and category");
        JSONArray groups=dish.getJSONArray("groups");
        check(groups.length()>0&&groups.getJSONObject(0).getJSONArray("steps").length()>0,"Recipe 013 resolves to usable steps");
        check(groups.toString().contains("Сковорода")&&groups.toString().contains("Мультиварка"),"Existing 013 equipment variants are separate");
        check(matches(Files.readAllBytes(Path.of(args[3])),files.getJSONObject("recipes/photos/013.webp")),"Actual 013 photo hash");
        System.out.println("Canonical recipe 013 PASS: 5 checks (immutable Git fixture, normalized Android data, no app UI)");
    }
}
