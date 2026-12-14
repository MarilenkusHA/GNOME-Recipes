package home.gnome.chef;

import android.graphics.*;
import android.graphics.drawable.Drawable;
import android.view.View;

/** Glazed ceramic surface. The outline provides the native shadow; the rim is painted inside it. */
final class ChefRelief extends Drawable {
    private final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect=new RectF();
    private final float unit,radius;
    private final boolean green,round;
    private boolean down;
    private Shader face,rim,light;
    private ChefRelief(View v,boolean green,float radius,boolean round){
        unit=v.getResources().getDisplayMetrics().density;
        this.green=green;this.round=round;this.radius=radius*unit;
    }
    static void disc(View v,boolean green){
        v.setDuplicateParentStateEnabled(true);
        v.setBackground(new ChefRelief(v,green,0,true));
        lift(v,4);
    }
    static void card(View v,float radius){
        v.setBackground(new ChefRelief(v,false,radius,false));
        lift(v,3.5f);
    }
    static void lift(View v,float elevation){
        v.setElevation(v.getResources().getDisplayMetrics().density*elevation);
        if(android.os.Build.VERSION.SDK_INT>=28){
            v.setOutlineAmbientShadowColor(0xff75431b);
            v.setOutlineSpotShadowColor(0xff69380d);
        }
    }
    @Override public boolean isStateful(){return true;}
    @Override protected boolean onStateChange(int[] states){
        boolean pressed=false;
        for(int s:states)if(s==android.R.attr.state_pressed)pressed=true;
        if(pressed==down)return false;
        down=pressed;onBoundsChange(getBounds());invalidateSelf();return true;
    }
    @Override protected void onBoundsChange(Rect b){
        if(b.isEmpty())return;
        float h=b.height(),w=b.width();
        face=new LinearGradient(0,down?h:0,0,down?0:h,green?
            new int[]{0xffbbbf59,0xff8d9e29,0xff627711,0xff435509}:
            new int[]{0xfffffff5,0xfffff5dc,round?0xffffeabe:0xffffedc6,round?0xffdab071:0xfff2d394},
            new float[]{0,.25f,.82f,1},Shader.TileMode.CLAMP);
        rim=new LinearGradient(0,0,w*.32f,h,green?
            new int[]{0xffd5cd70,0xff879121,0xff465409}:
            new int[]{0xffe6bc71,0xffc48b37,0xffa76719},null,Shader.TileMode.CLAMP);
        light=new RadialGradient(w*.32f,h*.19f,Math.max(w,h)*.66f,
                green?0x50ffffbc:0xbfffffff,0x00ffffff,Shader.TileMode.CLAMP);
    }
    @Override public void getOutline(Outline o){
        if(round)o.setOval(getBounds());else o.setRoundRect(getBounds(),radius);
    }
    private void shape(Canvas c,float inset){
        rect.set(getBounds());rect.inset(inset,inset);
        if(round)c.drawOval(rect,p);else c.drawRoundRect(rect,radius-inset,radius-inset,p);
    }
    @Override public void draw(Canvas c){
        if(getBounds().isEmpty())return;
        p.setShader(rim);shape(c,0);
        p.setShader(face);shape(c,1.15f*unit);
        if(!down){p.setShader(light);shape(c,1.5f*unit);}
        p.setShader(null);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(unit);
        p.setColor(down?0x66815622:green?0x67fffba5:0xddfffef2);shape(c,2*unit);
        p.setStyle(Paint.Style.FILL);
    }
    @Override public void setAlpha(int a){p.setAlpha(a);invalidateSelf();}
    @Override public void setColorFilter(ColorFilter f){p.setColorFilter(f);invalidateSelf();}
    @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
}
