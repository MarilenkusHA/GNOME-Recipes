package home.gnome.chef;

import android.content.Context;
import android.graphics.*;
import android.graphics.drawable.Drawable;
import android.view.View;

/** Two original poses with a separately drawn watch, hinged cover and hanging chain. */
final class PocketWatchView extends View {
    private final Drawable still,waiting;
    private final Paint brush=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path chain=new Path();
    private boolean active;
    private long began=-1;
    PocketWatchView(Context c,Drawable still,Drawable waiting){
        super(c);this.still=still;this.waiting=waiting;
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }
    void update(boolean running,boolean launch){
        if(!launch&&running==active)return;
        active=running;
        // A resume, redraw or rotation must not replay the launch gesture.
        began=PhotoTimerState.animateWatch(launch,running,animationsEnabled())?android.os.SystemClock.uptimeMillis():-1;
        invalidate();
    }
    private boolean animationsEnabled(){
        if(android.os.Build.VERSION.SDK_INT>=26)return android.animation.ValueAnimator.areAnimatorsEnabled();
        return android.provider.Settings.Global.getFloat(getContext().getContentResolver(),android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,1f)>0f;
    }
    private void pose(Canvas c,Drawable d,int alpha){
        if(d==null||alpha==0)return;
        d.setBounds(0,0,1024,1536);d.setAlpha(alpha);d.draw(c);
    }
    private static float unit(float x){return Math.max(0,Math.min(1,x));}
    @Override protected void onDraw(Canvas c){
        float s=Math.min(getWidth()/1024f,getHeight()/1536f);
        c.save();c.translate((getWidth()-1024*s)/2,(getHeight()-1536*s)/2);c.scale(s,s);
        long now=android.os.SystemClock.uptimeMillis();
        float t=began<0||!animationsEnabled()?1:unit((now-began)/1050f);
        if(t>=1){
            pose(c,active&&waiting!=null?waiting:still,255);c.restore();return;
        }
        float blend=unit((t-.53f)/.32f);
        pose(c,still,Math.round((1-blend)*255));pose(c,waiting,Math.round(blend*255));
        float a=unit(t/.82f),u=a*a*(3-2*a);
        float x=596+239*u+68*(float)Math.sin(Math.PI*u), y=1030-455*u;
        float r=76+unit(t*5)*12;
        int layer=c.saveLayerAlpha(0,0,1024,1536,(int)(255*unit(t*8)*unit((1-t)*5)));
        brush.setStyle(Paint.Style.STROKE);brush.setStrokeCap(Paint.Cap.ROUND);
        chain.reset();chain.moveTo(642,930);chain.quadTo(920,1100-192*u,x,y+64);
        brush.setStrokeWidth(15);brush.setColor(0xff7e4715);c.drawPath(chain,brush);
        brush.setStrokeWidth(7);brush.setColor(0xffffcf59);c.drawPath(chain,brush);
        c.translate(x,y);c.rotate(-24*(float)Math.sin(Math.PI*u));
        brush.setStrokeWidth(13);brush.setColor(0xff985318);c.drawCircle(0,-r-15,19,brush);
        brush.setStyle(Paint.Style.FILL);c.drawCircle(0,0,r+8,brush);
        brush.setColor(0xffefb440);c.drawCircle(0,0,r,brush);
        brush.setColor(0xfffff1cf);c.drawCircle(0,0,r-12,brush);
        brush.setColor(0xff562e16);brush.setStrokeWidth(6);
        for(int i=0;i<12;i++){c.drawLine(0,16-r,0,25-r,brush);c.rotate(30);}
        brush.setStrokeWidth(9);c.drawLine(0,0,36,-26,brush);c.drawLine(0,0,-12,-45,brush);
        float lid=r*(float)Math.cos(unit(t/.68f)*1.92);
        brush.setColor(0xffb8701d);
        float hinge=r*.78f;
        c.drawOval(-r,hinge-Math.max(0,2*lid),r,hinge-Math.min(0,2*lid),brush);
        brush.setColor(0xffffcd64);
        c.drawOval(8-r,hinge-Math.max(0,1.9f*lid),r-8,hinge-Math.min(0,1.9f*lid),brush);
        c.restoreToCount(layer);c.restore();postInvalidateOnAnimation();
    }
}
