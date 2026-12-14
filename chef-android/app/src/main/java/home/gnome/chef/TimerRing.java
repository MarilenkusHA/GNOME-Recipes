package home.gnome.chef;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.view.View;

final class TimerRing extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final int active, track;
    private int percent;

    TimerRing(Context context, int active, int track) {
        super(context);
        this.active = active;
        this.track = track;
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setTypeface(Typeface.create("serif", Typeface.BOLD));
        paint.setTextAlign(Paint.Align.CENTER);
    }

    void setPercent(int value) {
        if (value == percent && getContentDescription() != null) return;
        percent = value;
        setContentDescription("Осталось " + percent + "%");
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        float size = Math.min(getWidth(), getHeight());
        float stroke = size * .075f;
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(stroke);
        paint.setColor(track);
        canvas.drawCircle(size / 2, size / 2, size / 2 - stroke, paint);
        paint.setColor(active);
        canvas.drawArc(stroke, stroke, size - stroke, size - stroke, -90, 3.6f * percent, false, paint);
        paint.setStyle(Paint.Style.FILL);
        paint.setTextSize(size * .24f);
        canvas.drawText(percent + "%", size / 2, (size - paint.ascent() - paint.descent()) / 2, paint);
    }
}
