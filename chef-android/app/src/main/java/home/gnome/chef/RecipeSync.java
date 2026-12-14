package home.gnome.chef;

import android.content.Context;
import android.util.AtomicFile;
import android.util.Log;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

final class RecipeSync {
    private static final String BASE="https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/";
    private static final String MANIFEST=BASE+"main/recipes/sync-manifest.json";
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private static volatile JSONObject current;
    private static volatile JSONArray bundled;
    private static final long MAX_FILE=16L*1024*1024, MAX_TOTAL=512L*1024*1024;
    private static File root(Context c){return new File(c.getFilesDir(),"recipe-sync-v1");}
    private static AtomicFile state(Context c){return new AtomicFile(new File(root(c),"state.json"));}
    private static File blob(Context c,String hash){return new File(new File(root(c),"blobs"),hash);}
    private static boolean sha(String s){return s.matches("[0-9a-f]{40}");}
    private static byte[] read(InputStream in,long max) throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[8192];int n;
        while((n=in.read(buf))!=-1){if(out.size()+n>max)throw new IOException("size limit");out.write(buf,0,n);}
        return out.toByteArray();
    }
    private static JSONObject json(byte[] b)throws JSONException{return new JSONObject(new String(b,StandardCharsets.UTF_8));}
    static synchronized JSONArray start(Context c)throws Exception {
        if(bundled!=null)return book();
        try(InputStream in=c.getAssets().open("recipes.json")){
            JSONArray candidate=json(read(in,MAX_FILE)).getJSONArray("recipes");
            for(int i=0;i<candidate.length();i++)IngredientChoices.validate(candidate.getJSONObject(i),key->{
                try(InputStream ignored=c.getAssets().open("art/product_icons/"+key+".webp")){return true;}catch(IOException missing){return false;}
            });
            bundled=candidate;
        }
        try{JSONObject old=json(state(c).readFully());validateState(c,old);current=old;}
        catch(Exception e){current=null;}
        return book();
    }
    static JSONArray book()throws JSONException {
        JSONObject s=current; JSONArray a=s==null?bundled:s.getJSONArray("recipes");
        return new JSONArray(a.toString());
    }
    static String version(){JSONObject s=current;return s==null?"bundled":s.optString("version","bundled");}
    static void refresh(Context context,Runnable callback){
        Context c=context.getApplicationContext();
        worker.execute(()->{
            try{update(c);}catch(Exception e){Log.w("RecipeSync","Keeping last verified book",e);}
            new android.os.Handler(android.os.Looper.getMainLooper()).post(callback);
        });
    }
    private static HttpURLConnection connect(String url)throws Exception{
        HttpURLConnection conn=(HttpURLConnection)new URL(url).openConnection();
        conn.setInstanceFollowRedirects(false);conn.setConnectTimeout(10000);conn.setReadTimeout(20000);
        conn.setRequestProperty("User-Agent","GNOME-CHEF");
        if(conn.getResponseCode()!=200){conn.disconnect();throw new IOException("HTTP recipe sync");}
        return conn;
    }
    private static byte[] download(String url,long limit)throws Exception{
        HttpURLConnection conn=connect(url);
        try(InputStream in=conn.getInputStream()){return read(in,limit);}finally{conn.disconnect();}
    }
    private static String hash(byte[] bytes)throws Exception{
        return hash(new ByteArrayInputStream(bytes),bytes.length);
    }
    private static String hash(InputStream in,long size)throws Exception{
        MessageDigest md=MessageDigest.getInstance("SHA-1");
        md.update(("blob "+size+"\0").getBytes(StandardCharsets.US_ASCII));
        byte[] buf=new byte[8192];int n;long total=0;
        while((n=in.read(buf))!=-1){total+=n;if(total>size)throw new IOException("length");md.update(buf,0,n);}
        if(total!=size)throw new IOException("length");
        StringBuilder s=new StringBuilder();for(byte b:md.digest())s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();
    }
    private static String asset(String p)throws IOException{
        if(p.matches("recipes/photos/[0-9]{3}\\.webp"))
            return "art/photos/"+Integer.parseInt(p.substring(15,18))+".img";
        if(p.matches("recipes/ingredients/[0-9]{3}\\.webp"))
            return "art/recipe_ingredients/"+p.substring("recipes/ingredients/".length());
        if(p.matches("recipes/images/[0-9]{3}/[0-9A-Za-z-]+\\.webp"))
            return "art/recipe_images/"+p.substring("recipes/images/".length());
        if(p.matches("recipes/product-icons/[a-z][a-z0-9_]{0,63}\\.webp"))
            return "art/product_icons/"+p.substring("recipes/product-icons/".length());
        throw new IOException("invalid path");
    }
    private static boolean sameAsset(Context c,String asset,String hash,long size){
        try(InputStream in=c.getAssets().open(asset)){return hash.equals(hash(in,size));}catch(Exception e){return false;}
    }
    private static boolean validBlob(Context c,String hash,long size){
        File f=blob(c,hash);return f.isFile()&&f.length()==size;
    }
    private static long apkVersion(Context c)throws Exception {return c.getPackageManager().getPackageInfo(c.getPackageName(),0).versionCode;}
    private static void validateState(Context c,JSONObject s)throws Exception{
        boolean sameApk=s.optLong("apkVersion",-1)==apkVersion(c);
        JSONArray recipes=s.getJSONArray("recipes");JSONObject files=s.getJSONObject("art");
        for(int i=0;i<recipes.length();i++)IngredientChoices.validate(recipes.getJSONObject(i),key->files.has("art/product_icons/"+key+".webp"));
        for(Iterator<String> it=files.keys();it.hasNext();){
            String key=it.next();JSONObject x=files.getJSONObject(key);String h=x.getString("sha");long n=x.getLong("size");
            if(!sha(h)||n<1||n>MAX_FILE)throw new IOException("state");
            if(x.optBoolean("bundled")){if(!sameApk&&!sameAsset(c,key,h,n))throw new IOException("APK changed");}
            else if(!validBlob(c,h,n))throw new IOException("missing cache");
        }
    }
    static InputStream open(Context c,String asset)throws IOException{
        JSONObject s=current, x=s==null?null:s.optJSONObject("art").optJSONObject(asset);
        if(x!=null&&!x.optBoolean("bundled")){
            String h=x.optString("sha");if(sha(h))return new FileInputStream(blob(c,h));
        }
        return c.getAssets().open(asset);
    }
    static String productIcon(String name){
        JSONObject s=current,rules=s==null?null:s.optJSONObject("iconRules");
        if(rules==null)return null;
        String t=name.toLowerCase(Locale.ROOT).replace('ё','е');
        String best=null;int length=0;
        for(Iterator<String> it=rules.keys();it.hasNext();){
            String key=it.next();JSONArray aliases=rules.optJSONArray(key);if(aliases==null)continue;
            for(int i=0;i<aliases.length();i++){String a=aliases.optString(i).toLowerCase(Locale.ROOT).replace('ё','е');if(a.length()>length&&t.contains(a)){best=key;length=a.length();}}
        }
        return best==null?null:"product_icons/"+best;
    }
    private static JSONObject byId(JSONArray array,int id){
        if(array!=null)for(int i=0;i<array.length();i++){JSONObject r=array.optJSONObject(i);if(r!=null&&r.optInt("id")==id)return r;}
        return null;
    }
    private static JSONArray normalize(JSONArray raw,JSONArray previous,JSONObject files)throws Exception{
        JSONArray result=new JSONArray();Set<Integer> ids=new HashSet<>();Set<String> steps=new HashSet<>();
        if(raw.length()==0||raw.length()>999)throw new IOException("recipe count");
        for(int i=0;i<raw.length();i++){
            JSONObject src=raw.getJSONObject(i);int id=src.getInt("id");
            if(id<1||id>=1000||!ids.add(id))throw new IOException("recipe ID");
            JSONObject old=byId(previous,id);if(old==null)old=byId(bundled,id);
            String md=src.getString("markdown");
            JSONObject r=new JSONObject(src.toString());
            r.put("sourceMarkdown",md);r.put("groups",src.getJSONArray("stepGroups"));
            boolean unchanged=old!=null&&md.equals(old.optString("sourceMarkdown"));
            JSONArray ingredients=src.optJSONArray("ingredients");
            if(ingredients==null&&unchanged&&!IngredientChoices.present(src))ingredients=old.getJSONArray("ingredients");
            if(ingredients==null||ingredients.length()==0)throw new IOException("structured ingredients needed for "+id);
            for(int j=0;j<ingredients.length();j++){JSONObject p=ingredients.getJSONObject(j);if(p.getString("name").trim().isEmpty())throw new IOException("ingredient");p.getString("quantity");p.getString("group");}
            r.put("ingredients",ingredients);
            // Reject before committing any new snapshot; v1 does not inherit stale metadata.
            IngredientChoices.validate(r,key->files.has("recipes/product-icons/"+key+".webp"));
            JSONArray notes=src.optJSONArray("notes");
            if(notes==null&&unchanged)notes=old.optJSONArray("notes");
            if(notes==null)notes=new JSONArray();
            r.put("notes",notes);
            for(String key:new String[]{"title","category","cookingTime","catalogLabel","catalogIcon","yieldLabel","difficulty","recipeTip"})if(src.getString(key).trim().isEmpty())throw new IOException(key);
            src.getInt("basePortions");
            JSONArray groups=r.getJSONArray("groups");if(groups.length()==0)throw new IOException("groups");
            String num=String.format(Locale.ROOT,"%03d",id);
            for(int g=0;g<groups.length();g++){
                JSONArray ss=groups.getJSONObject(g).getJSONArray("steps");if(ss.length()==0)throw new IOException("steps");
                for(int j=0;j<ss.length();j++){
                    JSONObject step=ss.getJSONObject(j);String sid=step.getString("id");
                    if(!sid.matches(id+"-[0-9A-Za-z-]+")||!steps.add(sid))throw new IOException("step ID");
                    step.getString("text");step.getString("title");
                    String path=step.optString("image","");
                    if(!step.isNull("image")&&!path.isEmpty()){
                        if(!path.equals("recipes/images/"+num+"/"+sid+".webp")||!files.has(path))throw new IOException("missing step image");
                    }else if(id>=11)throw new IOException("missing step image");
                    JSONArray timers=step.getJSONArray("timers");for(int k=0;k<timers.length();k++){JSONObject timer=timers.getJSONObject(k);int lo=timer.getInt("minSeconds"),hi=timer.getInt("maxSeconds");if(lo<=0||hi<lo)throw new IOException("timer");}
                }
            }
            if(id>=11){
                String photo="recipes/photos/"+num+".webp", still="recipes/ingredients/"+num+".webp";
                if(!photo.equals(src.optString("dishImage"))||!still.equals(src.optString("ingredientImage"))||!files.has(photo)||!files.has(still))throw new IOException("missing recipe artwork");
            }
            result.put(r);
        }
        if(previous!=null)for(int i=0;i<previous.length();i++){int id=previous.getJSONObject(i).getInt("id");if(id<1000&&!ids.contains(id))throw new IOException("recipe deletion requires migration");}
        return result;
    }
    private static void update(Context c)throws Exception{
        byte[] bytes=download(MANIFEST,2*1024*1024);JSONObject m=json(bytes);
        if(m.getInt("schema")!=1)throw new IOException("schema");
        String ref=m.getString("ref"),version=hash(bytes);if(!sha(ref))throw new IOException("ref");
        JSONObject old=current;if(old!=null&&version.equals(old.optString("version")))return;
        JSONObject files=m.getJSONObject("files"),rules=m.getJSONObject("iconRules"),art=new JSONObject();
        if(files.length()>5000)throw new IOException("file count");
        long total=0;
        for(Iterator<String> it=files.keys();it.hasNext();){
            String p=it.next();JSONObject x=files.getJSONObject(p);long n=x.getLong("size");
            if(!sha(x.getString("sha"))||n<1||n>MAX_FILE||(total+=n)>MAX_TOTAL)throw new IOException("file limits");
            if(!p.equals("data.json"))asset(p);
        }
        JSONObject data=files.getJSONObject("data.json");byte[] content=download(BASE+ref+"/data.json",data.getLong("size"));
        if(!data.getString("sha").equals(hash(content)))throw new IOException("recipe hash");
        JSONArray recipes=normalize(new JSONArray(new String(content,StandardCharsets.UTF_8)),old==null?bundled:old.getJSONArray("recipes"),files);
        for(Iterator<String> it=rules.keys();it.hasNext();){
            String k=it.next();JSONArray aliases=rules.getJSONArray(k);
            if(!k.matches("[a-z][a-z0-9_]{0,63}")||!files.has("recipes/product-icons/"+k+".webp")||aliases.length()==0)throw new IOException("icon registry");
            for(int j=0;j<aliases.length();j++)if(aliases.getString(j).trim().isEmpty())throw new IOException("alias");
        }
        File dir=new File(root(c),"blobs");if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException("cache directory");
        for(Iterator<String> it=files.keys();it.hasNext();){
            String p=it.next();if(p.equals("data.json"))continue;
            JSONObject x=files.getJSONObject(p);String h=x.getString("sha"),target=asset(p);long n=x.getLong("size");
            JSONObject prior=old==null?null:old.getJSONObject("art").optJSONObject(target);
            boolean embedded=prior!=null&&h.equals(prior.optString("sha"))&&prior.optBoolean("bundled");
            if(!embedded&&!validBlob(c,h,n)){
                embedded=sameAsset(c,target,h,n);
                if(!embedded){
                    byte[] image=download(BASE+ref+"/"+p,n);
                    if(!h.equals(hash(image))||image.length<12||!new String(image,0,4,StandardCharsets.US_ASCII).equals("RIFF")||!new String(image,8,4,StandardCharsets.US_ASCII).equals("WEBP"))throw new IOException("image hash/format "+p);
                    android.graphics.BitmapFactory.Options options=new android.graphics.BitmapFactory.Options();options.inJustDecodeBounds=true;android.graphics.BitmapFactory.decodeByteArray(image,0,image.length,options);
                    if(options.outWidth<1||options.outHeight<1||(long)options.outWidth*options.outHeight>20_000_000L)throw new IOException("image dimensions");
                    AtomicFile file=new AtomicFile(blob(c,h));FileOutputStream stream=file.startWrite();
                    try{stream.write(image);file.finishWrite(stream);}catch(Exception e){file.failWrite(stream);throw e;}
                }
            }
            art.put(target,new JSONObject().put("sha",h).put("size",n).put("bundled",embedded));
        }
        JSONObject next=new JSONObject().put("version",version).put("apkVersion",apkVersion(c)).put("recipes",recipes).put("art",art).put("iconRules",rules);
        AtomicFile file=state(c);FileOutputStream stream=file.startWrite();
        try{stream.write(next.toString().getBytes(StandardCharsets.UTF_8));file.finishWrite(stream);}catch(Exception e){file.failWrite(stream);throw e;}
        current=next;
        // Only discard obsolete blobs after committing the complete new snapshot.
        Set<String> keep=new HashSet<>();for(Iterator<String> it=art.keys();it.hasNext();)keep.add(art.getJSONObject(it.next()).getString("sha"));
        File[] stored=dir.listFiles();if(stored!=null)for(File f:stored)if(sha(f.getName())&&!keep.contains(f.getName()))f.delete();
    }
}
