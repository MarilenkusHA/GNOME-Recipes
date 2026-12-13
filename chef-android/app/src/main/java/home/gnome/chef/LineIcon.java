package home.gnome.chef;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.View;

final class LineIcon extends View {
    private final String name;
    private int level;
    static LineIcon difficulty(Context context,String label){
        LineIcon icon=new LineIcon(context,"difficulty",0xff52690d);
        icon.level=ChefDifficulty.level(label);return icon;
    }
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

    LineIcon(Context context, String name, int color) {
        super(context);
        this.name = name;
        paint.setColor(color);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(1.65f);
        paint.setStrokeJoin(Paint.Join.ROUND);
        paint.setStrokeCap(Paint.Cap.ROUND);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    private void line(Canvas canvas, float... points) {
        Path path = new Path();
        path.moveTo(points[0], points[1]);
        for (int i = 2; i < points.length; i += 2) path.lineTo(points[i], points[i + 1]);
        canvas.drawPath(path, paint);
    }

    @Override protected void onDraw(Canvas canvas) {
        float size = Math.min(getWidth(), getHeight());
        canvas.save();
        canvas.translate((getWidth() - size) / 2, (getHeight() - size) / 2);
        canvas.scale(size / 24, size / 24);
        switch (name) {
            case "home":
                line(canvas, 2, 11, 12, 3, 22, 11, 21, 11, 21, 22, 15, 22, 15, 15, 9, 15, 9, 22, 3, 22, 3, 11);
                break;
            case "homeFilled":
                paint.setStyle(Paint.Style.FILL);
                line(canvas, 2, 11, 12, 3, 22, 11, 21, 11, 21, 22, 15, 22, 15, 15, 9, 15, 9, 22, 3, 22, 3, 11);
                paint.setStyle(Paint.Style.STROKE);
                break;
            case "sort":
                line(canvas, 7, 21, 7, 4, 3, 8);
                line(canvas, 7, 4, 11, 8);
                line(canvas, 17, 3, 17, 20, 13, 16);
                line(canvas, 17, 20, 21, 16);
                break;
            case "leaf":
                canvas.drawOval(5, 3, 12, 17, paint);
                canvas.drawOval(12, 5, 19, 17, paint);
                line(canvas, 12, 22, 12, 12, 8, 8);
                line(canvas, 12, 14, 16, 10);
                break;
            case "bolt":
                line(canvas, 14, 2, 5, 14, 11, 14, 9, 22, 19, 10, 13, 10, 14, 2);
                break;
            case "pastry":
                canvas.drawArc(4, 3, 20, 15, 180, 180, false, paint);
                line(canvas, 4, 10, 20, 10, 17, 21, 7, 21, 4, 10);
                line(canvas, 10, 13, 11, 18);
                line(canvas, 14, 13, 13, 18);
                break;
            case "oven":
                canvas.drawRoundRect(3, 3, 21, 22, 3, 3, paint);
                canvas.drawRoundRect(6, 10, 18, 19, 1, 1, paint);
                line(canvas, 7, 7, 9, 7);
                line(canvas, 15, 7, 17, 7);
                break;
            case "bread":
                canvas.drawRoundRect(3, 6, 21, 20, 4, 4, paint);
                line(canvas, 8, 11, 10, 8);
                line(canvas, 13, 11, 15, 8);
                break;
            case "pasta":
                canvas.drawArc(3, 6, 21, 21, 0, 180, false, paint);
                line(canvas, 2, 14, 22, 14);
                canvas.drawArc(5, 4, 14, 14, 195, 160, false, paint);
                canvas.drawArc(10, 7, 20, 16, 200, 125, false, paint);
                break;
            case "calculator":
                canvas.drawRoundRect(5, 2, 19, 22, 2, 2, paint);
                line(canvas, 8, 7, 16, 7);
                for (int y=11;y<=18;y+=3) {
                    canvas.drawPoint(9,y,paint);
                    canvas.drawPoint(15,y,paint);
                }
                break;
            case "filters":
                line(canvas, 3, 6, 8, 6);
                line(canvas, 12, 6, 21, 6);
                line(canvas, 3, 12, 15, 12);
                line(canvas, 19, 12, 21, 12);
                line(canvas, 3, 18, 8, 18);
                line(canvas, 12, 18, 21, 18);
                canvas.drawCircle(10, 6, 2, paint);
                canvas.drawCircle(17, 12, 2, paint);
                canvas.drawCircle(10, 18, 2, paint);
                break;
            case "share":
                canvas.drawCircle(5,12,3,paint);canvas.drawCircle(19,5,3,paint);canvas.drawCircle(19,19,3,paint);
                line(canvas,8,11,16,6);line(canvas,8,13,16,18);
                break;
            case "bagCheck":
                line(canvas,5,8,19,8,21,22,3,22,5,8);canvas.drawArc(8,1,16,13,180,180,false,paint);
                line(canvas,8,15,11,18,16,12);
                break;
            case "tomato":
                canvas.drawOval(3,6,21,22,paint);line(canvas,12,7,9,2,12,5,16,2,14,7,20,7);break;
            case "steak":
                canvas.drawOval(2,5,22,19,paint);canvas.drawOval(6,8,12,16,paint);line(canvas,14,9,18,12,14,15);break;
            case "milkJar":
                canvas.drawRoundRect(5,7,19,22,2,2,paint);canvas.drawRoundRect(7,2,17,7,1,1,paint);line(canvas,5,11,19,11);break;
            case "wheat":
                line(canvas,5,22,18,3);canvas.drawOval(6,4,12,11,paint);canvas.drawOval(12,10,19,15,paint);canvas.drawOval(3,10,9,17,paint);canvas.drawOval(15,2,21,9,paint);break;
            case "journalCheck":
                canvas.drawRoundRect(4,5,20,22,2,2,paint);canvas.drawRoundRect(8,2,16,7,1,1,paint);line(canvas,7,11,9,13,12,10);line(canvas,14,12,17,12);line(canvas,7,17,9,19,12,16);line(canvas,14,18,17,18);break;
            case "stopwatch":
                canvas.drawCircle(12,14,8,paint);line(canvas,9,2,15,2);line(canvas,12,2,12,6);line(canvas,18,5,21,8);line(canvas,12,14,15,10);break;
            case "family":
                canvas.drawCircle(9,7,4,paint);canvas.drawCircle(18,9,3,paint);canvas.drawRoundRect(2,13,16,22,3,3,paint);line(canvas,17,14,20,14,23,17,23,22,18,22);break;
            case "download":
                line(canvas,12,2,12,16,7,11);line(canvas,12,16,17,11);line(canvas,3,15,3,22,21,22,21,15);break;
            case "export":
                line(canvas,12,16,12,2,7,7);line(canvas,12,2,17,7);line(canvas,3,10,3,22,21,22,21,10);break;
            case "swap":
                line(canvas,3,7,21,7,16,2);line(canvas,21,7,16,12);line(canvas,21,17,3,17,8,12);line(canvas,3,17,8,22);break;
            case "info":
                canvas.drawCircle(12,12,9,paint);canvas.drawPoint(12,7,paint);line(canvas,12,11,12,17);break;
            case "basket":
                line(canvas, 3, 10, 6, 21, 18, 21, 21, 10, 3, 10);
                canvas.drawArc(6, 2, 18, 17, 185, 170, false, paint);
                line(canvas, 9, 13, 10, 18);
                line(canvas, 15, 13, 14, 18);
                break;
            case "pot":
                canvas.drawRoundRect(4, 10, 20, 21, 3, 3, paint);
                canvas.drawArc(4, 6, 20, 14, 180, 180, false, paint);
                line(canvas, 10, 6, 10, 3, 14, 3, 14, 6);
                line(canvas, 1, 13, 4, 13);
                line(canvas, 20, 13, 23, 13);
                break;
            case "chevron":
                line(canvas, 8, 4, 16, 12, 8, 20);
                break;
            case "pause":
                canvas.drawRoundRect(6,4,9,20,1,1,paint);
                canvas.drawRoundRect(15,4,18,20,1,1,paint);
                break;
            case "play":
                paint.setStyle(Paint.Style.FILL);
                line(canvas, 7, 4, 20, 12, 7, 20, 7, 4);
                paint.setStyle(Paint.Style.STROKE);
                break;
            case "star":
                paint.setStyle(Paint.Style.FILL);
                line(canvas, 12, 1, 15, 8, 23, 9, 17, 14, 19, 22, 12, 18, 5, 22, 7, 14, 1, 9, 9, 8, 12, 1);
                paint.setStyle(Paint.Style.STROKE);
                break;
            case "lightbulb": {
                Path bulb=new Path();
                bulb.moveTo(9,17);bulb.lineTo(9,15);
                bulb.cubicTo(9,13,5,12,5,8);
                bulb.cubicTo(5,0,19,0,19,8);
                bulb.cubicTo(19,12,15,13,15,15);bulb.lineTo(15,17);
                bulb.close();canvas.drawPath(bulb,paint);
                line(canvas,9,20,15,20);line(canvas,11,22,13,22);
                line(canvas,10,9,12,12,14,9);
                break;
            }
            case "volume":
                line(canvas,3,9,7,9,12,4,12,20,7,15,3,15,3,9);
                canvas.drawArc(9,7,20,17,-65,130,false,paint);
                canvas.drawArc(8,3,24,21,-65,130,false,paint);
                break;
            case "sun":
                canvas.drawCircle(12, 12, 4.5f, paint);
                for (int angle=0;angle<360;angle+=45) {
                    canvas.save();
                    canvas.rotate(angle,12,12);
                    line(canvas,12,2,12,5);
                    canvas.restore();
                }
                break;
            case "moon":
                Path moon=new Path();
                moon.moveTo(15,3);
                moon.cubicTo(5,1,1,11,5,17);
                moon.cubicTo(9,24,19,21,21,16);
                moon.cubicTo(12,18,8,7,15,3);
                paint.setStyle(Paint.Style.FILL);
                canvas.drawPath(moon,paint);
                paint.setStyle(Paint.Style.STROKE);
                line(canvas,17,7,21,7);
                line(canvas,19,5,19,9);
                break;
            case "catalog":
                canvas.drawRoundRect(6, 12, 18, 22, 2, 2, paint);
                Path hat = new Path();
                hat.moveTo(6, 16);
                hat.cubicTo(-1, 16, 1, 6, 6, 7);
                hat.cubicTo(8, 1, 16, 1, 18, 7);
                hat.cubicTo(24, 6, 25, 16, 18, 16);
                canvas.drawPath(hat, paint);
                line(canvas, 6, 18, 18, 18);
                break;
            case "plan":
                canvas.drawRoundRect(3, 5, 21, 22, 2, 2, paint);
                line(canvas, 3, 10, 21, 10);
                line(canvas, 7, 2, 7, 7);
                line(canvas, 17, 2, 17, 7);
                line(canvas, 8, 16, 11, 19, 16, 14);
                break;
            case "shopping":
                line(canvas, 1, 3, 4, 3, 8, 16, 19, 16, 22, 7, 6, 7);
                canvas.drawCircle(9, 21, 1.4f, paint);
                canvas.drawCircle(18, 21, 1.4f, paint);
                break;
            case "profile":
                canvas.drawCircle(12, 7, 4, paint);
                canvas.drawRoundRect(4, 14, 20, 22, 3, 3, paint);
                break;
            case "heart":
                Path heart = new Path();
                heart.moveTo(12, 21);
                heart.cubicTo(10, 19, 2, 14, 2, 8);
                heart.cubicTo(2, 3, 8, 2, 12, 7);
                heart.cubicTo(16, 2, 22, 3, 22, 8);
                heart.cubicTo(22, 14, 14, 19, 12, 21);
                canvas.drawPath(heart, paint);
                break;
            case "search":
                canvas.drawCircle(10, 10, 6, paint);
                line(canvas, 15, 15, 21, 21);
                break;
            case "bell":
                Path bell = new Path();
                bell.moveTo(5, 10);
                bell.cubicTo(5, 2, 19, 2, 19, 10);
                bell.lineTo(19, 15);
                bell.lineTo(21, 18);
                bell.lineTo(3, 18);
                bell.lineTo(5, 15);
                bell.close();
                canvas.drawPath(bell, paint);
                canvas.drawArc(9, 16, 15, 22, 15, 150, false, paint);
                break;
            case "bookmark":
                line(canvas,6,3,18,3,18,21,12,16,6,21,6,3);
                break;
            case "arrowRight":
                line(canvas,3,12,21,12,14,5);
                line(canvas,21,12,14,19);
                break;
            case "difficulty":
                paint.setStyle(Paint.Style.FILL);
                for(int i=0;i<3;i++){
                    paint.setColor(i<level?0xff506a0d:0xffbfd18b);
                    canvas.drawRoundRect(1+8*i,14-6*i,7+8*i,22,1.4f,1.4f,paint);
                }
                break;
            case "planMore":
                paint.setStyle(Paint.Style.FILL);
                for(int x=5;x<=19;x+=7)canvas.drawCircle(x,12,2,paint);
                break;
            case "planAdd":
            case "planClose":
            case "planPlusCircle":
                if(name.equals("planPlusCircle"))canvas.drawCircle(12,12,10,paint);
                if(name.equals("planClose"))canvas.rotate(45,12,12);
                paint.setStrokeWidth(2.2f);
                float inset=name.equals("planPlusCircle")?7:5;
                line(canvas,12,inset,12,24-inset);line(canvas,inset,12,24-inset,12);
                break;
            case "recipePencil":
                line(canvas,3,21,4,16,16,4,20,8,8,20,3,21);
                line(canvas,13,7,17,11);
                break;
            case "recipeClock":
                canvas.drawCircle(12,12,10,paint);
                line(canvas,12,5,12,12,16,12);
                break;
            case "recipeLoaf":
                paint.setStyle(Paint.Style.FILL);
                paint.setColor(0xffb77131);canvas.drawOval(0,6,24,20,paint);
                paint.setColor(0xffffd78c);canvas.drawOval(0,4,24,18,paint);
                paint.setColor(0xff754018);paint.setStyle(Paint.Style.STROKE);
                paint.setStrokeWidth(1.2f);canvas.drawOval(0,4,24,18,paint);
                paint.setStyle(Paint.Style.FILL);
                for(int x=6;x<=18;x+=6)canvas.drawCircle(x,11,.95f,paint);
                for(int x=9;x<=15;x+=6){canvas.drawCircle(x,8,.95f,paint);canvas.drawCircle(x,14,.95f,paint);}
                break;
            case "note":
                canvas.drawRoundRect(4,3,20,21,2,2,paint);
                line(canvas,8,8,16,8);
                line(canvas,8,12,16,12);
                line(canvas,8,16,13,16);
                break;
            case "back":
                line(canvas, 15, 4, 7, 12, 15, 20);
                break;
            case "check":
                line(canvas, 4, 12, 9, 17, 20, 6);
                break;
            default:
                canvas.drawCircle(12, 13, 8, paint);
                line(canvas, 9, 2, 15, 2);
                line(canvas, 12, 2, 12, 5);
                line(canvas, 12, 13, 16, 9);
        }
        canvas.restore();
    }
}
