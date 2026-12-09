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
        if(state!=null){screen=state.getString("screen","home");recipeId=state.getInt("recipeId",-1);query=state.getString("query","");favoritesOnly=state.getBoolean("favoritesOnly",false);}
        render();
    }
    @Override protected void onResume(){super.onResume();handler.removeCallbacks(tick);handler.post(tick);}
    @Override protected void onPause(){handler.removeCallbacks(tick);super.onPause();}
    @Override protected void onSaveInstanceState(Bundle state){state.putString("screen",screen);state.putInt("recipeId",recipeId);state.putString("query",query);state.putBoolean("favoritesOnly",favoritesOnly);super.onSaveInstanceState(state);}
    @Override public void onBackPressed(){if(!screen.equals("home")){screen=(screen.equals("cook")||screen.equals("calculator"))?"recipe":screen.equals("recipe")?"catalog":"home";render();}else super.onBackPressed();}
    private int dp(float v){return (int)(getResources().getDisplayMetrics().density*v+0.5f);}
    private JSONObject recipe(){for(int i=0;i<recipes.length();i++){JSONObject r=recipes.optJSONObject(i);if(r!=null&&r.optInt("id")==recipeId)return r;}return null;}
    private GradientDrawable bg(int color,int border){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(18));if(border!=0)d.setStroke(dp(1),border);return d;}
    private TextView text(String value,int sp,boolean heading){TextView t=new TextView(this);t.setText(value);t.setTextColor(INK);t.setTextSize(sp);t.setLineSpacing(dp(2),1.05f);if(heading)t.setTypeface(Typeface.create("serif",Typeface.BOLD));return t;}
    private LinearLayout column(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private void add(LinearLayout target,View child,int top){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(top);target.addView(child,p);}
    private LinearLayout card(LinearLayout target){LinearLayout c=column();c.setPadding(dp(16),dp(13),dp(16),dp(13));c.setBackground(bg(PAPER,EDGE));add(target,c,12);return c;}
    private Button button(String label,Runnable action){Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextSize(16);b.setTextColor(Color.WHITE);b.setMinHeight(dp(48));b.setBackground(bg(OLIVE,0));b.setOnClickListener(v->action.run());return b;}
    private CheckBox check(String label,String key){CheckBox c=new CheckBox(this);c.setText(label);c.setTextSize(16);c.setTextColor(INK);c.setMinHeight(dp(48));c.setChecked(prefs.getBoolean(key,false));c.setOnCheckedChangeListener((v,checked)->prefs.edit().putBoolean(key,checked).apply());return c;}
    private void render(){
        clocks.clear();
        shell=column();shell.setBackgroundColor(CREAM);
        if(Build.VERSION.SDK_INT>=35){
            shell.setOnApplyWindowInsetsListener((view,insets)->{
                android.graphics.Insets a=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                view.setPadding(a.left,a.top,a.right,a.bottom);return insets;
            });
        }
        setContentView(shell);
        shell.requestApplyInsets();
        FrameLayout heading=new FrameLayout(this);
        TextView header=text("GNOME CHEF",30,true);header.setGravity(Gravity.CENTER);header.setPadding(dp(12),dp(14),dp(12),dp(3));heading.addView(header,new FrameLayout.LayoutParams(-1,-2));
        if(art.ready()){
            ImageView left=art.view("decor/corner_top_left",dp(68));ImageView right=art.view("decor/corner_top_left",dp(68));right.setScaleX(-1);
            heading.addView(left,new FrameLayout.LayoutParams(dp(54),dp(54),Gravity.TOP|Gravity.LEFT));
            heading.addView(right,new FrameLayout.LayoutParams(dp(54),dp(54),Gravity.TOP|Gravity.RIGHT));
        }
        add(shell,heading,0);
        TextView sub=text("Кулинарная книга Гнома",16,false);sub.setGravity(Gravity.CENTER);sub.setTextColor(ROSE);add(shell,sub,0);
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);shell.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        body=column();body.setPadding(dp(16),dp(12),dp(16),dp(24));scroll.addView(body);
        if(screen.equals("recipe")&&recipe()!=null)showRecipe(recipe());
        else if(screen.equals("cook")&&recipe()!=null)showCook(recipe());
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
        add(shell,nav,0);
        if(screen.equals("cook"))getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
    private void showCatalog(){
        illustratedHeading(favoritesOnly?"Избранные рецепты":"Рецепты",favoritesOnly?"functions/favorites":"characters/chef_book");
        CheckBox filter=new CheckBox(this);filter.setText("Только избранное");filter.setTextColor(INK);filter.setChecked(favoritesOnly);filter.setOnCheckedChangeListener((v,checked)->{favoritesOnly=checked;render();});add(body,filter,6);
        EditText search=new EditText(this);search.setSingleLine(true);search.setHint("Найти рецепт или ингредиент");search.setText(query);search.setTextColor(INK);add(body,search,8);
        LinearLayout list=column();add(body,list,4);populate(list);
        search.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int c,int f){}
            public void onTextChanged(CharSequence s,int a,int b,int c){query=s.toString();populate(list);}
            public void afterTextChanged(Editable e){}
        });
    }
    private void populate(LinearLayout list){
        list.removeAllViews();int found=0;String q=query.trim().toLowerCase(Locale.ROOT);
        for(int i=0;i<recipes.length();i++){
            JSONObject r=recipes.optJSONObject(i);if(r==null||!(r.optString("title")+" "+r.optString("category")+" "+r.optJSONArray("ingredients")).toLowerCase(Locale.ROOT).contains(q))continue;
            if(favoritesOnly&&!prefs.getBoolean("favorite:"+r.optInt("id"),false))continue;
            found++;LinearLayout c=card(list);if(art.ready())picture(c,Art.category(r.optString("category")),104);add(c,text(r.optString("category"),14,false),0);add(c,text(r.optString("title"),21,true),4);
            final int id=r.optInt("id");add(c,check("В избранное","favorite:"+id),4);add(c,button("Открыть рецепт",()->{recipeId=id;screen="recipe";render();}),10);
        }
        if(found==0)add(list,text("Ничего не найдено",18,false),16);
    }
    private void showRecipe(JSONObject r){
        add(body,text(r.optString("title"),27,true),0);picture(body,Art.category(r.optString("category")),120);add(body,text(r.optString("category"),16,false),6);
        add(body,button("Начать приготовление",()->{screen="cook";render();}),16);
        add(body,check("В избранное","favorite:"+recipeId),4);
        add(body,button("Добавить продукты в список покупок",()->{addShopping(r);Toast.makeText(this,"Продукты добавлены",Toast.LENGTH_SHORT).show();}),8);
        add(body,button("Пересчитать ингредиенты",()->navigate("calculator")),8);
        add(body,button("Личная заметка о приготовлении",()->noteDialog(r)),8);
        LinearLayout c=card(body);add(c,text("Ингредиенты",23,true),0);
        JSONArray items=r.optJSONArray("ingredients");String group="";
        for(int i=0;i<items.length();i++){JSONObject item=items.optJSONObject(i);String g=item.optString("group");
            if(!g.equals(group)){group=g;add(c,text(g,17,true),10);}
            add(c,check(item.optString("name")+" — "+item.optString("quantity"),"ingredient:"+recipeId+":"+i),1);
        }
        LinearLayout full=card(body);add(full,text("Исходный рецепт",22,true),0);
        add(full,text(r.optString("sourceMarkdown").replace("**",""),16,false),8);
    }
    private JSONObject findRecipe(int id){
        for(int i=0;i<recipes.length();i++){JSONObject r=recipes.optJSONObject(i);if(r!=null&&r.optInt("id")==id)return r;}
        return null;
    }
    private void navigate(String page){screen=page;render();}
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
        if(!art.ready())add(body,text("Инженерная сборка: художественный архив не подключён.",14,false),0);
        LinearLayout hero=card(body);
        TextView welcome=text("Добро пожаловать!",30,true);welcome.setGravity(Gravity.CENTER);add(hero,welcome,0);
        TextView subtitle=text("Что сегодня готовим?",19,false);subtitle.setGravity(Gravity.CENTER);add(hero,subtitle,5);
        if(art.ready()){
            LinearLayout scene=new LinearLayout(this);scene.setGravity(Gravity.BOTTOM);
            scene.addView(art.view("characters/chef_spoon",dp(184)),new LinearLayout.LayoutParams(0,dp(184),2));
            scene.addView(art.view("decor/cottage",dp(150)),new LinearLayout.LayoutParams(0,dp(150),3));
            add(hero,scene,8);ornament(hero,"decor/divider_heart");
        }
        TextView count=text(recipes.length()+" рецептов • доступны без интернета",16,false);count.setGravity(Gravity.CENTER);add(hero,count,8);
        add(hero,button("Открыть рецепты",()->{favoritesOnly=false;navigate("catalog");}),12);
        String[] names={"Избранное","Таймеры","Список покупок","Меню на неделю","Что есть дома?","Калькулятор"};
        String[] paths={"functions/favorites","kitchen/alarm_clock","kitchen/vegetable_basket","kitchen/calendar","functions/pantry","kitchen/scales"};
        Runnable[] actions={()->{favoritesOnly=true;navigate("catalog");},()->navigate("timers"),()->navigate("shopping"),()->navigate("plan"),()->navigate("pantry"),()->chooseRecipe("Выберите рецепт",r->{recipeId=r.optInt("id");navigate("calculator");})};
        int cols=getResources().getConfiguration().screenWidthDp>=600?3:2;
        for(int i=0;i<names.length;i+=cols){
            LinearLayout row=new LinearLayout(this);row.setBaselineAligned(false);
            for(int j=i;j<Math.min(i+cols,names.length);j++)featureTile(row,names[j],paths[j],actions[j]);
            add(body,row,12);
        }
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
            CheckBox box=new CheckBox(this);box.setText(item.optString("name")+" — "+item.optString("quantity"));box.setTextColor(INK);box.setTextSize(17);box.setChecked(item.optBoolean("checked"));
            box.setOnCheckedChangeListener((v,checked)->{try{item.put("checked",checked);saveArray("shopping",list);render();}catch(JSONException ignored){}});
            add(c,box,0);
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
            if(r!=null){selected.add(id);add(c,text(r.optString("title"),17,false),6);}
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
        illustratedHeading("Семейная книга","kitchen/family_books");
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
                add(c,text(item.optString("name"),18,true),0);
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
        add(body,button("Выбрать продукты ("+selected.size()+")",()->{
            String[] keys=known.keySet().toArray(new String[0]);String[] labels=new String[keys.length];boolean[] checked=new boolean[keys.length];
            for(int i=0;i<keys.length;i++){labels[i]=known.get(keys[i]);checked[i]=selected.contains(keys[i]);}
            new AlertDialog.Builder(this).setTitle("Продукты дома").setMultiChoiceItems(labels,checked,(d,pos,value)->checked[pos]=value)
                .setNegativeButton("Отмена",null).setPositiveButton("Сохранить",(d,w)->{
                    Set<String> updated=new HashSet<>();for(int i=0;i<keys.length;i++)if(checked[i])updated.add(keys[i]);
                    prefs.edit().putStringSet("pantry",updated).apply();render();
                }).show();
        }),12);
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
        add(body,text("Подходящие идеи",23,true),18);
        for(JSONObject r:sorted){
            LinearLayout c=card(body);add(c,text(r.optString("title"),20,true),0);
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
        JSONArray groups=r.optJSONArray("groups");
        if(recipeId==2||recipeId==3||recipeId==4){
            String[] options=recipeId==2?new String[]{"Хлебопечка","Тестомес"}:new String[]{"Аэрогриль","Духовка"};
            Spinner selector=new Spinner(this);selector.setAdapter(new ArrayAdapter<String>(this,android.R.layout.simple_spinner_dropdown_item,options));
            int selected=prefs.getInt("variant:"+recipeId,0);selector.setSelection(selected);add(body,selector,12);
            selector.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){
                public void onItemSelected(AdapterView<?> p,View v,int pos,long id){if(pos!=prefs.getInt("variant:"+recipeId,0)){prefs.edit().putInt("variant:"+recipeId,pos).apply();render();}}
                public void onNothingSelected(AdapterView<?> p){}
            });
        }
        int variant=prefs.getInt("variant:"+recipeId,0);
        for(int i=0;i<groups.length();i++){
            JSONObject group=groups.optJSONObject(i);String title=group.optString("title");
            if(recipeId==2&&((variant==0&&group.optBoolean("alternative"))||(variant==1&&!group.optBoolean("alternative"))))continue;
            if((recipeId==3||recipeId==4)&&((title.startsWith("Аэрогриль")&&variant==1)||(title.startsWith("Духовка")&&variant==0)))continue;
            add(body,text(title,23,true),16);
            JSONArray steps=group.optJSONArray("steps");
            for(int j=0;j<steps.length();j++){
                JSONObject step=steps.optJSONObject(j);LinearLayout c=card(body);
                add(c,check((j+1)+". "+step.optString("text"),"step:"+step.optString("id")),0);
                JSONArray timers=step.optJSONArray("timers");
                for(int k=0;k<timers.length();k++){
                    JSONObject t=timers.optJSONObject(k);String key=step.optString("id")+":"+k;
                    add(c,button(t.optString("label")+" · "+fmt(t.optInt("minSeconds"))+(t.optInt("minSeconds")!=t.optInt("maxSeconds")?" – "+fmt(t.optInt("maxSeconds")):""),()->timerDialog(key,t)),8);
                }
            }
        }
        JSONArray notes=r.optJSONArray("notes");
        for(int i=0;i<notes.length();i++){JSONObject n=notes.optJSONObject(i);LinearLayout c=card(body);add(c,text(n.optString("title"),20,true),0);add(c,text(n.optString("text").replace("**",""),16,false),6);}
    }
    private String fmt(long seconds){return String.format(Locale.ROOT,"%02d:%02d:%02d",seconds/3600,(seconds/60)%60,seconds%60);}
    private void timerDialog(String key,JSONObject t){
        LinearLayout form=column();form.setPadding(dp(20),dp(12),dp(20),dp(4));add(form,text("Длительность в секундах",16,false),0);
        EditText value=new EditText(this);value.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);value.setText(String.valueOf(t.optInt("minSeconds")));add(form,value,8);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle(t.optString("label")).setView(form).setNegativeButton("Отмена",null).setPositiveButton("Старт",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            try{long seconds=Long.parseLong(value.getText().toString());if(seconds<1||seconds>604800)throw new NumberFormatException();
                prefs.edit().putLong("timer:end:"+key,System.currentTimeMillis()+seconds*1000).putString("timer:label:"+key,t.optString("label")).apply();
                TimerAlarm.schedule(this,key);
                dialog.dismiss();if(screen.equals("timers"))render();Toast.makeText(this,"Таймер запущен",Toast.LENGTH_SHORT).show();
            }catch(NumberFormatException e){value.setError("Введите от 1 до 604800 секунд");}
        }));dialog.show();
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
            add(c,button("Удалить",()->{prefs.edit().remove("timer:end:"+key).remove("timer:label:"+key).apply();TimerAlarm.cancel(this,key);render();}),8);
        }
    }
}
