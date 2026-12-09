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
    private SharedPreferences prefs;
    private LinearLayout shell, body;
    private String screen="catalog", query="";
    private int recipeId=-1;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final List<Runnable> clocks=new ArrayList<>();
    private final Runnable tick=new Runnable(){
        public void run(){for(Runnable update:new ArrayList<>(clocks))update.run();handler.postDelayed(this,250);}
    };

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        prefs=getSharedPreferences("chef",MODE_PRIVATE);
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
        if(state!=null){screen=state.getString("screen","catalog");recipeId=state.getInt("recipeId",-1);query=state.getString("query","");}
        render();
    }
    @Override protected void onResume(){super.onResume();handler.removeCallbacks(tick);handler.post(tick);}
    @Override protected void onPause(){handler.removeCallbacks(tick);super.onPause();}
    @Override protected void onSaveInstanceState(Bundle state){state.putString("screen",screen);state.putInt("recipeId",recipeId);state.putString("query",query);super.onSaveInstanceState(state);}
    @Override public void onBackPressed(){if(!screen.equals("catalog")){screen=screen.equals("cook")?"recipe":"catalog";render();}else super.onBackPressed();}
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
        TextView header=text("GNOME CHEF",30,true);header.setGravity(Gravity.CENTER);header.setPadding(dp(12),dp(14),dp(12),dp(3));add(shell,header,0);
        TextView sub=text("Кулинарная книга Гнома",16,false);sub.setGravity(Gravity.CENTER);sub.setTextColor(ROSE);add(shell,sub,0);
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);shell.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        body=column();body.setPadding(dp(16),dp(12),dp(16),dp(24));scroll.addView(body);
        if(screen.equals("recipe")&&recipe()!=null)showRecipe(recipe());
        else if(screen.equals("cook")&&recipe()!=null)showCook(recipe());
        else if(screen.equals("timers"))showTimers();
        else {screen="catalog";showCatalog();}
        LinearLayout nav=new LinearLayout(this);nav.setPadding(dp(12),dp(8),dp(12),dp(8));
        Button catalog=button("Рецепты",()->{screen="catalog";render();});
        Button timers=button("Таймеры",()->{screen="timers";render();});
        nav.addView(catalog,new LinearLayout.LayoutParams(0,-2,1));
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.leftMargin=dp(8);nav.addView(timers,p);add(shell,nav,0);
        if(screen.equals("cook"))getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
    private void showCatalog(){
        add(body,text("Рецепты",27,true),0);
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
            found++;LinearLayout c=card(list);add(c,text(r.optString("category"),14,false),0);add(c,text(r.optString("title"),21,true),4);
            final int id=r.optInt("id");add(c,button("Открыть рецепт",()->{recipeId=id;screen="recipe";render();}),10);
        }
        if(found==0)add(list,text("Ничего не найдено",18,false),16);
    }
    private void showRecipe(JSONObject r){
        add(body,text(r.optString("title"),27,true),0);add(body,text(r.optString("category"),16,false),6);
        add(body,button("Начать приготовление",()->{screen="cook";render();}),16);
        LinearLayout c=card(body);add(c,text("Ингредиенты",23,true),0);
        JSONArray items=r.optJSONArray("ingredients");String group="";
        for(int i=0;i<items.length();i++){JSONObject item=items.optJSONObject(i);String g=item.optString("group");
            if(!g.equals(group)){group=g;add(c,text(g,17,true),10);}
            add(c,check(item.optString("name")+" — "+item.optString("quantity"),"ingredient:"+recipeId+":"+i),1);
        }
        LinearLayout full=card(body);add(full,text("Исходный рецепт",22,true),0);
        add(full,text(r.optString("sourceMarkdown").replace("**",""),16,false),8);
    }
    private void showCook(JSONObject r){
        add(body,text(r.optString("title"),25,true),0);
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
        add(body,text("Таймеры",27,true),0);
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
            TextView clock=text("",32,true);add(c,clock,8);
            Runnable update=()->{long end=prefs.getLong("timer:end:"+key,0);long left=Math.max(0,(end-System.currentTimeMillis()+999)/1000);clock.setText(left==0?"Завершён":fmt(left));};
            clocks.add(update);update.run();
            add(c,button("+ 1 минута",()->{long now=System.currentTimeMillis();prefs.edit().putLong("timer:end:"+key,Math.max(now,prefs.getLong("timer:end:"+key,now))+60000).apply();TimerAlarm.schedule(this,key);update.run();}),8);
            add(c,button("Удалить",()->{prefs.edit().remove("timer:end:"+key).remove("timer:label:"+key).apply();TimerAlarm.cancel(this,key);render();}),8);
        }
    }
}
