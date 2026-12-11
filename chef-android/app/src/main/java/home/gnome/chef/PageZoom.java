package home.gnome.chef;

import android.content.Context;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.widget.FrameLayout;
import android.widget.ScrollView;

/** Visual zoom only: the child keeps its original measured width and height. */
final class PageZoom extends FrameLayout {
    private final View content;
    private final int slop;
    private boolean enabled, captured, pinch;
    private float scale=1f, tx, ty, downX, downY, lastX, lastY, span, centerX, centerY;
    private ScrollView scroll;
    PageZoom(Context context, View content, boolean enabled) {
        super(context);
        this.content=content;this.enabled=enabled;
        slop=ViewConfiguration.get(context).getScaledTouchSlop();
        setClipChildren(true);setClipToPadding(true);
        addView(content,new FrameLayout.LayoutParams(-1,-1));
        content.setPivotX(0);content.setPivotY(0);
    }
    void setScroll(ScrollView scroll){this.scroll=scroll;}
    void setZoomEnabled(boolean value){enabled=value;if(!value)reset();}
    boolean isZoomed(){return scale>1.001f;}
    void reset(){scale=1;tx=ty=0;apply();}
    private void apply(){
        tx=Math.max(getWidth()*(1-scale),Math.min(0,tx));
        ty=Math.max(getHeight()*(1-scale),Math.min(0,ty));
        content.setScaleX(scale);content.setScaleY(scale);
        content.setTranslationX(tx);content.setTranslationY(ty);
    }
    @Override protected void onSizeChanged(int w,int h,int oldw,int oldh){super.onSizeChanged(w,h,oldw,oldh);apply();}
    private void cancelChild(MotionEvent event){
        MotionEvent cancel=MotionEvent.obtain(event);cancel.setAction(MotionEvent.ACTION_CANCEL);
        super.dispatchTouchEvent(cancel);cancel.recycle();
    }
    private void startPinch(MotionEvent e){
        centerX=(e.getX(0)+e.getX(1))/2;centerY=(e.getY(0)+e.getY(1))/2;
        span=(float)Math.hypot(e.getX(1)-e.getX(0),e.getY(1)-e.getY(0));pinch=true;
    }
    @Override public boolean dispatchTouchEvent(MotionEvent e){
        if(!enabled)return super.dispatchTouchEvent(e);
        int action=e.getActionMasked();
        if(action==MotionEvent.ACTION_DOWN){
            captured=false;pinch=false;downX=lastX=e.getX();downY=lastY=e.getY();
            super.dispatchTouchEvent(e);return true;
        }
        if(action==MotionEvent.ACTION_POINTER_DOWN&&e.getPointerCount()>=2){
            if(!captured)cancelChild(e);
            captured=true;startPinch(e);return true;
        }
        if(action==MotionEvent.ACTION_MOVE&&e.getPointerCount()>=2){
            if(!captured){cancelChild(e);captured=true;}
            if(!pinch){startPinch(e);return true;}
            float x=(e.getX(0)+e.getX(1))/2,y=(e.getY(0)+e.getY(1))/2;
            float nextSpan=(float)Math.hypot(e.getX(1)-e.getX(0),e.getY(1)-e.getY(0));
            if(span>1&&nextSpan>1){
                float next=Math.max(1f,Math.min(4f,scale*nextSpan/span));
                float ratio=next/scale;
                tx=x-(centerX-tx)*ratio;ty=y-(centerY-ty)*ratio;scale=next;apply();
            }
            centerX=x;centerY=y;span=nextSpan;return true;
        }
        if(action==MotionEvent.ACTION_POINTER_UP&&captured){
            int remain=e.getActionIndex()==0?1:0;
            lastX=e.getX(remain);lastY=e.getY(remain);pinch=false;return true;
        }
        if(action==MotionEvent.ACTION_MOVE&&e.getPointerCount()==1){
            float x=e.getX(),y=e.getY();
            if(!captured&&isZoomed()&&Math.hypot(x-downX,y-downY)>slop){
                cancelChild(e);captured=true;
            }
            if(captured){
                if(isZoomed()){
                    tx+=x-lastX;ty+=y-lastY;float desired=ty;apply();
                    // At the viewport edge, continue scrolling the original page.
                    if(scroll!=null&&Math.abs(desired-ty)>1)scroll.scrollBy(0,Math.round((ty-desired)/scale));
                }
                lastX=x;lastY=y;return true;
            }
            lastX=x;lastY=y;
        }
        if(captured){
            if(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL){captured=false;pinch=false;}
            return true;
        }
        return super.dispatchTouchEvent(e);
    }
}
