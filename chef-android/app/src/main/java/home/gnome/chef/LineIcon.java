package home.gnome.chef;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.View;

final class LineIcon extends View {
    private final String name;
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
