package home.gnome.chef;

import android.content.Context;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

public final class RecipeSyncTransactionTest {
    private static final String OLD="1".repeat(40), NEXT="2".repeat(40), STALE="0".repeat(40);
    private static final String PHOTO="recipes/photos/014.webp", ING="recipes/ingredients/014.webp";
    private static final byte[] PHOTO_BYTES=Base64.getDecoder().decode("UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAdQilKUov+BiOh/AAA=");
    private static final byte[] ING_BYTES=Base64.getDecoder().decode("UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAdQoLYUuf+BiOh/AAA=");
    private static int cases;
    private static void expect(boolean good,String name){
        if(!good)throw new AssertionError(name);
        cases++;
    }
    private static byte[] bytes(Object value){return value.toString().getBytes(StandardCharsets.UTF_8);}
    private static String hash(byte[] value)throws Exception {
        MessageDigest sha=MessageDigest.getInstance("SHA-1");
        sha.update(("blob "+value.length+"\0").getBytes(StandardCharsets.US_ASCII));
        return HexFormat.of().formatHex(sha.digest(value));
    }
    private static JSONObject meta(byte[] value)throws Exception {
        return new JSONObject().put("sha",hash(value)).put("size",value.length);
    }
    private static JSONObject record(int id)throws Exception{
        JSONObject item=new JSONObject(PartialArtworkTest.record().toString().replace("013",String.format(Locale.ROOT,"%03d",id)).replace("13-1-1",id+"-1-1")).put("id",id).put("category","Выпечка").put("title",id==14?"Четырнадцатый рецепт с длинным названием":"Рецепт "+id);
        if(id<=10)item.remove("artworkException");
        if(id==14){
            item.put("dishImage",PHOTO).put("ingredientImage",ING);
            item.getJSONObject("artworkException").put("missingPaths",new JSONArray().put("recipes/images/014/14-1-1.webp"));
        }
        return item;
    }
    private static final class Fixture implements RecipeSync.Source {
        String ref,comparison="ahead",old=OLD;
        byte[] manifest,data;
        boolean shortImage,offline;
        String stagedPath;
        boolean rejectUnmarked;
        final List<String> requests=new ArrayList<>();
        void release(String ref,int size)throws Exception {
            this.ref=ref;
            JSONArray items=new JSONArray();
            for(int id=1;id<=size;id++)items.put(record(id));
            if(rejectUnmarked)items.getJSONObject(size-1).remove("artworkException");
            data=bytes(items);
            JSONObject files=new JSONObject().put("data.json",meta(data));
            if(size==14)files.put(PHOTO,meta(PHOTO_BYTES)).put(ING,meta(ING_BYTES));
            manifest=bytes(new JSONObject().put("schema",1).put("files",files).put("iconRules",new JSONObject()).put("ref",ref));
        }
        @Override public byte[] read(String url,long limit)throws Exception {
            requests.add(url);
            if(offline)throw new EOFException("simulated network loss");
            if(url.contains("sync-manifest.json?"))return manifest;
            if(url.contains("/compare/")) {
                if(!url.contains(old+"..."+ref))throw new AssertionError("Wrong compare request");
                return bytes(new JSONObject().put("status",comparison).put("behind_by",comparison.equals("ahead")?0:1).put("merge_base_commit",new JSONObject().put("sha",old)));
            }
            if(!url.contains("/"+ref+"/"))throw new AssertionError("Unpinned transfer");
            if(url.endsWith("/data.json"))return data;
            for(String asset:List.of(PHOTO,ING))if(url.endsWith(asset)){
                byte[] original=asset.equals(PHOTO)?PHOTO_BYTES:ING_BYTES;
                if(!shortImage)return original;
                if(stagedPath==null){stagedPath=asset;return original;}
                return Arrays.copyOf(original,original.length-1);
            }
            throw new AssertionError("Unexpected source: "+url);
        }
    }
    private static void failed(Context c,Fixture f,Path state,byte[] before,int count)throws Exception{
        boolean failed=false;
        try{RecipeSync.update(c,f);}catch(IOException|JSONException expected){failed=true;}
        expect(failed,"Rejected invalid or unavailable source");
        expect(Arrays.equals(before,Files.readAllBytes(state)),"Persisted book unchanged");
        RecipeSync.Snapshot snap=RecipeSync.snapshot();
        expect(snap.recipes.length()==count && snap.version.equals(new JSONObject(new String(before,StandardCharsets.UTF_8)).getString("version")),"Displayed book and version unchanged");
    }
    public static void main(String[] args)throws Exception {
        Path dir=Files.createTempDirectory("chef-sync-jvm");
        try{
            Context c=new Context(dir.toFile(),bytes(new JSONObject().put("recipes",new JSONArray())));
            expect(RecipeSync.start(c).length()==0,"First start uses bundled input");
            Fixture f=new Fixture();f.release(OLD,13);
            RecipeSync.update(c,f);
            Path root=dir.resolve("recipe-sync-v1"),state=root.resolve("state.json");
            byte[] baseline=Files.readAllBytes(state);
            expect(RecipeSync.snapshot().recipes.getJSONObject(12).getInt("id")==13,"Validated ART-04 013 is openable by stable ID");
            expect(RecipeSync.version().equals(hash(f.manifest)),"State and book agree on baseline revision");
            f.requests.clear();RecipeSync.update(c,f);
            expect(f.requests.size()==1,"Unchanged manifest does not re-download");
            f.offline=true;failed(c,f,state,baseline,13);f.offline=false;

            f.release(NEXT,14);f.shortImage=true;
            failed(c,f,state,baseline,13);
            // Simulate interrupted staging: pre-existing bytes of correct length
            // under the advertised hash, including files left by an earlier attempt.
            expect(f.stagedPath!=null,"Update reached image transfer");
            byte[] stagedOriginal=f.stagedPath.equals(PHOTO)?PHOTO_BYTES:ING_BYTES;
            Path staged=root.resolve("blobs").resolve(hash(stagedOriginal));
            expect(Files.isRegularFile(staged),"Successful first image was staged but not published");
            byte[] wrong=stagedOriginal.clone();wrong[wrong.length-1]^=1;Files.write(staged,wrong);
            f.shortImage=false;f.requests.clear();RecipeSync.update(c,f);
            expect(f.requests.stream().anyMatch(x->x.endsWith(f.stagedPath)),"Same-size invalid staged image must be fetched again");
            byte[] next=Files.readAllBytes(state);
            RecipeSync.Snapshot snapshot=RecipeSync.snapshot();
            expect(snapshot.recipes.length()==14 && snapshot.recipes.getJSONObject(13).getInt("id")==14,"Valid restart publishes 014 without reinstall");
            expect(snapshot.version.equals(hash(f.manifest)),"Version and data advance together");
            try(InputStream image=RecipeSync.open(c,f.stagedPath.equals(PHOTO)?"art/photos/14.img":"art/recipe_ingredients/014.webp")){
                expect(Arrays.equals(image.readAllBytes(),stagedOriginal),"Published asset bytes match manifest");
            }
            f.old=NEXT;f.release(STALE,13);f.comparison="behind";f.requests.clear();
            failed(c,f,state,next,14);
            expect(f.requests.size()==2,"Stale reply rejected before content/assets");
            f.comparison="ahead";f.rejectUnmarked=true;f.release("3".repeat(40),14);
            failed(c,f,state,next,14);
            System.out.println("RecipeSync transaction PASS: "+cases+" cases (JVM temp storage / synthetic transport)");
        }finally{
            try(var walk=Files.walk(dir)){
                for(Path p:walk.sorted(Comparator.reverseOrder()).toList())Files.deleteIfExists(p);
            }
        }
    }
}
