package home.gnome.chef;

import android.content.Context;
import android.graphics.*;
import android.view.View;
import java.io.*;

/** Draw directly from the 512px atlas cells. Keep digits at native device resolution. */
final class LiveClock extends View {
    private static Bitmap atlas;
    static Bitmap art(Context c){
        if(atlas==null)try(InputStream in=c.getAssets().open("timer95/sprites.png")){
            atlas=BitmapFactory.decodeStream(in);
        }catch(IOException missing){return null;}
        return atlas;
    }
    static Bitmap cell(Context c,int index){
        Bitmap a=art(c);
        return a==null?null:Bitmap.createBitmap(a,(index%3)*512,index/3*512,512,512);
    }
    private final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private final Rect src=new Rect();
    private final RectF dst=new RectF();
    private String digits="";
    private int state=-1,count;
    LiveClock(Context c){super(c);setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);}
    void bind(TimerAlarm.Entry e,int size){
        String time=LiveRules.time(e.left);
        if(time.equals(digits)&&state==e.state&&size==count)return;
        if(state!=e.state){
            animate().cancel();setRotation(0);
            if(e.state==0&&(android.os.Build.VERSION.SDK_INT<26||android.animation.ValueAnimator.areAnimatorsEnabled())){
                android.view.animation.RotateAnimation shake=new android.view.animation.RotateAnimation(-7,7,1,.5f,1,.5f);
                shake.setDuration(140);shake.setRepeatMode(2);shake.setRepeatCount(5);startAnimation(shake);
            }else clearAnimation();
        }
        digits=time;state=e.state;count=size;invalidate();
    }
    private void drawPart(Canvas c,int x,int y,int w,int h,float l,float t,float width){
        src.set(x,y,x+w,y+h);dst.set(l,t,l+width,t+width*h/w);
        if(atlas!=null)c.drawBitmap(atlas,src,dst,p);
    }
    @Override protected void onDraw(Canvas c){
        art(getContext());
        float w=getWidth(),h=getHeight();
        if(state<=1){
            float side=Math.min(w,h);
            drawPart(c,1024,0,512,512,(w-side)/2,(h-side)/2,side);
        }else{
            float scale=Math.min(w/512,h/280),x=(w-512*scale)/2,y=(h-280*scale)/2;
            drawPart(c,512,150,512,280,x,y,512*scale);
            boolean paused=state==LiveRules.PAUSE;
            p.setTypeface(Typeface.create(Typeface.MONOSPACE,Typeface.BOLD));p.setTextAlign(Paint.Align.CENTER);
            p.setTextSize(115*scale);p.setColor(0xff20290d);
            p.setTextScaleX(Math.min(1,(paused?271:330)*scale/p.measureText(digits)));
            c.drawText(digits,x+(paused?222:254)*scale,y+101*scale-(p.ascent()+p.descent())/2,p);
            p.setTextScaleX(1);
            if(paused)drawPart(c,1148,600,263,322,x+361*scale,y+66*scale,57*scale);
        }
        if(count>1){
            float r=h*.235f;
            p.setColor(0xff627915);c.drawCircle(w-r,r,r,p);
            p.setColor(Color.WHITE);p.setTextAlign(Paint.Align.CENTER);p.setTextSize(r*(count>9?.82f:1.35f));
            c.drawText(count>99?"99+":String.valueOf(count),w-r,r-(p.ascent()+p.descent())/2,p);
        }
    }
}
