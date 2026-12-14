package home.gnome.chef;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;

/** Native TZ12 categories surface. No data writes or independent navigation. */
final class CategoriesPage {
    interface Open { void category(CategoriesPageRules.Match match); }
    private static final int INK=0xff4c2917,OLIVE=0xff52621b,GOLD=0xffbd8c3d;
    private final Context context;
    private final Art art;
    private final int width;
    private final float scale;
    private final CategoriesPageRules.State state;
    private final List<? extends CatalogPageRules.Entry<?>> entries;
    private final Open open;
    private EditText search;
    private LinearLayout results;
    CategoriesPage(Context context,Art art,int width,CategoriesPageRules.State state,
                   List<? extends CatalogPageRules.Entry<?>> entries,Open open){
        this.context=context;this.art=art;this.width=width;this.state=state;this.entries=entries;this.open=open;
        scale=context.getResources().getConfiguration().fontScale;
    }
    private int dp(float v){return Math.round(v*context.getResources().getDisplayMetrics().density);}
    private LinearLayout layout(boolean vertical){
        LinearLayout row=new LinearLayout(context);
        row.setOrientation(vertical?LinearLayout.VERTICAL:LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);row.setBaselineAligned(false);
        row.setClipChildren(false);row.setClipToPadding(false);return row;
    }
    private TextView text(String value,int sp,int style,int color,int gravity){
        TextView t=new TextView(context);t.setText(value);t.setTextSize(sp);
        t.setTypeface(Typeface.create("serif",style));t.setTextColor(color);t.setGravity(gravity);
        t.setIncludeFontPadding(true);return t;
    }
    private void append(LinearLayout parent,View child,int margin){
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(margin);parent.addView(child,p);
    }
    private void action(View v,String label,Runnable run){
        v.setContentDescription(label);v.setFocusable(true);v.setOnClickListener(x->run.run());
    }
    private View line(){
        View v=new View(context);v.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{GOLD,0xfffff8dd}));
        v.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);return v;
    }
    static ImageView olive(Art art,int width,boolean right){
        ImageView v=art.view("ui_v12/decor/timer_olive_corner",width*2);
        v.setScaleType(ImageView.ScaleType.FIT_CENTER);
        v.setScaleX(right?-1:1);v.setRotation(right?-23f:23f);
        v.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        return v;
    }
    private View heading(String title,int sp,int color,boolean leaves,boolean rules){
        LinearLayout row=layout(false);row.setGravity(Gravity.CENTER);
        boolean main=title.equals("Категории");
        TextView t=text(title,sp,Typeface.BOLD_ITALIC,color,Gravity.CENTER);
        t.setPadding(dp(6),dp(1),dp(6),dp(1));
        int available=dp(width)-Math.round(t.getPaint().measureText(title))-dp(14);
        int size=Math.min(dp(main?68:34),Math.max(dp(main?30:21),available/2));
        boolean lines=rules||(!main&&available>2*size+dp(18));
        if(lines)row.addView(line(),new LinearLayout.LayoutParams(0,dp(2),1));
        if(leaves)row.addView(main?olive(art,size,false):art.view("ui_v11/decor/heading_olive_left",size*2),new LinearLayout.LayoutParams(size,Math.round(size*.65f)));
        t.setMaxWidth(Math.max(dp(80),dp(width)-(leaves?2*size:0)-(lines?dp(18):0)));
        row.addView(t,new LinearLayout.LayoutParams(-2,-2));
        if(leaves)row.addView(main?olive(art,size,true):art.view("ui_v11/decor/heading_olive_right",size*2),new LinearLayout.LayoutParams(size,Math.round(size*.65f)));
        if(lines)row.addView(line(),new LinearLayout.LayoutParams(0,dp(2),1));
        return row;
    }
    void attach(LinearLayout body){
        body.setClipChildren(false);body.setClipToPadding(false);
        append(body,heading("Категории",width>=600?32:28,INK,true,false),3);
        LinearLayout box=layout(false);box.setMinimumHeight(dp(48));
        GradientDrawable inset=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xfff2dca6,0xfffff8e3,0xfffff1cf});
        inset.setCornerRadius(dp(20));inset.setStroke(dp(1),GOLD);box.setBackground(inset);ChefRelief.lift(box,2);
        box.setPadding(dp(10),0,dp(4),0);
        box.addView(new LineIcon(context,"search",OLIVE),new LinearLayout.LayoutParams(dp(23),dp(23)));
        LinearLayout.LayoutParams divider=new LinearLayout.LayoutParams(dp(1),dp(25));divider.leftMargin=dp(7);divider.rightMargin=dp(7);
        box.addView(line(),divider);
        search=new EditText(context);search.setTag("gnome-categories-search");search.setSingleLine(true);
        search.setTextSize(15);search.setTextColor(INK);search.setHintTextColor(0xff78563b);
        search.setBackgroundColor(Color.TRANSPARENT);search.setPadding(0,dp(8),0,dp(8));
        search.setInputType(android.text.InputType.TYPE_CLASS_TEXT);
        search.setTypeface(Typeface.create("serif",Typeface.NORMAL));
        search.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        search.setHint("Найти категорию или рецепт");search.setText(state.query);
        search.setContentDescription("Найти категорию или рецепт");
        box.addView(search,new LinearLayout.LayoutParams(0,-2,1));
        TextView clear=text("×",24,Typeface.BOLD,INK,Gravity.CENTER);clear.setMinimumHeight(dp(48));
        action(clear,"Очистить поиск",()->search.setText(""));
        box.addView(clear,new LinearLayout.LayoutParams(dp(48),-2));
        clear.setVisibility(state.query.isEmpty()?View.GONE:View.VISIBLE);
        append(body,box,7);
        results=layout(true);append(body,results,3);
        search.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int start,int count,int after){}
            public void onTextChanged(CharSequence s,int start,int before,int count){
                state.query=s.toString();clear.setVisibility(s.length()==0?View.GONE:View.VISIBLE);populate();
            }
            public void afterTextChanged(Editable s){}
        });
        search.setOnEditorActionListener((v,id,event)->{
            if(id!=android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH)return false;
            hideKeyboard();return true;
        });
        populate();
    }
    private void hideKeyboard(){
        InputMethodManager imm=(InputMethodManager)context.getSystemService(Context.INPUT_METHOD_SERVICE);
        if(imm!=null)imm.hideSoftInputFromWindow(search.getWindowToken(),0);
        search.clearFocus();
    }
    private void populate(){
        results.removeAllViews();
        List<CategoriesPageRules.Match> dishes=new ArrayList<>(),tools=new ArrayList<>();
        for(CategoriesPageRules.Match m:CategoriesPageRules.search(state.query,entries))
            (m.tile.equipment?tools:dishes).add(m);
        if(!dishes.isEmpty()){
            append(results,heading("Что приготовим?",19,OLIVE,false,true),4);
            grid(dishes,false);
        }
        if(!tools.isEmpty()){
            append(results,heading("Кухонная техника и посуда",18,OLIVE,true,false),10);
            grid(tools,true);
        }
        if(dishes.isEmpty()&&tools.isEmpty()){
            append(results,text("Ничего не нашли",18,Typeface.BOLD_ITALIC,INK,Gravity.CENTER),20);
            TextView reset=text("Очистить поиск",16,Typeface.BOLD,OLIVE,Gravity.CENTER);reset.setMinimumHeight(dp(48));
            ChefRelief.card(reset,14);action(reset,"Очистить поиск",()->search.setText(""));append(results,reset,10);
        }
    }
    private void grid(List<CategoriesPageRules.Match> matches,boolean equipment){
        int columns=CategoriesPageRules.columns(equipment,width,scale);
        int cardWidth=(width-(columns-1)*8)/columns;
        for(int i=0;i<CategoriesPageRules.slots(matches.size(),columns);i+=columns){
            LinearLayout row=layout(false);row.setGravity(Gravity.TOP);row.setClipChildren(false);row.setClipToPadding(false);
            for(int j=0;j<columns;j++){
                int index=i+j;boolean present=index<matches.size();
                View cell=present?tile(matches.get(index),equipment,cardWidth):new View(context);
                LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,present?-1:0,1);
                if(j>0)p.leftMargin=dp(8);row.addView(cell,p);
            }
            append(results,row,8);
        }
    }
    private View tile(CategoriesPageRules.Match match,boolean equipment,int cardWidth){
        LinearLayout card=layout(equipment);card.setGravity(equipment?Gravity.CENTER:Gravity.CENTER_VERTICAL);
        ChefRelief.card(card,14);card.setPadding(dp(5),dp(5),dp(5),dp(5));card.setMinimumHeight(dp(48));
        int size=equipment?Math.min(106,Math.max(58,cardWidth-18)):Math.min(112,Math.max(52,Math.round(cardWidth*(width<=350?.35f:.39f))));
        ImageView picture=art.view("categories/"+match.tile.key,dp(size));
        picture.setScaleType(ImageView.ScaleType.FIT_CENTER);
        card.addView(picture,new LinearLayout.LayoutParams(dp(size),dp(size)));
        TextView name=text(match.tile.label,equipment||width<=350?15:16,Typeface.BOLD,INK,equipment?Gravity.CENTER:Gravity.LEFT|Gravity.CENTER_VERTICAL);
        name.setTextLocale(new java.util.Locale("ru"));
        name.setBreakStrategy(android.text.Layout.BREAK_STRATEGY_HIGH_QUALITY);
        name.setHyphenationFrequency(android.text.Layout.HYPHENATION_FREQUENCY_NORMAL);
        name.setPadding(dp(equipment?1:5),0,dp(1),0);
        card.addView(name,equipment?new LinearLayout.LayoutParams(-1,-2):new LinearLayout.LayoutParams(0,-2,1));
        action(card,match.tile.label,()->{hideKeyboard();open.category(match);});return card;
    }
}
