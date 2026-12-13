package home.gnome.chef;

import android.content.Context;
import android.graphics.*;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.FrameLayout;
import java.io.InputStream;

/** Approved body/button bitmaps; only display segments and control glyphs are drawn live. */
final class PhotoTimerView extends FrameLayout {
    private static final String DIR="art/photo_timers/";
    private final Bitmap shortActive,shortExpired,longActive,longExpired,buttonArt;
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private final Path path=new Path();
    private final View display,button;
    private String time="00:00";
    private CookingState.TimerPhase phase=CookingState.TimerPhase.IDLE;
    private boolean longBody;
    private int count=1,expired;
    PhotoTimerView(Context context,Runnable settings,Runnable control){
        super(context);setWillNotDraw(false);setClipChildren(false);
        // Software layer is confined to this small view, for its soft drop shadow.
        setLayerType(View.LAYER_TYPE_SOFTWARE,null);
        shortActive=load("timer_short_active.webp");shortExpired=load("timer_short_expired.webp");
        longActive=load("timer_long_active.webp");longExpired=load("timer_long_expired.webp");buttonArt=load("timer_button.webp");
        display=target(settings);button=target(control);
        addView(display,new LayoutParams(-1,-1));addView(button,new LayoutParams(-1,-1));
        display.setContentDescription("Настройки таймера");button.setContentDescription("Запустить таймер");
    }
    private Bitmap load(String file){
        try(InputStream in=getContext().getAssets().open(DIR+file)){return BitmapFactory.decodeStream(in);}
        catch(java.io.IOException e){return null;}
    }
    private View target(Runnable action){
        View v=new View(getContext()){
            @Override protected void drawableStateChanged(){super.drawableStateChanged();PhotoTimerView.this.invalidate();}
            @Override public void onInitializeAccessibilityNodeInfo(AccessibilityNodeInfo info){super.onInitializeAccessibilityNodeInfo(info);info.setClassName("android.widget.Button");}
        };
        v.setFocusable(true);v.setClickable(true);v.setOnClickListener(clicked->action.run());return v;
    }
    void update(String label,String value,CookingState.TimerPhase next,boolean longer,int pending,int ended){
        boolean geometryChanged=longBody!=longer;
        boolean changed=!time.equals(value)||phase!=next||geometryChanged||count!=pending||expired!=ended;
        time=value;phase=next;longBody=longer;count=pending;expired=ended;
        String action;
        switch(PhotoTimerState.action(next)){
            case START:action="Запустить";break;
            case PAUSE:action="Пауза";break;
            case RESUME:action="Продолжить";break;
            case ACKNOWLEDGE:action="Подтвердить завершение";break;
            default:action="Завершён";
        }
        String info=label+", "+value+(pending>1?", таймеров: "+pending:"")+(ended>0?", завершено: "+ended:"")+", настройки таймера";
        if(!info.contentEquals(display.getContentDescription()==null?"":display.getContentDescription()))display.setContentDescription(info);
        String description=action+" — "+label;
        if(!description.contentEquals(button.getContentDescription()==null?"":button.getContentDescription()))button.setContentDescription(description);
        button.setEnabled(PhotoTimerState.action(next)!=PhotoTimerState.Action.NONE);
        if(geometryChanged)requestLayout();if(changed)invalidate();
    }
    private int touchWidth(int w){return PhotoTimerState.buttonTouchWidth(w,getResources().getDisplayMetrics().density,longBody);}
    @Override protected void onMeasure(int ws,int hs){
        super.onMeasure(ws,hs);
        int w=getMeasuredWidth(),h=getMeasuredHeight(),touch=touchWidth(w);
        display.measure(MeasureSpec.makeMeasureSpec(w-touch,MeasureSpec.EXACTLY),MeasureSpec.makeMeasureSpec(h,MeasureSpec.EXACTLY));
        button.measure(MeasureSpec.makeMeasureSpec(touch,MeasureSpec.EXACTLY),MeasureSpec.makeMeasureSpec(h,MeasureSpec.EXACTLY));
    }
    @Override protected void onLayout(boolean changed,int l,int t,int r,int b){
        int w=r-l,h=b-t,split=w-touchWidth(w);
        display.layout(0,0,split,h);button.layout(split,0,w,h);
    }
    private void polygon(Canvas c,float... xy){
        path.reset();path.moveTo(xy[0],xy[1]);for(int i=2;i<xy.length;i+=2)path.lineTo(xy[i],xy[i+1]);path.close();c.drawPath(path,ink);
    }
    private void horizontalSegment(Canvas c,float y){polygon(c,2,y,14,y,16,y+2,14,y+4,2,y+4,0,y+2);}
    private void verticalSegment(Canvas c,float x,float y){polygon(c,x,y+2,x+2,y,x+4,y+2,x+4,y+9,x+2,y+11,x,y+9);}
    private void digit(Canvas c,int value,int color){
        int bits=PhotoTimerState.SEGMENTS[value];
        for(int i=0;i<7;i++){
            // Unlit segments remain faintly visible as on a real LCD.
            ink.setColor((bits&(1<<i))!=0?color:0x147e854e);
            switch(i){
                case 0:horizontalSegment(c,0);break;
                case 1:verticalSegment(c,12,3);break;
                case 2:verticalSegment(c,12,15);break;
                case 3:horizontalSegment(c,25);break;
                case 4:verticalSegment(c,0,15);break;
                case 5:verticalSegment(c,0,3);break;
                case 6:horizontalSegment(c,12.5f);break;
            }
        }
    }
    private void digits(Canvas c,RectF box,int color){
        float units=0;for(int i=0;i<time.length();i++)units+=time.charAt(i)==':'?6:16;
        units+=Math.max(0,time.length()-1)*2.8f;
        float scale=Math.min(box.width()/units,box.height()/29f);
        c.save();c.translate(box.centerX()-units*scale/2,box.centerY()-29*scale/2);c.scale(scale,scale);
        for(int i=0;i<time.length();i++){
            char ch=time.charAt(i);
            if(ch==':'){ink.setColor(color);c.drawRoundRect(1,7,5,11,1,1,ink);c.drawRoundRect(1,18,5,22,1,1,ink);c.translate(8.8f,0);}
            else if(ch>='0'&&ch<='9'){digit(c,ch-'0',color);c.translate(18.8f,0);}
        }
        c.restore();
    }
    @Override protected void onDraw(Canvas c){
        super.onDraw(c);
        boolean ended=phase==CookingState.TimerPhase.EXPIRED;
        Bitmap body=longBody?(ended?longExpired:longActive):(ended?shortExpired:shortActive);
        float ratio=longBody?907f/233:584f/230;
        float w=Math.min(getWidth(),getHeight()*ratio),h=w/ratio,x=(getWidth()-w)/2,y=(getHeight()-h)/2;
        if(w<=0||h<=0)return;
        RectF frame=new RectF(x,y,x+w,y+h);
        if(body!=null){
            ink.setColor(0x27000000);ink.setShadowLayer(Math.max(1,h*.055f),0,h*.035f,0x64000000);
            c.drawRoundRect(x+w*.025f,y+h*.06f,x+w*.975f,y+h*.94f,h*.23f,h*.23f,ink);ink.clearShadowLayer();
            ink.setAlpha(255);c.drawBitmap(body,null,frame,ink);
        }
        int color=ended?0xffffca65:phase==CookingState.TimerPhase.PAUSED?0xffc8c0a3:0xfffff5d9;
        RectF lcd=new RectF(x+w*(longBody?.080f:.105f),y+h*.275f,x+w*(longBody?.745f:.645f),y+h*.725f);
        digits(c,lcd,color);
        float cx=x+w*(longBody?.861f:.800f),cy=y+h*.50f;
        float bh=h*.57f,bw=bh*190f/181;
        boolean pressed=button.isPressed();float inset=pressed?bh*.035f:0;
        if(buttonArt!=null){ink.setAlpha(255);c.drawBitmap(buttonArt,null,new RectF(cx-bw/2+inset,cy-bh/2+inset+(pressed?h*.016f:0),cx+bw/2-inset,cy+bh/2-inset+(pressed?h*.016f:0)),ink);}
        float glyph=h*.115f;if(pressed)cy+=h*.018f;
        ink.setColor(Color.WHITE);
        switch(PhotoTimerState.action(phase)){
            case PAUSE:
                c.drawRoundRect(cx-glyph*.84f,cy-glyph,cx-glyph*.23f,cy+glyph,glyph*.12f,glyph*.12f,ink);
                c.drawRoundRect(cx+glyph*.23f,cy-glyph,cx+glyph*.84f,cy+glyph,glyph*.12f,glyph*.12f,ink);break;
            case ACKNOWLEDGE:
                ink.setStyle(Paint.Style.STROKE);ink.setStrokeWidth(glyph*.43f);ink.setStrokeCap(Paint.Cap.ROUND);ink.setStrokeJoin(Paint.Join.ROUND);
                path.reset();path.moveTo(cx-glyph,cy);path.lineTo(cx-glyph*.30f,cy+glyph*.68f);path.lineTo(cx+glyph,cy-glyph*.68f);c.drawPath(path,ink);ink.setStyle(Paint.Style.FILL);break;
            case START:case RESUME:
                polygon(c,cx-glyph*.65f,cy-glyph,cx+glyph,cy,cx-glyph*.65f,cy+glyph);break;
            default:break;
        }
        if(count>1){
            float radius=Math.max(5,h*.115f),bx=x+w*.045f+radius,by=y+h*.125f;
            ink.setColor(expired>0?0xffa34020:0xfff7e6bd);c.drawCircle(bx,by,radius,ink);
            ink.setColor(expired>0?Color.WHITE:0xff493720);ink.setTypeface(Typeface.DEFAULT_BOLD);ink.setTextSize(radius*1.35f);ink.setTextAlign(Paint.Align.CENTER);
            c.drawText(count>99?"99+":String.valueOf(count),bx,by-(ink.ascent()+ink.descent())/2,ink);ink.setTextAlign(Paint.Align.LEFT);
        }
    }
}
