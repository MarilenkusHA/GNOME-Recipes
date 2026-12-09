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
