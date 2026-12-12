package home.gnome.chef;

import android.content.Context;
import android.graphics.*;
import android.view.View;

/** A single moving leaf. The view below this one is already the correct live page. */
final class NotebookCurl extends View {
    private static final int COLS=64, ROWS=20, N=(COLS+1)*(ROWS+1);
    private final Bitmap face, paper;
    private final boolean reverse;
    private final float spine;
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private final Paint penumbra=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path edge=new Path();
    private final Bitmap softness=Bitmap.createBitmap(128,2,Bitmap.Config.ARGB_8888);
    private final float[] cast=new float[4*(ROWS+1)], contact=new float[4*(ROWS+1)];
    private final float[] front=new float[N*2], verso=new float[N*2];
    private final int[] light=new int[N], warm=new int[N];
    private final RectF rect=new RectF();
    private float progress, grip;

    NotebookCurl(Context context,Bitmap face,Bitmap paper,boolean reverse,float spine){
        super(context);
        this.face=face;this.paper=paper;this.reverse=reverse;this.spine=spine;
        for(int i=0;i<128;i++){
            float x=(i-63.5f)/63.5f;
            int shade=Color.argb(Math.round(84*(float)Math.exp(-5*x*x)),81,40,9);
            softness.setPixel(i,0,shade);softness.setPixel(i,1,shade);
        }
        penumbra.setFilterBitmap(true);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }
    void position(float amount,float y){
        progress=Math.max(0,Math.min(1,amount));
        grip=Math.max(0,Math.min(1,y));
        invalidate();
    }
    private static void shadowRow(float[] mesh,int row,float x,float y,float width){
        int i=4*row;
        mesh[i]=x-width;mesh[i+1]=y;mesh[i+2]=x+width;mesh[i+3]=y;
    }
    @Override protected void onDraw(Canvas c){
        float w=getWidth(),h=getHeight(),span=w-spine;
        float t=reverse?1-progress:progress;
        if(t>=1||span<=0||h<=0)return;
        if(t<=0){rect.set(0,0,w,h);c.drawBitmap(face,null,rect,ink);return;}
        float wave=(float)Math.sin(Math.PI*t);
        float tilt=(grip-.5f)*.78f;
        edge.rewind();
        int n=0;
        for(int j=0;j<=ROWS;j++){
            float v=j/(float)ROWS,y=h*v;
            // Each horizontal strip wraps without stretching around its own cylinder.
            float f=Math.max(0,Math.min(1,t+wave*tilt*(v-.5f)));
            float r=span*(.078f+.038f*(1-Math.abs(grip-v)))*(float)Math.sin(Math.PI*f);
            float start=spine+span*(1-f);
            float rim=start+r;
            // Lift the grabbed corner inward. Perspective is strongest at the free edge.
            float dy=(.5f-v)*.32f+(.5f-grip)*.37f;
            float rimY=y+dy*r;
            shadowRow(cast,j,rim,y,span*(.035f+.122f*wave));
            for(int i=0;i<=COLS;i++,n++){
                float x=w*i/COLS;
                float arc=Math.max(0,x-start);
                float a=Math.min((float)Math.PI,arc/Math.max(.001f,r));
                float sin=0,cos=1;
                if(a>=Math.PI)cos=-1;
                else if(a>0){sin=(float)Math.sin(a);cos=(float)Math.cos(a);}
                float z=r*(1-cos);
                float px=arc==0?x:start+r*sin-Math.max(0,arc-(float)Math.PI*r);
                float py=y+dy*z;
                // Split at the silhouette. Neither pass depends on triangle winding
                // or on the order in which the GPU blends overlapping triangles.
                boolean back=cos<0;
                front[n*2]=back?rim:px;front[n*2+1]=back?rimY:py;
                verso[n*2]=back?px:rim;verso[n*2+1]=back?py:rimY;
                int shade=Math.round(255-62*sin*sin);
                light[n]=Color.rgb(shade,shade,shade);
                int tone=Math.round(239-49*sin*sin+34*Math.max(0,1-Math.abs(a-2.36f)*2.8f));
                warm[n]=Color.rgb(tone,tone-5,tone-13);
                if(i==COLS){
                    if(j==0)edge.moveTo(px,py);else edge.lineTo(px,py);
                    shadowRow(contact,j,px,py,span*(.014f+.079f*wave));
                }
            }
        }
        c.save();c.clipRect(spine,0,w,h);
        penumbra.setAlpha(Math.round(wave*255));
        c.drawBitmapMesh(softness,1,ROWS,cast,0,null,0,penumbra);
        c.drawBitmapMesh(face,COLS,ROWS,front,0,light,0,ink);
        c.drawBitmapMesh(softness,1,ROWS,contact,0,null,0,penumbra);
        c.drawBitmapMesh(paper,COLS,ROWS,verso,0,warm,0,ink);
        penumbra.setColor(Color.argb(Math.round(180*wave),255,242,202));
        penumbra.setStyle(Paint.Style.STROKE);
        penumbra.setStrokeWidth(Math.max(1,w*.002f));c.drawPath(edge,penumbra);
        penumbra.setStyle(Paint.Style.FILL);penumbra.setColor(Color.WHITE);
        c.restore();
    }
}
