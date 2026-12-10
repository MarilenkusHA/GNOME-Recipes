package home.gnome.chef;

import android.app.*;
import android.os.*;
import android.content.*;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import android.text.*;
import org.json.*;
import java.util.*;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private static final int CREAM=Color.rgb(250,241,229), PAPER=Color.rgb(255,248,238),
        INK=Color.rgb(52,60,38), ROSE=Color.rgb(185,111,97), OLIVE=Color.rgb(119,128,76),
        EDGE=Color.rgb(232,214,193);
    private JSONArray recipes;
    private Art art;
    private SharedPreferences prefs;
    private LinearLayout shell, body;
    private String screen="home", query="";
    private boolean favoritesOnly=false;
    private int recipeId=-1;
    private String timerKey="", focusStep="", categoryFilter="";
    private ScrollView scroll;
    private final Map<String,View> stepViews=new LinkedHashMap<>();
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final List<Runnable> clocks=new ArrayList<>();
    private final Runnable tick=new Runnable(){
        public void run(){for(Runnable update:new ArrayList<>(clocks))update.run();handler.postDelayed(this,250);}
    };

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        prefs=getSharedPreferences("chef",MODE_PRIVATE);
        art=new Art(this);
        TimerAlarm.init(this);
        if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED && !prefs.getBoolean("notificationPrompted",false)){
            prefs.edit().putBoolean("notificationPrompted",true).apply();
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},42);
        }
        try(java.io.InputStream stream=getAssets().open("recipes.json")){
            java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();
            byte[] buf=new byte[8192]; int n; while((n=stream.read(buf))!=-1)out.write(buf,0,n);
            recipes=new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8)).getJSONArray("recipes");
        }catch(Exception e){
            TextView error=new TextView(this); error.setText("Не удалось открыть встроенную книгу: "+e.getMessage());setContentView(error);return;
        }
        if(state!=null){screen=state.getString("screen","home");recipeId=state.getInt("recipeId",-1);query=state.getString("query","");favoritesOnly=state.getBoolean("favoritesOnly",false);timerKey=state.getString("timerKey","");focusStep=state.getString("focusStep","");}
        openTimerIntent(getIntent());
        render();
    }
    @Override protected void onResume(){super.onResume();handler.removeCallbacks(tick);handler.post(tick);}
    @Override protected void onPause(){handler.removeCallbacks(tick);super.onPause();}
    @Override protected void onSaveInstanceState(Bundle state){state.putString("screen",screen);state.putInt("recipeId",recipeId);state.putString("query",query);state.putBoolean("favoritesOnly",favoritesOnly);state.putString("timerKey",timerKey);state.putString("focusStep",focusStep);super.onSaveInstanceState(state);}
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);if(openTimerIntent(intent))render();}
    private boolean openTimerIntent(Intent intent){
        if(intent==null)return false;
        String key=intent.getStringExtra("timerKey");
        if(key==null||!prefs.contains("timer:end:"+key))return false;
        intent.removeExtra("timerKey");timerKey=key;
        int id=prefs.getInt("timer:recipe:"+key,-1);
        if(id>0&&findRecipe(id)!=null){recipeId=id;screen="cookTimer";}else screen="timers";
        return true;
    }
    @Override public void onBackPressed(){if(screen.equals("cookTimer")){returnToCooking(false);return;}if(!screen.equals("home")){screen=(screen.equals("cook")||screen.equals("calculator"))?"recipe":screen.equals("recipe")?"catalog":"home";render();}else super.onBackPressed();}
    private int dp(float v){return (int)(getResources().getDisplayMetrics().density*v+0.5f);}
    private JSONObject recipe(){for(int i=0;i<recipes.length();i++){JSONObject r=recipes.optJSONObject(i);if(r!=null&&r.optInt("id")==recipeId)return r;}return null;}
    private GradientDrawable bg(int color,int border){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(18));if(border!=0)d.setStroke(dp(1),border);return d;}
    private TextView text(String value,int sp,boolean heading){TextView t=new TextView(this);t.setText(value);t.setTextColor(INK);t.setTextSize(sp);t.setLineSpacing(dp(2),1.05f);if(heading)t.setTypeface(Typeface.create("serif",Typeface.BOLD));return t;}
    private LinearLayout column(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private void add(LinearLayout target,View child,int top){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(top);target.addView(child,p);}
    private LinearLayout card(LinearLayout target){LinearLayout c=column();c.setPadding(dp(16),dp(13),dp(16),dp(13));c.setBackground(bg(PAPER,EDGE));add(target,c,12);return c;}
    private Button button(String label,Runnable action){Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextSize(16);b.setTextColor(Color.WHITE);b.setMinHeight(dp(48));b.setBackground(bg(OLIVE,0));b.setOnClickListener(v->action.run());return b;}
    private CheckBox styledCheck(String label){
        CheckBox c=new CheckBox(this);c.setText(label);c.setTextSize(16);c.setTextColor(INK);c.setMinHeight(dp(52));c.setGravity(Gravity.CENTER_VERTICAL);
        c.setButtonDrawable(new RoundCheckDrawable());c.setCompoundDrawablePadding(dp(9));c.setPadding(dp(4),dp(5),dp(4),dp(5));return c;
    }
    private final class RoundCheckDrawable extends android.graphics.drawable.Drawable{
        final android.graphics.Paint p=new android.graphics.Paint(3);
        @Override public int getIntrinsicWidth(){return dp(34);}
        @Override public int getIntrinsicHeight(){return dp(34);}
        @Override public boolean isStateful(){return true;}
        @Override protected boolean onStateChange(int[] state){invalidateSelf();return true;}
        @Override public void draw(android.graphics.Canvas canvas){
            boolean checked=false;for(int x:getState())if(x==android.R.attr.state_checked)checked=true;
            android.graphics.Rect b=getBounds();float x=b.exactCenterX(),y=b.exactCenterY(),r=dp(12);
            p.setStyle(android.graphics.Paint.Style.FILL);p.setColor(checked?OLIVE:PAPER);canvas.drawCircle(x,y,r,p);
            p.setStyle(android.graphics.Paint.Style.STROKE);p.setStrokeWidth(dp(1.5f));p.setColor(checked?OLIVE:ROSE);canvas.drawCircle(x,y,r,p);
            if(checked){p.setColor(Color.WHITE);p.setStrokeWidth(dp(2.4f));p.setStrokeCap(android.graphics.Paint.Cap.ROUND);p.setStrokeJoin(android.graphics.Paint.Join.ROUND);
                android.graphics.Path path=new android.graphics.Path();path.moveTo(x-dp(5),y);path.lineTo(x-dp(1),y+dp(4));path.lineTo(x+dp(6),y-dp(4));canvas.drawPath(path,p);}
            p.setStyle(android.graphics.Paint.Style.FILL);
        }
        @Override public void setAlpha(int a){p.setAlpha(a);}
        @Override public void setColorFilter(android.graphics.ColorFilter f){p.setColorFilter(f);}
        @Override public int getOpacity(){return android.graphics.PixelFormat.TRANSLUCENT;}
    }
    private View ingredientRow(String name,CheckBox c){
        LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(dp(4),dp(3),dp(4),dp(3));row.setBackground(bg(PAPER,EDGE));
        if(art.ready())row.addView(art.view(Art.ingredient(name),dp(58)),new LinearLayout.LayoutParams(dp(58),dp(58)));
        row.addView(c,new LinearLayout.LayoutParams(0,-2,1));return row;
    }
    private CheckBox check(String label,String key){CheckBox c=styledCheck(label);c.setChecked(prefs.getBoolean(key,false));c.setOnCheckedChangeListener((v,checked)->prefs.edit().putBoolean(key,checked).apply());return c;}
    private void render(){
        clocks.clear();stepViews.clear();
        shell=column();GradientDrawable paper=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{0xfffff8ec,CREAM,0xfff4e4d3});shell.setBackground(paper);
        if(Build.VERSION.SDK_INT>=35){
            shell.setOnApplyWindowInsetsListener((view,insets)->{
                android.graphics.Insets a=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                view.setPadding(a.left,a.top,a.right,a.bottom);return insets;
            });
        }
        setContentView(shell);
        shell.requestApplyInsets();
        FrameLayout heading=new FrameLayout(this);
        TextView header=text("GNOME CHEF",30,true);header.setGravity(Gravity.CENTER);header.setPadding(dp(52),dp(14),dp(52),dp(3));heading.addView(header,new FrameLayout.LayoutParams(-1,-2));
        if(art.ready()){
            ImageView left=art.view("decor/corner_top_left",dp(68));ImageView right=art.view("decor/corner_top_left",dp(68));right.setScaleX(-1);
            heading.addView(left,new FrameLayout.LayoutParams(dp(60),dp(60),Gravity.TOP|Gravity.LEFT));
            heading.addView(right,new FrameLayout.LayoutParams(dp(60),dp(60),Gravity.TOP|Gravity.RIGHT));
        }
        add(shell,heading,0);
        TextView sub=text("Кулинарная книга Гнома",16,false);sub.setGravity(Gravity.CENTER);sub.setTextColor(ROSE);add(shell,sub,0);
        scroll=new ScrollView(this);scroll.setFillViewport(true);shell.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        body=column();body.setPadding(dp(12),dp(10),dp(12),dp(24));scroll.addView(body);
        if(screen.equals("recipe")&&recipe()!=null)showRecipe(recipe());
        else if(screen.equals("cook")&&recipe()!=null)showCook(recipe());
        else if(screen.equals("cookTimer")&&recipe()!=null)showCookTimer();
        else if(screen.equals("timers"))showTimers();
        else if(screen.equals("calculator")&&recipe()!=null)showCalculator(recipe());
        else if(screen.equals("pantry"))showPantry();
        else if(screen.equals("shopping"))showShopping();
        else if(screen.equals("plan"))showPlan();
        else if(screen.equals("profile"))showProfile();
        else if(screen.equals("home"))showHome();
        else {screen="catalog";showCatalog();}
        LinearLayout nav=new LinearLayout(this);nav.setPadding(dp(4),dp(8),dp(4),dp(8));
        String[] pages={"home","catalog","plan","shopping","profile"};
        String[] labels={"Главная","Рецепты","План","Покупки","Профиль"};
        String[] icons={"decor/cottage","kitchen/cookbook","kitchen/calendar","kitchen/vegetable_basket","functions/profile"};
        for(int i=0;i<pages.length;i++){
            final String page=pages[i];Button b=button(labels[i],()->{screen=page;favoritesOnly=false;render();});
            b.setTextSize(12);b.setPadding(dp(2),dp(4),dp(2),dp(4));b.setTextColor(INK);
            b.setBackground(bg(screen.equals(page)?0xffeed9cb:CREAM,0));
            if(art.ready()){
                LinearLayout item=column();item.setGravity(Gravity.CENTER);item.setPadding(dp(1),dp(3),dp(1),dp(3));
                item.setBackground(bg(screen.equals(page)?0xffeed9cb:CREAM,0));
                ImageView icon=art.view(icons[i],dp(38));item.addView(icon,new LinearLayout.LayoutParams(dp(38),dp(38)));
                TextView label=text(labels[i],12,false);label.setGravity(Gravity.CENTER);add(item,label,2);
                item.setContentDescription(labels[i]);item.setFocusable(true);item.setSelected(screen.equals(page));item.setOnClickListener(v->{screen=page;favoritesOnly=false;render();});
                nav.addView(item,new LinearLayout.LayoutParams(0,-2,1));
            }else nav.addView(b,new LinearLayout.LayoutParams(0,-2,1));
        }
        if(!screen.equals("cook")&&!screen.equals("cookTimer"))add(shell,nav,0);
        if(screen.equals("cook")||screen.equals("cookTimer"))getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        
    }
    private void showCatalog(){
        illustratedHeading(favoritesOnly?"Избранные рецепты":"Рецепты","characters/chef_book");
        EditText search=new EditText(this);search.setSingleLine(true);search.setHint("Найти рецепт или ингредиент");search.setText(query);search.setTextColor(INK);search.setPadding(dp(14),dp(10),dp(14),dp(10));search.setBackground(bg(PAPER,EDGE));add(body,search,8);
        CheckBox filter=styledCheck("Только избранное");filter.setChecked(favoritesOnly);filter.setOnCheckedChangeListener((v,checked)->{favoritesOnly=checked;render();});add(body,filter,6);
        HorizontalScrollView strip=new HorizontalScrollView(this);strip.setHorizontalScrollBarEnabled(false);LinearLayout chips=horizontal();strip.addView(chips);
        LinkedHashSet<String> cats=new LinkedHashSet<>();cats.add("");for(int i=0;i<recipes.length();i++)cats.add(recipes.optJSONObject(i).optString("category"));
        for(String cat:cats){Button b=button(cat.isEmpty()?"Все":cat,()->{categoryFilter=cat;render();});b.setTextSize(13);if(!cat.equals(categoryFilter)){b.setTextColor(INK);b.setBackground(bg(PAPER,EDGE));}LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,-2);lp.setMargins(0,0,dp(5),0);chips.addView(b,lp);}add(body,strip,6);
        LinearLayout list=column();add(body,list,4);populate(list);
        search.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int c,int f){}
            public void onTextChanged(CharSequence s,int a,int b,int c){query=s.toString();populate(list);}
            public void afterTextChanged(Editable e){}
        });
    }
    private void populate(LinearLayout list){
        list.removeAllViews();ArrayList<JSONObject> matches=new ArrayList<>();String q=query.trim().toLowerCase(Locale.ROOT);
        for(int i=0;i<recipes.length();i++){
            JSONObject r=recipes.optJSONObject(i);if(r==null||!(r.optString("title")+" "+r.optString("category")+" "+r.optJSONArray("ingredients")).toLowerCase(Locale.ROOT).contains(q))continue;
            if(!categoryFilter.isEmpty()&&!categoryFilter.equals(r.optString("category")))continue;
            if(favoritesOnly&&!prefs.getBoolean("favorite:"+r.optInt("id"),false))continue;matches.add(r);
        }
        if(matches.isEmpty())add(list,text("Ничего не найдено",18,false),16);else dishGrid(list,matches);
    }
    private void showRecipe(JSONObject r){
        LinearLayout hero=card(body);dishPhoto(hero,r,getResources().getConfiguration().screenWidthDp>=600?290:220);add(hero,text(r.optString("title"),26,true),9);
        add(hero,text(r.optString("category")+"  ·  "+r.optJSONArray("ingredients").length()+" ингредиентов",15,false),6);
        add(hero,check("В избранное","favorite:"+recipeId),2);
        add(hero,button("Начать приготовление",()->startCooking()),6);
        LinearLayout actions=horizontal();
        weight(actions,smallAction("В покупки","kitchen/vegetable_basket",()->{addShopping(r);Toast.makeText(this,"Продукты добавлены",Toast.LENGTH_SHORT).show();}));
        weight(actions,smallAction("Пересчитать","kitchen/scales",()->navigate("calculator")));
        weight(actions,smallAction("Заметка","kitchen/journal",()->noteDialog(r)));add(body,actions,10);
        LinearLayout c=card(body);add(c,text("Ингредиенты",23,true),0);
        JSONArray items=r.optJSONArray("ingredients");String group="";
        for(int i=0;i<items.length();i++){JSONObject item=items.optJSONObject(i);String g=item.optString("group");
            if(!g.equals(group)){group=g;if(!g.equalsIgnoreCase("Ингредиенты")&&!g.isEmpty())add(c,text(g.replaceFirst("(?i)^Ингредиенты для ","Для "),17,true),10);}
            add(c,ingredientRow(item.optString("name"),check(item.optString("name")+" — "+item.optString("quantity"),"ingredient:"+recipeId+":"+i)),5);
        }
        ornament(body,"decor/divider_rose");
        add(body,text("Приготовление",26,true),12);
        renderSteps(r,false);
        add(body,button("Начать приготовление",()->startCooking()),12);
    }
    private JSONObject findRecipe(int id){
        for(int i=0;i<recipes.length();i++){JSONObject r=recipes.optJSONObject(i);if(r!=null&&r.optInt("id")==id)return r;}
        return null;
    }
    private void navigate(String page){screen=page;render();}
    private LinearLayout horizontal(){LinearLayout r=new LinearLayout(this);r.setGravity(Gravity.CENTER_VERTICAL);r.setBaselineAligned(false);return r;}
    private void weight(LinearLayout row,View v){LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-2,1);lp.setMargins(dp(3),0,dp(3),0);row.addView(v,lp);}
    private ImageView photo(JSONObject r,int height){
        ImageView v=art.view(Art.recipe(r),dp(height));v.setScaleType(ImageView.ScaleType.CENTER_CROP);v.setBackground(bg(EDGE,0));v.setClipToOutline(true);return v;
    }
    private void dishPhoto(LinearLayout parent,JSONObject r,int height){
        ImageView v=photo(r,height);parent.addView(v,new LinearLayout.LayoutParams(-1,dp(height)));
    }
    private View floralPanel(LinearLayout content){
        FrameLayout f=new FrameLayout(this);f.setBackground(bg(PAPER,EDGE));
        f.addView(content,new FrameLayout.LayoutParams(-1,-2));
        if(art.ready()){
            for(int i=0;i<4;i++){ImageView corner=art.view("decor/corner_top_left",dp(70));
                corner.setAlpha(.75f);corner.setScaleX(i%2==1?-1:1);corner.setScaleY(i>=2?-1:1);
                f.addView(corner,new FrameLayout.LayoutParams(dp(63),dp(63),(i>=2?Gravity.BOTTOM:Gravity.TOP)|(i%2==1?Gravity.RIGHT:Gravity.LEFT)));
            }
        }
        return f;
    }
    private View smallAction(String label,String path,Runnable action){
        LinearLayout tile=column();tile.setGravity(Gravity.CENTER);tile.setPadding(dp(5),dp(8),dp(5),dp(8));tile.setBackground(bg(PAPER,EDGE));
        if(art.ready())tile.addView(art.view(path,dp(46)),new LinearLayout.LayoutParams(dp(46),dp(46)));
        TextView t=text(label,14,true);t.setGravity(Gravity.CENTER);add(tile,t,3);tile.setMinimumHeight(dp(82));tile.setFocusable(true);tile.setContentDescription(label);tile.setOnClickListener(v->action.run());return tile;
    }
    private void sectionTitle(String label){LinearLayout row=horizontal();TextView t=text(label,23,true);row.addView(t,new LinearLayout.LayoutParams(0,-2,1));if(art.ready())row.addView(art.view("decor/lavender",dp(45)),new LinearLayout.LayoutParams(dp(45),dp(38)));add(body,row,14);}
    private void selectRecipe(JSONObject r){recipeId=r.optInt("id");focusStep="";navigate("recipe");}
    private void startCooking(){focusStep="";navigate("cook");}
    private LinearLayout recipeTile(JSONObject r){
        LinearLayout c=column();c.setPadding(dp(7),dp(7),dp(7),dp(9));c.setBackground(bg(PAPER,EDGE));
        dishPhoto(c,r,getResources().getConfiguration().screenWidthDp>=600?160:120);
        add(c,text(r.optString("title"),17,true),6);add(c,text(r.optString("category"),13,false),4);
        CheckBox favorite=check("Избранное","favorite:"+r.optInt("id"));favorite.setTextSize(13);add(c,favorite,1);
        c.setFocusable(true);c.setOnClickListener(v->selectRecipe(r));return c;
    }
    private void dishGrid(LinearLayout parent,List<JSONObject> items){
        int cols=getResources().getConfiguration().screenWidthDp>=720?3:2;
        for(int i=0;i<items.size();i+=cols){LinearLayout row=horizontal();row.setGravity(Gravity.TOP);for(int j=0;j<cols;j++){
            if(i+j<items.size())weight(row,recipeTile(items.get(i+j)));else weight(row,new View(this));
        }add(parent,row,9);}
    }
    private void picture(LinearLayout target,String path,int height){
        if(!art.ready())return;
        ImageView v=art.view(path,dp(height));LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,dp(height));p.topMargin=dp(6);target.addView(v,p);
    }
    private void ornament(LinearLayout target,String path){picture(target,path,32);}
    private void illustratedHeading(String title,String path){
        if(!art.ready()){add(body,text(title,27,true),0);return;}
        LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);
        TextView h=text(title,27,true);row.addView(h,new LinearLayout.LayoutParams(0,-2,1));
        row.addView(art.view(path,dp(88)),new LinearLayout.LayoutParams(dp(88),dp(88)));add(body,row,0);
        ornament(body,"decor/divider_rose");
    }
    private void featureTile(LinearLayout row,String name,String path,Runnable action){
        LinearLayout tile=column();tile.setGravity(Gravity.CENTER);tile.setPadding(dp(8),dp(10),dp(8),dp(10));tile.setBackground(bg(PAPER,EDGE));
        if(art.ready())tile.addView(art.view(path,dp(86)),new LinearLayout.LayoutParams(-1,dp(86)));
        TextView label=text(name,17,true);label.setGravity(Gravity.CENTER);add(tile,label,6);
        tile.setMinimumHeight(dp(100));tile.setFocusable(true);tile.setContentDescription(name);tile.setOnClickListener(v->action.run());
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-1,1);lp.setMargins(dp(4),0,dp(4),0);row.addView(tile,lp);
    }
    private void showHome(){
        LinearLayout hero=column();hero.setPadding(dp(16),dp(14),dp(16),dp(12));
        TextView welcome=text("Добро пожаловать!",27,true);welcome.setGravity(Gravity.CENTER);add(hero,welcome,0);
        if(art.ready()){
            LinearLayout scene=new LinearLayout(this);scene.setGravity(Gravity.BOTTOM);
            int house=getResources().getConfiguration().screenWidthDp>=600?290:176;
            int chef=getResources().getConfiguration().screenWidthDp>=600?160:110;
            scene.addView(art.view("characters/chef_welcome",dp(chef)),new LinearLayout.LayoutParams(0,dp(chef),1.25f));
            scene.addView(art.view("decor/cottage",dp(house)),new LinearLayout.LayoutParams(0,dp(house),3.75f));
            add(hero,scene,4);
        }
        TextView subtitle=text("Что сегодня готовим?",18,false);subtitle.setGravity(Gravity.CENTER);add(hero,subtitle,3);ornament(hero,"decor/divider_heart");
        add(body,floralPanel(hero),0);
        Button search=button("Найти рецепт или ингредиент",()->{favoritesOnly=false;query="";categoryFilter="";navigate("catalog");});search.setTextColor(INK);search.setBackground(bg(PAPER,EDGE));add(body,search,9);
        String[] names={"Рецепты","Избранное","Таймеры","Покупки","Меню на неделю","Продукты дома","Калькулятор","Дневник","Семейная книга"};
        String[] paths={"kitchen/cookbook","functions/favorites","kitchen/alarm_clock","kitchen/vegetable_basket","kitchen/calendar","functions/pantry","kitchen/scales","kitchen/journal","kitchen/family_books"};
        Runnable[] actions={()->{favoritesOnly=false;query="";categoryFilter="";navigate("catalog");},()->{favoritesOnly=true;query="";categoryFilter="";navigate("catalog");},()->navigate("timers"),()->navigate("shopping"),()->navigate("plan"),()->navigate("pantry"),()->chooseRecipe("Выберите рецепт",r->{recipeId=r.optInt("id");navigate("calculator");}),()->navigate("profile"),()->navigate("profile")};
        for(int i=0;i<names.length;i+=3){LinearLayout row=horizontal();for(int j=i;j<Math.min(i+3,names.length);j++)weight(row,smallAction(names[j],paths[j],actions[j]));add(body,row,7);}
        sectionTitle("Рецепт дня");JSONObject featured=findRecipe(10);if(featured!=null){LinearLayout c=card(body);dishPhoto(c,featured,190);add(c,text(featured.optString("title"),21,true),8);add(c,button("Открыть рецепт",()->selectRecipe(featured)),7);}
        sectionTitle("Категории");
        String[] cat={"Выпечка","Основные блюда","Аэрогриль","Хлебопечка","Паста и лапша"};
        HorizontalScrollView h=new HorizontalScrollView(this);h.setHorizontalScrollBarEnabled(false);LinearLayout row=horizontal();h.addView(row);
        for(String name:cat){View tile=smallAction(name,Art.category(name),()->{favoritesOnly=false;query="";categoryFilter=name;navigate("catalog");});LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(dp(106),-2);lp.setMargins(dp(2),0,dp(2),0);row.addView(tile,lp);}add(body,h,4);
        sectionTitle("Сегодня можно приготовить");ArrayList<JSONObject> suggestions=new ArrayList<>();for(int i=0;i<Math.min(4,recipes.length());i++)suggestions.add(recipes.optJSONObject(i));dishGrid(body,suggestions);ornament(body,"decor/divider_rose");
    }
    private JSONArray localArray(String key){
        try{return new JSONArray(prefs.getString(key,"[]"));}catch(JSONException e){return new JSONArray();}
    }
    private void saveArray(String key,JSONArray array){prefs.edit().putString(key,array.toString()).apply();}
    private void addShopping(JSONObject r){
        JSONArray list=localArray("shopping"),ingredients=r.optJSONArray("ingredients");
        if(ingredients==null)return;
        Set<String> existing=new HashSet<>();
        for(int i=0;i<list.length();i++){JSONObject item=list.optJSONObject(i);if(item!=null)existing.add(item.optString("source"));}
        for(int i=0;i<ingredients.length();i++){
            JSONObject ingredient=ingredients.optJSONObject(i);if(ingredient==null)continue;
            String source=r.optInt("id")+":"+i;
            if(existing.contains(source))continue;
            try{
                JSONObject item=new JSONObject();
                item.put("id",UUID.randomUUID().toString()).put("source",source)
                    .put("name",ingredient.optString("name")).put("quantity",ingredient.optString("quantity"))
                    .put("recipe",r.optString("title")).put("checked",false);
                list.put(item);
            }catch(JSONException ignored){}
        }
        saveArray("shopping",list);
    }
    private void showShopping(){
        illustratedHeading("Список покупок","kitchen/vegetable_basket");
        add(body,button("Добавить продукт",()->manualShopping()),12);
        add(body,button("Выбрать рецепт",()->chooseRecipe("Добавить ингредиенты",r->{addShopping(r);render();})),8);
        JSONArray list=localArray("shopping");
        int bought=0;for(int i=0;i<list.length();i++){JSONObject item=list.optJSONObject(i);if(item!=null&&item.optBoolean("checked"))bought++;}
        add(body,text("Куплено: "+bought+" из "+list.length(),16,false),12);
        if(list.length()==0)add(body,text("Добавьте продукты или целый рецепт.",18,false),12);
        for(int i=0;i<list.length();i++){
            JSONObject item=list.optJSONObject(i);if(item==null)continue;
            String id=item.optString("id");LinearLayout c=card(body);
            CheckBox box=styledCheck(item.optString("name")+" — "+item.optString("quantity"));box.setTextColor(INK);box.setTextSize(17);box.setChecked(item.optBoolean("checked"));
            box.setOnCheckedChangeListener((v,checked)->{try{item.put("checked",checked);saveArray("shopping",list);render();}catch(JSONException ignored){}});
            add(c,ingredientRow(item.optString("name"),box),0);
            if(!item.optString("recipe").isEmpty())add(c,text("Для: "+item.optString("recipe"),14,false),2);
            add(c,button("Удалить",()->{JSONArray kept=new JSONArray();JSONArray latest=localArray("shopping");for(int j=0;j<latest.length();j++){JSONObject p=latest.optJSONObject(j);if(p!=null&&!id.equals(p.optString("id")))kept.put(p);}saveArray("shopping",kept);render();}),6);
        }
        if(bought>0)add(body,button("Убрать купленное",()->{JSONArray kept=new JSONArray();for(int i=0;i<list.length();i++){JSONObject item=list.optJSONObject(i);if(item!=null&&!item.optBoolean("checked"))kept.put(item);}saveArray("shopping",kept);render();}),12);
        if(list.length()>0)add(body,button("Поделиться списком",()->{
            StringBuilder output=new StringBuilder("Список покупок GNOME CHEF\n");
            for(int i=0;i<list.length();i++){JSONObject item=list.optJSONObject(i);if(item!=null&&!item.optBoolean("checked"))output.append(item.optString("name")).append(" — ").append(item.optString("quantity")).append('\n');}
            Intent send=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,output.toString());startActivity(Intent.createChooser(send,"Поделиться"));
        }),8);
    }
    private void manualShopping(){
        LinearLayout form=column();form.setPadding(dp(20),dp(8),dp(20),dp(8));
        EditText name=new EditText(this);name.setSingleLine(true);name.setHint("Продукт");add(form,name,0);
        EditText qty=new EditText(this);qty.setSingleLine(true);qty.setHint("Количество");add(form,qty,6);
        AlertDialog d=new AlertDialog.Builder(this).setTitle("Добавить продукт").setView(form).setNegativeButton("Отмена",null).setPositiveButton("Добавить",null).create();
        d.setOnShowListener(v->d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(w->{
            if(name.getText().toString().trim().isEmpty()){name.setError("Введите название");return;}
            try{JSONArray list=localArray("shopping");list.put(new JSONObject().put("id",UUID.randomUUID().toString()).put("source","manual").put("name",name.getText().toString().trim()).put("quantity",qty.getText().toString().trim()).put("checked",false));saveArray("shopping",list);d.dismiss();render();}catch(JSONException ignored){}
        }));d.show();
    }
    interface RecipeAction{void run(JSONObject r);}
    private void chooseRecipe(String title,RecipeAction action){
        String[] names=new String[recipes.length()];
        for(int i=0;i<recipes.length();i++)names[i]=recipes.optJSONObject(i).optString("title");
        new AlertDialog.Builder(this).setTitle(title).setItems(names,(d,pos)->action.run(recipes.optJSONObject(pos))).setNegativeButton("Отмена",null).show();
    }
    private void showPlan(){
        illustratedHeading("Меню на неделю","kitchen/calendar");
        Calendar monday=Calendar.getInstance();
        int offset=(monday.get(Calendar.DAY_OF_WEEK)+5)%7;
        monday.add(Calendar.DATE,-offset);
        java.text.SimpleDateFormat iso=new java.text.SimpleDateFormat("yyyy-MM-dd",Locale.ROOT);
        java.text.SimpleDateFormat label=new java.text.SimpleDateFormat("EEEE, d MMMM",new Locale("ru"));
        Set<Integer> selected=new LinkedHashSet<>();
        for(int i=0;i<7;i++){
            final String date=iso.format(monday.getTime());
            LinearLayout c=card(body);add(c,text(label.format(monday.getTime()),20,true),0);
            int id=prefs.getInt("plan:"+date,-1);JSONObject r=findRecipe(id);
            if(r!=null){selected.add(id);LinearLayout dish=horizontal();dish.addView(photo(r,80),new LinearLayout.LayoutParams(dp(112),dp(80)));TextView name=text(r.optString("title"),17,true);name.setPadding(dp(10),0,0,0);dish.addView(name,new LinearLayout.LayoutParams(0,-2,1));add(c,dish,6);}
            add(c,button(r==null?"Выбрать блюдо":"Изменить блюдо",()->chooseRecipe("Блюдо на день",recipe->{prefs.edit().putInt("plan:"+date,recipe.optInt("id")).apply();render();})),8);
            if(r!=null)add(c,button("Убрать из меню",()->{prefs.edit().remove("plan:"+date).apply();render();}),6);
            monday.add(Calendar.DATE,1);
        }
        if(!selected.isEmpty())add(body,button("Добавить продукты из меню",()->{for(int id:selected){JSONObject r=findRecipe(id);if(r!=null)addShopping(r);}navigate("shopping");}),12);
        add(body,text("Прототип: повторяющиеся блюда добавляются в покупки один раз. Количества пока не суммируются.",14,false),10);
    }
    private void noteDialog(JSONObject r){
        EditText note=new EditText(this);note.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE);note.setMinLines(4);note.setHint("Что получилось? Что изменить в следующий раз?");
        new AlertDialog.Builder(this).setTitle("Заметка о приготовлении").setView(note).setNegativeButton("Отмена",null).setPositiveButton("Сохранить",(d,w)->{
            String value=note.getText().toString().trim();if(value.isEmpty())return;
            try{JSONArray notes=localArray("journal");notes.put(new JSONObject().put("id",UUID.randomUUID().toString()).put("recipeId",r.optInt("id")).put("title",r.optString("title")).put("text",value).put("time",System.currentTimeMillis()));saveArray("journal",notes);Toast.makeText(this,"Заметка сохранена",Toast.LENGTH_SHORT).show();}catch(JSONException ignored){}
        }).show();
    }
    private void showProfile(){
        illustratedHeading("Семейная книга","kitchen/family_books");picture(body,"decor/wreath_avatar",110);ornament(body,"decor/divider_heart");
        add(body,button("Избранные рецепты",()->{favoritesOnly=true;navigate("catalog");}),12);
        add(body,text("Дневник приготовления",23,true),18);
        JSONArray notes=localArray("journal");
        if(notes.length()==0)add(body,text("Личные заметки можно добавлять из карточки рецепта.",16,false),8);
        for(int i=notes.length()-1;i>=0;i--){
            JSONObject note=notes.optJSONObject(i);if(note==null)continue;String id=note.optString("id");
            LinearLayout c=card(body);add(c,text(note.optString("title"),20,true),0);
            add(c,text(java.text.DateFormat.getDateTimeInstance().format(new Date(note.optLong("time"))),14,false),4);
            add(c,text(note.optString("text"),17,false),8);
            add(c,button("Удалить заметку",()->new AlertDialog.Builder(this).setTitle("Удалить заметку?").setNegativeButton("Отмена",null).setPositiveButton("Удалить",(d,w)->{JSONArray kept=new JSONArray();JSONArray latest=localArray("journal");for(int j=0;j<latest.length();j++){JSONObject n=latest.optJSONObject(j);if(n!=null&&!id.equals(n.optString("id")))kept.put(n);}saveArray("journal",kept);render();}).show()),8);
        }
        add(body,text("Данные сохраняются только на этом устройстве. Подключение GNOME HOME отсутствует.",14,false),18);
    }

    private void showCalculator(JSONObject r){
        illustratedHeading("Кулинарный калькулятор","kitchen/scales");
        add(body,text(r.optString("title"),20,true),8);
        add(body,text("Исходный рецепт — 1×. Укажите коэффициент количества продуктов или вес одного из ингредиентов. Время и температура не пересчитываются.",16,false),8);
        LinearLayout form=card(body);
        EditText factor=new EditText(this);
        factor.setInputType(android.text.InputType.TYPE_CLASS_NUMBER|android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL);
        factor.setSingleLine(true);factor.setText(prefs.getString("factor:"+recipeId,"1"));factor.setHint("Коэффициент, например 1,5");add(form,factor,0);
        JSONArray items=r.optJSONArray("ingredients");
        ArrayList<JSONObject> eligible=new ArrayList<>();
        for(int i=0;i<items.length();i++){JSONObject item=items.optJSONObject(i);if(item!=null&&Quantity.single(item.optString("quantity"))!=null)eligible.add(item);}
        if(!eligible.isEmpty())add(form,button("Рассчитать по имеющемуся количеству",()->{
            String[] labels=new String[eligible.size()];
            for(int i=0;i<labels.length;i++)labels[i]=eligible.get(i).optString("name")+" — "+eligible.get(i).optString("quantity");
            new AlertDialog.Builder(this).setTitle("Выберите основной ингредиент").setItems(labels,(d,pos)->{
                JSONObject item=eligible.get(pos);Quantity.Value original=Quantity.single(item.optString("quantity"));
                EditText amount=new EditText(this);amount.setInputType(android.text.InputType.TYPE_CLASS_NUMBER|android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL);
                amount.setHint("Фактическое количество ("+original.unit+")");
                AlertDialog dialog=new AlertDialog.Builder(this).setTitle(item.optString("name")).setView(amount).setNegativeButton("Отмена",null).setPositiveButton("Рассчитать",null).create();
                dialog.setOnShowListener(v->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(w->{
                    try{double value=Quantity.parse(amount.getText().toString())/original.low;if(!Quantity.valid(value))throw new IllegalArgumentException();factor.setText(Quantity.format(value));dialog.dismiss();}
                    catch(Exception ex){amount.setError("Проверьте количество");}
                }));dialog.show();
            }).setNegativeButton("Отмена",null).show();
        }),8);
        LinearLayout result=column();add(body,result,6);
        Runnable refresh=()->{
            result.removeAllViews();double value;
            try{value=Quantity.parse(factor.getText().toString());if(!Quantity.valid(value))throw new IllegalArgumentException();}
            catch(Exception e){add(result,text("Введите коэффициент от 0,1 до 10.",16,false),8);return;}
            prefs.edit().putString("factor:"+recipeId,Quantity.format(value)).apply();
            String group="";
            for(int i=0;i<items.length();i++){
                JSONObject item=items.optJSONObject(i);if(item==null)continue;
                String next=item.optString("group");
                if(!group.equals(next)){group=next;add(result,text(group,21,true),12);}
                LinearLayout c=card(result);
                LinearLayout product=new LinearLayout(this);product.setGravity(Gravity.CENTER_VERTICAL);
                if(art.ready())product.addView(art.view(Art.ingredient(item.optString("name")),dp(56)),new LinearLayout.LayoutParams(dp(56),dp(56)));
                product.addView(text(item.optString("name"),18,true),new LinearLayout.LayoutParams(0,-2,1));add(c,product,0);
                String original=item.optString("quantity"),scaled=Quantity.scale(original,value);
                add(c,text(scaled==null?original+" • уточнить вручную":original+" → "+scaled,17,false),4);
            }
            add(result,text("Проверьте дробные яйца, соль, специи, размеры формы и допустимую загрузку техники. Неоднозначные значения сохранены без изменений.",15,false),12);
        };
        factor.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int c,int f){}
            public void onTextChanged(CharSequence s,int a,int b,int c){refresh.run();}
            public void afterTextChanged(Editable e){}
        });
        refresh.run();
    }
    private static String pantryKey(String value){return value.toLowerCase(Locale.ROOT).replace('ё','е').trim().replaceAll("\\s+"," ");}
    private void showPantry(){
        illustratedHeading("Что есть в холодильнике?","functions/pantry");
        add(body,text("Отметьте продукты. Подбор учитывает совпадение названий, но не проверяет количество, срок годности и взаимозаменяемость.",16,false),8);
        TreeMap<String,String> known=new TreeMap<>();
        for(int i=0;i<recipes.length();i++){
            JSONArray ingredients=recipes.optJSONObject(i).optJSONArray("ingredients");
            for(int j=0;j<ingredients.length();j++){
                String name=ingredients.optJSONObject(j).optString("name");
                known.put(pantryKey(name),name);
            }
        }
        Set<String> selected=new HashSet<>(prefs.getStringSet("pantry",Collections.emptySet()));
        LinearLayout pantry=card(body);
        TextView count=text("Выбрано продуктов: "+selected.size(),20,true);add(pantry,count,0);
        EditText search=new EditText(this);search.setSingleLine(true);search.setHint("Найти продукт");search.setTextColor(INK);add(pantry,search,8);
        LinearLayout grid=column();add(pantry,grid,6);
        Runnable populate=()->{
            grid.removeAllViews();String q=pantryKey(search.getText().toString());
            int cols=getResources().getConfiguration().screenWidthDp>=600?2:1;
            LinearLayout row=null;int n=0;
            for(Map.Entry<String,String> entry:known.entrySet()){
                final String key=entry.getKey(),name=entry.getValue();if(!key.contains(q))continue;
                if(n++%cols==0){row=new LinearLayout(this);row.setBaselineAligned(false);add(grid,row,5);}
                CheckBox box=styledCheck(name);box.setChecked(selected.contains(key));
                box.setOnCheckedChangeListener((v,checked)->{if(checked)selected.add(key);else selected.remove(key);prefs.edit().putStringSet("pantry",new HashSet<>(selected)).apply();count.setText("Выбрано продуктов: "+selected.size());});
                LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-2,1);lp.setMargins(dp(2),0,dp(2),0);row.addView(ingredientRow(name,box),lp);
                 
            }
        };
        search.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence v,int a,int c,int f){}public void onTextChanged(CharSequence v,int a,int b,int c){populate.run();}public void afterTextChanged(Editable e){}});
        populate.run();
        add(pantry,button("Подобрать рецепты",()->{render();ScrollView sc=scroll;sc.post(()->{View v=body.findViewWithTag("pantryResults");if(v!=null){android.graphics.Rect rect=new android.graphics.Rect();v.getDrawingRect(rect);sc.offsetDescendantRectToMyCoords(v,rect);sc.smoothScrollTo(0,rect.top);}});}),10);
        if(selected.isEmpty()){add(body,text("Пока ничего не отмечено.",18,false),16);return;}
        add(body,button("Очистить список",()->{prefs.edit().remove("pantry").apply();render();}),8);
        ArrayList<JSONObject> sorted=new ArrayList<>();
        HashMap<Integer,Double> scores=new HashMap<>();
        for(int i=0;i<recipes.length();i++){
            JSONObject r=recipes.optJSONObject(i);JSONArray ingredients=r.optJSONArray("ingredients");int matches=0,required=0;
            for(int j=0;j<ingredients.length();j++){
                String name=ingredients.optJSONObject(j).optString("name");if(name.toLowerCase(Locale.ROOT).contains("по желанию"))continue;
                required++;if(selected.contains(pantryKey(name)))matches++;
            }
            if(matches>0){sorted.add(r);scores.put(r.optInt("id"),(double)matches/Math.max(1,required));}
        }
        sorted.sort((a,b)->Double.compare(scores.get(b.optInt("id")),scores.get(a.optInt("id"))));
        TextView resultTitle=text("Подходящие идеи",23,true);resultTitle.setTag("pantryResults");add(body,resultTitle,18);ornament(body,"decor/divider_heart");
        for(JSONObject r:sorted){
            LinearLayout c=card(body);dishPhoto(c,r,170);add(c,text(r.optString("title"),20,true),6);
            JSONArray ingredients=r.optJSONArray("ingredients");ArrayList<String> missing=new ArrayList<>();
            for(int i=0;i<ingredients.length();i++){
                String name=ingredients.optJSONObject(i).optString("name");
                if(!selected.contains(pantryKey(name))&&!name.toLowerCase(Locale.ROOT).contains("по желанию"))missing.add(name);
            }
            add(c,text("Совпадение: "+Math.round(scores.get(r.optInt("id"))*100)+"%",16,false),6);
            add(c,text(missing.isEmpty()?"Все обязательные названия отмечены. Проверьте количество.":"Не отмечены: "+android.text.TextUtils.join(", ",missing),16,false),6);
            add(c,button("Открыть рецепт",()->{recipeId=r.optInt("id");navigate("recipe");}),8);
        }
    }
    private void showCook(JSONObject r){
        illustratedHeading(r.optString("title"),"characters/chef_dough");
        if(recipeId==2||recipeId==3||recipeId==4){
            String[] options=recipeId==2?new String[]{"Хлебопечка","Тестомес"}:new String[]{"Аэрогриль","Духовка"};
            Spinner selector=new Spinner(this);selector.setAdapter(new ArrayAdapter<String>(this,android.R.layout.simple_spinner_dropdown_item,options));
            int selected=prefs.getInt("variant:"+recipeId,0);selector.setSelection(selected);add(body,selector,12);
            selector.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){
                public void onItemSelected(AdapterView<?> p,View v,int pos,long id){if(pos!=prefs.getInt("variant:"+recipeId,0)){prefs.edit().putInt("variant:"+recipeId,pos).apply();render();}}
                public void onNothingSelected(AdapterView<?> p){}
            });
        }
        showActiveStep(r);
        JSONArray notes=r.optJSONArray("notes");
        for(int i=0;notes!=null&&i<notes.length();i++){
            JSONObject n=notes.optJSONObject(i);String title=n.optString("title");
            if(title.equals("Источники")||title.equals("Заметки после приготовления")||title.startsWith("Режимы"))continue;
            LinearLayout c=card(body);picture(c,"characters/chef_tip",92);add(c,text(title,20,true),0);add(c,text(clean(n.optString("text")),16,false),6);
        }
    }
    private ArrayList<JSONObject> activeSteps(JSONObject r){
        ArrayList<JSONObject> steps=new ArrayList<>();JSONArray groups=r.optJSONArray("groups");
        for(int i=0;i<groups.length();i++){JSONObject g=groups.optJSONObject(i);if(!visibleGroup(g))continue;JSONArray ss=g.optJSONArray("steps");for(int j=0;j<ss.length();j++)steps.add(ss.optJSONObject(j));}return steps;
    }
    private void showActiveStep(JSONObject r){
        ArrayList<JSONObject> steps=activeSteps(r);if(steps.isEmpty())return;
        int pos=0;boolean found=false;
        for(int i=0;i<steps.size();i++)if(steps.get(i).optString("id").equals(focusStep)){pos=i;found=true;break;}
        if(!found){for(int i=0;i<steps.size();i++){pos=i;if(!prefs.getBoolean("step:"+steps.get(i).optString("id"),false))break;}}
        final int index=pos;JSONObject step=steps.get(index);String sid=step.optString("id");focusStep=sid;
        TextView progress=text("Шаг "+(index+1)+" из "+steps.size(),18,true);progress.setGravity(Gravity.CENTER);add(body,progress,8);
        ProgressBar bar=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);bar.setMax(steps.size());bar.setProgress(index+1);bar.setProgressTintList(android.content.res.ColorStateList.valueOf(OLIVE));add(body,bar,5);
        LinearLayout c=column();c.setPadding(dp(17),dp(15),dp(17),dp(15));dishPhoto(c,r,getResources().getConfiguration().screenWidthDp>=600?270:190);
        add(c,text(clean(step.optString("text")),22,true),10);ornament(c,"decor/divider_heart");
        JSONArray timers=step.optJSONArray("timers");
        for(int k=0;timers!=null&&k<timers.length();k++){
            JSONObject t=timers.optJSONObject(k);String key=sid+":"+k;int min=t.optInt("minSeconds"),max=t.optInt("maxSeconds",min);
            boolean exists=prefs.contains("timer:end:"+key);
            add(c,button((exists?"Открыть таймер · ":"Запустить таймер · ")+t.optString("label")+" · "+human(min)+(max!=min?" – "+human(max):""),()->{
                if(prefs.contains("timer:end:"+key)){prefs.edit().putInt("timer:recipe:"+key,recipeId).apply();timerKey=key;navigate("cookTimer");}else timerDialog(key,t);
            }),8);
        }
        CheckBox complete=check("Шаг выполнен","step:"+sid);add(c,complete,8);
        add(body,floralPanel(c),10);
        LinearLayout nav=horizontal();
        if(index>0)weight(nav,button("Предыдущий",()->{focusStep=steps.get(index-1).optString("id");render();}));
        weight(nav,button(index+1<steps.size()?"Следующий шаг":"Завершить приготовление",()->{prefs.edit().putBoolean("step:"+sid,true).apply();if(index+1<steps.size()){focusStep=steps.get(index+1).optString("id");render();}else noteDialog(r);}));
        add(body,nav,12);add(body,button("К рецепту",()->navigate("recipe")),6);
    }
    private String clean(String value){return value.replace("**","").replace("__","").replaceAll("(?m)^#{1,6}\\s*","").replaceAll("(?m)^- ","• ").replaceAll("(?m)^\\*([^*]+)\\*$","$1");}
    private boolean visibleGroup(JSONObject group){
        int variant=prefs.getInt("variant:"+recipeId,0);String title=group.optString("title");
        if(recipeId==2&&((variant==0&&group.optBoolean("alternative"))||(variant==1&&!group.optBoolean("alternative"))))return false;
        return !((recipeId==3||recipeId==4)&&((title.startsWith("Аэрогриль")&&variant==1)||(title.startsWith("Духовка")&&variant==0)));
    }
    private void renderSteps(JSONObject r,boolean cooking){
        JSONArray groups=r.optJSONArray("groups");int number=0;
        for(int i=0;groups!=null&&i<groups.length();i++){
            JSONObject group=groups.optJSONObject(i);String title=group.optString("title");
            if(cooking&&!visibleGroup(group))continue;
            if(!title.equals("Приготовление")){add(body,text(title,21,true),14);ornament(body,"decor/divider_heart");}
            JSONArray steps=group.optJSONArray("steps");
            for(int j=0;j<steps.length();j++){
                JSONObject step=steps.optJSONObject(j);String sid=step.optString("id");LinearLayout c=card(body);
                if(cooking)stepViews.put(sid,c);
                LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.TOP);
                TextView badge=text(String.valueOf(++number),20,true);badge.setGravity(Gravity.CENTER);badge.setTextColor(Color.WHITE);badge.setBackground(bg(ROSE,0));
                row.addView(badge,new LinearLayout.LayoutParams(dp(38),dp(38)));
                LinearLayout content=column();content.setPadding(dp(10),0,0,0);row.addView(content,new LinearLayout.LayoutParams(0,-2,1));
                add(content,text("Шаг "+number,15,true),0);add(content,text(clean(step.optString("text")),18,false),5);add(c,row,0);
                if(cooking)add(c,check("Шаг выполнен","step:"+sid),6);
                JSONArray timers=step.optJSONArray("timers");
                for(int k=0;timers!=null&&k<timers.length();k++){
                    JSONObject t=timers.optJSONObject(k);String key=sid+":"+k;
                    int min=t.optInt("minSeconds"),max=t.optInt("maxSeconds",min);
                    String duration=human(min)+(max!=min?" – "+human(max):"");
                    if(cooking){
                        boolean exists=prefs.contains("timer:end:"+key);
                        add(c,button((exists?"Открыть таймер · ":"Запустить · ")+t.optString("label")+" · "+duration,()->{
                            if(prefs.contains("timer:end:"+key)){prefs.edit().putInt("timer:recipe:"+key,recipeId).apply();timerKey=key;screen="cookTimer";render();}else timerDialog(key,t);
                        }),8);
                    }else{LinearLayout tr=new LinearLayout(this);tr.setGravity(Gravity.CENTER_VERTICAL);if(art.ready())tr.addView(art.view("kitchen/alarm_clock",dp(44)),new LinearLayout.LayoutParams(dp(44),dp(44)));TextView tx=text(t.optString("label")+" · "+duration,15,false);tr.addView(tx,new LinearLayout.LayoutParams(0,-2,1));add(c,tr,6);}
                }
            }
        }
        if(cooking){LinearLayout c=card(body);picture(c,"characters/chef_done",110);add(c,button("Завершить приготовление",()->noteDialog(r)),8);}
    }
    private String fmt(long seconds){return seconds>=3600?String.format(Locale.ROOT,"%02d:%02d:%02d",seconds/3600,(seconds/60)%60,seconds%60):String.format(Locale.ROOT,"%02d:%02d",seconds/60,seconds%60);}
    private String human(long seconds){
        String value="";if(seconds>=3600)value+=(seconds/3600)+" ч ";
        if((seconds/60)%60>0)value+=((seconds/60)%60)+" мин ";
        if(seconds%60>0||seconds==0)value+=(seconds%60)+" сек";
        return value.trim();
    }
    private void timerDialog(String key,JSONObject t){
        int initial=t.optInt("minSeconds",300);
        LinearLayout form=column();form.setPadding(dp(20),dp(12),dp(20),dp(12));form.setBackgroundColor(PAPER);
        picture(form,"characters/chef_timer",106);
        add(form,text("Длительность: "+human(initial),20,true),0);
        LinearLayout fields=new LinearLayout(this);EditText[] values=new EditText[3];String[] units={"Часы","Минуты","Секунды"};int[] defaults={initial/3600,(initial/60)%60,initial%60};
        for(int i=0;i<3;i++){LinearLayout col=column();col.setPadding(dp(4),0,dp(4),0);add(col,text(units[i],15,false),0);EditText value=new EditText(this);value.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);value.setSingleLine(true);value.setText(String.valueOf(defaults[i]));value.setTextColor(INK);values[i]=value;add(col,value,4);fields.addView(col,new LinearLayout.LayoutParams(0,-2,1));}add(form,fields,8);
        TextView error=text("",15,false);error.setTextColor(ROSE);add(form,error,4);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle(t.optString("label")).setView(form).setNegativeButton("Отмена",null).setPositiveButton("Запустить",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            try{long hours=Long.parseLong(values[0].getText().toString()),minutes=Long.parseLong(values[1].getText().toString()),sec=Long.parseLong(values[2].getText().toString());if(hours<0||hours>168||minutes<0||minutes>59||sec<0||sec>59)throw new NumberFormatException();long seconds=hours*3600+minutes*60+sec;if(seconds<1||seconds>604800)throw new NumberFormatException();
                boolean cooking=screen.equals("cook");
                prefs.edit().putLong("timer:end:"+key,System.currentTimeMillis()+seconds*1000).putString("timer:label:"+key,t.optString("label")).putInt("timer:recipe:"+key,cooking?recipeId:-1).apply();
                TimerAlarm.schedule(this,key);dialog.dismiss();timerKey=key;if(cooking)screen="cookTimer";render();
            }catch(NumberFormatException e){error.setText("Укажите часы, минуты и секунды. Минуты и секунды — от 0 до 59.");}
        }));dialog.show();
    }
    private String stepOf(String key){int index=key.lastIndexOf(':');return index<0?"":key.substring(0,index);}
    private JSONObject timerStep(String key){
        JSONObject r=recipe();if(r==null)return null;JSONArray groups=r.optJSONArray("groups");String sid=stepOf(key);
        for(int i=0;i<groups.length();i++){JSONArray steps=groups.optJSONObject(i).optJSONArray("steps");for(int j=0;j<steps.length();j++){JSONObject step=steps.optJSONObject(j);if(sid.equals(step.optString("id")))return step;}}
        return null;
    }
    private void returnToCooking(boolean advance){
        String sid=stepOf(timerKey);focusStep=sid;
        if(advance){prefs.edit().putBoolean("step:"+sid,true).apply();
            JSONObject r=recipe();boolean next=false;if(r!=null){JSONArray groups=r.optJSONArray("groups");outer:for(int i=0;i<groups.length();i++){JSONObject g=groups.optJSONObject(i);if(!visibleGroup(g))continue;JSONArray steps=g.optJSONArray("steps");for(int j=0;j<steps.length();j++){String id=steps.optJSONObject(j).optString("id");if(next){focusStep=id;break outer;}if(id.equals(sid))next=true;}}}
        }
        screen="cook";render();
    }
    private boolean allStepTimersDone(String key){
        JSONObject step=timerStep(key);if(step==null)return false;JSONArray timers=step.optJSONArray("timers");
        if(timers==null)return false;
        // Alternative durations for raw vs already cooked shrimp are mutually exclusive.
        boolean alternative=false;for(int i=0;i<timers.length();i++)if(timers.optJSONObject(i).optString("label").startsWith("ИЛИ "))alternative=true;
        if(alternative){boolean completed=false;for(int i=0;i<timers.length();i++){long end=prefs.getLong("timer:end:"+stepOf(key)+":"+i,0);if(end>System.currentTimeMillis())return false;if(end>0)completed=true;}return completed;}
        for(int i=0;i<timers.length();i++){long end=prefs.getLong("timer:end:"+stepOf(key)+":"+i,0);if(end==0||end>System.currentTimeMillis())return false;}
        return true;
    }
    private void showCookTimer(){
        illustratedHeading("Кухонный таймер","characters/chef_timer");
        add(body,text(recipe().optString("title"),19,true),2);
        JSONObject step=timerStep(timerKey);if(step!=null){LinearLayout c=card(body);add(c,text(clean(step.optString("text")),17,false),0);}
        String key=timerKey;LinearLayout c=card(body);add(c,text(prefs.getString("timer:label:"+key,"Таймер"),23,true),0);
        TextView clock=text("",36,true);clock.setGravity(Gravity.CENTER);FrameLayout face=new FrameLayout(this);
        if(art.ready())face.addView(art.view("decor/wreath_timer",dp(252)),new FrameLayout.LayoutParams(-1,-1));
        face.addView(clock,new FrameLayout.LayoutParams(-1,-1,Gravity.CENTER));c.addView(face,new LinearLayout.LayoutParams(-1,dp(252)));ornament(c,"decor/divider_rose");
        TextView status=text("",18,true);status.setGravity(Gravity.CENTER);add(c,status,4);
        Button next=button("Следующий шаг",()->returnToCooking(true));add(c,next,10);
        Button resume=button("Вернуться к приготовлению",()->returnToCooking(false));add(c,resume,8);
        Runnable update=()->{long end=prefs.getLong("timer:end:"+key,0);long left=Math.max(0,(end-System.currentTimeMillis()+999)/1000);boolean done=left==0;
            clock.setText(fmt(left));status.setText(done?"Время вышло!":"Идёт отсчёт");next.setVisibility(done&&allStepTimersDone(key)?View.VISIBLE:View.GONE);resume.setText(done?"Продолжить приготовление":"Вернуться к приготовлению");};
        clocks.add(update);update.run();
        add(c,button("+ 1 минута",()->{long now=System.currentTimeMillis();prefs.edit().putLong("timer:end:"+key,Math.max(now,prefs.getLong("timer:end:"+key,now))+60000).apply();TimerAlarm.schedule(this,key);update.run();}),8);
        add(c,button("Отменить таймер",()->{TimerAlarm.cancel(this,key);prefs.edit().remove("timer:end:"+key).remove("timer:label:"+key).remove("timer:recipe:"+key).apply();returnToCooking(false);}),8);
    }
    private void showTimers(){
        illustratedHeading("Таймеры","characters/chef_timer");
        if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
            add(body,button("Разрешить уведомления",()->requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},42)),8);
        if(Build.VERSION.SDK_INT>=31 && !getSystemService(AlarmManager.class).canScheduleExactAlarms()){
            add(body,text("Для точного сигнала разрешите будильники. Без этого Android может задерживать уведомления.",15,false),8);
            add(body,button("Разрешить точные таймеры",()->{
                try{startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,android.net.Uri.parse("package:"+getPackageName())));}
                catch(Exception e){Toast.makeText(this,"Откройте настройки приложения вручную",Toast.LENGTH_LONG).show();}
            }),8);
        }
        add(body,button("Новый таймер",()->{
            EditText name=new EditText(this);name.setSingleLine(true);name.setHint("Название таймера");
            new AlertDialog.Builder(this).setTitle("Новый таймер").setView(name).setNegativeButton("Отмена",null).setPositiveButton("Далее",(d,w)->{
                JSONObject t=new JSONObject();
                try{t.put("label",name.getText().toString().trim().isEmpty()?"Кухонный таймер":name.getText().toString().trim());t.put("minSeconds",300);}catch(JSONException ignored){}
                timerDialog("manual-"+UUID.randomUUID(),t);
            }).show();
        }),8);
        TreeSet<String> keys=new TreeSet<>();
        for(String key:prefs.getAll().keySet())if(key.startsWith("timer:end:"))keys.add(key.substring(10));
        if(keys.isEmpty())add(body,text("Нет таймеров. Запустите таймер из этапа рецепта.",18,false),16);
        for(String key:keys){
            LinearLayout c=card(body);add(c,text(prefs.getString("timer:label:"+key,"Таймер"),21,true),0);
            TextView clock=text("",32,true);clock.setGravity(Gravity.CENTER);
            if(art.ready()){
                FrameLayout face=new FrameLayout(this);
                face.addView(art.view("decor/wreath_timer",dp(220)),new FrameLayout.LayoutParams(-1,-1));
                face.addView(clock,new FrameLayout.LayoutParams(dp(154),-1,Gravity.CENTER));
                LinearLayout.LayoutParams faceParams=new LinearLayout.LayoutParams(-1,dp(220));faceParams.topMargin=dp(8);c.addView(face,faceParams);
            }else add(c,clock,8);
            Runnable update=()->{long end=prefs.getLong("timer:end:"+key,0);long left=Math.max(0,(end-System.currentTimeMillis()+999)/1000);clock.setText(left==0?"Завершён":fmt(left));};
            clocks.add(update);update.run();
            add(c,button("+ 1 минута",()->{long now=System.currentTimeMillis();prefs.edit().putLong("timer:end:"+key,Math.max(now,prefs.getLong("timer:end:"+key,now))+60000).apply();TimerAlarm.schedule(this,key);update.run();}),8);
            if(prefs.getInt("timer:recipe:"+key,-1)>0)add(c,button("Открыть в приготовлении",()->{recipeId=prefs.getInt("timer:recipe:"+key,-1);timerKey=key;navigate("cookTimer");}),8);
            add(c,button("Удалить",()->{prefs.edit().remove("timer:end:"+key).remove("timer:label:"+key).remove("timer:recipe:"+key).apply();TimerAlarm.cancel(this,key);render();}),8);
        }
    }
}
