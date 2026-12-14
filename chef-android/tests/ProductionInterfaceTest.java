package home.gnome.chef;
import java.nio.file.*;
import java.util.*;
import org.json.*;
public final class ProductionInterfaceTest {
 static void check(boolean b,String label){if(!b)throw new AssertionError(label);}
 public static void main(String[] args)throws Exception{
  Path p=Path.of(args[0]);JSONArray raw=new JSONArray(Files.readString(p.resolve("data.json")));JSONObject manifest=new JSONObject(Files.readString(p.resolve("manifest.json"))),fixture=new JSONObject(Files.readString(p.resolve("recipe.json")));
  JSONArray bundled=new JSONObject(Files.readString(Path.of(args[1]))).getJSONArray("recipes");
  JSONObject files=manifest.getJSONObject("files");JSONArray normalized=RecipeCatalogNormalize.normalize(raw,bundled,bundled,files);
  check(normalized.length()==raw.length(),"all catalog records");JSONObject r=normalized.getJSONObject(normalized.length()-1);
  check(r.getInt("id")==fixture.getInt("id"),"actual editor candidate");String image=r.getJSONArray("ingredients").getJSONObject(0).getString("image");
  check(RecipeCatalogNormalize.validProductImage(r.getInt("id"),image,files),"image manifest membership");
  check(RecipeCatalogNormalize.productArt(image).endsWith(image.substring(image.lastIndexOf('/')+1,image.length()-5)),"image asset path");
  JSONArray steps=r.getJSONArray("groups").getJSONObject(0).getJSONArray("steps");JSONObject selection=new JSONObject();
  List<CookingState.Advice> advice=CookingState.advice(r,steps.getJSONObject(0),selection);
  check(advice.size()==2&&advice.stream().anyMatch(x->x.text.equals("QA совет шага"))&&advice.stream().anyMatch(x->x.type.equals("warning"))&&advice.stream().noneMatch(x->x.text.equals("QA общий совет")),"step priority and warning");
  check(CookingState.advice(r,steps.getJSONObject(1),selection).get(0).text.equals("QA общий совет"),"fallback");
  raw.getJSONObject(raw.length()-1).put("recipeTip","");check(RecipeCatalogNormalize.normalize(raw,bundled,bundled,files).length()==raw.length(),"optional general and collage");
  files.remove(image);boolean rejected=false;try{RecipeCatalogNormalize.normalize(raw,bundled,bundled,files);}catch(Exception e){rejected=true;}check(rejected,"missing image rejected");
  System.out.println("PASS real editor fixture, all catalog records, image manifest and advice compatibility");
 }
}
