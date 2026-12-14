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
    private boolean resumeDisplay;
    void setDisplaySettings(Runnable action){display.setOnLongClickListener(v->{action.run();return true;});}
    void setResumeDisplay(boolean value){resumeDisplay=value;}
    private boolean longBody;
    private final boolean panel;
    private int count=1,expired;
    PhotoTimerView(Context context,Runnable settings,Runnable control){this(context,settings,control,false);}
    PhotoTimerView(Context context,Runnable settings,Runnable control,boolean panel){
        super(context);this.panel=panel;setWillNotDraw(false);setClipChildren(false);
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
        String info=label+", "+value+(pending>1?", таймеров: "+pending:"")+(ended>0?", завершено: "+ended:"")+(resumeDisplay?", продолжить приготовление, удерживайте для настроек":", настройки таймера");
        if(!info.contentEquals(display.getContentDescription()==null?"":display.getContentDescription()))display.setContentDescription(info);
        String description=action+" — "+label;
        if(!description.contentEquals(button.getContentDescription()==null?"":button.getContentDescription()))button.setContentDescription(description);
        button.setEnabled(PhotoTimerState.action(next)!=PhotoTimerState.Action.NONE);
        if(geometryChanged)requestLayout();if(changed)invalidate();
    }
    private float density(){return getResources().getDisplayMetrics().density;}
    private float fontScale(){return getResources().getConfiguration().fontScale;}
    private int touchWidth(int w){return panel?Math.min(w,Math.round(CookingPanelRules.controls(Math.round(w/density()),fontScale())*density())):PhotoTimerState.buttonTouchWidth(w,density(),longBody);}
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
        if(panel){drawPanel(c);return;}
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

    // The approved short/long artwork contains a separate golden LCD bezel.
    // Crop only that complete bezel (not digits or the outer control recess), and scale uniformly.
    private void drawPanel(Canvas c){
        float den=density(),w=getWidth(),h=getHeight(),action=touchWidth(getWidth()),split=w-action;
        boolean ended=phase==CookingState.TimerPhase.EXPIRED;
        Bitmap body=longBody?(ended?longExpired:longActive):(ended?shortExpired:shortActive);
        if(body!=null&&split>0&&h>0){
            Rect source=longBody?new Rect(50,43,702,192):new Rect(45,42,395,190);
            float scale=Math.min(Math.max(1,split-5*den)/source.width(),Math.max(1,h-8*den)/source.height());
            float fw=source.width()*scale,fh=source.height()*scale;
            RectF frame=new RectF((split-fw)/2,(h-fh)/2,(split+fw)/2,(h+fh)/2);
            ink.setColor(0x25000000);ink.setShadowLayer(2*den,0,1.5f*den,0x70000000);
            c.drawRoundRect(frame,fh*.14f,fh*.14f,ink);ink.clearShadowLayer();
            ink.setAlpha(255);c.drawBitmap(body,source,frame,ink);
            RectF lcd=new RectF(frame.left+fw*.045f,frame.top+fh*.19f,frame.right-fw*.045f,frame.bottom-fh*.18f);
            digits(c,lcd,ended?0xffffca65:phase==CookingState.TimerPhase.PAUSED?0xffc8c0a3:0xfffff5d9);
            // Retain the multi-timer count; the display remains the settings target.
            if(count>1){
                float radius=Math.min(8*den,Math.max(4*den,fh*.14f));
                float cx=frame.left+radius*.85f,cy=frame.top+radius*.65f;
                ink.setColor(expired>0?0xffa34020:0xfff7e6bd);c.drawCircle(cx,cy,radius,ink);
                panelText(c,count>99?"99+":String.valueOf(count),cx,cy,radius*(count>9?.95f:1.35f),expired>0?Color.WHITE:0xff493720);
            }
        }
        if(action<=0||h<=0)return;
        float center=split+action/2,cy=h/2,base=Math.min(48*den,Math.min(action-4*den,h-4*den));
        PhotoTimerState.Action kind=PhotoTimerState.action(phase);
        boolean stacked=CookingPanelRules.stackedControl(Math.round(action/den),fontScale());
        if(kind==PhotoTimerState.Action.START){
            float bh=Math.min(43*den,h-8*den),bw=action-5*den;
            RectF dest=new RectF(center-bw/2,cy-bh/2,center+bw/2,cy+bh/2);
            panelButton(c,dest);
            String label="Запустить";float textSize=Math.min(14*den*fontScale(),bh*.38f);
            ink.setTypeface(Typeface.create("serif",Typeface.BOLD));ink.setTextSize(textSize);
            float max=bw-22*den;if(ink.measureText(label)>max)ink.setTextSize(textSize*Math.max(0.1f,max)/ink.measureText(label));
            float tw=ink.measureText(label),gx=center-(tw+13*den)/2+4*den;
            panelGlyph(c,kind,gx,cy,Math.min(7*den,bh*.17f));
            panelText(c,label,gx+8*den+tw/2,cy,ink.getTextSize(),Color.WHITE);
            return;
        }
        if(kind==PhotoTimerState.Action.ACKNOWLEDGE){
            float radius;
            if(stacked){
                float text=Math.min(Math.min(14*den*fontScale(),h*.17f),(action-4*den)/4f);
                panelText(c,"Время",center,h*.13f,text,0xffa03722);
                panelText(c,"вышло!",center,h*.13f+text*1.04f,text,0xffa03722);
                radius=Math.min(base*.45f,h*.26f);cy=h*.71f;
            }else{
                radius=Math.min(base*.45f,h*.33f);float tx=split+(action-2*radius-5*den)/2;
                float size=Math.min(14*den*fontScale(),(action-2*radius-8*den)/3.7f);
                panelText(c,"Время",tx,cy-size*.56f,size,0xffa03722);
                panelText(c,"вышло!",tx,cy+size*.56f,size,0xffa03722);
                center=split+action-radius-3*den;
            }
            ink.setColor(0xffad762a);c.drawCircle(center,cy,radius,ink);
            ink.setShader(new LinearGradient(center,cy-radius,center,cy+radius,new int[]{0xffa9b94e,0xff78931c,0xff4a630c},null,Shader.TileMode.CLAMP));
            c.drawCircle(center,cy,Math.max(1,radius-1.6f*den),ink);ink.setShader(null);
            panelGlyph(c,kind,center,cy,radius*.46f);return;
        }
        if(kind==PhotoTimerState.Action.PAUSE||kind==PhotoTimerState.Action.RESUME){
            float side=Math.min(base,46*den);
            panelButton(c,new RectF(center-side/2,cy-side/2,center+side/2,cy+side/2));
            panelGlyph(c,kind,center,cy,side*.19f);
        }
    }
    private void panelText(Canvas c,String value,float x,float y,float size,int color){
        ink.setTypeface(Typeface.create("serif",color==0xffa03722?Typeface.BOLD_ITALIC:Typeface.BOLD));ink.setTextSize(Math.max(1,size));ink.setColor(color);
        ink.setTextAlign(Paint.Align.CENTER);c.drawText(value,x,y-(ink.ascent()+ink.descent())/2,ink);ink.setTextAlign(Paint.Align.LEFT);
    }
    private void panelButton(Canvas c,RectF target){
        if(buttonArt==null||target.width()<=0||target.height()<=0)return;
        // Three-slice horizontal rendering preserves the original corner relief.
        float inset=button.isPressed()?1.5f*density():0;target.inset(inset,inset);
        int bw=buttonArt.getWidth(),bh=buttonArt.getHeight(),edge=bw/3;
        float corner=Math.min(target.width()/2,target.height()*edge/bh);
        ink.setAlpha(255);
        c.drawBitmap(buttonArt,new Rect(0,0,edge,bh),new RectF(target.left,target.top,target.left+corner,target.bottom),ink);
        c.drawBitmap(buttonArt,new Rect(edge,0,bw-edge,bh),new RectF(target.left+corner,target.top,target.right-corner,target.bottom),ink);
        c.drawBitmap(buttonArt,new Rect(bw-edge,0,bw,bh),new RectF(target.right-corner,target.top,target.right,target.bottom),ink);
    }
    private void panelGlyph(Canvas c,PhotoTimerState.Action action,float cx,float cy,float glyph){
        ink.setColor(Color.WHITE);
        switch(action){
            case PAUSE:
                c.drawRoundRect(cx-glyph*.84f,cy-glyph,cx-glyph*.23f,cy+glyph,glyph*.12f,glyph*.12f,ink);
                c.drawRoundRect(cx+glyph*.23f,cy-glyph,cx+glyph*.84f,cy+glyph,glyph*.12f,glyph*.12f,ink);break;
            case ACKNOWLEDGE:
                ink.setStyle(Paint.Style.STROKE);ink.setStrokeWidth(glyph*.43f);ink.setStrokeCap(Paint.Cap.ROUND);ink.setStrokeJoin(Paint.Join.ROUND);
                path.reset();path.moveTo(cx-glyph,cy);path.lineTo(cx-glyph*.30f,cy+glyph*.68f);path.lineTo(cx+glyph,cy-glyph*.68f);
                c.drawPath(path,ink);ink.setStyle(Paint.Style.FILL);break;
            case START:case RESUME:polygon(c,cx-glyph*.65f,cy-glyph,cx+glyph,cy,cx-glyph*.65f,cy+glyph);break;
            default:break;
        }
    }
}
