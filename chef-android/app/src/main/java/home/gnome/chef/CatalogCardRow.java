package home.gnome.chef;

import android.content.Context;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;

/** Measure natural card heights before equalizing real cards, including incomplete rows. */
final class CatalogCardRow extends LinearLayout {
    CatalogCardRow(Context context) {
        super(context);
        setOrientation(HORIZONTAL);
        setBaselineAligned(false);
    }

    @Override protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
        // Real cards use WRAP_CONTENT, so a lone card establishes the row's height.
        // Zero-height, weighted placeholders reserve column width only.
        super.onMeasure(widthMeasureSpec, heightMeasureSpec);
        for (int i = 0; i < getChildCount(); i++) {
            View child = getChildAt(i);
            LayoutParams params = (LayoutParams) child.getLayoutParams();
            if (child.getVisibility() == GONE || params.height != ViewGroup.LayoutParams.WRAP_CONTENT) continue;
            int height = Math.max(0, getMeasuredHeight() - getPaddingTop() - getPaddingBottom()
                    - params.topMargin - params.bottomMargin);
            if (child.getMeasuredHeight() != height) {
                child.measure(MeasureSpec.makeMeasureSpec(child.getMeasuredWidth(), MeasureSpec.EXACTLY),
                        MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY));
            }
        }
    }
}
