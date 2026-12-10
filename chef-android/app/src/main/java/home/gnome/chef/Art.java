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
        int target=Math.max(64,size*2);
        String key=path+":"+target;
        Bitmap image=cache.get(key);
        if(image==null){
            try{
                BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;
                try(InputStream in=context.getAssets().open("art/"+path+".webp")){BitmapFactory.decodeStream(in,null,opts);}
                opts.inJustDecodeBounds=false;opts.inSampleSize=1;
                while(Math.max(opts.outWidth,opts.outHeight)/(opts.inSampleSize*2)>=target)opts.inSampleSize*=2;
                try(InputStream in=context.getAssets().open("art/"+path+".webp")){image=BitmapFactory.decodeStream(in,null,opts);}
                if(image!=null)cache.put(key,image);
            }catch(java.io.IOException ignored){}
        }
        view.setImageBitmap(image);
        return view;
    }
    static String recipe(org.json.JSONObject r){
        String t=r.optString("title").toLowerCase(java.util.Locale.ROOT);
        if(t.contains("кревет"))return "categories/pasta";
        if(t.contains("свинин")||t.contains("рёбра")||t.contains("курин"))return "categories/meat";
        if(t.contains("маньтоу"))return "categories/steamer";
        if(t.contains("сковород"))return "categories/frying_pan";
        return category(r.optString("category"));
    }
    static String ingredient(String value){
        String t=value.toLowerCase(java.util.Locale.ROOT).replace('ё','е');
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
