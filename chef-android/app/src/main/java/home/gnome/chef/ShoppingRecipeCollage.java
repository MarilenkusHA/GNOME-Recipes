package home.gnome.chef;

import android.content.Context;
import android.graphics.*;
import android.view.View;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;

/** Paint photos into the measured transparent windows of the approved watercolor frame.
 * The original illustration is the final layer: no rectangular photo can obscure flowers.
 */
final class ShoppingRecipeCollage extends View {
    private static final float WIDTH=1774f, HEIGHT=887f;
    private static final int[][] WINDOWS={
        {530,115,499,112,149,168,119,177,102,194,96,212,141,495,157,580,164,595,175,605,189,604,199,595,209,609,223,616,362,592,368,586,310,542,296,517,342,526,389,554,415,581,425,581,446,573,430,536,431,505,467,537,487,568,503,566,509,556,491,529,511,530,522,536,528,526,520,511,521,498,525,495,534,499,539,494,538,477,544,479,555,471,554,481,560,489,548,501,553,514,542,529,555,554,570,551,576,545,576,284,553,144,547,131},
        {640,82,626,97,620,119,620,568,624,589,632,602,652,618,685,622,719,609,743,610,785,622,980,621,1006,608,1041,601,1068,604,1089,621,1111,620,1130,612,1145,594,1150,571,1148,114,1138,90,1126,79,1106,73,663,74},
        {1250,120,1233,136,1224,161,1189,332,1191,543,1199,549,1211,537,1209,519,1217,511,1217,493,1229,479,1239,494,1235,511,1246,530,1270,504,1289,493,1289,523,1273,565,1278,572,1313,579,1359,556,1397,553,1392,566,1368,589,1374,595,1538,626,1559,627,1574,622,1597,601,1606,575,1674,247,1677,213,1673,202,1651,183,1615,174,1283,116}
    };
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private final Path[] windows=new Path[3];
    private final RectF[] bounds=new RectF[3];
    private final Bitmap[] photos=new Bitmap[3];
    private final Bitmap frame;
    ShoppingRecipeCollage(Context context,List<Bitmap> images){
        super(context);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        Bitmap artwork=null;
        try(InputStream in=context.getAssets().open("shopping_recipe_frames.webp")){
            BitmapFactory.Options options=new BitmapFactory.Options();options.inSampleSize=2;
            artwork=BitmapFactory.decodeStream(in,null,options);
        }catch(IOException ignored){}
        frame=artwork;
        for(int i=0;i<3;i++){
            int[] p=WINDOWS[i];Path path=new Path();path.moveTo(p[0],p[1]);
            for(int j=2;j<p.length;j+=2)path.lineTo(p[j],p[j+1]);
            path.close();windows[i]=path;bounds[i]=new RectF();path.computeBounds(bounds[i],true);
        }
        // A lone dish belongs in the central window. Never duplicate a recipe to fill empty slots.
        if(images.size()==1)photos[1]=images.get(0);
        else if(images.size()==2){photos[0]=images.get(0);photos[1]=images.get(1);}
        else for(int i=0;i<Math.min(3,images.size());i++)photos[i]=images.get(i);
    }
    @Override protected void onDraw(Canvas canvas){
        super.onDraw(canvas);
        float scale=Math.min(getWidth()/WIDTH,getHeight()/HEIGHT);
        canvas.save();canvas.translate((getWidth()-WIDTH*scale)/2,(getHeight()-HEIGHT*scale)/2);
        canvas.scale(scale,scale);
        for(int i=0;i<3;i++){
            canvas.save();canvas.clipPath(windows[i]);
            paint.setColor(0xfffff8ee);canvas.drawRect(bounds[i],paint);
            Bitmap image=photos[i];
            if(image!=null){
                RectF b=bounds[i];float f=Math.max(b.width()/image.getWidth(),b.height()/image.getHeight());
                float w=image.getWidth()*f,h=image.getHeight()*f;
                canvas.drawBitmap(image,null,new RectF(b.centerX()-w/2,b.centerY()-h/2,b.centerX()+w/2,b.centerY()+h/2),paint);
            }
            canvas.restore();
        }
        if(frame!=null)canvas.drawBitmap(frame,null,new RectF(0,0,WIDTH,HEIGHT),paint);
        canvas.restore();
    }
}
