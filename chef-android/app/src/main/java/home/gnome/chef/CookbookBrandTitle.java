package home.gnome.chef;

import android.content.Context;
import android.graphics.*;
import android.view.View;

/** Localized title on top of the original shared 4:1 watercolor artwork. */
final class CookbookBrandTitle extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    CookbookBrandTitle(Context context) {
        super(context);
        setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        setContentDescription("Кулинарная книга Гнома");
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
    }
    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float scale = Math.min(getWidth() / 2508f, getHeight() / 627f);
        if (scale <= 0f) return;
        canvas.save();
        canvas.translate((getWidth() - 2508f * scale) / 2f, (getHeight() - 627f * scale) / 2f);
        canvas.scale(scale, scale);
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new LinearGradient(0, 117, 0, 340, 0xfffff5df, 0xfffff8e6, Shader.TileMode.CLAMP));
        paint.setMaskFilter(new BlurMaskFilter(7f, BlurMaskFilter.Blur.NORMAL));
        canvas.drawRoundRect(995, 117, 1517, 340, 14, 14, paint);
        paint.setMaskFilter(null);
        paint.setShader(null);
        paint.setColor(0xff4a5027);
        paint.setTypeface(Typeface.create("serif", Typeface.BOLD));
        paint.setTextSize(78f);
        paint.setTextAlign(Paint.Align.CENTER);
        line(canvas, "Кулинарная", 207f);
        line(canvas, "книга Гнома", 300f);
        canvas.restore();
    }
    private void line(Canvas canvas, String text, float y) {
        paint.setTextScaleX(1f);
        float width = paint.measureText(text);
        if (width > 0) paint.setTextScaleX(475f / width);
        canvas.drawText(text, 1254f, y, paint);
    }
}
