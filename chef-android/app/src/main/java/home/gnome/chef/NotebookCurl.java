package home.gnome.chef;

import android.content.Context;
import android.graphics.*;
import android.view.View;

/** A single moving leaf. The view below this one is already the correct live page. */
final class NotebookCurl extends View {
    private static final int COLS=80, ROWS=24, N=(COLS+1)*(ROWS+1);
    private final Bitmap face, paper;
    private final boolean reverse;
    private final float spine;
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private final Paint penumbra=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path crest=new Path(), edge=new Path();
    private final float[] front=new float[N*2], verso=new float[N*2];
    private final int[] light=new int[N], warm=new int[N];
    private final RectF rect=new RectF();
    private float progress, grip;

    NotebookCurl(Context context,Bitmap face,Bitmap paper,boolean reverse,float spine){
        super(context);
        this.face=face;this.paper=paper;this.reverse=reverse;this.spine=spine;
        penumbra.setStyle(Paint.Style.STROKE);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }
    void position(float amount,float y){
        progress=Math.max(0,Math.min(1,amount));
        grip=Math.max(0,Math.min(1,y));
        invalidate();
    }
    private void shadow(Canvas c,Path p,float size,float strength){
        for(int i=10;i>0;i--){
            penumbra.setStrokeWidth(size*i*.2f);
            penumbra.setColor(Color.argb(Math.round(strength*(13-i)),75,40,9));
            c.drawPath(p,penumbra);
        }
    }
    @Override protected void onDraw(Canvas c){
        float w=getWidth(),h=getHeight(),span=w-spine;
        float t=reverse?1-progress:progress;
        if(t>=1||span<=0||h<=0)return;
        if(t<=0){rect.set(0,0,w,h);c.drawBitmap(face,null,rect,ink);return;}
        float wave=(float)Math.sin(Math.PI*t);
        float tilt=(grip-.5f)*.60f;
        crest.rewind();edge.rewind();
        int n=0;
        for(int j=0;j<=ROWS;j++){
            float v=j/(float)ROWS,y=h*v;
            // Each horizontal strip wraps without stretching around its own cylinder.
            float f=Math.max(0,Math.min(1,t+wave*tilt*(v-.5f)));
            float r=span*(.105f+.045f*(1-Math.abs(grip-v)))*(float)Math.sin(Math.PI*f);
            float start=spine+span*(1-f);
            float rim=start+r;
            float rimY=y+(y-grip*h)*r/(span*5);
            if(j==0)crest.moveTo(rim,rimY);else crest.lineTo(rim,rimY);
            for(int i=0;i<=COLS;i++,n++){
                float x=w*i/COLS;
                float arc=Math.max(0,x-start);
                float a=Math.min((float)Math.PI,arc/Math.max(.001f,r));
                float sin=(float)Math.sin(a),cos=(float)Math.cos(a);
                float z=r*(1-cos);
                float px=arc==0?x:start+r*sin-Math.max(0,arc-(float)Math.PI*r);
                float py=y+(y-grip*h)*z/(span*5);
                // Split at the silhouette. Neither pass depends on triangle winding
                // or on the order in which the GPU blends overlapping triangles.
                boolean back=cos<0;
                front[n*2]=back?rim:px;front[n*2+1]=back?rimY:py;
                verso[n*2]=back?px:rim;verso[n*2+1]=back?py:rimY;
                int shade=Math.round(255-62*sin*sin);
                light[n]=Color.rgb(shade,shade,shade);
                int tone=Math.round(241-46*sin*sin+13*(float)Math.exp(-30*(a-2.27f)*(a-2.27f)));
                warm[n]=Color.rgb(tone,tone-5,tone-13);
                if(i==COLS){if(j==0)edge.moveTo(px,py);else edge.lineTo(px,py);}
            }
        }
        c.save();c.clipRect(spine,0,w,h);
        shadow(c,crest,span*(.025f+.095f*wave),wave);
        c.drawBitmapMesh(face,COLS,ROWS,front,0,light,0,ink);
        shadow(c,edge,span*(.015f+.052f*wave),wave*.86f);
        c.drawBitmapMesh(paper,COLS,ROWS,verso,0,warm,0,ink);
        penumbra.setColor(Color.argb(Math.round(180*wave),255,242,202));
        penumbra.setStrokeWidth(Math.max(1,w*.002f));c.drawPath(edge,penumbra);
        c.restore();
    }
}
