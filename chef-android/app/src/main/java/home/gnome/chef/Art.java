package home.gnome.chef;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.LruCache;
import android.widget.ImageView;
import java.io.InputStream;

final class Art {
    private final Context context;
    private final boolean ready;
    private final LruCache<String,Bitmap> cache=new LruCache<String,Bitmap>(16*1024*1024){
        @Override protected int sizeOf(String key,Bitmap value){return value.getAllocationByteCount();}
    };
    Art(Context c){
        context=c;
        boolean present=false;
        try(InputStream ignored=c.getAssets().open("art/manifest.json")){present=true;}catch(java.io.IOException ignored){}
        ready=present;
    }
    boolean ready(){return ready;}
    ImageView view(String path,int size){
        ImageView view=new ImageView(context);
        view.setScaleType(ImageView.ScaleType.FIT_CENTER);
        view.setImportantForAccessibility(android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        if(!ready)return view;
        String asset="art/"+path+(path.startsWith("photos/")?".img":".webp");
        int target=Math.max(64,size*2);
        String key=RecipeSync.version()+":"+path+":"+target;
        Bitmap image=cache.get(key);
        if(image==null){
            try{
                BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;
                try(InputStream in=RecipeSync.open(context,asset)){BitmapFactory.decodeStream(in,null,opts);}
                opts.inJustDecodeBounds=false;opts.inSampleSize=1;
                while(Math.max(opts.outWidth,opts.outHeight)/(opts.inSampleSize*2)>=target)opts.inSampleSize*=2;
                try(InputStream in=RecipeSync.open(context,asset)){image=BitmapFactory.decodeStream(in,null,opts);}
                if(image!=null)cache.put(key,image);
            }catch(java.io.IOException ignored){}
        }
        if(image==null&&path.startsWith("photos/"))return view("kitchen/cookbook",size);
        view.setImageBitmap(image);
        return view;
    }
    ImageView catalogHeaderSide(boolean right,int size) {
        ImageView view=view("decor/catalog_header",size);
        if (view.getDrawable() instanceof android.graphics.drawable.BitmapDrawable) {
            Bitmap image=((android.graphics.drawable.BitmapDrawable)view.getDrawable()).getBitmap();
            // The master has transparent padding and a transparent title area.
            int start=Math.round(image.getWidth()*(right?.504f:.122f));
            int end=Math.round(image.getWidth()*(right?.878f:.447f));
            int top=Math.round(image.getHeight()*.08f);
            int bottom=Math.round(image.getHeight()*.95f);
            view.setImageBitmap(Bitmap.createBitmap(image,start,top,end-start,bottom-top));
        }
        return view;
    }

    ImageView portrait(String path,int size,float visibleHeight){
        ImageView view=view(path,size);
        if (view.getDrawable() instanceof android.graphics.drawable.BitmapDrawable) {
            Bitmap original=((android.graphics.drawable.BitmapDrawable)view.getDrawable()).getBitmap();
            Bitmap crop=Bitmap.createBitmap(original,0,0,original.getWidth(),
                    Math.max(1,Math.round(original.getHeight()*visibleHeight)));
            view.setImageBitmap(crop);
        }
        return view;
    }

    boolean exists(String path) {
        try (InputStream ignored=RecipeSync.open(context,"art/"+path+".webp")) {
            return true;
        } catch (java.io.IOException ignored) {
            return false;
        }
    }

    static String recipe(org.json.JSONObject r){return "photos/"+r.optInt("id");}
    static String ingredient(String value){
        String dynamic=RecipeSync.productIcon(value);if(dynamic!=null)return dynamic;
        String t=value.toLowerCase(java.util.Locale.ROOT).replace('ё','е');
        String[][] additions={
            {"mayonnaise","майонез"},{"roe","икр"},{"crab_sticks","крабов"},{"nori","нори"}
        };
        for(String[] r:additions)for(int i=1;i<r.length;i++)if(t.contains(r[i]))return "product_icons/"+r[0];
        String[][] rules={
            {"soy_sauce","соев"},{"teriyaki","терияки"},{"tomato_paste","томатная паст"},{"sour_cream","сметан"},{"cottage_cheese","творог","рикотт"},{"cheese","сыр","пармезан"},{"butter","сливочное масло"},{"vegetable_oil","растительное масло"},{"cream","сливки"},{"milk","молок"},{"yeast","дрожж"},{"flour","мук"},{"sugar","сахар"},{"salt","соль"},{"eggs","яйц","яйко"},{"garlic","чеснок"},{"onion","лук"},{"potato","картоф"},{"tomato","помидор","томат"},{"carrot","морков"},{"greens","зелень","петруш","укроп","базилик"},{"mushrooms","гриб"},{"pork","свинин","свиные","карбонат"},{"beef","говядин"},{"chicken","курин","грудк"},{"fish","рыб","лосос"},{"shrimp","кревет"},{"rice","рис"},{"water","вода"},{"dry_pasta","паста","макарон","лапша"},{"honey","мед"},{"mustard","горчиц"},{"prunes","чернослив"},{"walnuts","орех"},{"lemon","лимон"},{"spices","перец","паприк","кориц","ванилин","разрыхлитель","специ"}
        };
        for(String[] r:rules)for(int i=1;i<r.length;i++)if(t.contains(r[i]))return "ingredients/"+r[0];
        if(t.equals("масло"))return "ingredients/butter";
        return "kitchen/vegetable_basket";
    }
    static String category(String value){
        switch(value){
            case "Хлебопечка":return "categories/bread_maker";
            case "Выпечка":return "categories/baking";
            case "Аэрогриль":return "categories/air_fryer";
            case "Паста и лапша":return "categories/pasta";
            default:return "categories/main_dishes";
        }
    }
}
