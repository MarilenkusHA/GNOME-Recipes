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
        EDGE=0xffe6d5c0, SAGE=0xffe8e8ce, BLUSH=0xfff1d9d1,
        SAND=0xfff3e5d3, MUTED=0xff705044, DARK_ROSE=0xff874638;
    private JSONArray recipes;
    private String appliedBookVersion="";
    private int pendingPushRecipe=-1;
    private boolean readPushIntent(Intent intent){
        if(intent==null)return false;
        int id=intent.getIntExtra("pushRecipeId",-1);intent.removeExtra("pushRecipeId");
        if(id<1||id>=1000)return false;
        pendingPushRecipe=id;screen="catalog";
        return openPendingPush();
    }
    private boolean openPendingPush(){
        if(pendingPushRecipe<1)return false;
        JSONObject r=findRecipe(pendingPushRecipe);if(r==null)return false;
        recordRecipeView(r);recipeId=pendingPushRecipe;pendingPushRecipe=-1;screen="recipe";focusStep="";allRecipeSteps=false;return true;
    }
    private void applySyncedBook() throws JSONException {
        RecipeSync.Snapshot snapshot=RecipeSync.snapshot();
        JSONArray next=snapshot.recipes;JSONArray local=migratePersonalRecipes();
        for(int i=0;i<local.length();i++)next.put(local.getJSONObject(i));
        recipes=next;appliedBookVersion=snapshot.version;
    }
    private static final long BOOK_CHECK_INTERVAL_MS=30_000L;
    private static final BookRefreshPolicy.PollOwner BOOK_POLLER=new BookRefreshPolicy.PollOwner();
    private final Runnable releaseBookResources=this::releaseBookPollingResources;
    private boolean bookChecking;
    private BookSyncPresentation.Status bookResult=BookSyncPresentation.Status.IDLE;
    private BookSyncDialog bookSyncDialog;
    private android.net.ConnectivityManager bookConnectivity;
    private android.net.ConnectivityManager.NetworkCallback bookNetworkCallback;
    private final Runnable bookPoll=new Runnable(){
        @Override public void run(){
            if(!foreground||isFinishing()||isDestroyed())return;
            refreshBook();
            handler.postDelayed(this,BOOK_CHECK_INTERVAL_MS);
        }
    };
    private void startBookPolling(){
        BOOK_POLLER.claim(releaseBookResources);
        handler.removeCallbacks(bookPoll);
        handler.postDelayed(bookPoll,BOOK_CHECK_INTERVAL_MS);
        if(bookNetworkCallback!=null)return;
        bookConnectivity=(android.net.ConnectivityManager)getSystemService(CONNECTIVITY_SERVICE);
        if(bookConnectivity==null)return;
        final android.net.ConnectivityManager.NetworkCallback callback=new android.net.ConnectivityManager.NetworkCallback(){
            @Override public void onAvailable(android.net.Network network){
                handler.post(()->{if(foreground&&bookNetworkCallback==this)refreshBook();});
            }
        };
        try{bookNetworkCallback=callback;bookConnectivity.registerDefaultNetworkCallback(callback);}
        catch(RuntimeException e){bookNetworkCallback=null;}
    }
    private void stopBookPolling(){BOOK_POLLER.release(releaseBookResources);}
    private void releaseBookPollingResources(){
        handler.removeCallbacks(bookPoll);
        if(bookNetworkCallback!=null&&bookConnectivity!=null)try{bookConnectivity.unregisterNetworkCallback(bookNetworkCallback);}catch(RuntimeException ignored){}
        bookNetworkCallback=null;
    }
    private void updateBookSyncDialog(){
        BookSyncDialog view=bookSyncDialog;
        if(view!=null&&view.dialog.isShowing()){
            view.update(bookChecking?BookSyncPresentation.Status.CHECKING:bookResult,
                    prefs.getLong("book:lastSuccessfulCheck",0));
        }
    }
    private boolean bookHasInternet(){
        android.net.ConnectivityManager cm=(android.net.ConnectivityManager)getSystemService(CONNECTIVITY_SERVICE);
        if(cm==null)return true; // Unknown connectivity is not evidence that the device is offline.
        try{
            android.net.Network network=cm.getActiveNetwork();
            if(network==null)return false;
            android.net.NetworkCapabilities caps=cm.getNetworkCapabilities(network);
            return caps==null||caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        }catch(SecurityException unavailable){return true;}
    }
    private void showBookSyncSettings(){
        if(isFinishing()||isDestroyed()||(bookSyncDialog!=null&&bookSyncDialog.dialog.isShowing()))return;
        BookSyncDialog view=new BookSyncDialog();
        bookSyncDialog=view;
        view.dialog.setOnDismissListener(d->{if(bookSyncDialog==view)bookSyncDialog=null;});
        showReviewDialog(view.dialog);
        updateBookSyncDialog();
    }
    private void closeBookSyncSettings(){
        BookSyncDialog view=bookSyncDialog;
        bookSyncDialog=null;
        if(view!=null)view.dialog.dismiss();
    }
    private final class BookSyncDialog {
        final Dialog dialog;
        final TextView lastCheck,status;
        final View refresh;
        BookSyncDialog(){
            LinearLayout content=column();dialog=reviewDialog(content,true);
            LinearLayout head=horizontal();head.setGravity(Gravity.CENTER_VERTICAL);
            View close=planDayAction("×","Закрыть",false,dialog::dismiss);
            LinearLayout decorated=horizontal();decorated.setGravity(Gravity.CENTER);
            ImageView left=art.view("decor/olive",dp(40));
            ImageView right=art.view("decor/olive",dp(40));right.setScaleX(-1);
            TextView title=masterTitle("Обновление книги",22);
            title.setGravity(Gravity.CENTER);
            decorated.addView(left,new LinearLayout.LayoutParams(dp(24),dp(25)));
            decorated.addView(title,new LinearLayout.LayoutParams(0,-2,1));
            decorated.addView(right,new LinearLayout.LayoutParams(dp(24),dp(25)));
            head.addView(decorated,new LinearLayout.LayoutParams(0,-2,1));
            head.addView(close,new LinearLayout.LayoutParams(dp(48),dp(48)));add(content,head,0);
            TextView intro=homeText("Книга обновляется автоматически. Новые рецепты и изменения появятся при подключении к интернету.",15,false);
            intro.setGravity(Gravity.CENTER);add(content,intro,8);
            lastCheck=homeText("",14,true);lastCheck.setGravity(Gravity.CENTER);add(content,lastCheck,12);
            status=homeText("",14,false);status.setGravity(Gravity.CENTER);
            status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);add(content,status,6);
            refresh=profileAction("↻ Обновить книгу","",true,false,true,()->{
                if(bookSyncDialog==this&&dialog.isShowing()&&!bookChecking)refreshBook();
            });
            add(content,refresh,10);
        }
        void update(BookSyncPresentation.Status state,long checked){
            lastCheck.setVisibility(checked>0?View.VISIBLE:View.GONE);
            if(checked>0)lastCheck.setText("Последняя успешная проверка\n"+
                    BookSyncPresentation.format(checked,TimeZone.getDefault()));
            String message=state.message(checked);
            status.setVisibility(message.isEmpty()?View.GONE:View.VISIBLE);
            status.setText(message);
            boolean enabled=state!=BookSyncPresentation.Status.CHECKING;
            refresh.setEnabled(enabled);refresh.setAlpha(enabled?1f:.62f);
        }
    }
    private boolean bookRefreshScreen(){
        return screen.equals("home")||screen.equals("catalog")||screen.equals("categories");
    }
    private void refreshBook(){
        if(bookChecking||recipes==null||isFinishing()||isDestroyed())return;
        String previousVersion=RecipeSync.version();
        bookChecking=true;updateBookSyncDialog();
        RecipeSync.refresh(this,success->{
            bookChecking=false;
            if(isFinishing()||isDestroyed()||recipes==null)return;
            bookResult=BookSyncPresentation.finish(success,success||bookHasInternet(),previousVersion,RecipeSync.version());
            if(success)prefs.edit().putLong("book:lastSuccessfulCheck",System.currentTimeMillis()).apply();
            updateBookSyncDialog();
            // The verified snapshot may be committed while an editor, dialog or cooking session is open.
            // Apply it only on a safe foreground screen; normal navigation also applies it.
            if(foreground&&hasWindowFocus()&&!(getCurrentFocus() instanceof EditText)&&bookRefreshScreen()){
                boolean changed=!appliedBookVersion.equals(RecipeSync.version());
                if(changed){try{applySyncedBook();art=new Art(this);}catch(JSONException e){changed=false;}}
                if(openPendingPush())render();
                else if(changed&&scroll!=null){
                    if(screen.equals("catalog")&&catalogPageGrid!=null){
                        catalogPageRemember();catalogPageRefresh(true);
                    }else renderAtSameScroll();
                }
            }
        });
    }
    private Art art;
    private ChefTimers timers;
    private CookingSessionPrefs cookingSessions;
    private boolean showBought, timerHistoryExpanded, substitutionTab, fastFilter;
    private SharedPreferences prefs;
    private LinearLayout shell, body;
    private PageZoom pageZoom;
    private String screen="home", query="";
    // Shopping has no independent tab; remember the actual entry screen.
    private String shoppingReturnScreen="home";
    private boolean favoritesOnly=false;
    private int recipeId=-1;
    private String pendingExport;
    private android.speech.tts.TextToSpeech speech;
    private boolean speechReady;
    private String timerKey="", focusStep="", categoryFilter="";
    private ScrollView scroll;
    private View focusedTimer;
    private String homeTimerFocus="";
    private LinearLayout cookingFooter;
    private boolean allRecipeSteps;
    private boolean planByDay=false;
    private String planSelectedDate="";
    private int planReturnRecipe=-1, planReturnY;
    private void openPlanDish(JSONObject dish){
        planReturnRecipe=dish.optInt("id",-1);
        planReturnY=scroll==null?0:scroll.getScrollY();
        selectRecipe(dish);
    }
    private void returnToPlan(){
        int y=planReturnY;
        navigate("plan");
        ScrollView target=scroll;
        target.post(()->{if(scroll==target)target.scrollTo(0,y);});
    }
    private final Set<Integer> planExtraMeals=new HashSet<>();
    private Boolean planNotificationPermission;
    private List<JSONObject> homeRecipes=Collections.emptyList();
    private int homeDay;
    private Runnable homeFamilyRefresh;
    private final Runnable refreshHomeDate=new Runnable() {
        @Override public void run() {
            if (recipes!=null && screen.equals("home") && homeDay!=today()) renderAtSameScroll();
            Calendar next=Calendar.getInstance();
            next.add(Calendar.DATE,1);
            next.set(Calendar.HOUR_OF_DAY,0);
            next.set(Calendar.MINUTE,0);
            next.set(Calendar.SECOND,0);
            next.set(Calendar.MILLISECOND,0);
            handler.postDelayed(this,Math.max(1,Math.min(60_000,next.getTimeInMillis()-System.currentTimeMillis())));
        }
    };
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final List<Runnable> clocks=new ArrayList<>();
    private final Runnable tick=new Runnable(){
        public void run(){for(Runnable update:new ArrayList<>(clocks))update.run();handler.postDelayed(this,250);}
    };

    @Override protected void attachBaseContext(Context base){
        boolean dark=base.getSharedPreferences("chef",MODE_PRIVATE).getBoolean("profile:dark",false);
        android.content.res.Configuration config=new android.content.res.Configuration(base.getResources().getConfiguration());
        config.uiMode=(config.uiMode&~android.content.res.Configuration.UI_MODE_NIGHT_MASK)|(dark?android.content.res.Configuration.UI_MODE_NIGHT_YES:android.content.res.Configuration.UI_MODE_NIGHT_NO);
        super.attachBaseContext(base.createConfigurationContext(config));
    }
    private void profileDarkMode(boolean dark){
        prefs.edit().putBoolean("profile:dark",dark).apply();
        if(Build.VERSION.SDK_INT>=31){
            android.app.UiModeManager manager=getSystemService(android.app.UiModeManager.class);
            if(manager!=null)manager.setApplicationNightMode(dark?android.app.UiModeManager.MODE_NIGHT_YES:android.app.UiModeManager.MODE_NIGHT_NO);
        }
        recreate();
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        prefs=getSharedPreferences("chef",MODE_PRIVATE);
        cookingSessions=new CookingSessionPrefs(prefs);
        familyCloud=new FamilyCloud(this,prefs);
        boolean dark=prefs.getBoolean("profile:dark",false);
        if(dark&&Build.VERSION.SDK_INT>=29){
            getWindow().getDecorView().setForceDarkAllowed(true);
            getWindow().setStatusBarColor(0xff292722);getWindow().setNavigationBarColor(0xff292722);
            getWindow().getDecorView().setSystemUiVisibility(0);
        }
        art=new Art(this);
        timers=new ChefTimers(this,prefs);
        TimerAlarm.init(this);
        for(TimerAlarm.Entry live:TimerAlarm.list(this))TimerAlarm.schedule(this,live.key);
        if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED && !prefs.getBoolean("notificationPrompted",false)){
            prefs.edit().putBoolean("notificationPrompted",true).apply();
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},42);
        }
        try{
            RecipeSync.start(this);
            applySyncedBook();
        }catch(Exception e){
            TextView error=new TextView(this); error.setText("Не удалось открыть встроенную книгу: "+e.getMessage());setContentView(error);return;
        }
        if(state!=null){planSelectedDate=state.getString("planSelectedDate","");
            planReturnRecipe=state.getInt("planReturnRecipe",-1);
            previousTimerScreen=state.getString("timerReturn");previousTimerY=state.getInt("timerReturnY");previousTimerKey=state.getString("timerReturnKey","");planReturnY=state.getInt("planReturnY",0);pendingExport=state.getString("pendingExport");screen=state.getString("screen","home");shoppingReturnScreen=NavigationSection.shoppingReturn(state.getString("shoppingReturnScreen","home"));recipeId=state.getInt("recipeId",-1);query=state.getString("query","");favoritesOnly=state.getBoolean("favoritesOnly",false);timerKey=state.getString("timerKey","");focusStep=state.getString("focusStep","");}
        if(!checkpointCooking(false,true))cookingStorageError();
        if(state!=null&&(screen.equals("cook")||screen.equals("cookTimer"))){
            JSONObject saved=findRecipe(recipeId);
            if(!savedCookingAvailable(saved)||(recipeId!=prefs.getInt("cooking:recipe",-1)&&!activateCooking(recipeId)))screen="timers";
            else{focusStep=sessionString(recipeId,"cooking:focus","");screen="cook";timerKey="";}
        }
        catalogPageRestore(state);
        if(state!=null)categoriesState.restore(state.getStringArray("categoriesPage:state"));
        if(state==null&&getIntent().getBooleanExtra("openPlan",false))openPlanIntent(getIntent());else if(!openTimerIntent(getIntent()))readPushIntent(getIntent());
        planRestoreReminders();
        render();
        // A normal installation opens the book, never an invitation or registration prompt.
        prefs.edit().remove(INVITE_PREF).putBoolean("profile:nameConfigured",true).apply();
        handler.postDelayed(()->ChefUpdates.check(this,false),2500);
    }
    @Override protected void onResume(){
        super.onResume();
        startInbox();
        startBookPolling();
        if(memberCatalogResume){memberCatalogResume=false;if(screen.equals("profile"))render();}
        if(returnNotebookPhoto!=null){NotebookForm form=returnNotebookPhoto;returnNotebookPhoto=null;handler.post(form::resume);}
        if(recipes!=null){refreshBook();if(planNotificationPermission==null||planNotificationPermission!=planNotificationsAllowed())planRestoreReminders();}
        if(homeFamilyRefresh!=null&&screen.equals("home"))homeFamilyRefresh.run();
        if(screen.equals("profile")&&familyCloud!=null&&familyCloud.hasSession())renderAtSameScroll();
        if(familyCloud!=null&&familyCloud.hasSession()){String display=profileName();new Thread(()->{try{familyCloud.syncDisplayName(display);}catch(Exception ignored){}},"chef-profile-name").start();}
        ChefPush.configure(this);
        handler.post(this::recoverPersonalDeletion);
        handler.removeCallbacks(tick);handler.post(tick);
        handler.removeCallbacks(refreshHomeDate);handler.post(refreshHomeDate);
    }
    @Override protected void onPause(){stopBookPolling();checkpointCooking(false,false);stopInbox();handler.removeCallbacks(tick);handler.removeCallbacks(refreshHomeDate);super.onPause();}
    @Override protected void onDestroy() {
        stopBookPolling();
        closeBookSyncSettings();
        if(quickIngredientsDialog!=null)quickIngredientsDialog.dismiss();
        if (speech!=null) speech.shutdown();
        super.onDestroy();
    }
    @Override protected void onSaveInstanceState(Bundle state){state.putString("planSelectedDate",planSelectedDate);
        state.putInt("planReturnRecipe",planReturnRecipe);
        state.putString("timerReturn",previousTimerScreen);state.putInt("timerReturnY",previousTimerY);state.putString("timerReturnKey",previousTimerKey);state.putInt("planReturnY",planReturnY);state.putString("pendingExport",pendingExport);state.putString("screen",screen.equals("memberCatalog")?"profile":screen);state.putString("shoppingReturnScreen",shoppingReturnScreen);state.putInt("recipeId",recipeId);state.putString("query",query);state.putBoolean("favoritesOnly",favoritesOnly);state.putString("timerKey",timerKey);state.putString("focusStep",focusStep);catalogPageSave(state);if(screen.equals("categories")&&scroll!=null)categoriesState.scrollY=scroll.getScrollY();state.putStringArray("categoriesPage:state",categoriesState.snapshot());super.onSaveInstanceState(state);}
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);if(quickIngredientsDialog!=null)quickIngredientsDialog.dismiss();setIntent(intent);if(intent.getBooleanExtra("openPlan",false)){openPlanIntent(intent);render();}else if(openTimerIntent(intent))render();else if(intent.hasExtra("pushRecipeId")){readPushIntent(intent);render();refreshBook();}}
    private boolean openTimerIntent(Intent intent){
        if(intent==null)return false;
        String key=intent.getStringExtra("timerKey");
        if(key==null)return false;
        String run=intent.getStringExtra("run");
        intent.removeExtra("timerKey");
        if(run==null||run.isEmpty())return false;
        String target=timerDestination(key,run);
        if(target==null)return false;
        screen=target;return true;
    }
    @Override public void onBackPressed(){if(screen.equals("recipe")&&returnFromDelivery())return;if(backFromTimers())return;if(pageZoom!=null&&pageZoom.isZoomed()){pageZoom.reset();return;}if(screen.equals("catalog")&&categoriesState.consumeReturn()){navigate("categories");return;}if(screen.equals("categories")){categoriesState.reset();navigate("home");return;}if(screen.equals("recipe")&&planReturnRecipe!=-1&&recipeId==planReturnRecipe){returnToPlan();return;}
        if(screen.equals("memberCatalog")){navigate("profile");return;}if(screen.equals("cookTimer")){returnToCooking();return;}if(screen.equals("shopping")){String target=NavigationSection.shoppingReturn(shoppingReturnScreen);if((target.equals("recipe")||target.equals("calculator"))&&recipe()==null)target="catalog";navigate(target);return;}if(!screen.equals("home")){screen=(screen.equals("cook")||screen.equals("cookComplete")||screen.equals("calculator"))?"recipe":screen.equals("recipe")?"catalog":"home";render();}else super.onBackPressed();}
    private int dp(float v){return (int)(getResources().getDisplayMetrics().density*v+0.5f);}
    private static final int REVIEW_DEMO_ID=2147483000;
    private JSONObject methodReviewDemo;
    private boolean isReviewDemo(JSONObject recipe){return recipe!=null&&recipe.optInt("id")==REVIEW_DEMO_ID&&recipe.optBoolean("demoOnly32")&&getPackageName().equals("home.gnome.chef.review.home");}
    private JSONObject reviewDemo(){
        if(!getPackageName().equals("home.gnome.chef.review.home"))return null;
        if(methodReviewDemo==null)try(java.io.InputStream in=getAssets().open("method-groups-demo.json");Scanner scanner=new Scanner(in,"UTF-8")){
            scanner.useDelimiter("\\A");JSONObject data=new JSONObject(scanner.next());
            if(!data.optBoolean("demoOnly32")||!"recipe-local-method-demo".equals(data.optString("id")))return null;
            data.put("id",REVIEW_DEMO_ID).put("groups",data.getJSONArray("stepGroups")).put("sourceMarkdown",data.optString("markdown"));
            methodReviewDemo=data;
        }catch(Exception e){return null;}
        return methodReviewDemo;
    }
    private void openReviewDemo(){
        for(int i=0;i<recipes.length();i++){JSONObject r=recipes.optJSONObject(i);if(r!=null&&r.optInt("id")==REVIEW_DEMO_ID){chefAlert().setTitle("ID демонстрации занят").setPositiveButton("Закрыть",null).show();return;}}
        JSONObject demo=reviewDemo();if(demo==null){chefAlert().setTitle("Демонстрация недоступна").setPositiveButton("Закрыть",null).show();return;}
        recipeId=REVIEW_DEMO_ID;focusStep="";navigate("recipe");
    }
    private String recipeShoppingKey(JSONObject recipe){return isReviewDemo(recipe)?"reviewDemo:shopping":"shopping";}
    private void showReviewDemoPurchases(JSONObject recipe){
        JSONArray list=localArray(recipeShoppingKey(recipe));ArrayList<String> lines=new ArrayList<>();
        for(int i=0;i<list.length();i++){JSONObject row=list.optJSONObject(i);if(row!=null)lines.add(row.optString("name")+" — "+row.optString("quantity"));}
        chefAlert().setTitle("Демонстрационные покупки").setMessage(lines.isEmpty()?"Список пуст":TextUtils.join("\n",lines))
            .setPositiveButton("Закрыть",null).setNeutralButton("Очистить только демо",(d,w)->prefs.edit().remove(recipeShoppingKey(recipe)).apply()).show();
    }
    private JSONObject recipe(){return findRecipe(recipeId);}
    private GradientDrawable actionBackground(int color,int border){GradientDrawable d=bg(color,border);d.setCornerRadius(dp(18));return d;}
    // Approved raised artwork at its native height; never compress its ends.
    private android.graphics.drawable.Drawable vintageAction(boolean green){
        int res=getResources().getIdentifier(green?"chef087_family_green_capsule":"chef087_timer_time_plate","drawable",getPackageName());
        return res==0?actionBackground(green?OLIVE:PAPER,EDGE):getDrawable(res);
    }
    private GradientDrawable bg(int color,int border){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(18));if(border!=0)d.setStroke(dp(1),border);return d;}
    private TextView text(String value,int sp,boolean heading){TextView t=new TextView(this);t.setText(value);t.setTextColor(INK);t.setTextSize(sp);t.setLineSpacing(dp(2),1.05f);if(heading)t.setTypeface(Typeface.create("serif",Typeface.BOLD));return t;}
    private LinearLayout column(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private void add(LinearLayout target,View child,int top){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(top);target.addView(child,p);}
    private LinearLayout card(LinearLayout target){LinearLayout c=column();c.setPadding(dp(9),dp(6),dp(9),dp(8));c.setBackground(bg(PAPER,EDGE));add(target,c,8);return c;}
    private Button button(String label,Runnable action){Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextSize(16);b.setTextColor(Color.WHITE);b.setMinHeight(dp(48));if(uiV11()){reviewFrame(b,9,5);b.setTextColor(INK);}else b.setBackground(actionBackground(OLIVE,0));b.setOnClickListener(v->action.run());return b;}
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
        LinearLayout row=horizontal();row.setPadding(dp(3),dp(1),dp(3),dp(1));row.setBackground(bg(PAPER,EDGE));
        int size=largeLayout()?38:34;
        if(art.ready())row.addView(art.view(Art.ingredient(name),dp(size*2)),new LinearLayout.LayoutParams(dp(size),dp(size)));
        row.addView(c,new LinearLayout.LayoutParams(0,-2,1));click(row,"Отметить "+name,()->c.setChecked(!c.isChecked()));return row;
    }

    private CheckBox check(String label,String key){CheckBox c=styledCheck(label);c.setChecked(prefs.getBoolean(key,false));c.setOnCheckedChangeListener((v,checked)->prefs.edit().putBoolean(key,checked).apply());return c;}

    // Shared parchment texture, cropped from the original step-art master.
    // Mirrored tiles avoid a stretched image on phones and tablets.
    private android.graphics.Bitmap paperBitmap,darkPaperBitmap;
    private android.graphics.drawable.Drawable paperBackground() {
        if (paperBitmap==null) {
            try (java.io.InputStream in=getAssets().open("art/decor/paper_main.webp")) {
                paperBitmap=android.graphics.BitmapFactory.decodeStream(in);
                if (paperBitmap!=null) paperBitmap.setDensity(android.util.DisplayMetrics.DENSITY_DEFAULT);
            } catch (java.io.IOException ignored) {}
        }
        boolean dark=prefs!=null&&prefs.getBoolean("profile:dark",false);
        if (paperBitmap==null) return new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                dark?new int[]{0xff302a24,0xff292520,0xff211e1a}:new int[]{0xfffff8ee, CREAM, 0xfff5e8d8});
        if(dark&&darkPaperBitmap==null){
            darkPaperBitmap=android.graphics.Bitmap.createBitmap(paperBitmap.getWidth(),paperBitmap.getHeight(),android.graphics.Bitmap.Config.ARGB_8888);
            darkPaperBitmap.setDensity(android.util.DisplayMetrics.DENSITY_DEFAULT);
            android.graphics.Paint ink=new android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG);
            ink.setColorFilter(new android.graphics.ColorMatrixColorFilter(new float[]{.18f,0,0,0,0,0,.165f,0,0,0,0,0,.15f,0,0,0,0,0,1,0}));
            new android.graphics.Canvas(darkPaperBitmap).drawBitmap(paperBitmap,0,0,ink);
        }
        android.graphics.drawable.BitmapDrawable drawable=new android.graphics.drawable.BitmapDrawable(getResources(),dark?darkPaperBitmap:paperBitmap);
        drawable.setTileModeXY(android.graphics.Shader.TileMode.MIRROR,android.graphics.Shader.TileMode.MIRROR);
        drawable.setFilterBitmap(true);
        return drawable;
    }

    private void render() {
        // Migrate saved navigation from the retired standalone steps screen.
        if("recipeSteps".equals(screen)){screen=recipe()!=null?"recipe":"catalog";allRecipeSteps=true;}
        if(screen.equals("categories")){
            if(categoriesPreviousSoftInput<0)categoriesPreviousSoftInput=getWindow().getAttributes().softInputMode;
            getWindow().setSoftInputMode((categoriesPreviousSoftInput&~WindowManager.LayoutParams.SOFT_INPUT_MASK_ADJUST)|WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        }else if(categoriesPreviousSoftInput>=0){getWindow().setSoftInputMode(categoriesPreviousSoftInput);categoriesPreviousSoftInput=-1;}
        if(!screen.equals("timers"))previousTimerScreen=null;
        if(screen.equals("memberCatalog")&&memberCatalogItems==null)screen="profile";
        if(screen.equals("memberCatalog")){getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);memberCatalogWindow=true;}
        else if(memberCatalogWindow)clearMemberCatalog();
        if(!screen.equals("cook")&&!screen.equals("cookTimer")&&!screen.equals("cookComplete")&&!appliedBookVersion.equals(RecipeSync.version())){
            try{applySyncedBook();art=new Art(this);}catch(JSONException ignored){}
        }
        clocks.clear();
        clearInbox();inboxSlot=null;
        homeFamilyRefresh=null;
        focusedTimer=null;
        cookingFooter=null;
        shell=column();
        shell.setBackground(paperBackground());
        if (Build.VERSION.SDK_INT>=35) {
            shell.setOnApplyWindowInsetsListener((view,insets)->{
                android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                view.setPadding(bars.left,bars.top,bars.right,screen.equals("categories")?Math.max(bars.bottom,insets.getInsets(WindowInsets.Type.ime()).bottom):bars.bottom);
                return insets;
            });
        }
        pageZoom=new PageZoom(this,shell,prefs.getBoolean("profile:gestureZoom",false));
        setContentView(pageZoom);
        shell.requestApplyInsets();
        if(memberCatalogWindow&&!screen.equals("memberCatalog")){getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);memberCatalogWindow=false;}
        scroll=new ScrollView(this);
        pageZoom.setScroll(scroll);
        scroll.setFillViewport(true);
        scroll.setVerticalScrollBarEnabled(false);
        boolean cooking=screen.equals("cook")||screen.equals("cookTimer");
        FrameLayout cookingPage=cooking?new FrameLayout(this):null;
        if(cookingPage!=null){
            shell.addView(cookingPage,new LinearLayout.LayoutParams(-1,0,1));
            cookingPage.addView(scroll,new FrameLayout.LayoutParams(-1,-1));
        }else shell.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        FrameLayout centered=new FrameLayout(this);
        scroll.addView(centered);
        body=column();
        body.setPadding(dp(9),0,dp(9),dp(16));
        int width=getResources().getConfiguration().screenWidthDp;
        int limit=840;
        centered.addView(body,new FrameLayout.LayoutParams(width>limit?dp(limit):-1,-2,Gravity.TOP|Gravity.CENTER_HORIZONTAL));
        // Two shared illustrated headers. Page controls never alter their image geometry.
        boolean home=screen.equals("home"),profile=screen.equals("profile");
        if(home||profile){
            body.setClipChildren(false);body.setClipToPadding(false);
            add(body,profileMasthead(home),0);
        }else if(screen.equals("recipe")||screen.equals("plan")||screen.equals("timers")){
            body.setClipToPadding(false);
            body.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                    new int[]{0x40ffcf6a,0x52fff3c6,0x40ffcf6a}));
            LinearLayout.LayoutParams mast=new LinearLayout.LayoutParams(-1,-2);
            mast.leftMargin=mast.rightMargin=-body.getPaddingLeft();
            body.addView(recipePageMasthead(),mast);
        }else if(cooking||screen.equals("cookComplete")){
            body.setClipToPadding(false);
            body.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,new int[]{0x40ffcf6a,0x52fff3c6,0x40ffcf6a}));
            LinearLayout.LayoutParams mast=new LinearLayout.LayoutParams(-1,-2);mast.leftMargin=mast.rightMargin=-body.getPaddingLeft();body.addView(recipePageMasthead(),mast);
        }else if(screen.equals("categories")){
            body.setFocusableInTouchMode(true);body.requestFocus();body.setClipToPadding(false);body.setClipChildren(false);
            body.setPadding(dp(10),0,dp(10),dp(16));
            LinearLayout.LayoutParams mast=new LinearLayout.LayoutParams(-1,-2);mast.leftMargin=mast.rightMargin=-body.getPaddingLeft();body.addView(recipePageMasthead(),mast);
        }else if(screen.equals("catalog")){
            body.setFocusableInTouchMode(true);body.requestFocus();body.setClipToPadding(false);
            body.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,new int[]{0x40ffcf6a,0x52fff3c6,0x40ffcf6a}));
            LinearLayout.LayoutParams mast=new LinearLayout.LayoutParams(-1,-2);mast.leftMargin=mast.rightMargin=-body.getPaddingLeft();body.addView(catalogPageMasthead(),mast);
        }else{
            body.addView(catalogMasthead(),new LinearLayout.LayoutParams(-1,dp(largeLayout()?99:87)));
            if(!screen.equals("catalog")&&!screen.equals("memberCatalog"))addHeaderControls();
        }
        switch (screen) {
            case "recipe": if (recipe()!=null) showRecipe(recipe()); break;
            case "cook":
            case "cookTimer": if (recipe()!=null) showCook(recipe()); break;
            case "cookComplete": if(recipe()!=null)showCookingComplete(recipe());break;
            case "timers": showTimers(); break;
            case "calculator": if (recipe()!=null) showCalculator(recipe()); break;
            case "pantry": showPantry(); break;
            case "shopping": showShopping(); break;
            case "categories": showCategories(); break;
            case "plan": showPlan(); break;
            case "memberCatalog": showMemberCatalog(); break;
            case "profile": showProfile(); break;
            case "home": showHome(); break;
            default: showCatalog();
        }
        if((cooking||screen.equals("cookComplete"))&&cookingFooter!=null){
            shell.setClipChildren(false);
            if(cookingPage!=null)attachStepControls(cookingPage,scroll,cookingFooter);
            else shell.addView(cookingFooter,new LinearLayout.LayoutParams(-1,-2));
        }
        // One panel, outside the scrolling content, after any cooking controls.
        add(shell,masterNavigation(),0);
        if (cooking) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        boolean fromHomeTimer=screen.equals("timers")&&!homeTimerFocus.isEmpty();
        if ((screen.equals("cookTimer")||fromHomeTimer) && focusedTimer!=null) {
            View timer=focusedTimer;
            ScrollView targetScroll=scroll;
            targetScroll.post(()-> {
                if(scroll!=targetScroll)return;
                android.graphics.Rect rect=new android.graphics.Rect();
                timer.getDrawingRect(rect);
                targetScroll.offsetDescendantRectToMyCoords(timer,rect);
                targetScroll.scrollTo(0,Math.max(0,rect.top-dp(10)));
            });
        }
        if(fromHomeTimer)homeTimerFocus="";
        if(profile&&foreground&&familyCloud.hasSession())handler.postDelayed(inboxPoll,45000);
    }

    private boolean largeLayout() {
        return getResources().getConfiguration().screenWidthDp>=600;
    }

    private void click(View view,String label,Runnable action) {
        view.setContentDescription(label);
        view.setFocusable(true);
        view.setOnClickListener(v->action.run());
    }

    private void image(LinearLayout target,String path,int width,int height) {
        if (art.ready()) target.addView(art.view(path,dp(Math.max(width,height))),
                new LinearLayout.LayoutParams(dp(width),dp(height)));
    }

    private TextView subdued(String label,int size) {
        TextView view=text(label,size,false);
        view.setTextColor(MUTED);
        return view;
    }

    private Button fieldButton(String label,int color,int foreground,int border,Runnable action) {
        Button view=button(label,action);
        view.setMinHeight(dp(44));
        view.setMinimumHeight(dp(44));
        view.setTextSize(14);
        view.setPadding(dp(9),dp(6),dp(9),dp(6));
        view.setTextColor(foreground);
        if(uiV11()){reviewFrame(view,9,6);view.setTextColor(foreground==Color.WHITE?(color==DARK_ROSE?DARK_ROSE:INK):foreground);}else view.setBackground(actionBackground(color,border));
        return view;
    }

    private Button primary(String label,Runnable action) {
        return fieldButton(label,DARK_ROSE,Color.WHITE,0,action);
    }

    private Button outline(String label,Runnable action) {
        return fieldButton(label,PAPER,INK,OLIVE,action);
    }

    private TextView pill(String label,int color) {
        TextView view=text(label,12,false);
        view.setGravity(Gravity.CENTER);
        view.setPadding(dp(8),dp(3),dp(8),dp(3));
        view.setBackground(bg(color,0));
        return view;
    }

    private View iconButton(String name,String label,int color,Runnable action) {
        FrameLayout touch=new FrameLayout(this);
        touch.setMinimumWidth(dp(44));
        touch.setMinimumHeight(dp(44));
        touch.addView(new LineIcon(this,name,color),new FrameLayout.LayoutParams(dp(23),dp(23),Gravity.CENTER));
        click(touch,label,action);
        return touch;
    }

    // The catalog is the source of truth for all compact page headers.
    private View catalogMasthead() {
        int height=largeLayout()?123:111;
        int catalogWidth=Math.min(840,getResources().getConfiguration().screenWidthDp)-18;
        int sideWidth=Math.round(catalogWidth*.30f);
        FrameLayout frame=new FrameLayout(this);
        frame.setMinimumHeight(dp(height));
        for(boolean right:new boolean[]{false,true}){
            ImageView sceneArt=art.exists("decor/catalog_header")
                ?art.catalogHeaderSide(right,dp(catalogWidth))
                :right?art.view("decor/cottage",dp(catalogWidth)):art.portrait("characters/chef_spoon",dp(catalogWidth),.62f);
            sceneArt.setScaleType(ImageView.ScaleType.FIT_END);
            FrameLayout.LayoutParams scenePosition=new FrameLayout.LayoutParams(
                    dp(sideWidth),dp(height-29),Gravity.TOP|(right?Gravity.RIGHT:Gravity.LEFT));
            scenePosition.topMargin=dp(8);frame.addView(sceneArt,scenePosition);
        }
        boolean catalog=screen.equals("catalog")||screen.equals("memberCatalog");
        LinearLayout words=column();words.setGravity(Gravity.CENTER_HORIZONTAL);
        TextView wordmark=text("Кулинарная",largeLayout()?30:23,true);
        wordmark.setGravity(Gravity.CENTER);wordmark.setMaxLines(1);
        if(Build.VERSION.SDK_INT>=26)wordmark.setAutoSizeTextTypeUniformWithConfiguration(
                15,largeLayout()?30:23,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        add(words,wordmark,0);
        TextView sub=subdued("книга Гнома",14);
        sub.setGravity(Gravity.CENTER);sub.setTypeface(Typeface.create("serif",Typeface.NORMAL));
        sub.setTextColor(DARK_ROSE);add(words,sub,0);
        FrameLayout.LayoutParams labels=new FrameLayout.LayoutParams(-1,-2,Gravity.TOP);
        labels.leftMargin=dp(sideWidth+4);labels.rightMargin=dp(sideWidth+4);labels.topMargin=dp(17);
        frame.addView(words,labels);return frame;
    }

    private int headerDividerWidth(){
        return Math.min(250,Math.max(120,Math.min(840,getResources().getConfiguration().screenWidthDp)-122));
    }

    private void addHeaderControls(){
        // Retain navigation and timer shortcuts without overlaying either illustration.
        boolean back=Arrays.asList("recipe","cook","cookTimer","calculator","pantry","categories","timers").contains(screen);
        boolean bell=!screen.equals("timers");
        // The plan and shopping share a single centered divider band with the bell.
        // The original rose artwork is 1200x402; visible alpha is only 178px high.
        // A 65dp band at the original 65dp image height leaves about 18dp above
        // and below its painted ornament, without clipping or overlapping the title.
        if(screen.equals("plan")||screen.equals("shopping")){
            FrameLayout band=new FrameLayout(this);
            if(art.ready()){
                int width=headerDividerWidth();
                ImageView flowers=art.view("decor/divider_rose",dp(width));
                flowers.setScaleType(ImageView.ScaleType.FIT_CENTER);
                band.addView(flowers,new FrameLayout.LayoutParams(dp(width),dp(65),Gravity.CENTER));
            }
            if(bell)band.addView(iconButton("bell","Таймеры",OLIVE,()->navigate("timers")),new FrameLayout.LayoutParams(dp(44),dp(40),Gravity.TOP|Gravity.RIGHT));
            body.addView(band,new LinearLayout.LayoutParams(-1,dp(65)));
            return;
        }
        LinearLayout actions=horizontal();
        if(back)actions.addView(iconButton("back","Назад",INK,this::onBackPressed),new LinearLayout.LayoutParams(dp(44),dp(40)));
        actions.addView(new View(this),new LinearLayout.LayoutParams(0,1,1));
        if(bell)actions.addView(iconButton("bell","Таймеры",OLIVE,()->navigate("timers")),new LinearLayout.LayoutParams(dp(44),dp(40)));
        if(back||bell)add(body,actions,0);
    }

    private void section(LinearLayout target,String title,String action,Runnable onAction) {
        LinearLayout row=horizontal();
        TextView label=text(title,21,true);
        row.addView(label,new LinearLayout.LayoutParams(0,-2,1));
        if (action!=null) {
            Button link=fieldButton(action,Color.TRANSPARENT,INK,0,onAction);
            link.setTextSize(12);
            row.addView(link,new LinearLayout.LayoutParams(-2,-2));
        } else image(row,"decor/divider_rose",76,25);
        add(target,row,8);
    }

    private void pageTitle(String title,String subtitle,String illustration) {
        LinearLayout row=horizontal();
        image(row,illustration,45,43);
        LinearLayout copy=column();
        add(copy,text(title,26,true),0);
        if (subtitle!=null) add(copy,subdued(subtitle,14),0);
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        image(row,"decor/olive",35,42);
        add(body,row,3);
    }

    private EditText searchField(String value,String hint,boolean editable,Runnable action) {
        return searchField(value,hint,editable,action,null);
    }

    private EditText searchField(String value,String hint,boolean editable,Runnable action,FrameLayout header) {
        LinearLayout row=horizontal();
        row.setPadding(dp(11),0,dp(8),0);
        row.setBackground(bg(PAPER,OLIVE));
        row.addView(new LineIcon(this,"search",INK),new LinearLayout.LayoutParams(dp(22),dp(22)));
        EditText search=new EditText(this);
        search.setPadding(dp(8),dp(8),0,dp(8));
        search.setTextColor(INK);search.setHintTextColor(MUTED);
        search.setBackgroundColor(Color.TRANSPARENT);search.setSingleLine(true);search.setTextSize(15);search.setTextScaleX(.91f);
        search.setMinimumHeight(dp(45));search.setHint(hint);search.setText(value);
        row.addView(search,new LinearLayout.LayoutParams(0,-2,1));
        if (!editable) {
            search.setFocusable(false);
            search.setCursorVisible(false);
            click(search,hint,action);
            row.addView(iconButton("filters","Фильтры рецептов",INK,this::homeFilters),
                    new LinearLayout.LayoutParams(dp(36),dp(38)));
            search.setMinimumHeight(dp(39));
        }
        if (editable && screen.equals("catalog"))
            row.addView(iconButton("filters","Фильтры рецептов",INK,this::homeFilters),
                    new LinearLayout.LayoutParams(dp(36),dp(40)));
        if (header==null) add(body,row,screen.equals("catalog")?2:8);
        else header.addView(row,new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM));
        return search;
    }

    private void favorite(FrameLayout target,int id,int color) {
        favorite(target,id,color,false);
    }

    private void favorite(FrameLayout target,int id,int color,boolean inline) {
        String key="favorite:"+id;
        FrameLayout badge=new FrameLayout(this);
        badge.setBackground(bg(prefs.getBoolean(key,false)?DARK_ROSE:inline?Color.TRANSPARENT:0xb0433226,0));
        badge.addView(new LineIcon(this,"heart",color),new FrameLayout.LayoutParams(dp(20),dp(20),Gravity.CENTER));
        FrameLayout.LayoutParams position=new FrameLayout.LayoutParams(dp(44),dp(44),Gravity.RIGHT|Gravity.TOP);
        position.setMargins(0,dp(4),dp(4),0);
        target.addView(badge,position);
        badge.setSelected(prefs.getBoolean(key,false));
        click(badge,"В избранное",()-> {
            boolean selected=!prefs.getBoolean(key,false);
            prefs.edit().putBoolean(key,selected).apply();
            badge.setSelected(selected);
            badge.setBackground(bg(selected?DARK_ROSE:inline?Color.TRANSPARENT:0xb0433226,0));
            badge.setContentDescription(selected?"Убрать из избранного":"В избранное");
        });
        if (badge.isSelected()) badge.setContentDescription("Убрать из избранного");
    }

    private void showCategory(String category,boolean quick) {
        if(screen.equals("recipe")&&catalogPageFromCatalog&&category.isEmpty()&&!quick){navigate("catalog");return;}
        categoriesState.reset();catalogPageResetAdvanced();favoritesOnly=false;query="";categoryFilter=category;fastFilter=quick;navigate("catalog");
    }

    private String shortTitle(JSONObject recipe) {
        switch (recipe.optInt("id")) {
            case 1:return "Белый хлеб";
            case 2:return "Маньтоу";
            case 6:return "Московские плюшки";
            case 9:return "Паста с креветками";
            case 10:return "Свиные рёбрышки";
            default:return recipe.optString("title");
        }
    }

    private List<JSONObject> recipesInOrder(int... ids) {
        List<JSONObject> result=new ArrayList<>();
        for (int id:ids) {
            JSONObject item=findRecipe(id);
            if (item!=null) result.add(item);
        }
        return result;
    }


    // TZ7: catalog presentation and state are isolated from the shared recipe tiles and navigation.
    private int catalogPageTime=0,catalogPageScrollY=0,catalogPageLoaded=0,catalogPageAnchor=-1,catalogPageAnchorOffset=0,catalogPageGeneration=0;
    private boolean catalogPageFromCatalog=false;
    private final Map<Integer,View> catalogPageCards=new LinkedHashMap<>();
    private String catalogPageDifficulty="",catalogPageEquipment="";
    private List<CatalogPageRules.Entry<JSONObject>> catalogPageEntries=Collections.emptyList(),catalogPageMatches=Collections.emptyList();
    private LinearLayout catalogPageGrid;
    private TextView catalogPageTitle,catalogPageCount,catalogPageCategoryLabel,catalogPageSortLabel,catalogPageFilterBadge;
    private FrameLayout catalogPageFilterControl;
    private View catalogPageMore;
    private int catalogPageColumns=2,catalogPageRendered=0;
    private boolean catalogPageRestoring=false;
    private static final String[] CATALOG_PAGE_ORDER={"По популярности","По алфавиту","Порядок книги"};
    private final Runnable catalogPageSearchUpdate=()->{if(screen.equals("catalog")&&catalogPageGrid!=null)catalogPageRefresh(false);};

    private CatalogPageRules.Filters catalogPageFilters(){
        return new CatalogPageRules.Filters(catalogPageTime,catalogPageDifficulty,catalogPageEquipment,favoritesOnly,fastFilter);
    }
    private void catalogPageApply(CatalogPageRules.Filters f){
        catalogPageTime=f.maxMinutes;catalogPageDifficulty=f.difficulty;catalogPageEquipment=f.equipment;favoritesOnly=f.favorites;fastFilter=f.quick;
    }
    private void catalogPageResetAdvanced(){
        catalogPageTime=0;catalogPageDifficulty="";catalogPageEquipment="";catalogPageScrollY=0;catalogPageLoaded=0;catalogPageAnchor=-1;catalogPageAnchorOffset=0;catalogPageFromCatalog=false;
    }
    private int catalogPageTop(ScrollView owner,View card){
        android.graphics.Rect rect=new android.graphics.Rect();card.getDrawingRect(rect);owner.offsetDescendantRectToMyCoords(card,rect);return rect.top;
    }
    private void catalogPageRemember(){
        if(!screen.equals("catalog")||scroll==null||catalogPageRestoring)return;
        catalogPageScrollY=scroll.getScrollY();catalogPageLoaded=catalogPageRendered;catalogPageAnchor=-1;catalogPageAnchorOffset=0;
        for(Map.Entry<Integer,View> e:catalogPageCards.entrySet()){
            View card=e.getValue();if(!card.isLaidOut())continue;int top=catalogPageTop(scroll,card);
            if(top>catalogPageScrollY)break;
            if(top+card.getHeight()>catalogPageScrollY){catalogPageAnchor=e.getKey();catalogPageAnchorOffset=catalogPageScrollY-top;break;}
        }
    }
    private void catalogPageSave(Bundle state){
        catalogPageRemember();state.putStringArray("catalogPage:state",new CatalogPageRules.ViewState(query,categoryFilter,catalogPageFilters(),catalogPageOrder(),catalogPageScrollY,catalogPageLoaded,catalogPageAnchor,catalogPageAnchorOffset,catalogPageFromCatalog).snapshot());
    }
    private void catalogPageRestore(Bundle state){
        if(state==null)return;
        CatalogPageRules.ViewState saved=CatalogPageRules.ViewState.restore(state.getStringArray("catalogPage:state"));
        if(saved==null)return;
        query=saved.query;categoryFilter=saved.category;catalogPageApply(saved.filters);
        catalogPageScrollY=saved.scrollY;catalogPageLoaded=saved.loaded;catalogPageAnchor=saved.anchor;catalogPageAnchorOffset=saved.offset;catalogPageFromCatalog=saved.fromCatalog;
        if(!prefs.contains("catalog:order"))prefs.edit().putInt("catalog:order",saved.order).apply();
    }
    private int catalogPageOrder(){return CatalogPageRules.order(prefs.getInt("catalog:order",0));}
    private String catalogPageCategoryName(){
        for(String[] tile:CATEGORY_TILES)if(categoryFilter.equals(tile.length==3?tile[2]:tile[0]))return tile[0];
        return categoryFilter.isEmpty()?"Все категории":categoryFilter;
    }
    private String catalogPageDisplayTitle(JSONObject r){
        // Use the existing short display titles; retain the complete original for search/accessibility.
        if(r.optInt("id")==10)return "Рёбрышки в двух соусах";
        if(r.optInt("id")==11)return "Ролл-торт";
        return homeRecipeTitle(r);
    }
    private void catalogPageIngredientNames(StringBuilder out,JSONArray items){
        for(int i=0;items!=null&&i<items.length();i++){
            JSONObject item=items.optJSONObject(i);if(item==null)continue;
            out.append(' ').append(item.optString("name")).append(' ').append(item.optString("productId"));
            catalogPageIngredientNames(out,item.optJSONArray("alternatives"));catalogPageIngredientNames(out,item.optJSONArray("alternatives32"));
        }
    }
    private void catalogPageCollectEquipment(JSONObject node,Set<String> out){
        if(node==null)return;Object value=node.opt("equipment");
        if(value instanceof JSONArray){JSONArray a=(JSONArray)value;for(int i=0;i<a.length();i++){String v=a.optString(i,"");if(CatalogPageRules.known(v))out.add(v);}}
        else if(value instanceof String&&CatalogPageRules.known((String)value))out.add((String)value);
        JSONArray common=node.optJSONArray("commonEquipment32");for(int i=0;common!=null&&i<common.length();i++){String v=common.optString(i,"");if(CatalogPageRules.known(v))out.add(v);}
        for(String k:new String[]{"methodGroups","options","methods","groups","stepGroups","steps"}){
            JSONArray a=node.optJSONArray(k);for(int i=0;a!=null&&i<a.length();i++)catalogPageCollectEquipment(a.optJSONObject(i),out);
        }
    }
    private void catalogPageIndex(){
        List<CatalogPageRules.Entry<JSONObject>> entries=new ArrayList<>();
        // The same local/public source as the existing catalog. Never query memberCatalogItems or family cloud.
        for(int i=0;i<recipes.length();i++){
            JSONObject r=recipes.optJSONObject(i);if(r==null||r.optBoolean("demoOnly32"))continue;
            int id=r.optInt("id");StringBuilder search=new StringBuilder(catalogPageDisplayTitle(r)).append(' ').append(r.optString("category"));
            catalogPageIngredientNames(search,r.optJSONArray("ingredients"));catalogPageIngredientNames(search,r.optJSONArray("ingredientDetails"));
            Set<String> categories=new LinkedHashSet<>(),equipmentNames=new LinkedHashSet<>();
            if(CatalogPageRules.known(r.optString("category")))categories.add(r.optString("category"));
            JSONArray additional=r.optJSONArray("additionalCategories");for(int n=0;additional!=null&&n<additional.length();n++)categories.add(additional.optString(n));
            catalogPageCollectEquipment(r,equipmentNames);
            // Retain already supported legacy equipment/category matching, not an invented difficulty/time.
            if(!hasMethodGroups(r)){String known=equipment(r);if(CatalogPageRules.known(known))equipmentNames.add(known);}
            for(int j=0;j<CATEGORY_TILES.length;j++){
                String[] tile=CATEGORY_TILES[j];String category=tile.length==3?tile[2]:tile[0];
                if(matchesCategory(r,category)||categories.contains(category)||(j>=10&&CatalogPageRules.normalized(equipmentNames).contains(CatalogPageRules.key(category)))){
                    categories.add(category);if(j>=10)equipmentNames.add(category);
                }
            }
            // Search and filters run on these immutable entries, not on the network.
            entries.add(new CatalogPageRules.Entry<>(r,id,r.optString("title"),search.toString(),categories,
                    r.optString("difficulty",""),equipmentNames,knownRecipeTime(r),
                    prefs.getBoolean("favorite:"+id,false),id==5||id==9,prefs.getLong("recipe:opens:"+id,0)));
        }
        catalogPageEntries=entries;
    }
    private List<CatalogPageRules.Entry<JSONObject>> catalogPageResults(CatalogPageRules.Filters f){
        return CatalogPageRules.select(catalogPageEntries,query,categoryFilter,f,catalogPageOrder());
    }
    private TextView catalogPageText(String value,int sp,int style,int color){
        TextView t=recipePageText(value,sp,style,color);t.setGravity(Gravity.CENTER);t.setIncludeFontPadding(true);return t;
    }
    private View catalogPageMasthead(){return recipePageMasthead();}
    private LinearLayout catalogPageHeading(String title){
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
        int leaf=largeLayout()?78:Math.min(64,homeWidth()/6);
        row.addView(recipePageSprig(false,leaf),new LinearLayout.LayoutParams(dp(leaf),dp(32)));
        TextView label=recipeHeading(title,largeLayout()?32:27,Typeface.BOLD_ITALIC);label.setGravity(Gravity.CENTER);
        label.setPadding(dp(4),dp(2),dp(4),dp(2));row.addView(label,new LinearLayout.LayoutParams(0,-2,1));
        row.addView(recipePageSprig(true,leaf),new LinearLayout.LayoutParams(dp(leaf),dp(32)));
        return row;
    }
    private TextView catalogPageButton(String label,boolean selected,Runnable action){
        TextView t=catalogPageText(label,largeLayout()?16:14,Typeface.BOLD,selected?Color.WHITE:RECIPE_INK);
        t.setBackground(recipeGlaze(selected,12));t.setElevation(dp(1));t.setPadding(dp(7),dp(5),dp(7),dp(5));
        t.setMinHeight(dp(44));t.setSelected(selected);click(t,label,action);return t;
    }
    private LinearLayout catalogPageSelector(String label,Runnable action){
        LinearLayout control=horizontal();control.setGravity(Gravity.CENTER);
        control.setMinimumHeight(dp(44));ChefRelief.card(control,14);control.setPadding(dp(7),0,dp(6),0);
        TextView t=recipeHeading(label,largeLayout()?18:15,Typeface.BOLD);t.setGravity(Gravity.CENTER);t.setMaxLines(2);
        t.setEllipsize(TextUtils.TruncateAt.END);control.addView(t,new LinearLayout.LayoutParams(0,-2,1));
        LineIcon caret=new LineIcon(this,"chevron",RECIPE_INK);caret.setRotation(90);
        control.addView(caret,new LinearLayout.LayoutParams(dp(16),dp(16)));click(control,label,action);return control;
    }
    private void showCatalog(){
        handler.removeCallbacks(catalogPageSearchUpdate);catalogPageIndex();
        LinearLayout searchRow=horizontal();searchRow.setClipChildren(false);searchRow.setClipToPadding(false);
        LinearLayout searchBox=horizontal();ChefRelief.card(searchBox,14);
        searchBox.setPadding(dp(9),0,dp(3),0);
        searchBox.addView(new LineIcon(this,"search",RECIPE_INK),new LinearLayout.LayoutParams(dp(23),dp(23)));
        EditText search=new EditText(this);search.setTag("gnome-catalog-search");search.setSingleLine(true);
        search.setTypeface(Typeface.create("serif",Typeface.NORMAL));search.setTextSize(15);search.setTextColor(RECIPE_INK);search.setHintTextColor(0xff78563b);
        search.setBackgroundColor(Color.TRANSPARENT);search.setPadding(dp(6),0,dp(2),0);search.setHint("Найти рецепт или ингредиент");search.setText(query);
        search.setInputType(android.text.InputType.TYPE_CLASS_TEXT);search.setTypeface(Typeface.create("serif",Typeface.NORMAL));search.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        searchBox.addView(search,new LinearLayout.LayoutParams(0,-1,1));
        TextView clear=catalogPageText("×",24,Typeface.BOLD,RECIPE_INK);clear.setVisibility(query.isEmpty()?View.GONE:View.VISIBLE);
        click(clear,"Очистить поиск",()->search.setText(""));searchBox.addView(clear,new LinearLayout.LayoutParams(dp(40),-1));
        searchRow.addView(searchBox,new LinearLayout.LayoutParams(0,dp(48),1));
        catalogPageFilterControl=new FrameLayout(this);ChefRelief.card(catalogPageFilterControl,14);
        catalogPageFilterControl.addView(new LineIcon(this,"filters",RECIPE_GREEN),new FrameLayout.LayoutParams(dp(26),dp(26),Gravity.CENTER));
        catalogPageFilterBadge=catalogPageText("",11,Typeface.BOLD,Color.WHITE);
        GradientDrawable badge=new GradientDrawable();badge.setColor(RECIPE_GREEN);badge.setCornerRadius(dp(10));
        catalogPageFilterBadge.setBackground(badge);FrameLayout.LayoutParams bp=new FrameLayout.LayoutParams(dp(19),dp(19),Gravity.TOP|Gravity.RIGHT);bp.topMargin=dp(1);bp.rightMargin=dp(1);catalogPageFilterControl.addView(catalogPageFilterBadge,bp);
        click(catalogPageFilterControl,"Фильтры рецептов",this::catalogPageFilterSheet);
        LinearLayout.LayoutParams fp=new LinearLayout.LayoutParams(dp(48),dp(48));fp.leftMargin=dp(7);searchRow.addView(catalogPageFilterControl,fp);add(body,searchRow,6);
        LinearLayout selectors=horizontal();selectors.setClipChildren(false);
        LinearLayout category=catalogPageSelector(catalogPageCategoryName(),this::catalogPageCategorySheet),sort=catalogPageSelector(CATALOG_PAGE_ORDER[catalogPageOrder()],this::catalogPageSortSheet);
        catalogPageCategoryLabel=(TextView)category.getChildAt(0);catalogPageSortLabel=(TextView)sort.getChildAt(0);
        selectors.addView(category,new LinearLayout.LayoutParams(0,-1,1));
        LinearLayout.LayoutParams sortSlot=new LinearLayout.LayoutParams(0,-1,1);sortSlot.leftMargin=dp(7);selectors.addView(sort,sortSlot);add(body,selectors,8);
        LinearLayout heading=catalogPageHeading("Все рецепты");catalogPageTitle=(TextView)heading.getChildAt(1);add(body,heading,9);
        catalogPageCount=catalogPageText("",12,Typeface.NORMAL,0xff806247);add(body,catalogPageCount,0);
        catalogPageGrid=column();catalogPageGrid.setClipChildren(false);catalogPageGrid.setClipToPadding(false);add(body,catalogPageGrid,4);
        catalogPageColumns=CatalogPageRules.columns(homeWidth(),getResources().getConfiguration().fontScale);
        ScrollView owner=scroll;
        owner.setOnScrollChangeListener((v,x,y,oldX,oldY)->{
            if(owner!=scroll||!screen.equals("catalog")||catalogPageRestoring)return;
            catalogPageScrollY=y;
            if(y>oldY&&catalogPageRendered<catalogPageMatches.size()&&body.getHeight()-y-owner.getHeight()<dp(480))catalogPageLoadMore();
        });
        search.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int c,int f){}
            public void onTextChanged(CharSequence s,int a,int b,int c){
                query=s.toString();clear.setVisibility(query.isEmpty()?View.GONE:View.VISIBLE);catalogPageScrollY=0;catalogPageLoaded=0;
                handler.removeCallbacks(catalogPageSearchUpdate);handler.postDelayed(catalogPageSearchUpdate,100);
            }
            public void afterTextChanged(Editable e){}
        });
        search.setOnEditorActionListener((v,action,event)->{
            if(action==android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH){handler.removeCallbacks(catalogPageSearchUpdate);catalogPageRefresh(false);catalogPageHideKeyboard();return true;}return false;
        });
        catalogPageRefresh(true);
    }
    private void catalogPageHideKeyboard(){
        View focus=getCurrentFocus();if(focus!=null){
            android.view.inputmethod.InputMethodManager keyboard=(android.view.inputmethod.InputMethodManager)getSystemService(INPUT_METHOD_SERVICE);
            if(keyboard!=null)keyboard.hideSoftInputFromWindow(focus.getWindowToken(),0);focus.clearFocus();
        }
    }
    private void catalogPageRefresh(boolean restore){
        if(!screen.equals("catalog")||catalogPageGrid==null)return;
        int targetY=restore?catalogPageScrollY:0,previous=restore?catalogPageLoaded:0;
        final int anchor=restore?catalogPageAnchor:-1,offset=restore?catalogPageAnchorOffset:0,generation=++catalogPageGeneration;
        if(!restore){catalogPageAnchor=-1;catalogPageAnchorOffset=0;}
        catalogPageRestoring=true;
        catalogPageMatches=catalogPageResults(catalogPageFilters());
        previous=Math.max(previous,CatalogPageRules.anchorIndex(catalogPageMatches,anchor)+1);
        catalogPageCategoryLabel.setText(catalogPageCategoryName());catalogPageSortLabel.setText(CATALOG_PAGE_ORDER[catalogPageOrder()]);
        int active=catalogPageFilters().active();catalogPageFilterBadge.setText(String.valueOf(active));catalogPageFilterBadge.setVisibility(active==0?View.GONE:View.VISIBLE);
        catalogPageFilterControl.setContentDescription(active==0?"Фильтры рецептов":"Фильтры рецептов, активных: "+active);
        catalogPageTitle.setText(!query.trim().isEmpty()?"Результаты поиска":categoryFilter.isEmpty()?"Все рецепты":catalogPageCategoryName());
        catalogPageCount.setText(CatalogPageRules.countLabel(catalogPageMatches.size()));
        catalogPageCount.setVisibility(active>0||!query.trim().isEmpty()||!categoryFilter.isEmpty()?View.VISIBLE:View.GONE);
        catalogPageGrid.removeAllViews();catalogPageCards.clear();catalogPageMore=null;catalogPageRendered=0;
        if(catalogPageMatches.isEmpty()){
            TextView empty=catalogPageText(CatalogPageRules.empty(favoritesOnly,!query.trim().isEmpty()||!categoryFilter.isEmpty()||catalogPageFilters().narrowed()),19,Typeface.BOLD,RECIPE_INK);
            empty.setPadding(dp(8),dp(18),dp(8),dp(12));add(catalogPageGrid,empty,6);
            add(catalogPageGrid,catalogPageButton("Сбросить фильтры",false,this::catalogPageReset),2);
        }else catalogPageAppend(Math.min(catalogPageMatches.size(),CatalogPageRules.slots(CatalogPageRules.initialLimit(catalogPageMatches.size(),catalogPageColumns,previous),catalogPageColumns)));
        ScrollView owner=scroll;LinearLayout grid=catalogPageGrid;
        ViewTreeObserver.OnGlobalLayoutListener layout=new ViewTreeObserver.OnGlobalLayoutListener(){
            @Override public void onGlobalLayout(){
                if(owner.getViewTreeObserver().isAlive())owner.getViewTreeObserver().removeOnGlobalLayoutListener(this);
                if(owner!=scroll||grid!=catalogPageGrid||generation!=catalogPageGeneration||!screen.equals("catalog"))return;
                View card=catalogPageCards.get(anchor);int y=card!=null?catalogPageTop(owner,card)+Math.min(offset,Math.max(0,card.getHeight()-1)):targetY;
                owner.scrollTo(0,Math.max(0,y));catalogPageRestoring=false;catalogPageRemember();
            }
        };
        owner.getViewTreeObserver().addOnGlobalLayoutListener(layout);owner.requestLayout();
    }
    private void catalogPageReset(){
        catalogPageApply(CatalogPageRules.Filters.empty());categoryFilter="";query="";catalogPageScrollY=0;catalogPageLoaded=0;
        View search=body.findViewWithTag("gnome-catalog-search");if(search instanceof EditText)((EditText)search).setText("");
        handler.removeCallbacks(catalogPageSearchUpdate);catalogPageHideKeyboard();catalogPageRefresh(false);
    }
    private void catalogPageLoadMore(){
        if(catalogPageRendered>=catalogPageMatches.size())return;
        catalogPageAppend(CatalogPageRules.nextLimit(catalogPageMatches.size(),catalogPageColumns,catalogPageRendered));
    }
    private void catalogPageAppend(int limit){
        if(catalogPageMore!=null){catalogPageGrid.removeView(catalogPageMore);catalogPageMore=null;}
        int columns=catalogPageColumns,cardWidth=(homeWidth()-Math.max(0,columns-1)*8)/columns;
        for(int i=catalogPageRendered;i<limit;i+=columns){
            LinearLayout row=new CatalogCardRow(this);row.setGravity(Gravity.TOP);row.setClipChildren(false);row.setClipToPadding(false);
            for(int j=0;j<columns;j++){
                boolean present=i+j<limit;View card=present?catalogPageCard(catalogPageMatches.get(i+j),cardWidth):new View(this);
                if(present)catalogPageCards.put(catalogPageMatches.get(i+j).id,card);
                LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(0,present?ViewGroup.LayoutParams.WRAP_CONTENT:0,1);if(j>0)slot.leftMargin=dp(8);row.addView(card,slot);
            }
            add(catalogPageGrid,row,i==0?3:12);
        }
        catalogPageRendered=limit;catalogPageLoaded=limit;
        if(limit<catalogPageMatches.size()){catalogPageMore=catalogPageButton("Показать ещё",false,this::catalogPageLoadMore);add(catalogPageGrid,catalogPageMore,10);}
    }
    private ImageView catalogPagePhoto(JSONObject recipe,int width){
        // Art.view uses a sampled decode and shared LRU; pass half the actual target pixel width.
        int target=Math.max(dp(width),64);ImageView image=art.view(Art.recipe(recipe),Math.max(32,target/2));
        String encoded=recipe.optString("userPhoto","");
        if(!encoded.isEmpty()&&encoded.length()<=300000)try{
            byte[] bytes=android.util.Base64.decode(encoded,android.util.Base64.NO_WRAP);
            android.graphics.BitmapFactory.Options opts=new android.graphics.BitmapFactory.Options();opts.inJustDecodeBounds=true;
            android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
            if(opts.outWidth>0&&opts.outHeight>0&&opts.outWidth<=1600&&opts.outHeight<=1600){
                opts.inJustDecodeBounds=false;opts.inSampleSize=1;while(Math.max(opts.outWidth,opts.outHeight)/(opts.inSampleSize*2)>=target)opts.inSampleSize*=2;
                android.graphics.Bitmap own=android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);if(own!=null)image.setImageBitmap(own);
            }
        }catch(RuntimeException ignored){}
        image.setScaleType(ImageView.ScaleType.CENTER_CROP);image.setBackground(bg(0xffffebc4,0));return image;
    }
    private View catalogPageHeart(boolean selected){
        return new View(this){
            final android.graphics.Paint paint=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(android.graphics.Canvas c){
                super.onDraw(c);c.save();c.scale(getWidth()/24f,getHeight()/24f);
                android.graphics.Path p=new android.graphics.Path();p.moveTo(12,21);p.cubicTo(10,19,2,14,2,8);p.cubicTo(2,3,8,2,12,7);p.cubicTo(16,2,22,3,22,8);p.cubicTo(22,14,14,19,12,21);
                paint.setColor(selected?0xffd75837:RECIPE_INK);paint.setStyle(selected?android.graphics.Paint.Style.FILL:android.graphics.Paint.Style.STROKE);
                paint.setStrokeWidth(1.9f);paint.setStrokeJoin(android.graphics.Paint.Join.ROUND);c.drawPath(p,paint);c.restore();
            }
        };
    }
    private void catalogPageFavorite(FrameLayout cover,JSONObject recipe){
        int id=recipe.optInt("id");String key="favorite:"+id;
        FrameLayout touch=new FrameLayout(this),disc=new FrameLayout(this);ChefRelief.disc(disc,false);
        touch.addView(disc,new FrameLayout.LayoutParams(dp(36),dp(36),Gravity.CENTER));
        Runnable refresh=()->{
            boolean selected=prefs.getBoolean(key,false);disc.removeAllViews();disc.addView(catalogPageHeart(selected),new FrameLayout.LayoutParams(dp(24),dp(24),Gravity.CENTER));
            touch.setSelected(selected);touch.setContentDescription((selected?"Убрать из избранного: ":"В избранное: ")+recipe.optString("title"));
        };
        touch.setFocusable(true);touch.setOnClickListener(v->{
            prefs.edit().putBoolean(key,!prefs.getBoolean(key,false)).apply();refresh.run();catalogPageIndex();
            if(favoritesOnly){catalogPageRemember();catalogPageRefresh(true);}
        });refresh.run();
        FrameLayout.LayoutParams pos=new FrameLayout.LayoutParams(dp(44),dp(44),Gravity.TOP|Gravity.RIGHT);pos.topMargin=dp(2);pos.rightMargin=dp(2);cover.addView(touch,pos);
    }
    private LinearLayout catalogPageCard(CatalogPageRules.Entry<JSONObject> entry,int width){
        JSONObject recipe=entry.value;LinearLayout tile=column();tile.setClipChildren(false);
        ChefRelief.card(tile,16);tile.setPadding(dp(2),dp(2),dp(2),dp(2));
        FrameLayout cover=new FrameLayout(this);GradientDrawable clip=new GradientDrawable();clip.setColor(0xffffecd0);clip.setCornerRadius(dp(14));
        cover.setBackground(clip);cover.setClipToOutline(true);
        int photoHeight=Math.max(100,Math.round((width-4)*.79f));
        cover.addView(catalogPagePhoto(recipe,width),new FrameLayout.LayoutParams(-1,-1));catalogPageFavorite(cover,recipe);
        tile.addView(cover,new LinearLayout.LayoutParams(-1,dp(photoHeight)));
        TextView name=recipeHeading(catalogPageDisplayTitle(recipe),largeLayout()?21:18,Typeface.BOLD);
        name.setGravity(Gravity.CENTER);name.setTextScaleX(.92f);
        name.setPadding(dp(5),dp(3),dp(5),dp(2));
        name.setBreakStrategy(android.text.Layout.BREAK_STRATEGY_BALANCED);name.setMinimumHeight(dp(catalogPageColumns==1?32:49));
        tile.addView(name,new LinearLayout.LayoutParams(-1,-2,1));
        boolean time=CatalogPageRules.known(entry.timeLabel),difficulty=CatalogPageRules.known(entry.difficulty);
        if(time||difficulty){
            LinearLayout meta=horizontal();meta.setGravity(Gravity.CENTER);meta.setPadding(dp(5),0,dp(5),dp(6));
            if(time)catalogPageFact(meta,"recipeClock",entry.timeLabel,time&&difficulty);
            if(time&&difficulty){View separator=new View(this);separator.setBackgroundColor(0xffc7b477);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(dp(1),dp(15));p.leftMargin=p.rightMargin=dp(3);meta.addView(separator,p);}
            if(difficulty)catalogPageFact(meta,"difficulty",entry.difficulty,time&&difficulty);
            tile.addView(meta,new LinearLayout.LayoutParams(-1,-2));
        }
        click(tile,recipe.optString("title"),()->{handler.removeCallbacks(catalogPageSearchUpdate);catalogPageHideKeyboard();catalogPageRemember();selectRecipe(recipe);});
        return tile;
    }
    private void catalogPageFact(LinearLayout parent,String icon,String label,boolean weighted){
        LinearLayout item=horizontal();item.setGravity(Gravity.CENTER);
        item.addView(icon.equals("difficulty")?LineIcon.difficulty(this,label):new LineIcon(this,icon,RECIPE_GREEN),new LinearLayout.LayoutParams(dp(17),dp(17)));
        TextView t=catalogPageText(label,largeLayout()?14:12,Typeface.BOLD,RECIPE_INK);t.setTextScaleX(.9f);t.setPadding(dp(3),0,0,0);
        t.setMaxLines(2);t.setEllipsize(TextUtils.TruncateAt.END);
        if(Build.VERSION.SDK_INT>=26)t.setAutoSizeTextTypeUniformWithConfiguration(10,largeLayout()?14:12,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        t.setMinimumHeight(dp(24));item.addView(t,new LinearLayout.LayoutParams(0,-2,1));
        parent.addView(item,new LinearLayout.LayoutParams(0,-2,weighted&&icon.equals("recipeClock")&&label.length()>7?1.18f:1f));
    }

    private final class CatalogPageSheet {
        final Dialog dialog=new Dialog(MainActivity.this);final LinearLayout content=column(),footer=column();final LinearLayout root=column();
        CatalogPageSheet(String title,int requestedHeight){
            catalogPageHideKeyboard();dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
            root.setBackground(recipeGlaze(false,18));root.setPadding(dp(12),dp(8),dp(12),dp(12));
            LinearLayout top=horizontal();top.addView(catalogPageHeading(title),new LinearLayout.LayoutParams(0,-2,1));
            TextView close=catalogPageText("×",25,Typeface.BOLD,RECIPE_INK);click(close,"Закрыть",dialog::dismiss);top.addView(close,new LinearLayout.LayoutParams(dp(44),dp(44)));add(root,top,0);
            recipePageDivider(root,3);
            ScrollView viewport=new ScrollView(MainActivity.this);viewport.setVerticalScrollBarEnabled(false);viewport.setFillViewport(false);
            content.setPadding(dp(2),dp(4),dp(2),dp(7));viewport.addView(content);
            root.addView(viewport,new LinearLayout.LayoutParams(-1,0,1));add(root,footer,5);
            dialog.setContentView(root);dialog.setCanceledOnTouchOutside(true);dialog.show();
            Window window=dialog.getWindow();if(window!=null){
                window.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));window.setGravity(Gravity.BOTTOM);
                int maxHeight=Math.round(getResources().getConfiguration().screenHeightDp*.84f);
                window.setLayout(Math.min(getResources().getDisplayMetrics().widthPixels,dp(840)),dp(Math.min(requestedHeight,maxHeight)));
                window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);window.setDimAmount(.4f);
                root.setTranslationY(dp(Math.min(requestedHeight,maxHeight)));root.animate().translationY(0f).setDuration(220).start();
            }
        }
    }
    private void catalogPageCategorySheet(){
        CatalogPageSheet sheet=new CatalogPageSheet("Категории рецептов",680);
        add(sheet.content,catalogPageButton("Все рецепты",categoryFilter.isEmpty(),()->{categoryFilter="";sheet.dialog.dismiss();catalogPageRefresh(false);}),2);
        int cols=CatalogPageRules.columns(homeWidth(),getResources().getConfiguration().fontScale);cols=Math.min(3,cols);
        for(int i=0;i<CATEGORY_TILES.length;i+=cols){
            LinearLayout row=horizontal();row.setGravity(Gravity.TOP);
            for(int j=0;j<cols;j++){
                if(i+j>=CATEGORY_TILES.length){row.addView(new View(this),new LinearLayout.LayoutParams(0,0,1));continue;}
                String[] tile=CATEGORY_TILES[i+j];String category=tile.length==3?tile[2]:tile[0];boolean selected=category.equals(categoryFilter);
                LinearLayout card=column();card.setGravity(Gravity.CENTER);card.setBackground(recipeGlaze(selected,13));card.setPadding(dp(4),dp(4),dp(4),dp(6));card.setSelected(selected);
                ImageView img=art.view("categories/"+tile[1],dp(90));img.setScaleType(ImageView.ScaleType.FIT_CENTER);card.addView(img,new LinearLayout.LayoutParams(-1,dp(77)));
                TextView label=catalogPageText(tile[0],14,Typeface.BOLD,selected?Color.WHITE:RECIPE_INK);label.setMinLines(2);add(card,label,1);
                click(card,tile[0],()->{categoryFilter=category;sheet.dialog.dismiss();catalogPageRefresh(false);});
                LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(0,-1,1);if(j>0)slot.leftMargin=dp(6);row.addView(card,slot);
            }add(sheet.content,row,7);
        }
    }
    private void catalogPageSortSheet(){
        CatalogPageSheet sheet=new CatalogPageSheet("Сортировка",250);int selected=catalogPageOrder();
        for(int i=0;i<CATALOG_PAGE_ORDER.length;i++){final int index=i;
            add(sheet.content,catalogPageButton(CATALOG_PAGE_ORDER[i],i==selected,()->{
                prefs.edit().putInt("catalog:order",index).apply();sheet.dialog.dismiss();catalogPageRefresh(false);
            }),5);
        }
    }
    private interface CatalogPageChoice {void select(String value);}
    private void catalogPageChoices(LinearLayout parent,String title,List<String> values,String current,CatalogPageChoice change){
        TextView heading=catalogPageText(title,16,Typeface.BOLD,RECIPE_INK);heading.setGravity(Gravity.START);add(parent,heading,9);
        int cols=homeWidth()<300?1:2;
        for(int i=0;i<values.size();i+=cols){LinearLayout row=horizontal();row.setGravity(Gravity.TOP);
            for(int j=0;j<cols;j++){
                View control;if(i+j>=values.size())control=new View(this);else{String v=values.get(i+j);control=catalogPageButton(v,v.equals(current),()->change.select(v));}
                LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(0,-2,1);if(j>0)slot.leftMargin=dp(5);row.addView(control,slot);
            }add(parent,row,4);
        }
    }
    private void catalogPageFilterSheet(){
        catalogPageIndex();CatalogPageSheet sheet=new CatalogPageSheet("Фильтры",690);
        CatalogPageRules.Filters[] draft={catalogPageFilters()};
        List<String> times=Arrays.asList("Любое время","До 30 мин","До 1 ч","До 1 ч 30 мин","До 2 ч","До 3 ч","До 4 ч","До 5 ч");
        int[] limits={0,30,60,90,120,180,240,300};
        List<String> difficulties=new ArrayList<>(),equipments=new ArrayList<>();difficulties.add("Любая сложность");equipments.add("Любое оборудование");
        TreeSet<String> difficultySet=new TreeSet<>(java.text.Collator.getInstance(new Locale("ru")));
        TreeSet<String> equipmentSet=new TreeSet<>(java.text.Collator.getInstance(new Locale("ru")));
        // Equipment names are reconstructed from declared values and existing supported categories.
        Map<String,String> labels=new HashMap<>();
        for(String[] tile:CATEGORY_TILES)labels.put(CatalogPageRules.key(tile[0]),tile[0]);
        for(CatalogPageRules.Entry<JSONObject> e:catalogPageEntries){
            if(CatalogPageRules.known(e.difficulty))difficultySet.add(e.difficulty);
            Set<String> original=new LinkedHashSet<>();catalogPageCollectEquipment(e.value,original);if(!hasMethodGroups(e.value))original.add(equipment(e.value));
            for(String v:original)if(CatalogPageRules.known(v))labels.put(CatalogPageRules.key(v),v);
        }
        for(CatalogPageRules.Entry<JSONObject> e:catalogPageEntries)for(String v:e.equipment)equipmentSet.add(labels.containsKey(v)?labels.get(v):v);
        if(!draft[0].difficulty.isEmpty())difficultySet.add(draft[0].difficulty);if(!draft[0].equipment.isEmpty())equipmentSet.add(draft[0].equipment);
        difficulties.addAll(difficultySet);equipments.addAll(equipmentSet);
        Runnable draw=new Runnable(){public void run(){
            sheet.content.removeAllViews();sheet.footer.removeAllViews();CatalogPageRules.Filters f=draft[0];
            int pos=0;for(int i=0;i<limits.length;i++)if(limits[i]==f.maxMinutes)pos=i;
            catalogPageChoices(sheet.content,"Время приготовления",times,times.get(pos),v->{draft[0]=draft[0].time(limits[times.indexOf(v)]);run();});
            catalogPageChoices(sheet.content,"Сложность",difficulties,f.difficulty.isEmpty()?difficulties.get(0):f.difficulty,v->{draft[0]=draft[0].difficulty(v.equals(difficulties.get(0))?"":v);run();});
            catalogPageChoices(sheet.content,"Оборудование и способы",equipments,f.equipment.isEmpty()?equipments.get(0):f.equipment,v->{draft[0]=draft[0].equipment(v.equals(equipments.get(0))?"":v);run();});
            add(sheet.content,catalogPageButton("Только избранные",f.favorites,()->{draft[0]=draft[0].favorite(!draft[0].favorites);run();}),8);
            add(sheet.content,catalogPageButton("Быстрая подборка",f.quick,()->{draft[0]=draft[0].quick(!draft[0].quick);run();}),6);
            recipePageDivider(sheet.footer,2);LinearLayout actions=horizontal();
            actions.addView(catalogPageButton("Сбросить",false,()->{draft[0]=CatalogPageRules.Filters.empty();run();}),new LinearLayout.LayoutParams(0,-2,1));
            int count=catalogPageResults(f).size();
            LinearLayout.LayoutParams apply=new LinearLayout.LayoutParams(0,-2,2);apply.leftMargin=dp(7);
            actions.addView(catalogPageButton("Показать рецепты ("+count+")",true,()->{catalogPageApply(draft[0]);sheet.dialog.dismiss();catalogPageRefresh(false);}),apply);add(sheet.footer,actions,7);
        }};draw.run();
    }

    private void catalogDivider(LinearLayout parent,String path,int width,int height,int bandHeight,int gap) {
        if (!art.ready()) return;
        FrameLayout band=new FrameLayout(this);
        band.addView(art.view(path,dp(width)),new FrameLayout.LayoutParams(dp(width),dp(height),Gravity.CENTER));
        LinearLayout.LayoutParams placement=new LinearLayout.LayoutParams(-1,dp(bandHeight));
        placement.topMargin=dp(gap);
        parent.addView(band,placement);
    }

    private GradientDrawable recipePanelBorder() {
        GradientDrawable border=bg(Color.TRANSPARENT,EDGE);
        border.setStroke(Math.max(1,dp(1.5f)),EDGE);
        return border;
    }

    private LinearLayout recipePanel(LinearLayout parent) {
        LinearLayout panel=column();panel.setPadding(dp(9),dp(7),dp(9),dp(8));
        panel.setBackground(recipePanelBorder());add(parent,panel,8);return panel;
    }

    private LinearLayout recipeAction(String label,String icon,boolean primary,Runnable action) {
        LinearLayout control=horizontal();control.setGravity(Gravity.CENTER);
        control.setPadding(dp(5),dp(4),dp(5),dp(4));
        int fg=primary&&!uiV11()?Color.WHITE:INK;
        if(uiV11())reviewFrame(control,5,4);
        else control.setBackground(bg(primary?ROSE:Color.TRANSPARENT,primary?0:OLIVE));
        addIcon(control,icon,fg,17);
        TextView text=homeText(label,13,false);text.setTextColor(fg);text.setGravity(Gravity.CENTER);
        text.setPadding(dp(4),0,0,0);text.setSingleLine(true);
        if (Build.VERSION.SDK_INT>=26) text.setAutoSizeTextTypeUniformWithConfiguration(10,13,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        // Give the label a bounded weighted slot; autosizing must include its padding.
        text.setIncludeFontPadding(true);
        text.setEllipsize(TextUtils.TruncateAt.END);
        control.addView(text,new LinearLayout.LayoutParams(0,dp(26),1));
        control.setMinimumHeight(dp(40));click(control,label,action);return control;
    }

    private View recipeMetaItem(String icon,String label,int color,Runnable action) {
        LinearLayout item=horizontal();item.setPadding(dp(3),dp(2),dp(3),dp(2));
        addIcon(item,icon,color,18);
        TextView value=homeText(label,largeLayout()?15:13,false);
        value.setSingleLine();value.setTextColor(INK);value.setPadding(dp(4),0,0,0);
        if (Build.VERSION.SDK_INT>=26) value.setAutoSizeTextTypeUniformWithConfiguration(9,largeLayout()?15:13,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        item.addView(value,new LinearLayout.LayoutParams(0,dp(24),1));
        if (action!=null) click(item,label,action);
        return item;
    }

    private int recipeBase(JSONObject recipe) {
        int id=recipe.optInt("id");return CookingSessions.integer(sessionSetting(id,"base",prefs.getInt("portions:base:"+id,recipe.optInt("basePortions",0))),recipe.optInt("basePortions",0));
    }
    private int recipePortionCount(JSONObject recipe) {
        if(planCookingSession(recipe))return sessionInt(recipe.optInt("id"),"cooking:planPortions",planPortions(recipe));
        int base=recipeBase(recipe);if (base<=0) return 0;
        double factor=Quantity.parse(CookingSessions.string(sessionSetting(recipe.optInt("id"),"factor",prefs.getString("appliedFactor:"+recipe.optInt("id"),"1")),"1"));
        return Math.max(1,(int)Math.round(base*factor));
    }
    private String recipeYield(JSONObject recipe) {
        String original=recipe.optString("yieldLabel","");
        int base=recipeBase(recipe),target=recipePortionCount(recipe);
        if (base<=0) return original;
        if (target==base&&!original.isEmpty()&&!prefs.contains("portions:base:"+recipe.optInt("id"))) return original;
        String unit=original.contains("штук")?" шт.":original.contains("рулетик")?" шт.":" порц.";
        return target+unit;
    }

    private void applyRecipePortions(JSONObject recipe,int target) {
        int id=recipe.optInt("id"),base=recipeBase(recipe);
        if(hasActiveCookingForRecipe(id)){Toast.makeText(this,"Порции сохранены в текущем приготовлении",Toast.LENGTH_SHORT).show();return;}
        if (base<=0||target<1||target>60||!Quantity.valid((double)target/base)) return;
        String value=Quantity.format((double)target/base);
        prefs.edit().putInt("portions:target:"+id,target).putString("factor:"+id,value)
                .putString("appliedFactor:"+id,value).apply();
        renderAtSameScroll();
    }

    private LinearLayout recipePortionSelector(JSONObject recipe) {
        LinearLayout select=horizontal();
        int base=recipeBase(recipe),current=recipePortionCount(recipe);
        if (base<=0) {
            select.addView(recipeAction("Пересчёт","calculator",false,()->navigate("calculator")),new LinearLayout.LayoutParams(dp(112),dp(40)));
            return select;
        }
        TextView caption=homeText("Порции:",11,false);caption.setPadding(0,0,dp(3),0);
        select.addView(caption,new LinearLayout.LayoutParams(-2,-2));
        LinearLayout choices=horizontal();choices.setBackground(bg(Color.TRANSPARENT,EDGE));choices.setPadding(dp(2),dp(2),dp(2),dp(2));
        int low=base>=4?base/2:Math.max(1,base-1),high=Math.min(60,base>=4?base+base/2:base+1);
        if (current!=low&&current!=base&&current!=high) {low=Math.max(1,current-1);base=current;high=Math.min(60,current+1);}
        int previous=0;
        for (int target:new int[]{low,base,high}) {
            if (target==previous) continue;previous=target;
            TextView choice=homeText(String.valueOf(target),12,false);choice.setGravity(Gravity.CENTER);
            choice.setTextColor(target==current?Color.WHITE:INK);if(target==current) choice.setBackground(bg(OLIVE,0));
            choices.addView(choice,new LinearLayout.LayoutParams(dp(29),dp(27)));
            final int amount=target;click(choice,"Порций: "+target,()->applyRecipePortions(recipe,amount));
        }
        select.addView(choices,new LinearLayout.LayoutParams(-2,-2));return select;
    }

    private void recipeSectionHeading(LinearLayout panel,String label,String icon,View right) {
        LinearLayout heading=horizontal();addIcon(heading,icon,OLIVE,22);
        TextView title=homeText(label,largeLayout()?22:19,true);title.setPadding(dp(5),0,dp(4),0);
        heading.addView(title,new LinearLayout.LayoutParams(-2,-2));
        if (art.ready()&&getResources().getConfiguration().screenWidthDp>=440) {
            ImageView divider=art.view("decor/divider_rose",dp(270));
            heading.addView(divider,new LinearLayout.LayoutParams(0,dp(47),1));
        } else heading.addView(new View(this),new LinearLayout.LayoutParams(0,1,1));
        if (right!=null) heading.addView(right,new LinearLayout.LayoutParams(-2,-2));
        add(panel,heading,0);
    }

    private TextView recipeLink(String label,Runnable action) {
        TextView link=homeText(label,13,false);link.setTextColor(OLIVE);link.setGravity(Gravity.CENTER);
        link.setPadding(dp(4),dp(7),dp(4),dp(7));click(link,label,action);return link;
    }

    private String recipeIngredientArtwork(JSONObject recipe) {
        return String.format(Locale.ROOT,"recipe_ingredients/%03d",recipe.optInt("id"));
    }

    private View recipeIngredientScene(JSONObject recipe,int width) {
        ImageView composition=art.view(recipeIngredientArtwork(recipe),dp(width*2));
        composition.setScaleType(ImageView.ScaleType.FIT_CENTER);
        LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(dp(width),dp(width+8));
        slot.gravity=Gravity.CENTER_VERTICAL;
        composition.setLayoutParams(slot);
        return composition;
    }

    private final class RecipeCheckDrawable extends android.graphics.drawable.Drawable {
        final android.graphics.Paint p=new android.graphics.Paint(3);
        @Override public int getIntrinsicWidth(){return dp(24);}
        @Override public int getIntrinsicHeight(){return dp(24);}
        @Override public boolean isStateful(){return true;}
        @Override protected boolean onStateChange(int[] state){invalidateSelf();return true;}
        @Override public void draw(android.graphics.Canvas canvas) {
            boolean checked=false;for(int x:getState())if(x==android.R.attr.state_checked)checked=true;
            android.graphics.Rect b=getBounds();float x=b.exactCenterX(),y=b.exactCenterY(),r=dp(8);
            p.setStyle(android.graphics.Paint.Style.FILL);p.setColor(checked?SAGE:PAPER);
            canvas.drawRoundRect(x-r,y-r,x+r,y+r,dp(5),dp(5),p);
            p.setStyle(android.graphics.Paint.Style.STROKE);
            p.setStrokeWidth(1.25f*getResources().getDisplayMetrics().density);p.setColor(OLIVE);
            canvas.drawRoundRect(x-r,y-r,x+r,y+r,dp(5),dp(5),p);
            if(checked){
                p.setStrokeWidth(1.8f*getResources().getDisplayMetrics().density);
                p.setStrokeCap(android.graphics.Paint.Cap.ROUND);p.setStrokeJoin(android.graphics.Paint.Join.ROUND);
                android.graphics.Path tick=new android.graphics.Path();tick.moveTo(x-dp(4),y);tick.lineTo(x-dp(1),y+dp(3));tick.lineTo(x+dp(5),y-dp(4));canvas.drawPath(tick,p);
            }
            p.setStyle(android.graphics.Paint.Style.FILL);
        }
        @Override public void setAlpha(int a){p.setAlpha(a);}
        @Override public void setColorFilter(android.graphics.ColorFilter f){p.setColorFilter(f);}
        @Override public int getOpacity(){return android.graphics.PixelFormat.TRANSLUCENT;}
    }

    // Allocate from the actual measured row, not a fixed screen/quantity-width estimate.
    // Quantities receive their natural width whenever possible. The dotted leader
    // consumes only spare space, with 12dp of dots and 4dp padding on either side.
    private final class IngredientRow extends LinearLayout {
        IngredientRow() {
            super(MainActivity.this);
            setOrientation(HORIZONTAL);setGravity(Gravity.CENTER_VERTICAL);setBaselineAligned(false);
        }
        private int naturalWidth(TextView text) {
            return (int)Math.ceil(android.text.Layout.getDesiredWidth(text.getText(),text.getPaint()))
                    +text.getCompoundPaddingLeft()+text.getCompoundPaddingRight()+1;
        }
        @Override protected void onMeasure(int widthSpec,int heightSpec) {
            int label=getChildCount()==5?2:1;
            if(getChildCount()==label+3 && MeasureSpec.getMode(widthSpec)!=MeasureSpec.UNSPECIFIED) {
                TextView product=(TextView)getChildAt(label),quantity=(TextView)getChildAt(label+2);
                int budget=Math.max(0,MeasureSpec.getSize(widthSpec)-getPaddingLeft()-getPaddingRight()
                        -getChildAt(0).getLayoutParams().width-(label==2?getChildAt(1).getLayoutParams().width:0));
                int gap=Math.min(dp(12),budget);
                int available=budget-gap;
                int nameWanted=naturalWidth(product),quantityWanted=naturalWidth(quantity);
                int nameMin=Math.min(nameWanted,Math.min(dp(64),available/3));
                int quantityWidth=Math.min(quantityWanted,Math.max(0,available-nameMin));
                int nameWidth=Math.min(nameWanted,Math.max(0,available-quantityWidth));
                getChildAt(label).getLayoutParams().width=nameWidth;
                getChildAt(label+1).getLayoutParams().width=budget-nameWidth-quantityWidth;
                getChildAt(label+2).getLayoutParams().width=quantityWidth;
            }
            super.onMeasure(widthSpec,heightSpec);
        }
    }

    private View ingredientLeader() {
        return new View(this){
            final android.graphics.Paint paint=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(android.graphics.Canvas canvas) {
                paint.setColor(0xb5855832);
                float unit=getResources().getDisplayMetrics().density;
                for(float x=2*unit;x<getWidth();x+=4*unit)
                    canvas.drawCircle(x,getHeight()*.73f,.68f*unit,paint);
            }
        };
    }


    // Recipe detail only. Shared artwork and navigation destinations stay unchanged.
    private static final int RECIPE_INK=0xff4b2b18, RECIPE_GREEN=0xff61791f, RECIPE_EDGE=0xffc7b477;
    private JSONObject recipePagePreview;
    private TextView recipePageText(String value,int sp,int style,int color){
        TextView t=homeText(value,sp,false);t.setTypeface(Typeface.create("serif",style));
        t.setTextColor(color);t.setHorizontallyScrolling(false);return t;
    }
    // Bound the fit to the measured column. Long titles and enlarged text can still wrap.
    private TextView recipeHeading(String value,int sp,int style){
        TextView t=new TextView(this){
            @Override protected void onMeasure(int w,int h){
                int room=MeasureSpec.getSize(w)-getCompoundPaddingLeft()-getCompoundPaddingRight();
                if(room>0&&MeasureSpec.getMode(w)!=MeasureSpec.UNSPECIFIED){
                    float natural=android.text.Layout.getDesiredWidth(getText(),getPaint())/getTextScaleX();
                    float fit=(room-2)/Math.max(1f,natural);
                    setTextScaleX(fit<.80f?.94f:Math.min(.96f,fit));
                }
                super.onMeasure(w,h);
            }
        };
        t.setText(value);t.setTextSize(sp);t.setIncludeFontPadding(false);
        t.setTypeface(Typeface.create("serif",style));t.setTextColor(RECIPE_INK);
        t.setShadowLayer(dp(1),0,dp(.65f),0xaaffffef);
        return t;
    }
    private android.graphics.drawable.Drawable recipeGlaze(boolean olive,int radius){
        GradientDrawable face=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            olive?new int[]{0xffa4ac3a,0xff858f20,0xff637711}:
                  new int[]{0xfffff9e6,0xffffedbd,0xffffe6ae});
        face.setCornerRadius(dp(radius));face.setStroke(dp(.8f),olive?0xff728117:0xffcea34e);
        GradientDrawable rim=new GradientDrawable();rim.setCornerRadius(dp(radius-1));
        rim.setStroke(dp(.75f),olive?0x55ffef9e:0xdfffffef);
        android.graphics.drawable.LayerDrawable surface=new android.graphics.drawable.LayerDrawable(
                new android.graphics.drawable.Drawable[]{face,rim});
        int inset=dp(1);surface.setLayerInset(1,inset,inset,inset,inset);
        return surface;
    }
    private FrameLayout recipePageRound(String icon,String label,boolean selected,Runnable run){
        FrameLayout circle=new FrameLayout(this);
        FrameLayout disc=new FrameLayout(this);
        ChefRelief.disc(disc,selected);
        disc.addView(new LineIcon(this,icon,selected?Color.WHITE:RECIPE_INK),
                new FrameLayout.LayoutParams(dp(22),dp(22),Gravity.CENTER));
        circle.addView(disc,new FrameLayout.LayoutParams(dp(34),dp(34),Gravity.CENTER));
        click(circle,label,run);return circle;
    }
    private View recipePageMasthead(){
        FrameLayout header=new FrameLayout(this);
        int height=Math.round((homeWidth()+18)*.25f);
        if(art.exists("branding/header-home")||art.exists("ui_v1/headers/home")){
            addCookbookBrandBanner(header,homeWidth()+18);
        }else header.addView(catalogMasthead(),new FrameLayout.LayoutParams(-1,dp(height)));
        for(boolean right:new boolean[]{false,true}){
            int touch=screen.equals("categories")?48:44;
            FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(dp(touch),dp(touch),Gravity.TOP|(right?Gravity.RIGHT:Gravity.LEFT));
            p.topMargin=dp(3);if(right)p.rightMargin=dp(2);else p.leftMargin=dp(2);
            header.addView(right?recipePageRound("bell","Таймеры",false,()->navigate("timers")):
                    recipePageRound("back","Назад",false,this::onBackPressed),p);
        }
        return header;
    }
    private void recipePageDivider(LinearLayout parent,int top){
        View line=new View(this);line.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0x88be872f,0xffb17724,0x88be872f}));
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,dp(1));p.topMargin=dp(top);parent.addView(line,p);
    }
    private View recipePageLink(String label,String icon,Runnable action){
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER);row.setMinimumHeight(dp(44));
        if(!icon.isEmpty())addIcon(row,icon.equals("note")?"recipePencil":icon,RECIPE_GREEN,21);
        TextView t=recipePageText(label,largeLayout()?19:icon.equals("calculator")?14:16,Typeface.BOLD_ITALIC,RECIPE_GREEN);
        t.setTextScaleX(.91f);
        t.setPaintFlags(t.getPaintFlags()|android.graphics.Paint.UNDERLINE_TEXT_FLAG);
        t.setPadding(dp(5),dp(5),dp(3),dp(5));row.addView(t,new LinearLayout.LayoutParams(-2,-2));
        click(row,label,action);return row;
    }
    private ImageView recipePageSprig(boolean right,int width){
        ImageView branch=recipeIllustration("ui_v11/decor/heading_olive_"+(right?"right":"left"),width*2);
        branch.setScaleType(right?ImageView.ScaleType.FIT_END:ImageView.ScaleType.FIT_START);
        branch.setPadding(0,dp(3),0,dp(3));return branch;
    }
    private void recipePageSection(String title,boolean ingredients,JSONObject recipe){
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
        int leaf=largeLayout()?68:ingredients?42:52;
        row.addView(recipePageSprig(false,leaf),new LinearLayout.LayoutParams(dp(leaf),dp(34)));
        TextView t=recipeHeading(title,largeLayout()?32:25,Typeface.BOLD_ITALIC);
        t.setGravity(ingredients?Gravity.START:Gravity.CENTER);t.setPadding(dp(5),0,dp(4),0);
        row.addView(t,new LinearLayout.LayoutParams(0,-2,1));
        if(ingredients){
            View separator=new View(this);separator.setBackgroundColor(RECIPE_EDGE);
            View recalc=recipePageLink("Пересчёт","calculator",()->navigate("calculator"));
            // At accessibility sizes give the action a full row, keeping the heading readable.
            if(getResources().getConfiguration().fontScale>1.18f||homeWidth()<298){
                add(body,row,4);LinearLayout actionRow=horizontal();actionRow.setGravity(Gravity.END);
                actionRow.addView(recalc,new LinearLayout.LayoutParams(-2,-2));add(body,actionRow,0);return;
            }
            row.addView(separator,new LinearLayout.LayoutParams(dp(1),dp(27)));
            row.addView(recalc,new LinearLayout.LayoutParams(dp(largeLayout()?148:106),-2));
        }else{
            row.addView(recipePageSprig(true,leaf),new LinearLayout.LayoutParams(dp(leaf),dp(34)));
        }
        add(body,row,ingredients?1:6);
    }
    private void recipePageFingerprintPart(StringBuilder s,String value){s.append(value.length()).append(':').append(value);}
    private int recipePageFingerprint(JSONObject recipe){
        StringBuilder s=new StringBuilder();recipePageFingerprintPart(s,recipe.optString("title"));
        JSONArray items=recipe.optJSONArray("ingredients"),groups=recipe.optJSONArray("groups");
        for(int i=0;items!=null&&i<items.length();i++){
            JSONObject a=items.optJSONObject(i);if(a==null)continue;
            for(String key:new String[]{"group","name","quantity"})recipePageFingerprintPart(s,a.optString(key));
        }
        for(int i=0;groups!=null&&i<groups.length();i++){
            JSONObject g=groups.optJSONObject(i);if(g==null)continue;
            recipePageFingerprintPart(s,g.optString("title"));JSONArray steps=g.optJSONArray("steps");
            for(int j=0;steps!=null&&j<steps.length();j++){
                JSONObject a=steps.optJSONObject(j);if(a==null)continue;
                for(String key:new String[]{"id","title","text"})recipePageFingerprintPart(s,a.optString(key));
            }
        }
        return s.toString().hashCode();
    }
    private JSONObject recipePageMetadata(JSONObject recipe){
        if(IngredientChoices.present(recipe)||!"bundled".equals(RecipeSync.version()))return new JSONObject();
        if(recipePagePreview==null){
            recipePagePreview=new JSONObject();
            // The asset exists only in src/review; never replace the live synced book.
            try(java.io.InputStream in=getAssets().open("recipe-ui-preview.json");
                Scanner scanner=new Scanner(in,"UTF-8")){
                scanner.useDelimiter("\\A");if(scanner.hasNext())recipePagePreview=new JSONObject(scanner.next());
            }catch(Exception ignored){}
        }
        JSONObject recipes=recipePagePreview.optJSONObject("recipes");
        JSONObject data=recipes==null?null:recipes.optJSONObject(String.valueOf(recipe.optInt("id")));
        return data!=null&&data.optInt("fingerprint") == recipePageFingerprint(recipe)?data:new JSONObject();
    }
    private JSONObject recipePageDetail(JSONObject recipe,int index){
        JSONArray legacy=recipe.optJSONArray("ingredients");
        JSONObject item=legacy==null?null:legacy.optJSONObject(index);if(item==null||item.has("choiceOptions"))return null;
        JSONArray structured=recipe.optJSONArray("ingredientDetails");
        if(structured==null)structured=recipePageMetadata(recipe).optJSONArray("ingredientDetails");
        if(structured==null||structured.length()!=legacy.length())return null;
        JSONObject detail=structured.optJSONObject(index);
        if(detail==null||!detail.optString("name").equals(item.optString("name")))return null;
        JSONObject q=detail.optJSONObject("quantity");
        if(q!=null&&!q.optString("raw",item.optString("quantity")).equals(item.optString("quantity")))return null;
        return detail;
    }
    private ArrayList<JSONObject> authoredProductChoices(JSONObject item){
        JSONArray authored=item.optJSONArray("choiceOptions");
        if(authored==null)return null;
        ArrayList<JSONObject> choices=new ArrayList<>();
        for(int j=0;j<authored.length();j++){
            JSONObject option=authored.optJSONObject(j);if(option==null)continue;
            try{JSONObject v=new JSONObject(option.toString());v.put("quantity",new JSONObject().put("raw",option.getString("quantity")).put("scalable",true));choices.add(v);}catch(JSONException invalid){return new ArrayList<>();}
        }
        return choices;
    }
    private ArrayList<JSONObject> recipePageChoices(JSONObject recipe,JSONObject item,JSONObject detail){
        ArrayList<JSONObject> authored=authoredProductChoices(item);if(authored!=null)return authored;
        ArrayList<JSONObject> choices=new ArrayList<>();
        if(RecipePageRules.toTaste(item.optString("quantity")))return choices;
        JSONArray options=detail==null?null:detail.optJSONArray("alternatives32");
        if(options==null&&detail!=null)options=detail.optJSONArray("alternatives");
        if(options!=null&&options.length()>0){
            HashSet<String> seen=new HashSet<>();
            for(int j=0;j<options.length();j++){
                JSONObject v=options.optJSONObject(j);
                if(v!=null&&methodAllows(recipe,v)&&!v.optString("name").trim().isEmpty()&&seen.add(recipePageChoiceId(v)))choices.add(v);
            }
            return choices;
        }
        for(String name:RecipePageRules.legacyAlternatives(item.optString("name"),item.optString("quantity"))){
            try{choices.add(new JSONObject().put("name",name));}catch(JSONException ignored){}
        }
        return choices;
    }
    private String recipePageChoiceId(JSONObject choice){
        return choice.isNull("productId")?choice.optString("name"):choice.optString("productId",choice.optString("name"));
    }
    private String recipePageChoiceKey(JSONObject recipe,int index,JSONObject item,JSONObject detail){
        String stable=item.has("choiceOptions")?item.optString("choiceGroupId",index+":"+item.optString("name")):detail==null?index+":"+item.optString("name"):detail.optString("id",index+":"+item.optString("name"));
        return "recipeUi:choice:"+recipe.optInt("id")+":"+stable;
    }
    private JSONObject recipePageSelected(JSONObject recipe,int index,JSONObject item,JSONObject detail,ArrayList<JSONObject> options){
        String key=recipePageChoiceKey(recipe,index,item,detail);
        String value=prefs.getString(key,detail==null?"":detail.optString("defaultProductId",""));
        int owner=recipe.optInt("id");
        Object frozen=sessionSetting(owner,"choices",null);
        if(frozen instanceof JSONObject)value=((JSONObject)frozen).optString(key,detail==null?"":detail.optString("defaultProductId",""));
        if(planCookingSession(recipe))value=CookingSessions.json(sessionString(owner,"cooking:planIngredientChoices","{}")).optString(key,value);
        for(JSONObject option:options)if(recipePageChoiceId(option).equals(value))return option;
        return item.has("choiceOptions")&&!options.isEmpty()?options.get(0):null;
    }
    private String recipePageAmount(JSONObject recipe,JSONObject item,JSONObject detail,JSONObject option){
        JSONObject q=option==null?null:hasMethodGroups(recipe)?RecipeMethodGroups.quantity(option,selectedMethods(recipe)):option.optJSONObject("quantity");
        if(q==null&&detail!=null)q=hasMethodGroups(recipe)?RecipeMethodGroups.quantity(detail,selectedMethods(recipe)):detail.optJSONObject("quantity");
        String raw=q==null?item.optString("quantity"):q.optString("raw",item.optString("quantity"));
        boolean scalable=q==null||q.optBoolean("scalable",true);
        double factor=Quantity.parse(CookingSessions.string(sessionSetting(recipe.optInt("id"),"factor",prefs.getString("appliedFactor:"+recipe.optInt("id"),"1")),"1"));
        if(planCookingSession(recipe))return MealPlanData.amount(RecipePageRules.amount(raw,1,scalable,option!=null),(double)sessionInt(recipe.optInt("id"),"cooking:planPortions",planPortions(recipe))/Math.max(1,recipeBase(recipe)),scalable);
        return RecipePageRules.amount(raw,factor,scalable,option!=null);
    }
    // Source icons have different transparent margins. Fit the painted area, keeping its aspect ratio.
    private ImageView recipeIllustration(String path,int width){
        ImageView v=art.view(path,dp(width));
        if(!(v.getDrawable() instanceof android.graphics.drawable.BitmapDrawable))return v;
        android.graphics.Bitmap b=((android.graphics.drawable.BitmapDrawable)v.getDrawable()).getBitmap();
        int w=b.getWidth(),h=b.getHeight(),l=w,r=-1,t=h,bottom=-1;
        int[] pixels=new int[w*h];
        b.getPixels(pixels,0,w,0,0,w,h);
        for(int y=0;y<h;y++)for(int x=0;x<w;x++){
            if((pixels[y*w+x]>>>24)<10)continue;
            l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);bottom=y;
        }
        if(r>=l)v.setImageBitmap(android.graphics.Bitmap.createBitmap(b,l,t,r-l+1,bottom-t+1));
        return v;
    }

    // TZ16: use the same frozen settings and authoritative projection as the recipe/plan.
    // No preferences are changed and no network request is made by this viewer.
    private Dialog quickIngredientsDialog;
    private JSONArray quickCookingIngredients(JSONObject recipe)throws JSONException{
        int rid=recipe.optInt("id");
        if(!savedCookingAvailable(recipe)||!CombinedRecipeRules.sessionAccessible(cookingSessions.record(rid),ingredientAccount()))
            throw new JSONException("Недоступный сеанс");
        if(IngredientChoices.present(recipe)){
            if(!ingredientSessionOwned(rid))throw new JSONException("Недоступный выбор");
            return QuickIngredients.projectChoices(recipe,choiceMethods(recipe),g->ingredientV1Selection(recipe,g),ingredientV1Factor(recipe));
        }
        JSONArray result=new JSONArray(),items=recipe.optJSONArray("ingredients");
        for(int i=0;items!=null&&i<items.length();i++){
            JSONObject item=items.optJSONObject(i);
            if(item==null||!recipeIngredientVisible(recipe,i,item))continue;
            JSONObject detail=recipePageDetail(recipe,i);
            ArrayList<JSONObject> options=recipePageChoices(recipe,item,detail);
            JSONObject choice=recipePageSelected(recipe,i,item,detail,options);
            if(!options.isEmpty()&&choice==null)throw new JSONException("Не подтверждён вариант продукта");
            String name=choice==null?item.optString("name"):choice.optString("name");
            String amount=recipePageAmount(recipe,item,detail,choice);
            for(String product:RecipePageRules.ingredientNames(name,amount))
                {JSONObject row=QuickIngredients.row(item.optString("group","Ингредиенты"),product,amount);JSONObject picture=choice==null&&product.equals(name)?item:choice;if(picture!=null&&picture.has("image"))row.put("image",picture.optString("image"));result.put(row);}
        }
        return result;
    }
    private FrameLayout quickIngredientButton(JSONObject recipe){
        FrameLayout touch=new FrameLayout(this),disc=new FrameLayout(this);
        ChefRelief.disc(disc,false);
        ImageView basket=art.view("kitchen/vegetable_basket",dp(32));basket.setScaleType(ImageView.ScaleType.FIT_CENTER);
        disc.addView(basket,new FrameLayout.LayoutParams(dp(32),dp(32),Gravity.CENTER));
        touch.addView(disc,new FrameLayout.LayoutParams(dp(42),dp(42),Gravity.CENTER));
        click(touch,"Ингредиенты",()->showQuickIngredients(recipe.optInt("id")));
        return touch;
    }
    private void showQuickIngredients(int rid){
        if(quickIngredientsDialog!=null&&quickIngredientsDialog.isShowing())return;
        if(!Arrays.asList("cook","cookTimer").contains(screen)||prefs.getInt("cooking:recipe",-1)!=rid)return;
        JSONObject snapshot=cookingSessions.recipe(rid);if(snapshot==null||!savedCookingAvailable(snapshot))return;
        JSONArray rows;
        try{rows=quickCookingIngredients(snapshot);}catch(JSONException|RuntimeException invalid){Toast.makeText(this,"Список ингредиентов недоступен. Приготовление сохранено.",Toast.LENGTH_SHORT).show();return;}
        Dialog d=new Dialog(this);d.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout outer=column();reviewFrame(outer,12,12);
        LinearLayout header=horizontal();header.setGravity(Gravity.CENTER_VERTICAL);
        View left=art.view("decor/olive",dp(32));header.addView(left,new LinearLayout.LayoutParams(dp(32),dp(28)));
        TextView title=recipeHeading("Ингредиенты",largeLayout()?26:20,Typeface.BOLD_ITALIC);title.setGravity(Gravity.CENTER);
        header.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        View right=art.view("decor/olive",dp(32));right.setScaleX(-1);header.addView(right,new LinearLayout.LayoutParams(dp(32),dp(28)));
        FrameLayout close=new FrameLayout(this),closeDisc=new FrameLayout(this);ChefRelief.disc(closeDisc,false);
        TextView cross=recipePageText("×",24,Typeface.NORMAL,RECIPE_INK);cross.setGravity(Gravity.CENTER);
        closeDisc.addView(cross,new FrameLayout.LayoutParams(-1,-1));close.addView(closeDisc,new FrameLayout.LayoutParams(dp(42),dp(42),Gravity.CENTER));click(close,"Закрыть",d::dismiss);
        header.addView(close,new LinearLayout.LayoutParams(dp(48),dp(48)));outer.addView(header);
        TextView dish=recipePageText(snapshot.optString("title"),largeLayout()?19:16,Typeface.ITALIC,RECIPE_INK);dish.setGravity(Gravity.CENTER);outer.addView(dish);
        int portions=recipePortionCount(snapshot);
        TextView count=recipePageText(portions>0?"Порции: "+portions:QuickIngredients.originalYield(snapshot),15,Typeface.NORMAL,RECIPE_GREEN);count.setGravity(Gravity.CENTER);outer.addView(count);
        recipePageDivider(outer,5);
        ScrollView scroll=new ScrollView(this);scroll.setVerticalScrollBarEnabled(false);scroll.setHorizontalScrollBarEnabled(false);scroll.setFillViewport(false);
        LinearLayout list=column();String group=null;
        for(int i=0;i<rows.length();i++){
            JSONObject row=rows.optJSONObject(i);if(row==null)continue;String next=row.optString("group");
            if(!next.equals(group)&&!next.isEmpty()&&!next.equalsIgnoreCase("Ингредиенты"))add(list,recipePageText(next,17,Typeface.BOLD_ITALIC,RECIPE_GREEN),5);
            group=next;add(list,recipePageIngredient(row.optString("name"),row.optString("quantity"),true,row.optString("image")),0);
        }
        if(rows.length()==0)add(list,recipePageText("Ингредиенты не указаны",16,Typeface.NORMAL,RECIPE_INK),5);
        scroll.addView(list,new ScrollView.LayoutParams(-1,-2));outer.addView(scroll,new LinearLayout.LayoutParams(-1,-2));
        d.setContentView(outer);d.setCancelable(true);d.setCanceledOnTouchOutside(true);
        quickIngredientsDialog=d;d.setOnDismissListener(dialog->{if(quickIngredientsDialog==d)quickIngredientsDialog=null;});
        d.show();Window w=d.getWindow();if(w==null)return;
        w.setBackgroundDrawableResource(android.R.color.transparent);w.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);w.setDimAmount(.52f);
        android.graphics.Rect visible=new android.graphics.Rect();getWindow().getDecorView().getWindowVisibleDisplayFrame(visible);
        int availableWidth=visible.width()>0?visible.width():getResources().getDisplayMetrics().widthPixels;
        int availableHeight=visible.height()>0?visible.height():getResources().getDisplayMetrics().heightPixels;
        int width=Math.min(dp(660),Math.round(availableWidth*.94f)),height=Math.round(availableHeight*.84f);
        w.setLayout(width,-2);
        // Keep the header fixed; only ingredient rows scroll.
        outer.post(()->{if(!d.isShowing())return;int fixed=outer.getHeight()-scroll.getHeight();
            int allowed=Math.max(dp(48),height-fixed);
            if(scroll.getHeight()>allowed){scroll.getLayoutParams().height=allowed;scroll.requestLayout();}
            w.setLayout(width,-2);
        });
    }

    private View recipePageIngredient(String name,String quantity){
        return recipePageIngredient(name,quantity,false);
    }
    private View recipePageIngredient(String name,String quantity,boolean readOnly){return recipePageIngredient(name,quantity,readOnly,"");}
    private View recipePageIngredient(String name,String quantity,boolean readOnly,String image){
        return recipePageIngredient(name,quantity,readOnly,image,null,null);
    }
    private View recipePageIngredient(String name,String quantity,boolean readOnly,String image,String icon,Boolean checked){

        LinearLayout row=new IngredientRow();
        boolean optional=checked!=null;
        row.setMinimumHeight(dp(optional?(largeLayout()?38:33):(largeLayout()?52:33)));
        int side=largeLayout()?22:19;
        if(optional){
            View box=new View(this){
                final android.graphics.Paint pen=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
                @Override protected void onDraw(android.graphics.Canvas canvas){
                    float size=getHeight(),left=(getWidth()-size)/2f,stroke=Math.max(1f,dp(1.6f));
                    pen.setColor(RECIPE_GREEN);pen.setStyle(android.graphics.Paint.Style.STROKE);
                    pen.setStrokeWidth(stroke);pen.setStrokeCap(android.graphics.Paint.Cap.ROUND);
                    canvas.drawRoundRect(left+stroke/2,stroke/2,left+size-stroke/2,size-stroke/2,dp(3),dp(3),pen);
                    if(checked){
                        canvas.drawLine(left+size*.22f,size*.51f,left+size*.43f,size*.73f,pen);
                        canvas.drawLine(left+size*.43f,size*.73f,left+size*.80f,size*.26f,pen);
                    }
                }
            };
            box.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            row.addView(box,new LinearLayout.LayoutParams(dp(side+12),dp(side)));
            row.setSelected(checked);
            row.setAccessibilityDelegate(new View.AccessibilityDelegate(){
                @Override public void onInitializeAccessibilityNodeInfo(View v,android.view.accessibility.AccessibilityNodeInfo info){
                    super.onInitializeAccessibilityNodeInfo(v,info);
                    info.setClassName(CheckBox.class.getName());info.setCheckable(true);info.setChecked(checked);
                }
            });
        }
        int iconWidth=optional?side:(largeLayout()?68:59);
        String asset=icon!=null?icon:RecipeCatalogNormalize.productArt(image);
        if(asset==null||!art.exists(asset))asset=RecipeSync.productIcon(name);
        if(asset==null||!art.exists(asset))asset=RecipePageIcons.path(name);
        View picture=asset!=null&&art.exists(asset)?recipeIllustration(asset,iconWidth):new View(this);
        row.addView(picture,new LinearLayout.LayoutParams(dp(iconWidth),dp(optional?side:(largeLayout()?49:32))));
        TextView product=recipePageText(name,largeLayout()?21:16,Typeface.NORMAL,RECIPE_INK);
        product.setTextScaleX(.9f);product.getPaint().setFakeBoldText(true);
        product.setPadding(dp(5),dp(3),dp(4),dp(3));
        row.addView(product,new LinearLayout.LayoutParams(-2,-2));
        row.addView(quantity.isEmpty()?new View(this):ingredientLeader(),new LinearLayout.LayoutParams(dp(12),dp(16)));
        String compact=readOnly?quantity:RecipePageRules.compactAmount(quantity);
        TextView amount=recipePageText(compact,largeLayout()?19:15,Typeface.NORMAL,RECIPE_INK);
        if(!compact.equals(quantity)){
            android.text.SpannableString info=new android.text.SpannableString(compact+" ⓘ");
            info.setSpan(new android.text.style.RelativeSizeSpan(.72f),compact.length(),info.length(),0);
            amount.setText(info);
            click(amount,name+", количество: "+quantity,()->chefAlert().setTitle(name).setMessage(quantity).setPositiveButton("Закрыть",null).show());
        }
        amount.setTextScaleX(.94f);amount.getPaint().setFakeBoldText(true);
        amount.setGravity(Gravity.END|Gravity.CENTER_VERTICAL);amount.setPadding(dp(4),dp(3),dp(4),dp(3));
        row.addView(amount,new LinearLayout.LayoutParams(-2,-2));return row;
    }
    private boolean legacyOptional(JSONObject item,JSONObject detail){
        return item.optBoolean("optional",false)||(detail!=null&&detail.optBoolean("optional",false))||
            RecipePageRules.optionalIngredient(item.optString("name"),item.optString("quantity"));
    }
    private String optionalShoppingKey(JSONObject recipe,int index,JSONObject item){
        String stable=item.optString("id","");
        if(stable.isEmpty())stable=index+":"+RecipePageRules.normalized(item.optString("name"));
        return "recipeUi:optionalShopping:"+IngredientChoices.owner(ingredientAccount())+":"+recipe.optInt("id")+":"+stable;
    }
    private boolean optionalShoppingSelected(JSONObject recipe,int index,JSONObject item,JSONObject detail){
        return !legacyOptional(item,detail)||prefs.getBoolean(optionalShoppingKey(recipe,index,item),false);
    }
    private LinearLayout optionalIngredientList(){
        LinearLayout list=column();
        list.setPadding(dp(6),dp(4),dp(6),dp(4));
        list.setBackground(recipeGlaze(false,12));
        add(list,recipePageText("По желанию",17,Typeface.BOLD_ITALIC,RECIPE_GREEN),3);
        add(body,list,6);
        return list;
    }
    private void optionalIngredientRow(LinearLayout list,String name,String amount,String image,String icon,boolean checked,Runnable toggle){
        String quantity="по желанию".equalsIgnoreCase(amount.trim())?"":amount;
        View row=recipePageIngredient(name,quantity,false,image,icon,checked);
        click(row,name+(quantity.isEmpty()?"":", "+quantity)+", по желанию"+(checked?", выбрано":", не выбрано"),toggle);
        add(list,row,0);
    }
    private void recipeOptionalShoppingRow(LinearLayout parent,JSONObject recipe,int index,JSONObject item,JSONObject detail){
        String key=optionalShoppingKey(recipe,index,item),owner=ingredientAccount();
        String name=RecipePageRules.optionalName(item.optString("name"));
        boolean checked=prefs.getBoolean(key,false);
        optionalIngredientRow(parent,name,recipePageAmount(recipe,item,detail,null),item.optString("image"),null,checked,()->{
            if(!owner.equals(ingredientAccount()))return;
            prefs.edit().putBoolean(key,!checked).apply();renderAtSameScroll();
        });
    }
    private View recipePageRadio(boolean checked){
        return new View(this){
            final android.graphics.Paint p=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(android.graphics.Canvas c){
                float x=getWidth()/2f,y=getHeight()/2f,r=dp(8.5f);
                p.setStyle(android.graphics.Paint.Style.STROKE);p.setStrokeWidth(dp(1.5f));p.setColor(checked?RECIPE_GREEN:RECIPE_INK);c.drawCircle(x,y,r,p);
                if(checked){p.setStyle(android.graphics.Paint.Style.FILL);c.drawCircle(x,y,dp(5),p);}
            }
        };
    }
    private void recipePageAlternative(LinearLayout parent,JSONObject recipe,int index,JSONObject item,JSONObject detail,ArrayList<JSONObject> options){
        String title=detail==null?"На выбор":detail.optString("choiceLabel","На выбор");
        TextView caption=recipeHeading(title,largeLayout()?22:18,Typeface.BOLD_ITALIC);
        caption.setGravity(Gravity.CENTER);caption.setTextColor(RECIPE_GREEN);
        LinearLayout box=new LinearLayout(this){
            final android.graphics.Paint ink=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(android.graphics.Canvas c){
                super.onDraw(c);
                float y=(caption.getTop()+caption.getBottom())/2f;
                float gap=Math.max(dp(13),caption.getLeft()-dp(6));
                float edge=getWidth()-gap;
                ink.setStyle(android.graphics.Paint.Style.STROKE);
                ink.setStrokeWidth(dp(.85f));ink.setColor(0xffaf9f40);
                int save=c.save();
                c.clipRect(gap,y-dp(5),edge,y+dp(1),android.graphics.Region.Op.DIFFERENCE);
                c.drawRoundRect(dp(1),y-dp(3),getWidth()-dp(1),getHeight()-dp(1),dp(11),dp(11),ink);
                c.restore();
                float len=Math.min(dp(38),gap-dp(12));
                c.drawLine(gap-len,y+dp(3),gap,y+dp(3),ink);
                c.drawLine(edge,y+dp(3),edge+len,y+dp(3),ink);
            }
        };
        box.setOrientation(LinearLayout.VERTICAL);box.setGravity(Gravity.CENTER_HORIZONTAL);
        box.setWillNotDraw(false);box.setPadding(dp(5),0,dp(5),dp(5));
        LinearLayout.LayoutParams header=new LinearLayout.LayoutParams(-2,-2);
        header.leftMargin=header.rightMargin=dp(16);box.addView(caption,header);
        JSONObject selected=recipePageSelected(recipe,index,item,detail,options);
        for(JSONObject option:options){
            boolean checked=selected!=null&&recipePageChoiceId(selected).equals(recipePageChoiceId(option));
            LinearLayout row=horizontal();row.setMinimumHeight(dp(44));
            if(checked){GradientDrawable selectedBg=new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,new int[]{0x92d9d875,0x65eee680,0x92d9d875});selectedBg.setCornerRadius(dp(7));row.setBackground(selectedBg);}
            row.addView(recipePageRadio(checked),new LinearLayout.LayoutParams(dp(31),dp(34)));
            row.addView(recipePageIngredient(option.optString("name"),recipePageAmount(recipe,item,detail,option),false,option.optString("image")),new LinearLayout.LayoutParams(0,-2,1));
            String key=recipePageChoiceKey(recipe,index,item,detail);
            row.setSelected(checked);click(row,option.optString("name")+(checked?", выбрано":", не выбрано"),()->{
                if(hasActiveCookingForRecipe(recipe.optInt("id"))){Toast.makeText(this,"Начинка уже выбрана для текущего приготовления",Toast.LENGTH_SHORT).show();return;}
                changeRecipeFilling(recipe,index,item,detail,option,key);
            });add(box,row,1);
        }
        add(parent,box,7);
    }
    private void changeRecipeFilling(JSONObject recipe,int index,JSONObject item,JSONObject detail,JSONObject option,String key){
        String source=recipe.optInt("id")+":"+index,name=option.optString("name"),choiceId=recipePageChoiceId(option);
        JSONArray list=localArray(recipeShoppingKey(recipe));JSONObject linked=null;
        for(int i=0;i<list.length();i++){JSONObject p=list.optJSONObject(i);if(p!=null&&source.equals(p.optString("source"))){linked=p;break;}}
        Runnable select=()->{if(hasActiveCookingForRecipe(recipe.optInt("id")))return;prefs.edit().putString(key,choiceId).apply();renderAtSameScroll();};
        if(linked==null||RecipePageRules.normalized(linked.optString("name")).equals(RecipePageRules.normalized(name))){select.run();return;}
        String previousId=linked.optString("id"),previousName=linked.optString("name"),amount=recipePageAmount(recipe,item,detail,option);
        String message=RecipePageRules.normalized(previousName).equals("крабовые палочки")&&RecipePageRules.normalized(name).equals("красная рыба")
                ?"Вместо крабовых палочек будет добавлена красная рыба.":"Вместо «"+previousName+"» будет добавлено: "+name+".";
        chefAlert().setTitle("Заменить продукт в покупках?").setMessage(message)
            .setPositiveButton("Заменить",(d,w)->{
                if(hasActiveCookingForRecipe(recipe.optInt("id")))return;
                JSONArray latest=RecipeShoppingRules.replace(localArray(recipeShoppingKey(recipe)),source,previousId,previousName,name,amount);
                if(latest!=null){prefs.edit().putString(key,choiceId).putString(recipeShoppingKey(recipe),latest.toString()).apply();renderAtSameScroll();return;}
                Toast.makeText(this,"Список покупок изменился. Повтори действие.",Toast.LENGTH_LONG).show();
            }).setNegativeButton("Оставить как есть",(d,w)->select.run()).show();
    }
    private boolean recipePageResolved(JSONObject recipe){
        if(!methodSelectionReady(recipe)){chefAlert().setTitle("Выбери совместимые способы приготовления").setPositiveButton("Закрыть",null).show();return false;}
        if(MethodDialogRules.nativeGroups(recipe)){List<String> errors=RecipeMethodGroups.routeErrors(recipe,selectedMethods(recipe),logicalSteps(recipe));if(!errors.isEmpty()){chefAlert().setTitle("Маршрут требует уточнения").setMessage(TextUtils.join("\n",errors)).setPositiveButton("Закрыть",null).show();return false;}}
        JSONArray items=recipe.optJSONArray("ingredients");
        for(int i=0;items!=null&&i<items.length();i++){
            JSONObject item=items.optJSONObject(i);if(item==null||!recipeIngredientVisible(recipe,i,item))continue;
            JSONObject detail=recipePageDetail(recipe,i);ArrayList<JSONObject> options=recipePageChoices(recipe,item,detail);
            if(!options.isEmpty()&&recipePageSelected(recipe,i,item,detail,options)==null){
                chefAlert().setTitle("Выбери один вариант").setMessage(item.optString("name")).setPositiveButton("Выбрать",(d,w)->{}).show();return false;
            }
        }
        return true;
    }
    private boolean hasRecipeShopping(JSONObject recipe){
        JSONArray list=localArray(recipeShoppingKey(recipe));
        int id=recipe.optInt("id");
        for(int i=0;i<list.length();i++)if(IngredientChoices.owns(list.optJSONObject(i),id))return true;
        return false;
    }
    private void recipePageShopping(JSONObject recipe){
        if(IngredientChoices.present(recipe)){
            if(CombinedRecipeRules.mixed(recipe)&&MethodDialogRules.shoppingDepends(recipe)&&!cookingRouteLocked(recipe)&&MethodDialogRules.needsChoice(methodModel(recipe))){
                showMethodDialog(recipe,methodInitial(recipe),true,selection->{rememberMethodChoice(recipe,selection);postCookingAction(recipe,()->combinedShoppingConfirmed(recipe,selection,null,true));return true;});return;
            }
            boolean updating=hasRecipeShopping(recipe);
            if(!updateIngredientV1Shopping(recipe))return;
            renderAtSameScroll();
            chefAlert().setTitle(updating?"Покупки рецепта обновлены":"Продукты добавлены в покупки").setMessage("Ручные покупки и покупки из плана сохранены.")
                .setPositiveButton("Перейти в покупки",(d,w)->navigate("shopping")).setNegativeButton("Продолжить",null).show();
            return;
        }
        if(hasMethodGroups(recipe)&&MethodDialogRules.shoppingDepends(recipe)){
            if(cookingRouteLocked(recipe)){methodShoppingConfirmed(recipe,selectedMethods(recipe));return;}
            if(MethodDialogRules.needsChoice(methodModel(recipe))){showMethodDialog(recipe,methodInitial(recipe),true,selection->{rememberMethodChoice(recipe,selection);handler.post(()->methodShoppingConfirmed(recipe,selection));return true;});return;}
            methodShoppingConfirmed(recipe,selectedMethods(recipe));return;
        }
        recipePageShoppingLegacy(recipe);
    }
    private void methodShoppingConfirmed(JSONObject recipe,JSONObject selection){methodShoppingConfirmed(recipe,selection,null);}
    private void methodShoppingConfirmed(JSONObject recipe,JSONObject selection,Runnable next){
        methodProjection=selection;methodProjectionId=recipe.optInt("id");JSONArray desired=new JSONArray();
        try{
            if(!recipePageResolved(recipe)){if(recipeId==recipe.optInt("id"))renderAtSameScroll();return;}
            JSONArray ingredients=recipe.optJSONArray("ingredients");
            for(int i=0;ingredients!=null&&i<ingredients.length();i++){
                JSONObject item=ingredients.optJSONObject(i);if(item==null||!recipeIngredientVisible(recipe,i,item)||!item.optBoolean("shopping",true))continue;
                JSONObject detail=recipePageDetail(recipe,i);ArrayList<JSONObject> options=recipePageChoices(recipe,item,detail);JSONObject choice=recipePageSelected(recipe,i,item,detail,options);
                if(detail!=null&&detail.has("shopping")&&(detail.isNull("shopping")&&choice==null||!detail.isNull("shopping")&&!detail.optBoolean("shopping",true)))continue;
                if(choice!=null&&!choice.optBoolean("shopping",true))continue;String name=choice==null?item.optString("name"):choice.optString("name");
                if(RecipePageRules.normalized(name).equals("вода от варки пасты"))continue;
                if(!optionalShoppingSelected(recipe,i,item,detail))continue;
                if(legacyOptional(item,detail))name=RecipePageRules.optionalName(name);
                desired.put(new JSONObject().put("id",UUID.randomUUID().toString()).put("source",recipe.optInt("id")+":"+i).put("name",name).put("quantity",recipePageAmount(recipe,item,detail,choice)).put("recipe",recipe.optString("title")).put("checked",false));
            }
        }catch(JSONException e){return;}finally{methodProjection=null;methodProjectionId=-1;}
        String key=recipeShoppingKey(recipe);int id=recipe.optInt("id");JSONArray original=localArray(key);
        Runnable save=()->{JSONArray current=localArray(key);if(!current.toString().equals(original.toString())){Toast.makeText(this,"Список покупок изменился. Повторите действие.",Toast.LENGTH_LONG).show();return;}saveArray(key,MethodDialogRules.reconcile(current,desired,id));if(next!=null){handler.post(next);return;}if(recipeId==id&&screen.equals("recipe"))renderAtSameScroll();chefAlert().setTitle("Продукты добавлены").setPositiveButton(isReviewDemo(recipe)?"Демо-покупки":"Перейти в покупки",(d,w)->{if(isReviewDemo(recipe))showReviewDemoPurchases(recipe);else navigate("shopping");}).setNegativeButton("Продолжить",null).show();};
        if(MethodDialogRules.shoppingConflict(original,desired,id))reviewMenu("Обновить покупки рецепта?","Для выбранного способа изменились продукты или количества. Другие рецепты и ручные позиции останутся без изменений.",new String[]{"Обновить только этот рецепт"},new Runnable[]{save},"Оставить как есть");else save.run();
    }
    private void recipePageShoppingLegacy(JSONObject recipe){
        if(!recipePageResolved(recipe))return;
        JSONArray ingredients=recipe.optJSONArray("ingredients"),list=localArray(recipeShoppingKey(recipe));
        Map<String,JSONObject> existing=new HashMap<>();
        for(int i=0;i<list.length();i++){JSONObject a=list.optJSONObject(i);if(a!=null)existing.put(a.optString("source"),a);}
        ArrayList<JSONObject> additions=new ArrayList<>();ArrayList<String> unresolved=new ArrayList<>();
        for(int i=0;ingredients!=null&&i<ingredients.length();i++){
            JSONObject item=ingredients.optJSONObject(i);if(item==null||!recipeIngredientVisible(recipe,i,item)||!item.optBoolean("shopping",true))continue;
            JSONObject detail=recipePageDetail(recipe,i);ArrayList<JSONObject> options=recipePageChoices(recipe,item,detail);
            JSONObject choice=recipePageSelected(recipe,i,item,detail,options);
            if(detail!=null&& !detail.isNull("shopping")&&!detail.optBoolean("shopping",true))continue;
            if(choice!=null&&!choice.isNull("shopping")&&!choice.optBoolean("shopping",true))continue;
            String name=choice==null?item.optString("name"):choice.optString("name");
            if(RecipePageRules.normalized(name).equals("вода от варки пасты"))continue;
            if(detail!=null&&detail.has("shopping")&&detail.isNull("shopping")&&choice==null){unresolved.add(name);continue;}
            if(!optionalShoppingSelected(recipe,i,item,detail))continue;
                if(legacyOptional(item,detail))name=RecipePageRules.optionalName(name);
            String source=recipe.optInt("id")+":"+i;
            JSONObject previous=existing.get(source);
            if(previous!=null){
                if(choice!=null&&!RecipePageRules.normalized(previous.optString("name")).equals(RecipePageRules.normalized(name))){
                    final String oldId=previous.optString("id"),oldName=previous.optString("name"),selectedName=name,amount=recipePageAmount(recipe,item,detail,choice);
                    chefAlert().setTitle("Заменить продукт в покупках?")
                        .setMessage("Вместо «"+oldName+"» будет добавлено: "+name+".")
                        .setPositiveButton("Заменить",(d,w)->{
                            JSONArray latest=RecipeShoppingRules.replace(localArray(recipeShoppingKey(recipe)),source,oldId,oldName,selectedName,amount);
                            if(latest!=null){saveArray(recipeShoppingKey(recipe),latest);recipePageShoppingLegacy(recipe);}
                            else Toast.makeText(this,"Список покупок изменился. Повтори действие.",Toast.LENGTH_LONG).show();
                        }).setNegativeButton("Оставить как есть",null).show();return;
                }
                continue;
            }
            try{additions.add(new JSONObject().put("id",UUID.randomUUID().toString()).put("source",source).put("name",name)
                    .put("quantity",recipePageAmount(recipe,item,detail,choice)).put("recipe",recipe.optString("title")).put("checked",false));}
            catch(JSONException ignored){return;}
        }
        for(JSONObject addition:additions)list.put(addition);
        if(!additions.isEmpty())saveArray(recipeShoppingKey(recipe),list);
        AlertDialog.Builder confirmation=chefAlert().setTitle(additions.isEmpty()?"Список покупок не изменён":"Продукты добавлены");
        if(!unresolved.isEmpty())confirmation.setMessage("Требуют уточнения и не добавлены: "+TextUtils.join(", ",unresolved));
        confirmation.setPositiveButton(isReviewDemo(recipe)?"Демо-покупки":"Перейти в покупки",(d,w)->{if(isReviewDemo(recipe))showReviewDemoPurchases(recipe);else navigate("shopping");}).setNegativeButton("Продолжить",null).show();
    }
    private View recipePageButton(String label,String icon,boolean primary,Runnable action){
        LinearLayout button=horizontal();button.setGravity(Gravity.CENTER);button.setMinimumHeight(dp(primary?50:44));
        button.setBackground(primary?vintageAction(true):recipeGlaze(false,12));
        button.setPadding(dp(9),dp(7),dp(9),dp(7));
        button.setElevation(dp(primary?2:1));
        if(primary&&art.exists("ui_v11/icons/chef_hat")){
            ImageView hat=art.view("ui_v11/icons/chef_hat",dp(72));hat.setColorFilter(Color.WHITE);
            button.addView(hat,new LinearLayout.LayoutParams(dp(32),dp(32)));
        }else addIcon(button,icon,primary?Color.WHITE:RECIPE_GREEN,primary?29:26);
        TextView t=recipePageText(label,primary?(largeLayout()?28:23):(largeLayout()?22:17),Typeface.BOLD,primary?0xfffff8e6:RECIPE_GREEN);
        t.setTextScaleX(.9f);t.setShadowLayer(dp(1),0,dp(1),primary?0x80503808:0xccffffff);
        t.setPadding(dp(8),0,0,0);t.setGravity(Gravity.CENTER);button.addView(t,new LinearLayout.LayoutParams(-2,-2));
        click(button,label,action);return button;
    }
    private String ingredientAccount(){return prefs.getString("cloud:owner","");}
    private boolean ingredientSessionOwned(int id){
        Object owner=sessionSetting(id,"ingredientChoicesOwner",null);
        return IngredientChoices.owner(ingredientAccount()).equals(owner);
    }
    private boolean ingredientPlanOwned(JSONObject recipe,JSONObject entry){
        return !IngredientChoices.present(recipe)&&!entry.has("ingredientChoicesOwner")&&!entry.has("ingredientChoicesBasePortions")||
            IngredientChoices.owned(entry,"ingredientChoicesOwner",ingredientAccount());
    }
    private String ingredientV1Key(JSONObject recipe,String group){
        return IngredientChoices.key(recipe.optInt("id"),prefs.getString("cloud:owner",""),group);
    }
    private boolean conditionalSelectionReady(JSONObject recipe){
        if(!ConditionalInstructions.present(recipe))return true;
        int id=recipe.optInt("id");
        if(hasActiveCookingForRecipe(id)){
            if(!ingredientSessionOwned(id))return false;
            Object frozen=sessionSetting(id,"ingredientChoicesV1",null);
            return frozen instanceof JSONObject&&ConditionalInstructions.validFrozen(recipe,(JSONObject)frozen)&&
                CombinedRecipeRules.sessionAccessible(cookingSessions.record(id),ingredientAccount());
        }
        return CombinedRecipeRules.ready(recipe,choiceMethods(recipe))&&ConditionalInstructions.validSelection(recipe,g->ingredientV1Selection(recipe,g));
    }
    private JSONObject choiceMethods(JSONObject recipe){return hasMethodGroups(recipe)?selectedMethods(recipe):null;}
    private JSONObject conditionalStep(JSONObject recipe,JSONObject step){
        if(!ConditionalInstructions.present(recipe)||!conditionalSelectionReady(recipe))return step;
        try{return ConditionalInstructions.step(recipe,step,choiceMethods(recipe),g->ingredientV1Selection(recipe,g));}
        catch(JSONException invalid){return step;} // safe mandatory base; start blocked until resolved
    }
    private String conditionalOverview(JSONObject recipe,JSONObject step){
        if(!conditionalSelectionReady(recipe))return step.optString("title");
        try{return ConditionalInstructions.overview(recipe,step,choiceMethods(recipe),g->ingredientV1Selection(recipe,g));}
        catch(JSONException invalid){return step.optString("title");}
    }
    private String ingredientV1Selection(JSONObject recipe,String group){
        String key=ingredientV1Key(recipe,group),value=prefs.getString(key,"");
        int id=recipe.optInt("id");
        if(hasActiveCookingForRecipe(id)&&ingredientSessionOwned(id)){
            Object frozen=sessionSetting(id,"ingredientChoicesV1",null);
            return frozen instanceof JSONObject?((JSONObject)frozen).optString(group,""):"";
        }
        return value;
    }
    private double ingredientV1Factor(JSONObject recipe){
        int id=recipe.optInt("id");
        if(hasActiveCookingForRecipe(id)&&!ingredientSessionOwned(id))return Quantity.parse(prefs.getString("appliedFactor:"+id,"1"));
        if(planCookingSession(recipe))return (double)sessionInt(id,"cooking:planPortions",planPortions(recipe))/Math.max(1,recipeBase(recipe));
        return Quantity.parse(CookingSessions.string(sessionSetting(id,"factor",prefs.getString("appliedFactor:"+id,"1")),"1"));
    }
    private void ingredientV1Controls(JSONObject recipe){
        final String choiceAccount=ingredientAccount();
        JSONArray groups=IngredientChoices.groups(recipe);
        LinearLayout optionalPanel=null;
        for(int i=0;i<groups.length();i++){
            JSONObject group=groups.optJSONObject(i);String gid=group.optString("id");
            boolean optional=IngredientChoices.optional(group);String selected=IngredientChoices.selected(group,ingredientV1Selection(recipe,gid));
            JSONArray options=group.optJSONArray("options");
            LinearLayout panel;
            if(optional){
                if(optionalPanel==null)optionalPanel=optionalIngredientList();
                panel=optionalPanel;
            }else{
                panel=column();panel.setPadding(dp(6),dp(4),dp(6),dp(4));panel.setBackground(recipeGlaze(false,12));
                add(panel,recipePageText("Выберите один вариант",16,Typeface.BOLD_ITALIC,RECIPE_GREEN),3);
                add(body,panel,6);
            }
            for(int j=0;j<options.length();j++){
                JSONObject option=options.optJSONObject(j);String oid=option.optString("id"),name=option.optString("name");
                boolean checked=oid.equals(selected);
                Runnable toggle=()->{
                    if(!choiceAccount.equals(ingredientAccount()))return;
                    if(hasActiveCookingForRecipe(recipe.optInt("id"))){Toast.makeText(this,"Выбор сохранён для текущего приготовления.",Toast.LENGTH_SHORT).show();return;}
                    prefs.edit().putString(ingredientV1Key(recipe,gid),optional&&checked?"":oid).apply();renderAtSameScroll();
                };
                String asset="product_icons/"+option.optString("iconKey");
                String amount=IngredientChoices.amount(option,ingredientV1Factor(recipe));
                if(optional){
                    optionalIngredientRow(panel,name,amount,"",asset,checked,toggle);
                    continue;
                }
                LinearLayout row=horizontal();row.setMinimumHeight(dp(48));row.setPadding(dp(4),dp(3),dp(4),dp(3));
                row.setBackground(shoppingSurface(checked?0xffeee8bd:0xfffffaf0,checked?0xffded8a0:0xfff4ecd8,RECIPE_EDGE,9));
                View image=art.exists(asset)?recipeIllustration(asset,54):new View(this);
                row.addView(image,new LinearLayout.LayoutParams(dp(54),dp(42)));
                LinearLayout words=column();
                add(words,recipePageText(name,16,Typeface.BOLD,RECIPE_INK),0);
                add(words,recipePageText(amount,14,Typeface.NORMAL,RECIPE_INK),2);
                row.addView(words,new LinearLayout.LayoutParams(0,-2,1));
                View mark=recipePageRadio(checked);
                mark.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                row.addView(mark,new LinearLayout.LayoutParams(dp(34),dp(40)));
                row.setSelected(checked);click(row,name+", "+amount+(checked?", выбрано":", не выбрано"),toggle);
                add(panel,row,3);
            }
        }
    }
    private void combinedShoppingConfirmed(JSONObject recipe,JSONObject methods,Runnable next,boolean notice){
        if(!CombinedRecipeRules.ready(recipe,methods))return;
        boolean updating=hasRecipeShopping(recipe);
        methodProjection=methods;methodProjectionId=recipe.optInt("id");boolean ok;
        try{ok=updateIngredientV1Shopping(recipe);}finally{methodProjection=null;methodProjectionId=-1;}
        if(!ok)return;
        if(next!=null){handler.post(next);return;}
        if(notice){if(recipeId==recipe.optInt("id")&&screen.equals("recipe"))renderAtSameScroll();chefAlert().setTitle(updating?"Покупки рецепта обновлены":"Продукты добавлены в покупки").setMessage("Ручные покупки и покупки из плана сохранены.").setPositiveButton("Перейти в покупки",(d,w)->navigate("shopping")).setNegativeButton("Продолжить",null).show();}
    }
    private boolean updateIngredientV1Shopping(JSONObject recipe){
        if(hasActiveCookingForRecipe(recipe.optInt("id"))&&!ingredientSessionOwned(recipe.optInt("id"))){familyMessage("Владелец приготовления не подтверждён.");return false;}
        if(!conditionalSelectionReady(recipe)){familyMessage("Уточните устаревший выбор ингредиента.");return false;}
        try{
            JSONArray desired=IngredientChoices.projectRecipe(recipe,choiceMethods(recipe),group->ingredientV1Selection(recipe,group),ingredientV1Factor(recipe),true);
            for(int i=0;i<desired.length();i++)desired.getJSONObject(i).put("id",UUID.randomUUID().toString()).put("recipe",recipe.optString("title")).put("checked",false);
            String key=recipeShoppingKey(recipe);
            JSONArray result=IngredientChoices.reconcile(localArray(key),desired,recipe.optInt("id"));
            saveArray(key,result);return true;
        }catch(Exception invalid){familyMessage("Не удалось обновить выбранные ингредиенты.");return false;}
    }
    private JSONArray ingredientV1Pantry(JSONObject recipe,boolean all){
        JSONArray normal=recipe.optJSONArray("ingredients");
        if(!IngredientChoices.present(recipe))return normal;
        try{
        if(!all){
            if(CombinedRecipeRules.mixed(recipe)&&!CombinedRecipeRules.ready(recipe,choiceMethods(recipe)))return new JSONArray();
            return IngredientChoices.projectRecipe(recipe,choiceMethods(recipe),group->ingredientV1Selection(recipe,group),1,false);
        }
        JSONArray result;
        if(CombinedRecipeRules.mixed(recipe)){
            result=new JSONArray();Set<String> seen=new HashSet<>();
            for(JSONObject methods:MethodDialogRules.combinations(recipe).values){
                JSONArray rows=IngredientChoices.ordinary(recipe,methods,1,false);
                for(int i=0;i<rows.length();i++){JSONObject row=rows.getJSONObject(i);if(seen.add(row.getString("source")))result.put(row);}
            }
        }else result=IngredientChoices.ordinary(recipe,1,false);
        {
            JSONArray groups=IngredientChoices.groups(recipe);
            for(int i=0;i<groups.length();i++){JSONArray options=groups.optJSONObject(i).optJSONArray("options");
                for(int j=0;j<options.length();j++)result.put(options.opt(j));}
        }
        return result;
        }catch(JSONException invalid){throw new IllegalStateException(invalid);}
    }
    private void recipeIngredients(JSONObject recipe) {
        recipePageDivider(body,5);recipePageSection("Ингредиенты",true,recipe);
        if(IngredientChoices.present(recipe)){
            try{
                JSONArray rows=IngredientChoices.ordinary(recipe,choiceMethods(recipe),ingredientV1Factor(recipe),false);
                String heading="";
                for(int i=0;i<rows.length();i++){
                    JSONObject row=rows.getJSONObject(i);String group=row.getString("group");
                    if(!heading.equals(group)&&!group.equalsIgnoreCase("Ингредиенты"))
                        add(body,recipePageText(group,17,Typeface.BOLD_ITALIC,RECIPE_GREEN),5);
                    heading=group;add(body,recipePageIngredient(row.getString("name"),row.getString("quantity"),false,row.optString("image")),0);
                }
            }catch(JSONException invalid){throw new IllegalStateException(invalid);}
            ingredientV1Controls(recipe);
            add(body,recipePageButton(hasRecipeShopping(recipe)?"Обновить продукты в покупках":"Добавить продукты в покупки","basket",false,()->recipePageShopping(recipe)),10);return;
        }
        JSONArray items=recipe.optJSONArray("ingredients");
        if(items==null)return;
        String group="";ArrayList<Integer> alternateIndices=new ArrayList<>(),optionalIndices=new ArrayList<>();
        for(int i=0;i<items.length();i++){
            JSONObject item=items.optJSONObject(i);if(item==null||!recipeIngredientVisible(recipe,i,item))continue;
            JSONObject detail=recipePageDetail(recipe,i);
            if(!recipePageChoices(recipe,item,detail).isEmpty()){alternateIndices.add(i);continue;}
            if(legacyOptional(item,detail)){optionalIndices.add(i);continue;}
            String next=item.optString("group");
            if(!group.equals(next)){group=next;if(!group.isEmpty()&&!group.equalsIgnoreCase("Ингредиенты"))
                add(body,recipePageText(group,17,Typeface.BOLD_ITALIC,RECIPE_GREEN),5);}
            String amount=recipePageAmount(recipe,item,detail,null);
            for(String product:RecipePageRules.ingredientNames(item.optString("name"),amount))
                add(body,recipePageIngredient(product,amount,false,product.equals(item.optString("name"))?item.optString("image"):""),0);
        }
        for(int i:alternateIndices){
            JSONObject item=items.optJSONObject(i),detail=recipePageDetail(recipe,i);
            recipePageAlternative(body,recipe,i,item,detail,recipePageChoices(recipe,item,detail));
        }
        if(!optionalIndices.isEmpty()){
            LinearLayout optionalPanel=optionalIngredientList();
            for(int i:optionalIndices)recipeOptionalShoppingRow(optionalPanel,recipe,i,items.optJSONObject(i),recipePageDetail(recipe,i));
        }
        add(body,recipePageButton("Добавить продукты в покупки","basket",false,()->recipePageShopping(recipe)),10);
    }
    private void recipePageFact(LinearLayout facts,String icon,String label,Runnable action){
        if(label.isEmpty()||label.equals("—"))return;
        if(facts.getChildCount()>0){View separator=new View(this);separator.setBackgroundColor(RECIPE_EDGE);
            facts.addView(separator,new LinearLayout.LayoutParams(dp(1),dp(22)));}
        LinearLayout cell=horizontal();cell.setGravity(Gravity.CENTER);cell.setPadding(dp(3),dp(3),dp(3),dp(3));
        if(icon.equals("difficulty"))cell.addView(LineIcon.difficulty(this,label),new LinearLayout.LayoutParams(dp(22),dp(22)));
        else addIcon(cell,icon.equals("catalog")?"recipeLoaf":icon.equals("clock")?"recipeClock":icon,RECIPE_GREEN,22);
        TextView value=recipePageText(label,largeLayout()?19:14,Typeface.NORMAL,RECIPE_INK);
        value.setTextScaleX(.91f);value.getPaint().setFakeBoldText(true);value.setPadding(dp(4),0,0,0);value.setGravity(Gravity.CENTER);
        cell.addView(value,new LinearLayout.LayoutParams(-2,-2));
        LinearLayout wrapper=horizontal();wrapper.setGravity(Gravity.CENTER);
        wrapper.addView(cell,new LinearLayout.LayoutParams(-2,-2));
        facts.addView(wrapper,new LinearLayout.LayoutParams(0,-2,1));
        if(action!=null)click(cell,label,action);
    }

    private boolean hasMethodGroups(JSONObject recipe){
        return recipe!=null&&MethodDialogRules.structured(recipe);
    }
    private String methodAccount(){return prefs.getString("cloud:owner","");}
    private String methodSelectionKey(JSONObject recipe){return MethodDialogRules.key(methodAccount(),recipe.optInt("id"));}
    private JSONObject methodProjection;private int methodProjectionId=-1;
    private JSONObject methodModel(JSONObject recipe){
        return hasMethodGroups(recipe)?recipe:MethodDialogRules.legacyModel(recipe,routeOptions(recipe),CookingRoute.options(recipe.optInt("id"),routeFlags(recipe)));
    }
    private JSONObject methodInitial(JSONObject recipe){
        JSONObject model=methodModel(recipe);
        if(prefs.contains(methodSelectionKey(recipe)))return MethodDialogRules.initial(model,readMethodSelection(methodSelectionKey(recipe)));
        if(methodAccount().isEmpty()){
            if(hasMethodGroups(recipe)){JSONObject saved=readMethodSelection("selectedMethods:"+recipe.optInt("id"));if(prefs.contains("variant:"+recipe.optInt("id")))saved=RecipeMethodGroups.legacySelection(recipe,saved,prefs.getInt("variant:"+recipe.optInt("id"),0));return MethodDialogRules.initial(model,saved);}
            return MethodDialogRules.legacyInitial(model,prefs.getInt("variant:"+recipe.optInt("id"),0));
        }
        return MethodDialogRules.initial(model,new JSONObject());
    }
    private JSONObject readMethodSelection(String key){
        try{return new JSONObject(prefs.getString(key,"{}"));}catch(Exception e){return new JSONObject();}
    }
    private JSONObject selectedMethods(JSONObject recipe){
        if(methodProjection!=null&&methodProjectionId==recipe.optInt("id"))return methodProjection;
        if(cookingRouteLocked(recipe)&&(!IngredientChoices.present(recipe)||ingredientSessionOwned(recipe.optInt("id")))&&sessionField(recipe.optInt("id"),"cooking:selectedMethods")!=null)return CookingSessions.json(sessionField(recipe.optInt("id"),"cooking:selectedMethods"));
        return MethodDialogRules.preview(recipe,methodInitial(recipe));
    }
    private boolean methodAllows(JSONObject recipe,JSONObject element){
        return !hasMethodGroups(recipe)||RecipeMethodGroups.matches(element,selectedMethods(recipe));
    }
    private boolean methodStepVisible(JSONObject recipe,JSONObject step){
        return methodAllows(recipe,step)&&(!hasMethodGroups(recipe)||RecipeMethodGroups.legacyStep(recipe,selectedMethods(recipe),step));
    }
    private boolean recipeIngredientVisible(JSONObject recipe,int index,JSONObject item){
        if(!methodAllows(recipe,item))return false;
        JSONObject detail=recipePageDetail(recipe,index);return detail==null||methodAllows(recipe,detail);
    }
    private String selectedMethodLabels(JSONObject recipe){
        return TextUtils.join(" · ",RecipeMethodGroups.labels(recipe,selectedMethods(recipe)));
    }
    private boolean methodSelectionReady(JSONObject recipe){
        return !hasMethodGroups(recipe)||RecipeMethodGroups.ready(recipe,selectedMethods(recipe))&&CombinedRecipeRules.ready(recipe,selectedMethods(recipe));
    }
    private interface MethodConfirmation { boolean confirm(JSONObject selection); }
    private Dialog activeMethodDialog;
    private TextView methodDialogText(String value,int sp,int style,int color){
        TextView t=recipePageText(value,sp,style,color);t.setSingleLine(false);t.setMaxLines(Integer.MAX_VALUE);return t;
    }
    private String methodGroupTitle(JSONObject recipe,JSONObject group){
        String fallback=defaultMethodGroupTitle(group);
        String field="Как замесим тесто?".equals(fallback)?"kneadingQuestion":
                ("Где приготовим?".equals(fallback)||"legacy-route".equals(group.optString("id")))?"cookingQuestion":null;
        if(field==null||!(recipe.opt(field) instanceof String))return fallback;
        String question=recipe.optString(field).trim();
        return question.isEmpty()||question.length()>100||question.contains("\n")||question.contains("\r")?fallback:question;
    }
    private String defaultMethodGroupTitle(JSONObject group){
        String id=group.optString("id");if(id.equals("kneading"))return "Как замесим тесто?";
        if(id.equals("baking")||id.equals("cooking"))return "Где приготовим?";
        JSONArray options=group.optJSONArray("options");boolean knead=options!=null&&options.length()>0,heat=knead;
        for(int i=0;options!=null&&i<options.length();i++){String a=MethodArtwork.file(options.optJSONObject(i));knead&=Arrays.asList("knead_manual","knead_mixer","breadmaker").contains(a);heat&=Arrays.asList("oven","air_fryer","frying_pan","multicooker","steamer","pot","grill","microwave","no_heat").contains(a);}
        return knead?"Как замесим тесто?":heat?"Где приготовим?":group.optString("title",id);
    }
    private ImageView methodLeaves(boolean right,int width){
        ImageView sprig=recipePageSprig(right,width);
        sprig.setPadding(0,0,0,0);sprig.setScaleType(ImageView.ScaleType.FIT_CENTER);
        return sprig;
    }
    private android.graphics.drawable.Drawable methodSurface(boolean selected){
        GradientDrawable paper=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            selected?new int[]{0xffe6e9a6,0xfff4f4ce,0xffe1e59d}:
                     new int[]{0xffffedc6,0xfffff8e9,0xffffe6b6});
        paper.setCornerRadius(dp(14));paper.setStroke(dp(selected?1.6f:1f),selected?0xff697d0a:0xffc48a21);
        GradientDrawable light=new GradientDrawable();light.setCornerRadius(dp(12));
        light.setStroke(dp(.85f),0xdfffffef);
        android.graphics.drawable.LayerDrawable result=new android.graphics.drawable.LayerDrawable(
                new android.graphics.drawable.Drawable[]{paper,light});
        int gap=dp(1.8f);result.setLayerInset(1,gap,gap,gap,gap);
        return result;
    }
    private View methodRadio(boolean selected){
        FrameLayout ring=new FrameLayout(this);
        GradientDrawable edge=new GradientDrawable();edge.setShape(GradientDrawable.OVAL);
        edge.setStroke(dp(1.5f),selected?0xff526807:0xff64350f);edge.setColor(selected?Color.WHITE:0xfffff6dc);
        View face=new View(this);face.setBackground(edge);face.setElevation(dp(1));
        ring.addView(face,new FrameLayout.LayoutParams(dp(23),dp(23),Gravity.CENTER));
        if(selected){
            GradientDrawable fill=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xff83990a,0xff435b03});
            fill.setShape(GradientDrawable.OVAL);
            View dot=new View(this);dot.setBackground(fill);dot.setElevation(dp(2));
            ring.addView(dot,new FrameLayout.LayoutParams(dp(14),dp(14),Gravity.CENTER));
        }
        return ring;
    }
    private void showMethodDialog(JSONObject recipe,JSONObject initial,boolean shopping,MethodConfirmation confirmation){
        if(activeMethodDialog!=null&&activeMethodDialog.isShowing())return;
        JSONObject model=methodModel(recipe);String original=recipe.toString(),account=methodAccount();int id=recipe.optInt("id");
        JSONObject[] draft={MethodDialogRules.initial(model,initial)};boolean[] submitting={false};
        Dialog dialog=new Dialog(this);activeMethodDialog=dialog;dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dialog.setOnDismissListener(d->{if(activeMethodDialog==dialog)activeMethodDialog=null;});
        int width=MethodDialogRules.dialogWidth(getResources().getConfiguration().screenWidthDp);
        int leaf=Math.min(64,width/7), artHeight=Math.min(77,Math.max(46,width/7));
        LinearLayout outer=column();reviewFrame(outer,12,12);outer.setElevation(dp(8));
        FrameLayout top=new FrameLayout(this);
        ImageView olive=recipeIllustration("ui_v12/decor/timer_olive_corner",dp(leaf*2));
        olive.setScaleType(ImageView.ScaleType.FIT_CENTER);olive.setRotation(180);
        top.addView(olive,new FrameLayout.LayoutParams(dp(leaf),dp(leaf),Gravity.TOP|Gravity.LEFT));
        LinearLayout titles=column();
        TextView title=recipeHeading("Как будем готовить?",largeLayout()?28:22,Typeface.BOLD);
        title.setGravity(Gravity.CENTER);title.setPadding(dp(leaf),dp(6),dp(44),0);add(titles,title,0);
        TextView dish=methodDialogText(recipe.optString("title"),largeLayout()?21:17,Typeface.ITALIC,RECIPE_INK);
        dish.setPadding(dp(leaf-8),0,dp(leaf-8),0);dish.setGravity(Gravity.CENTER);add(titles,dish,4);
        top.addView(titles,new FrameLayout.LayoutParams(-1,-2));
        top.addView(recipePageRound("planClose","Закрыть",false,dialog::dismiss),new FrameLayout.LayoutParams(dp(44),dp(44),Gravity.TOP|Gravity.RIGHT));add(outer,top,0);
        View rule=new View(this);rule.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0x22b57414,0xffbb8118,0x22b57414}));
        LinearLayout.LayoutParams line=new LinearLayout.LayoutParams(-1,dp(1.2f));line.topMargin=dp(8);outer.addView(rule,line);
        // Measure natural content first. Only the options shrink if the window runs out of space.
        ScrollView viewport=new ScrollView(this);viewport.setVerticalScrollBarEnabled(false);
        viewport.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);
        LinearLayout content=column();content.setPadding(dp(4),dp(2),dp(4),dp(6));viewport.addView(content);
        outer.addView(viewport,new LinearLayout.LayoutParams(-1,-2,1));
        TextView explanation=methodDialogText("",14,Typeface.NORMAL,RECIPE_INK);explanation.setGravity(Gravity.CENTER);explanation.setVisibility(View.GONE);add(outer,explanation,4);
        LinearLayout confirm=horizontal();confirm.setGravity(Gravity.CENTER);confirm.setMinimumHeight(dp(52));confirm.setPadding(dp(19),dp(6),dp(19),dp(6));confirm.setBackground(vintageAction(true));confirm.setElevation(dp(2));
        if(art.exists("ui_v11/icons/chef_hat")){ImageView hat=art.view("ui_v11/icons/chef_hat",dp(60));hat.setScaleType(ImageView.ScaleType.FIT_CENTER);hat.setColorFilter(Color.WHITE);confirm.addView(hat,new LinearLayout.LayoutParams(dp(30),dp(30)));}
        String caption=shopping?"Добавить в покупки":"К первому шагу";
        TextView confirmLabel=methodDialogText(caption,largeLayout()?24:20,Typeface.BOLD,Color.WHITE);confirmLabel.setGravity(Gravity.CENTER);confirm.addView(confirmLabel,new LinearLayout.LayoutParams(0,-2,1));addIcon(confirm,"arrowRight",Color.WHITE,23);add(outer,confirm,5);
        Runnable[] redraw=new Runnable[1];
        redraw[0]=()->{
            int y=viewport.getScrollY();content.removeAllViews();JSONArray groups=RecipeMethodGroups.groups(model);int displayed=0;
            for(int i=0;i<groups.length();i++){
                JSONObject group=groups.optJSONObject(i);JSONArray options=group==null?null:group.optJSONArray("options");if(options==null||options.length()<2)continue;
                String groupId=group.optString("id");
                LinearLayout captionRow=horizontal();captionRow.setGravity(Gravity.CENTER);
                TextView heading=recipeHeading(methodGroupTitle(recipe,group),largeLayout()?25:21,Typeface.BOLD_ITALIC);
                heading.setGravity(Gravity.CENTER);heading.setPadding(dp(4),0,dp(4),0);
                captionRow.addView(methodLeaves(false,leaf),new LinearLayout.LayoutParams(dp(leaf),dp(leaf*.55f)));
                heading.setMaxWidth(dp(Math.max(80,width-34-2*leaf)));
                captionRow.addView(heading,new LinearLayout.LayoutParams(-2,-2));
                captionRow.addView(methodLeaves(true,leaf),new LinearLayout.LayoutParams(dp(leaf),dp(leaf*.55f)));
                add(content,captionRow,displayed++==0?7:10);
                int count=options.length()+(group.optBoolean("required")?0:1);
                for(int j=0;j<count;j++){
                    JSONObject option=options.optJSONObject(j);if(option==null&&j<options.length())continue;
                    String choice=option==null?null:option.optString("id"),label=MethodArtwork.label(option);
                    boolean selected=Objects.equals(draft[0].opt(groupId),choice==null?JSONObject.NULL:choice);JSONObject candidate=MethodDialogRules.change(draft[0],groupId,choice);boolean compatible=RecipeMethodGroups.compatible(model,candidate);
                    LinearLayout row=horizontal();
                    row.setBackground(methodSurface(selected));row.setPadding(dp(4),dp(3),dp(8),dp(3));
                    row.setMinimumHeight(dp(52));row.setElevation(dp(3));row.setSelected(selected);
                    int size=Math.min(150,Math.round((width-44)*.33f));
                    String asset=MethodArtwork.path(option);if(asset.isEmpty()||!art.exists(asset))asset=MethodArtwork.existing(option);
                    View illustration=new View(this);if(!asset.isEmpty()&&art.exists(asset)){ImageView pic=art.view(asset,dp(size*2));pic.setScaleType(ImageView.ScaleType.FIT_CENTER);illustration=pic;}row.addView(illustration,new LinearLayout.LayoutParams(dp(size),dp(artHeight)));
                    TextView name=recipeHeading(label,largeLayout()?22:18,Typeface.BOLD);
                    name.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);name.setPadding(dp(5),0,dp(3),0);
                    row.addView(name,new LinearLayout.LayoutParams(0,-2,1));
                    row.addView(methodRadio(selected),new LinearLayout.LayoutParams(dp(32),dp(36)));
                    row.setAlpha(compatible?1f:.46f);
                    click(row,label+(selected?", выбрано":", не выбрано")+(compatible?"":", несовместимо"),()->{
                        if(submitting[0])return;if(compatible){draft[0]=candidate;explanation.setVisibility(View.GONE);redraw[0].run();return;}
                        List<JSONObject> alternatives=MethodDialogRules.transitions(model,draft[0],groupId,choice);
                        explanation.setText(alternatives.isEmpty()?"Этот способ несовместим с другими вариантами.":"Необходимо изменить другое сочетание. Выберите его явно.");explanation.setVisibility(View.VISIBLE);redraw[0].run();
                        for(JSONObject proposed:alternatives){String text=TextUtils.join(" · ",RecipeMethodGroups.labels(model,proposed));add(content,recipePageButton(text,"",false,()->{draft[0]=proposed;explanation.setVisibility(View.GONE);redraw[0].run();}),3);}viewport.post(()->viewport.fullScroll(View.FOCUS_DOWN));
                    });add(content,row,7);
                }
            }
            boolean ready=MethodDialogRules.valid(recipe,model,draft[0])&&CombinedRecipeRules.ready(recipe,draft[0]);confirm.setEnabled(ready&&!submitting[0]);confirm.setAlpha(ready?1f:.5f);viewport.post(()->viewport.scrollTo(0,y));
        };
        click(confirm,caption,()->{
            if(submitting[0]||!MethodDialogRules.valid(recipe,model,draft[0]))return;JSONObject latest=findRecipe(id);
            if(!account.equals(methodAccount())||latest==null||!original.equals(latest.toString())||!CombinedRecipeRules.ready(recipe,draft[0])){explanation.setText("Рецепт или аккаунт изменился. Откройте окно заново.");explanation.setVisibility(View.VISIBLE);confirm.setEnabled(false);return;}
            submitting[0]=true;confirm.setEnabled(false);if(confirmation.confirm(MethodDialogRules.copy(draft[0])))dialog.dismiss();else{submitting[0]=false;redraw[0].run();}
        });
        dialog.setContentView(outer);dialog.setCanceledOnTouchOutside(true);redraw[0].run();dialog.show();Window w=dialog.getWindow();
        if(w!=null){w.setBackgroundDrawableResource(android.R.color.transparent);w.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);w.setDimAmount(.62f);
            w.setLayout(dp(width),WindowManager.LayoutParams.WRAP_CONTENT);
        }
    }
    private boolean validMethodChoice(JSONObject recipe,JSONObject selection){
        if(!MethodDialogRules.valid(recipe,methodModel(recipe),selection))return false;
        methodProjection=selection;methodProjectionId=recipe.optInt("id");
        try{return recipePageResolved(recipe);}finally{methodProjection=null;methodProjectionId=-1;}
    }
    private void rememberMethodChoice(JSONObject recipe,JSONObject selection){prefs.edit().putString(methodSelectionKey(recipe),selection.toString()).apply();}
    private boolean lockMethodSession(JSONObject recipe){
        int id=recipe.optInt("id");
        if(hasActiveCookingForRecipe(id)&&prefs.getInt("cooking:recipe",-1)!=id&&!activateCooking(id)){cookingStorageError();return false;}
        int current=prefs.getInt("cooking:recipe",-1);
        if(cookingRouteLocked(recipe)&&prefs.contains("cooking:selectedMethods"))return true;
        JSONObject selection=selectedMethods(recipe);
        if(!RecipeMethodGroups.ready(recipe,selection)||!CombinedRecipeRules.ready(recipe,selection)||activeSteps(recipe).isEmpty())return false;
        if(current!=id&&!prepareCooking(id)){cookingStorageError();return false;}
        SharedPreferences.Editor edit=prefs.edit().putInt("cooking:recipe",id).putInt("cooking:methodRecipe",id).putString("cooking:selectedMethods",selection.toString());
        if(!prefs.contains("cooking:recipeSnapshot"))edit.putString("cooking:recipeSnapshot",recipe.toString());
        if(current!=id){
            clearPlanCooking(edit);edit.putLong("cooking:startedAt",System.currentTimeMillis());
            for(String step:CookingSessions.stepIds(recipe))edit.remove("step:"+step);
            edit.remove("cooking:focus");focusStep="";
        }
        edit.apply();return checkpointCooking(true,false);
    }

    private void drawRecipeTimeline(LinearLayout timeline,JSONObject recipe,ArrayList<JSONObject> steps,boolean expanded){
        timeline.removeAllViews();
        int count=expanded?steps.size():Math.min(6,steps.size());
        for(int i=0;i<count;i++){
            JSONObject step=steps.get(i);
            String label=(ConditionalInstructions.present(recipe)?conditionalOverview(recipe,step):step.optString("title")).trim();
            recipePageTimeline(timeline,label.isEmpty()?"Этап "+(i+1):label,i+1,i==count-1);
        }
    }
    private void recipePageTimeline(LinearLayout timeline,String label,int number,boolean last){
        LinearLayout row=horizontal();row.setGravity(Gravity.TOP);
        FrameLayout track=new FrameLayout(this);
        row.addView(track,new LinearLayout.LayoutParams(dp(34),-1));
        if(!last){View line=new View(this);line.setBackgroundColor(RECIPE_GREEN);
            FrameLayout.LayoutParams lineSlot=new FrameLayout.LayoutParams(dp(1),-1,Gravity.CENTER_HORIZONTAL);lineSlot.topMargin=dp(14);track.addView(line,lineSlot);}
        TextView badge=recipePageText(String.valueOf(number),14,Typeface.BOLD,Color.WHITE);
        badge.setGravity(Gravity.CENTER);GradientDrawable circle=new GradientDrawable();circle.setShape(GradientDrawable.OVAL);circle.setColors(new int[]{0xff98a225,0xff627409});badge.setBackground(circle);
        int diameter=Math.max(dp(22),badge.getLineHeight()+dp(3));
        track.addView(badge,new FrameLayout.LayoutParams(diameter,diameter,Gravity.TOP|Gravity.CENTER_HORIZONTAL));
        TextView description=recipePageText(label,largeLayout()?21:16,Typeface.NORMAL,RECIPE_INK);
        description.setTextScaleX(.92f);description.getPaint().setFakeBoldText(true);
        description.setPadding(dp(5),dp(1),0,dp(6));description.setMinimumHeight(diameter+dp(5));row.addView(description,new LinearLayout.LayoutParams(0,-2,1));add(timeline,row,0);
    }
    private void recipePageStart(JSONObject recipe){
        int id=recipe.optInt("id");if(!canStartSession(id))return;
        if(!conditionalSelectionReady(recipe)){familyMessage("Выбор ингредиента устарел. Уточните его перед приготовлением.");return;}
        if(hasActiveCookingForRecipe(id)){resumeCooking(recipe);return;}
        JSONObject model=methodModel(recipe),initial=methodInitial(recipe);
        if(MethodDialogRules.needsChoice(model))showMethodDialog(recipe,initial,false,selection->confirmRecipeStart(recipe,selection));else confirmRecipeStart(recipe,initial);
    }
    private void postCookingAction(JSONObject recipe,Runnable action){
        String owner=ingredientAccount(),snapshot=recipe.toString();long session=familyCloud.sessionEpoch();int id=recipe.optInt("id");
        handler.post(()->{JSONObject now=findRecipe(id);if(owner.equals(ingredientAccount())&&session==familyCloud.sessionEpoch()&&now!=null&&snapshot.equals(now.toString()))action.run();});
    }
    private boolean confirmRecipeStart(JSONObject recipe,JSONObject selection){
        int id=recipe.optInt("id");if(!canStartSession(id)||!conditionalSelectionReady(recipe)||!MethodDialogRules.valid(recipe,methodModel(recipe),selection)||!CombinedRecipeRules.ready(recipe,selection))return false;
        if(hasActiveCookingForRecipe(id)){postCookingAction(recipe,()->resumeCooking(recipe));return true;}
        if(!validMethodChoice(recipe,selection)){rememberMethodChoice(recipe,selection);handler.post(()->{if(recipeId==id)renderAtSameScroll();});return true;}
        rememberMethodChoice(recipe,selection);
        postCookingAction(recipe,()->{if(!canStartSession(id))return;recipeId=id;if(hasMethodGroups(recipe)){if(lockMethodSession(recipe))startCooking();}else if(routeOptions(recipe).length>1)chooseCookingRoute(recipe,MethodDialogRules.route(methodModel(recipe),selection,selectedRoute(recipe)));else startCooking();});
        return true;
    }

    private void recipePageNotes(JSONObject recipe){
        if(isReviewDemo(recipe)){chefAlert().setTitle("Это демонстрационный рецепт").setMessage("Рабочий журнал не изменяется.").setPositiveButton("Закрыть",null).show();return;}
        JSONArray journal=localArray("journal");ArrayList<JSONObject> notes=new ArrayList<>();
        for(int i=journal.length()-1;i>=0;i--){JSONObject note=journal.optJSONObject(i);if(note!=null&&note.optInt("recipeId")==recipe.optInt("id"))notes.add(note);}
        if(notes.isEmpty()){noteDialog(recipe);return;}
        ArrayList<String> labels=new ArrayList<>();labels.add("Добавить заметку");
        for(JSONObject note:notes)labels.add(profileNoteDate(note)+" · "+note.optString("text"));
        chefAlert().setTitle("Заметки к рецепту").setItems(labels.toArray(new String[0]),(dialog,index)->{
            if(index==0){noteDialog(recipe);return;}
            JSONObject note=notes.get(index-1);EditText field=new EditText(this);
            field.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE);field.setMinLines(4);field.setText(note.optString("text"));
            chefAlert().setTitle("Изменить заметку").setView(field).setNegativeButton("Отмена",null).setPositiveButton("Сохранить",(d,w)->{
                String value=field.getText().toString().trim();if(value.isEmpty())return;JSONArray latest=localArray("journal");
                for(int i=0;i<latest.length();i++){JSONObject n=latest.optJSONObject(i);if(n!=null&&n.optString("id").equals(note.optString("id"))){
                    try{n.put("text",value);saveArray("journal",latest);Toast.makeText(this,"Заметка сохранена",Toast.LENGTH_SHORT).show();}catch(JSONException ignored){}break;
                }}
            }).show();
        }).setNegativeButton("Закрыть",null).show();
    }
    private void showRecipe(JSONObject recipe) {
        if(deliveryReturn!=null&&deliveryReturn.deliveredRecipe==recipe.optInt("id")&&CookingFamilyBridge.canReturn(deliveryReturn,cookingSessions.state(),ingredientAccount()))
            add(body,reviewCapsule("Вернуться к приготовлению","back",true,false,()->returnFromDelivery()),4);
        int width=homeWidth(),height=Math.max(132,Math.round(width*.465f));
        FrameLayout hero=new FrameLayout(this);hero.addView(photo(recipe,height),new FrameLayout.LayoutParams(-1,dp(height)));
        LinearLayout controls=horizontal();String key="favorite:"+recipe.optInt("id");boolean saved=prefs.getBoolean(key,false);
        controls.addView(recipePageRound("heart",saved?"Убрать из избранного":"В избранное",saved,()->{
            prefs.edit().putBoolean(key,!prefs.getBoolean(key,false)).apply();renderAtSameScroll();
        }),new LinearLayout.LayoutParams(dp(44),dp(44)));
        LinearLayout.LayoutParams share=new LinearLayout.LayoutParams(dp(44),dp(44));share.leftMargin=0;
        controls.addView(recipePageRound("share","Поделиться",false,()->shareDish(recipe)),share);
        if(personalRecipeOwned(recipe))controls.addView(personalRecipeMore(recipe,()->{navigate("profile");showPersonalList();}),new LinearLayout.LayoutParams(dp(48),dp(48)));
        FrameLayout.LayoutParams tools=new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.RIGHT);tools.topMargin=dp(2);tools.rightMargin=dp(3);hero.addView(controls,tools);add(body,hero,3);
        TextView title=recipeHeading(recipe.optString("title"),largeLayout()?36:28,Typeface.BOLD);title.setGravity(Gravity.CENTER);
        title.setPadding(dp(2),0,dp(2),0);add(body,title,5);
        LinearLayout facts=horizontal();recipePageFact(facts,"clock",knownRecipeTime(recipe),()->editRecipeTime(recipe));
        recipePageFact(facts,"catalog",recipeYield(recipe),null);recipePageFact(facts,"difficulty",recipe.optString("difficulty",""),null);
        add(body,facts,3);
        if(hasMethodGroups(recipe)&&methodSelectionReady(recipe)){String eq=equipment(recipe);if(!eq.isEmpty())add(body,recipePageText(eq,13,Typeface.NORMAL,RECIPE_GREEN),3);}
        if(methodSelectionReady(recipe))recipeIngredients(recipe);else add(body,recipePageText("Нет полной допустимой комбинации способов. Уточните её в окне выбора.",15,Typeface.NORMAL,RECIPE_INK),7);
        if(!conditionalSelectionReady(recipe))add(body,recipePageText("Выбор ингредиента устарел. Выберите вариант заново; показан общий безопасный текст.",15,Typeface.BOLD,RECIPE_INK),5);
        recipePageDivider(body,10);recipePageSection("Приготовление",false,recipe);
        ArrayList<JSONObject> steps=activeSteps(recipe);String time=knownRecipeTime(recipe);
        TextView summary=recipePageText(RecipePageRules.steps(steps.size())+(time.isEmpty()||time.equals("—")?"":" · "+time),largeLayout()?20:17,Typeface.BOLD,RECIPE_INK);summary.setGravity(Gravity.CENTER);add(body,summary,3);
        TextView hint=recipePageText("Краткий обзор. Подробные инструкции, фотографии и таймеры — в режиме готовки.",largeLayout()?19:14,Typeface.ITALIC,RECIPE_INK);
        hint.setGravity(Gravity.CENTER);hint.setTextScaleX(.93f);hint.setPadding(dp(8),0,dp(8),dp(9));add(body,hint,4);
        LinearLayout timeline=column();
        add(body,timeline,0);
        drawRecipeTimeline(timeline,recipe,steps,allRecipeSteps);
        if(steps.size()>6){
            TextView all=recipePageText(allRecipeSteps?"Свернуть шаги":"Все шаги",13,Typeface.NORMAL,RECIPE_GREEN);
            all.setGravity(Gravity.CENTER);all.setMinimumHeight(dp(44));
            click(all,all.getText().toString(),()->{
                allRecipeSteps=!allRecipeSteps;
                drawRecipeTimeline(timeline,recipe,steps,allRecipeSteps);
                String label=allRecipeSteps?"Свернуть шаги":"Все шаги";
                all.setText(label);all.setContentDescription(label);
            });
            add(body,all,1);
        }
        add(body,recipePageButton(hasActiveCookingForRecipe(recipe.optInt("id"))?"Продолжить приготовление":"Начать готовить","pot",true,()->recipePageStart(recipe)),5);
        addRestartCooking(recipe);
        add(body,recipePageLink("Добавить заметку","note",()->recipePageNotes(recipe)),0);
    }

    private View recipePill(String label,String icon,int background,int foreground) {
        LinearLayout pill=horizontal();pill.setBackground(bg(background,0));pill.setPadding(dp(8),dp(4),dp(8),dp(4));
        addIcon(pill,icon,foreground,14);
        TextView value=homeText(label,12,false);value.setPadding(dp(4),0,0,0);value.setTextColor(INK);
        pill.addView(value,new LinearLayout.LayoutParams(-2,-2));return pill;
    }

    private View recipeStepCard(JSONObject step,int number,boolean compact) {
        LinearLayout row=horizontal();row.setGravity(Gravity.TOP);
        if(!compact){row.setPadding(dp(7),dp(7),dp(7),dp(7));row.setBackground(recipePanelBorder());}
        int size=compact?(largeLayout()?94:72):(largeLayout()?116:85);
        FrameLayout photo=new FrameLayout(this);photo.setBackground(bg(SAND,EDGE));photo.setClipToOutline(true);
        String path=stepArt(step);
        android.graphics.Bitmap own=recipeBitmap(step.optString("userPhoto"));
        if(own!=null||art.exists(path)){
            ImageView view=own==null?art.view(path,dp(size*2)):new ImageView(this);if(own!=null)view.setImageBitmap(own);view.setScaleType(own==null?stepImageScaleType(path):ImageView.ScaleType.CENTER_CROP);
            photo.addView(view,new FrameLayout.LayoutParams(-1,-1));
        } else {
            // An honest temporary illustration-free state; no unrelated dish photo.
            photo.addView(new LineIcon(this,"catalog",OLIVE),new FrameLayout.LayoutParams(dp(33),dp(33),Gravity.CENTER));
        }
        TextView badge=homeText(String.valueOf(number),13,true);badge.setGravity(Gravity.CENTER);badge.setBackground(bg(PAPER,EDGE));
        FrameLayout.LayoutParams badgeSlot=new FrameLayout.LayoutParams(dp(25),dp(25),Gravity.TOP|Gravity.LEFT);
        badgeSlot.setMargins(dp(4),dp(4),0,0);photo.addView(badge,badgeSlot);
        row.addView(photo,new LinearLayout.LayoutParams(dp(size),dp(size)));
        LinearLayout words=column();words.setPadding(dp(8),dp(1),0,0);
        String title=stepTitle(step),description=clean(step.optString("text"));
        add(words,homeText(title,compact?14:17,true),0);
        if(!title.equals(description)){
            TextView copy=homeText(description,compact?12:14,false);copy.setTextColor(MUTED);
            if(compact){copy.setMaxLines(3);copy.setEllipsize(TextUtils.TruncateAt.END);}
            add(words,copy,3);
        }
        JSONArray ts=step.optJSONArray("timers");
        if(ts!=null&&ts.length()>0&&!compact){
            for(int i=0;i<ts.length();i++){
                JSONObject t=ts.optJSONObject(i);if(t==null||!methodAllows(recipe(),t))continue;
                int min=t.optInt("minSeconds"),max=t.optInt("maxSeconds",min);
                if(min<=0)continue;
                String value=human(min)+(max!=min?" – "+human(max):"");
                LinearLayout timing=horizontal();timing.addView(recipePill(value,"clock",SAGE,OLIVE));add(words,timing,4);
            }
        }
        row.addView(words,new LinearLayout.LayoutParams(0,-2,1));return row;
    }

    private GradientDrawable recipeAdviceBackground() {
        // Paint the branch into the background itself: no child view, no reserved
        // bottom row, no impact on the advice text measurement.
        final android.graphics.drawable.Drawable sprig=art.exists("decor/olive")
                ?art.view("decor/olive",dp(152)).getDrawable():null;
        if(sprig!=null)sprig.setAlpha(255);
        GradientDrawable background=new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{0xffecebd3,0xffdedfbb}) {
            @Override public void draw(android.graphics.Canvas canvas) {
                super.draw(canvas);
                if(sprig==null)return;
                android.graphics.Rect bounds=getBounds();
                int w=Math.min(dp(98),bounds.width()),h=Math.min(dp(56),bounds.height());
                if(w<=0||h<=0)return;
                int iw=Math.max(1,sprig.getIntrinsicWidth()),ih=Math.max(1,sprig.getIntrinsicHeight());
                float scale=Math.min((float)w/iw,(float)h/ih);
                int sw=Math.max(1,Math.round(iw*scale)),sh=Math.max(1,Math.round(ih*scale));
                int x=bounds.right-dp(6)-sw,y=bounds.bottom-dp(3)-sh;
                int save=canvas.save();
                android.graphics.Path clip=new android.graphics.Path();
                clip.addRoundRect(new android.graphics.RectF(bounds),dp(18),dp(18),android.graphics.Path.Direction.CW);
                canvas.clipPath(clip);
                sprig.setBounds(x,y,x+sw,y+sh);
                canvas.rotate(-24,x+sw/2f,y+sh/2f);
                sprig.draw(canvas);
                canvas.restoreToCount(save);
            }
        };
        background.setCornerRadius(dp(18));return background;
    }

    private void recipeAdvice(JSONObject recipe) {
        String advice=recipe.optString("recipeTip","").trim();
        if(ConditionalInstructions.present(recipe)&&conditionalSelectionReady(recipe)){
            for(JSONObject step:activeSteps(recipe))try{
                String tip=ConditionalInstructions.tip(recipe,step,choiceMethods(recipe),g->ingredientV1Selection(recipe,g));
                if(!tip.isEmpty())advice+=(advice.isEmpty()?"":"\n\n")+tip;
            }catch(JSONException invalid){/* validated base advice remains */}
        }
        if(!advice.isEmpty()){
            LinearLayout panel=recipePanel(body);
            LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
            if(art.ready()) row.addView(art.portrait("characters/chef_tip",dp(100),.66f),new LinearLayout.LayoutParams(dp(largeLayout()?107:76),dp(largeLayout()?111:86)));
            LinearLayout copy=column();copy.setPadding(dp(5),0,0,0);
            recipeSectionHeading(copy,"Заметки Гнома","leaf",null);
            FrameLayout noteFrame=new FrameLayout(this);
            noteFrame.setBackground(recipeAdviceBackground());
            LinearLayout note=horizontal();note.setGravity(Gravity.TOP);
            note.setPadding(dp(9),dp(9),dp(10),dp(9));
            addIcon(note,"lightbulb",0xffb58b3e,22);
            TextView text=homeText(advice,largeLayout()?16:14,false);text.setTypeface(Typeface.create("serif",Typeface.ITALIC));text.setPadding(dp(6),0,0,0);
            note.addView(text,new LinearLayout.LayoutParams(0,-2,1));
            noteFrame.addView(note,new FrameLayout.LayoutParams(-1,-2));
            add(copy,noteFrame,5);
            row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));add(panel,row,0);
        }
        JSONArray notes=recipe.optJSONArray("notes");
        LinearLayout sourceNotes=null;
        for(int i=0;notes!=null&&i<notes.length();i++){
            JSONObject n=notes.optJSONObject(i);if(n==null)continue;
            String title=n.optString("title"),content=clean(n.optString("text")).trim();
            if(title.equals("Источники")||title.startsWith("Режимы")||content.isEmpty()||content.startsWith("Пока")||content.startsWith("Ожидаем")||content.startsWith("*Пока"))continue;
            if(sourceNotes==null)sourceNotes=recipePanel(body);
            add(sourceNotes,homeText(title,16,true),3);add(sourceNotes,subdued(content,13),3);
        }
    }

    private ImageView.ScaleType stepImageScaleType(String path) {
        // Keep the entire approved bread illustration visible in the existing image slot.
        return path.startsWith("recipe_images/001/")
                ? ImageView.ScaleType.FIT_CENTER : ImageView.ScaleType.CENTER_CROP;
    }

    private String stepArt(JSONObject step) {
        String path=step.optString("image","");
        if (path.matches("recipes/images/[0-9]{3}/[0-9A-Za-z-]+\\.webp"))
            return "recipe_images/"+path.substring("recipes/images/".length(),path.length()-5);
        return "steps/"+step.optString("id");
    }

    private String stepTitle(JSONObject step) {
        String label=step.optString("title","").trim();if(!label.isEmpty())return label;
        switch (step.optString("id")) {
            case "10-2-1": return "Подготовьте рёбрышки";
            case "10-2-2": return "Смешайте соусы";
            case "10-2-3": return "Заверните рёбрышки в пергамент и фольгу";
            case "10-2-4": return "Запекайте в духовке";
            case "10-2-5": return "Снимите фольгу и подрумяньте";
            case "10-2-6": return "Дайте рёбрышкам отдохнуть";
            case "10-3-1": return "Промойте рис";
            case "10-3-2": return "Залейте рис водой";
            case "10-3-3": return "Сварите рис";
            case "10-3-4": return "Дайте рису отдохнуть";
            default:
                String value=clean(step.optString("text"));
                int sentence=value.indexOf(". ");
                if (sentence>0) return value.substring(0,sentence);
                return value;
        }
    }

    private void showTip(JSONObject recipe,boolean cooking) {
        JSONArray notes=recipe.optJSONArray("notes");
        for (int i=0;notes!=null&&i<notes.length();i++) {
            JSONObject item=notes.optJSONObject(i);
            String title=item.optString("title");
            String content=clean(item.optString("text")).trim();
            if (title.equals("Источники")||title.startsWith("Режимы")||content.isEmpty()||
                    content.startsWith("Пока")||content.startsWith("Ожидаем")) continue;
            LinearLayout c=card(body);
            LinearLayout row=horizontal();
            if (art.ready()) row.addView(art.portrait("characters/chef_tip",dp(85),.62f),
                    new LinearLayout.LayoutParams(dp(75),dp(73)));
            LinearLayout copy=column();copy.setPadding(dp(6),0,0,dp(4));
            add(copy,text(cooking?"Совет Гнома":"Заметки Гнома",19,true),0);
            TextView detail=text(content,15,false);
            detail.setTypeface(Typeface.create("serif",Typeface.ITALIC));
            add(copy,detail,3);
            row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
            add(c,row,0);
        }
    }
    private JSONObject catalogRecipe(int id){
        if(recipes!=null)for(int i=0;i<recipes.length();i++){JSONObject r=recipes.optJSONObject(i);if(r!=null&&r.optInt("id")==id)return r;}
        return id==REVIEW_DEMO_ID?reviewDemo():null;
    }
    private JSONObject frozenCookingRecipe;private String frozenCookingRaw="";
    private JSONObject findRecipe(int id){
        if(cookingSessions!=null&&hasActiveCookingForRecipe(id)){
            JSONObject stored=cookingSessions.recipe(id);
            if(stored!=null&&catalogRecipe(id)!=null){
                if(IngredientChoices.present(stored)&&!ingredientSessionOwned(id))return catalogRecipe(id);
                return stored;
            }
        }
        if(prefs.getInt("cooking:recipe",-1)==id){
            String raw=prefs.getString("cooking:recipeSnapshot","");
            if(!raw.isEmpty())try{
                if(frozenCookingRecipe==null||!raw.equals(frozenCookingRaw)){frozenCookingRecipe=new JSONObject(raw);frozenCookingRaw=raw;}
                if(frozenCookingRecipe.optInt("id")==id&&(!IngredientChoices.present(frozenCookingRecipe)||ingredientSessionOwned(id)))return frozenCookingRecipe;
            }catch(JSONException ignored){}
        }
        return catalogRecipe(id);
    }
    private void navigate(String page) {
        if("recipeSteps".equals(page)){page="recipe";allRecipeSteps=true;}
        if(quickIngredientsDialog!=null)quickIngredientsDialog.dismiss();
        if(deliveryReturn!=null&&!Arrays.asList("recipe","calculator","timers","shopping").contains(page))deliveryReturn=null;
        if(screen.equals("categories")&&scroll!=null){
            categoriesState.scrollY=scroll.getScrollY();
            if(page.equals("timers")){previousTimerScreen=screen;previousTimerY=categoriesState.scrollY;previousTimerKey=timerKey;}
        }
        if(page.equals("home")||page.equals("plan")||page.equals("profile")||page.equals("memberCatalog")||
                (page.equals("categories")&&!screen.equals("catalog")&&!screen.equals("timers")))categoriesState.reset();
        if(page.equals("home")||page.equals("catalog")||page.equals("plan")||page.equals("profile"))planReturnRecipe=-1;
        if(page.equals("shopping")&&!screen.equals("shopping"))shoppingReturnScreen=NavigationSection.shoppingReturn(screen);
        if(screen.equals("catalog")&&!page.equals("catalog")){catalogPageRemember();handler.removeCallbacks(catalogPageSearchUpdate);catalogPageFromCatalog=page.equals("recipe");catalogPageCards.clear();}
        else if(Arrays.asList("home","plan","profile","categories","memberCatalog","shopping").contains(page))catalogPageFromCatalog=false;
        if(page.equals("catalog")&&(screen.equals("profile")||screen.equals("categories")))catalogPageResetAdvanced();
        if (page.equals("calculator")) substitutionTab=false;
        screen=page;
        render();
    }
    private LinearLayout horizontal(){LinearLayout r=new LinearLayout(this);r.setGravity(Gravity.CENTER_VERTICAL);r.setBaselineAligned(false);return r;}
    private void weight(LinearLayout row,View v){LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-2,1);lp.setMargins(dp(3),0,dp(3),0);row.addView(v,lp);}
    private ImageView photo(JSONObject r,int height){
        ImageView v=art.view(Art.recipe(r),dp(height));android.graphics.Bitmap own=recipeBitmap(r.optString("userPhoto"));if(own!=null)v.setImageBitmap(own);v.setScaleType(ImageView.ScaleType.CENTER_CROP);v.setBackground(bg(EDGE,0));v.setClipToOutline(true);return v;
    }
    private void dishPhoto(LinearLayout parent,JSONObject r,int height){
        ImageView v=photo(r,height);parent.addView(v,new LinearLayout.LayoutParams(-1,dp(height)));
    }

    private void recordRecipeView(JSONObject recipe){
        String opens="recipe:opens:"+recipe.optInt("id");
        prefs.edit().putLong(opens,prefs.getLong(opens,0)+1).putLong("recipe:lastViewed:"+recipe.optInt("id"),System.currentTimeMillis()).apply();
    }
    private void selectRecipe(JSONObject recipe) {
        if(deliveryReturn!=null&&deliveryReturn.deliveredRecipe!=recipe.optInt("id"))deliveryReturn=null;
        recordRecipeView(recipe);
        recipeId=recipe.optInt("id");focusStep="";allRecipeSteps=false;navigate("recipe");
    }

    // TZ11 integration contract: includes every unfinished record, even if its recipe is unavailable.
    boolean hasActiveCookingForRecipe(int id){return cookingSessions!=null&&cookingSessions.has(id);}
    private Object sessionField(int id,String name){return cookingSessions.field(id,name);}
    private String sessionString(int id,String name,String fallback){return CookingSessions.string(sessionField(id,name),fallback);}
    private int sessionInt(int id,String name,int fallback){return CookingSessions.integer(sessionField(id,name),fallback);}
    private Object sessionSetting(int id,String name,Object fallback){return cookingSessions.setting(id,name,fallback);}
    private JSONObject currentCookingRecipe(){return findRecipe(prefs.getInt("cooking:recipe",-1));}
    private boolean checkpointCooking(boolean touch,boolean migrate){
        return cookingSessions!=null&&cookingSessions.checkpoint(currentCookingRecipe(),touch,migrate);
    }
    private boolean activateCooking(int id){return cookingSessions.activate(id,currentCookingRecipe());}
    private boolean prepareCooking(int id){
        if(prefs.getInt("cooking:recipe",-1)==id)return true;
        if(hasActiveCookingForRecipe(id))return activateCooking(id);
        return cookingSessions.prepareNew(id,currentCookingRecipe());
    }
    private void cookingStorageError(){Toast.makeText(this,"Не удалось безопасно сохранить приготовление. Попробуйте ещё раз.",Toast.LENGTH_LONG).show();}
    private boolean canStartSession(int id){
        if(id<=0||catalogRecipe(id)==null)return false;
        if(hasActiveCookingForRecipe(id)){
            JSONObject stored=cookingSessions.recipe(id);
            if(stored==null){
                familyMessage("Запись приготовления повреждена или недоступна. Исходные данные и таймеры сохранены.");return false;
            }
            if(!savedCookingAvailable(stored)){
                familyMessage("Сохранённый маршрут недоступен. Прогресс и таймеры сохранены; другой маршрут не выбран.");return false;
            }
            if(IngredientChoices.present(stored)&&!ingredientSessionOwned(id)){
                familyMessage("Приготовление принадлежит другому аккаунту или его владелец не установлен. Таймеры сохранены.");return false;
            }
            return true;
        }
        if(CookingSessions.pendingFor(cookingSessions.state(),id)){
            chefAlert().setTitle("Остались таймеры этого рецепта").setMessage("Сначала завершите или остановите их на странице таймеров. Новый процесс не заменит прежний отсчёт.")
                .setNegativeButton("Отмена",null).setPositiveButton("Таймеры",(d,w)->navigate("timers")).show();return false;
        }
        return true;
    }
    private void removeCooking(JSONObject recipe,boolean restart){
        int rid=recipe.optInt("id");String token=sessionString(rid,CookingSessions.ID,"");
        if(token.isEmpty()){cookingStorageError();return;}
        String originalPlan=sessionString(rid,"cooking:planUid","");
        chefAlert().setTitle(restart?"Начать рецепт заново?":"Отменить приготовление?")
            .setMessage("Прогресс этого блюда будет сброшен, его таймеры остановлены. Остальные приготовления и таймеры сохранятся.")
            .setNegativeButton("Продолжить готовить",null)
            .setPositiveButton(restart?"Начать заново":"Отменить",(d,w)->{
                if(!token.equals(sessionString(rid,CookingSessions.ID,"")))return;
                List<String> owned=CookingSessions.ownedTimers(cookingSessions.state(),rid);
                String plan=cookingSessions.finish(rid,token,currentCookingRecipe(),false);
                if(plan==null){cookingStorageError();return;}
                for(String key:owned)timers.remove(key);
                focusStep="";timerKey="";
                if(restart){
                    JSONObject fresh=catalogRecipe(rid);
                    if(fresh!=null){
                        recipeId=rid;navigate("recipe");
                        JSONObject entry=originalPlan.isEmpty()?null:findPlanCookingEntry(originalPlan,rid);
                        if(entry!=null)planStartCooking(fresh,entry);else recipePageStart(fresh);
                    }else navigate("home");
                }
                else if(screen.equals("cook")||screen.equals("cookTimer"))navigate("recipe");else renderAtSameScroll();
            }).show();
    }
    private JSONObject findPlanCookingEntry(String uid,int recipe){
        for(String key:prefs.getAll().keySet())if(key.startsWith("plan:v2:")){
            JSONArray entries=localArray(key);
            for(int i=0;i<entries.length();i++){JSONObject entry=entries.optJSONObject(i);if(entry!=null&&uid.equals(entry.optString("uid"))&&entry.optInt("recipe",-1)==recipe)return entry;}
        }
        return null;
    }
    private void cancelCooking(JSONObject recipe){removeCooking(recipe,false);}
    private void addRestartCooking(JSONObject recipe){
        if(hasActiveCookingForRecipe(recipe.optInt("id")))add(body,recipePageLink("Начать заново","",()->removeCooking(recipe,true)),2);
    }
    private void startCooking() {
        if(!canStartSession(recipeId))return;
        focusStep=prefs.getInt("cooking:recipe",-1)==recipeId?prefs.getString("cooking:focus",""):"";
        navigate("cook");
    }
    private LinearLayout recipeTile(JSONObject recipe) {
        return recipeTile(recipe,false);
    }

    private LinearLayout recipeTile(JSONObject recipe,boolean compact) {
        LinearLayout tile=column();
        tile.setBackground(bg(PAPER,EDGE));
        tile.setClipToOutline(true);
        FrameLayout cover=new FrameLayout(this);
        int height=compact?(largeLayout()?155:78):Math.round(
                (Math.min(840,getResources().getConfiguration().screenWidthDp)-30)/3.52f);
        cover.addView(photo(recipe,height),new FrameLayout.LayoutParams(-1,dp(height)));
        if (!compact) {
            LinearLayout category=horizontal();
            category.setPadding(dp(7),dp(4),dp(7),dp(4));
            category.setBackground(bg(PAPER,0));
            String categoryName=catalogValue(recipe.optString("category",""));
            String categoryIcon=categoryName.equals("Основные блюда")?"pot":categoryName.equals("Хлебопечка")?"bread":
                    categoryName.equals("Паста и лапша")?"pasta":categoryName.equals("Аэрогриль")?"oven":"pastry";
            addIcon(category,categoryIcon,DARK_ROSE,13);
            TextView categoryLabel=homeText(categoryName,11,false);
            categoryLabel.setPadding(dp(4),0,0,0);
            categoryLabel.setSingleLine();categoryLabel.setEllipsize(TextUtils.TruncateAt.END);
            category.addView(categoryLabel,new LinearLayout.LayoutParams(-2,-2));
            FrameLayout.LayoutParams tag=new FrameLayout.LayoutParams(-2,-2,Gravity.LEFT|Gravity.TOP);
            tag.setMargins(dp(5),dp(6),dp(45),0);
            cover.addView(category,tag);
        }
        favorite(cover,recipe.optInt("id"),Color.WHITE,!compact);
        add(tile,cover,0);
        LinearLayout caption=column();
        caption.setPadding(dp(7),dp(4),dp(compact?7:31),dp(7));
        TextView title=compact?text(shortTitle(recipe),15,true):homeText(homeRecipeTitle(recipe),largeLayout()?17:15,true);
        if (!compact) {
            title.setLines(2);
            title.setEllipsize(TextUtils.TruncateAt.END);
        }
        add(caption,title,0);
        if (!compact) {
            LinearLayout detail=horizontal();
            addIcon(detail,"clock",MUTED,13);
            TextView duration=homeText(catalogValue(knownRecipeTime(recipe)),11,false);
            duration.setTextColor(MUTED);
            duration.setPadding(dp(3),0,dp(5),0);
            duration.setMaxLines(1);
            detail.addView(duration,new LinearLayout.LayoutParams(-2,-2));
            LinearLayout note=horizontal();
            note.setGravity(Gravity.CENTER);
            note.setPadding(dp(4),dp(3),dp(4),dp(3));
            note.setBackground(bg(SAGE,0));
            String noteIcon=recipe.optString("catalogIcon","heart");
            addIcon(note,noteIcon,noteIcon.equals("bolt")?0xffb57c2c:OLIVE,12);
            TextView noteText=homeText(recipe.optString("catalogLabel","Домашний рецепт"),11,false);
            noteText.setSingleLine();
            noteText.setEllipsize(TextUtils.TruncateAt.END);
            noteText.setPadding(dp(4),0,0,0);
            if (Build.VERSION.SDK_INT>=26) noteText.setAutoSizeTextTypeUniformWithConfiguration(9,11,1,android.util.TypedValue.COMPLEX_UNIT_SP);
            note.addView(noteText,new LinearLayout.LayoutParams(0,-2,1));
            detail.addView(note,new LinearLayout.LayoutParams(0,-2,1));
            add(caption,detail,1);
        }
        if (compact) add(tile,caption,0);
        else {
            FrameLayout description=new FrameLayout(this);
            description.addView(caption,new FrameLayout.LayoutParams(-1,-2));
            if (art.ready()) {
                ImageView sprig=art.view(recipe.optInt("id")%2==0?"decor/lavender":"decor/olive",dp(58));
                FrameLayout.LayoutParams corner=new FrameLayout.LayoutParams(dp(27),dp(51),Gravity.BOTTOM|Gravity.RIGHT);
                corner.setMargins(0,0,dp(4),dp(3));
                description.addView(sprig,corner);
            }
            add(tile,description,0);
        }
        tile.setFocusable(true);
        tile.setOnClickListener(v->selectRecipe(recipe));
        return tile;
    }

    private String catalogValue(String value) {
        String clean=value.trim();
        return clean.isEmpty()||clean.equals("—")?"Скоро":clean;
    }

    private String equipment(JSONObject recipe) {
        if(hasMethodGroups(recipe))return TextUtils.join(" · ",RecipeMethodGroups.equipment(recipe,selectedMethods(recipe),activeSteps(recipe)));
        switch (recipe.optInt("id")) {
            case 1:case 8:return "Хлебопечка";
            case 2:return "Пароварка";
            case 5:return "Сковорода";case 9:return "Плита";
            case 7:return "Аэрогриль";
            case 6:case 10:return "Духовка";
            default:return "";
        }
    }
    private void dishGrid(LinearLayout parent,List<JSONObject> items){
        int cols=2;
        for(int i=0;i<items.size();i+=cols){LinearLayout row=horizontal();row.setGravity(Gravity.TOP);for(int j=0;j<cols;j++){
            if(i+j<items.size())weight(row,recipeTile(items.get(i+j)));else weight(row,new View(this));
        }add(parent,row,9);}
    }
    private void picture(LinearLayout target,String path,int height){
        if(!art.ready())return;
        ImageView v=art.view(path,dp(height));LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,dp(height));p.topMargin=dp(6);target.addView(v,p);
    }
    private void ornament(LinearLayout target,String path){picture(target,path,18);}

    private static int today() {
        Calendar local=Calendar.getInstance();
        return local.get(Calendar.YEAR)*1000+local.get(Calendar.DAY_OF_YEAR);
    }

    private void chooseHomeRecipes() {
        int date=today();
        if (homeDay==date) return;
        homeDay=date;
        JSONArray previous=localArray("home:order");
        int storedDay=prefs.getInt("home:day",0);
        ArrayList<JSONObject> available=new ArrayList<>();
        if (storedDay==date) {
            for (int i=0;i<previous.length();i++) {
                JSONObject recipe=findRecipe(previous.optInt(i,-1));
                if (recipe!=null) available.add(recipe);
            }
            if (!available.isEmpty()) {
                homeRecipes=available;
                return;
            }
        }
        for (int i=0;i<recipes.length();i++) {
            JSONObject recipe=recipes.optJSONObject(i);
            if (recipe!=null) available.add(recipe);
        }
        Collections.shuffle(available,new Random(date*497237L));
        if (available.size()>1 && available.get(0).optInt("id")==previous.optInt(0,-1))
            Collections.swap(available,0,1);
        if (available.size()>4 && previous.length()>=4) {
            Set<Integer> oldSuggestions=new HashSet<>();
            for (int i=1;i<4;i++) oldSuggestions.add(previous.optInt(i,-1));
            if (available.subList(1,4).stream().allMatch(recipe->oldSuggestions.contains(recipe.optInt("id"))))
                Collections.swap(available,3,4);
        }
        JSONArray order=new JSONArray();
        for (JSONObject recipe:available) order.put(recipe.optInt("id"));
        prefs.edit().putInt("home:day",date).putString("home:order",order.toString()).apply();
        homeRecipes=available;
    }

    private void showHome() {
        if(uiV1()){showHome087();return;}
        chooseHomeRecipes();
        if (!homeRecipes.isEmpty()) {
            FrameLayout heroSlot=new FrameLayout(this);
            // Match the profile banner gap so the same cottage overlaps the daily recipe.
            add(body,heroSlot,3);
            showHomeHero(heroSlot,homeRecipes.get(0));
        }
        attachInbox();
        JSONObject resume=latestCookingRecipe();
        if (resume!=null) homeCooking(resume);

        homeHeading(body,"Категории","basket","decor/divider_rose","Все категории →",()->navigate("categories"));
        String[] categories={"Выпечка","Основные блюда","Аэрогриль","Хлебопечка","Паста и лапша"};
        String[] graphics={"categories/baking","categories/frying_pan","categories/air_fryer",
                "categories/bread_maker","ingredients/dry_pasta"};
        int[] colors={SAND,SAGE,BLUSH,SAND,BLUSH};
        String[] labels={"Выпечка","Основные\nблюда","Аэрогриль","Хлебопечка","Паста"};
        // Fit a single row against the actual label metrics at the current font scale.
        // On narrow phones show fewer categories; the full catalog remains one tap away.
        TextView probe=homeText("",12,true);
        int available=dp(homeWidth()),visible=1,minimumSlot=dp(84);
        int widest=minimumSlot;
        for(int i=0;i<labels.length;i++){
            for(String line:labels[i].split("\n"))
                widest=Math.max(widest,(int)Math.ceil(probe.getPaint().measureText(line))+dp(12));
            if((long)widest*(i+1)>available)break;
            visible=i+1;
        }
        int labelHeight=Math.max(dp(30),(int)Math.ceil(probe.getPaint().getFontSpacing()*2)+dp(4));
        int iconWidth=Math.min(78,Math.max(1,homeWidth()/visible-10));
        LinearLayout row=horizontal();row.setGravity(Gravity.TOP);
        for (int i=0;i<visible;i++) {
            String category=categories[i];
            LinearLayout tile=column();tile.setGravity(Gravity.CENTER_HORIZONTAL);
            tile.setPadding(dp(2),dp(4),dp(2),dp(3));tile.setBackground(bg(colors[i],0));
            // Reserve exactly the same illustration and two-line caption slots for all tiles.
            ImageView picture=art.view(graphics[i],dp(Math.max(iconWidth,44)));
            picture.setScaleType(ImageView.ScaleType.FIT_CENTER);
            tile.addView(picture,new LinearLayout.LayoutParams(dp(iconWidth),dp(44)));
            TextView name=homeText(labels[i],12,true);name.setGravity(Gravity.CENTER);
            name.setMaxLines(2);name.setEllipsize(TextUtils.TruncateAt.END);
            tile.addView(name,new LinearLayout.LayoutParams(-1,labelHeight));
            click(tile,category,()->showCategory(category,false));
            LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(0,dp(44+7)+labelHeight,1);
            slot.setMargins(dp(3),0,dp(3),0);row.addView(tile,slot);
        }
        add(body,row,2);
        if (homeRecipes.size()>1) {
            homeHeading(body,"Сегодня можно приготовить",null,null,"Ещё идеи →",()->navigate("pantry"));
            LinearLayout suggestions=horizontal();suggestions.setGravity(Gravity.TOP);
            for (int i=1;i<Math.min(4,homeRecipes.size());i++) weight(suggestions,homeRecipeCard(homeRecipes.get(i)));
            add(body,suggestions,2);
        }
        LinearLayout shortcuts=horizontal();
        View timerShortcut=homeShortcut("Таймеры","Нет активных","clock","kitchen/egg_timer",
                "decor/lavender",()->navigate("timers"));
        TextView timerCaption=timerShortcut.findViewWithTag("shortcut-caption");
        List<String> homeTimers=timerKeys();
        Runnable updateCount=()->{
            long active=homeTimers.stream().filter(key->timers.remaining(key)>0).count();
            updateLabel(timerCaption,active==0?"Нет активных":"Активных: "+active);
        };
        clocks.add(updateCount);updateCount.run();
        weight(shortcuts,timerShortcut);
        weight(shortcuts,homeShortcut("Список покупок","Позиций: "+localArray("shopping").length(),"plan",
                "kitchen/vegetable_basket","decor/daisies",()->navigate("shopping")));
        add(body,shortcuts,7);
        LinearLayout extras=horizontal();
        weight(extras,homeShortcut("Продукты дома","","basket","functions/pantry","decor/olive",()->navigate("pantry")));
        weight(extras,homeShortcut("Калькулятор","","calculator","kitchen/scales","decor/lavender",
                this::calculatorPicker));
        add(body,extras,7);
        homeDivider(body,true);
    }


    // GNOME CHEF MASTER UI PACK V1.0: isolated visual implementation.
    // Existing dark theme and legacy art remain available, including offline use.
    private boolean uiV1(){return art!=null&&art.exists("ui_v1/headers/home")&&!prefs.getBoolean("profile:dark",false);}
    private boolean uiV11(){return uiV1()&&art.exists("ui_v11/decor/footer_divider")&&getResources().getIdentifier("chef087_card_v11","drawable",getPackageName())!=0;}
    private void masterCard(View view,int horizontal,int vertical){
        int frame=getResources().getIdentifier(uiV11()&&(screen.equals("home")||screen.equals("profile"))?"chef087_card_v11":"chef087_card","drawable",getPackageName());
        if(frame!=0)view.setBackgroundResource(frame);else view.setBackground(bg(0xfffff2d5,0xffd9ba84));
        view.setPadding(dp(horizontal),dp(vertical),dp(horizontal),dp(vertical));
    }
    private View masterMasthead(boolean home){
        if(uiV11())return home?masterHomeHeader11():profileHeader11();
        LinearLayout result=column();
        if(home){
            FrameLayout branded=new FrameLayout(this);
            addCookbookBrandBanner(branded,homeWidth());
            result.addView(branded,new LinearLayout.LayoutParams(-1,dp(Math.max(1,homeWidth()/4f))));
        }else{
            FrameLayout branded=new FrameLayout(this);
            addCookbookBrandBanner(branded,homeWidth());
            result.addView(branded,new LinearLayout.LayoutParams(-1,dp(Math.max(1,homeWidth()/4f))));
        }
        LinearLayout tools=horizontal();
        if(home){
            int hour=Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
            String greeting=hour<5?"Доброй ночи":hour<12?"Доброе утро":hour<18?"Добрый день":"Добрый вечер";
            TextView hello=homeText(profileGreeting(greeting),largeLayout()?17:14,true);
            hello.setTextColor(0xff5d4a2d);tools.addView(hello,new LinearLayout.LayoutParams(0,-2,1));
        }else tools.addView(new View(this),new LinearLayout.LayoutParams(0,1,1));
        tools.addView(iconButton("bell","Таймеры",OLIVE,()->navigate("timers")),new LinearLayout.LayoutParams(dp(44),dp(44)));
        tools.addView(iconButton("filters","Настройки профиля",OLIVE,()->navigate("profile")),new LinearLayout.LayoutParams(dp(44),dp(44)));
        add(result,tools,0);return result;
    }
    private TextView masterTitle(String title,int size){
        TextView t=homeText(title,size,true);t.setTypeface(Typeface.create("serif",Typeface.BOLD_ITALIC));
        t.setTextColor(0xff48311f);t.setGravity(Gravity.CENTER);return t;
    }
    private void masterHeading(String title){
        LinearLayout row=horizontal();
        image(row,"decor/olive",28,24);
        TextView t=masterTitle(title,largeLayout()?23:18);
        row.addView(t,new LinearLayout.LayoutParams(0,-2,1));
        ImageView right=art.view("decor/olive",dp(64));right.setScaleX(-1);
        row.addView(right,new LinearLayout.LayoutParams(dp(28),dp(24)));
        add(body,row,9);
    }
    private View masterTile(String title,String asset,Runnable action,int imageHeight){
        LinearLayout tile=column();tile.setGravity(Gravity.CENTER);masterCard(tile,6,6);
        ImageView picture=art.view(asset,dp(imageHeight*2));
        tile.addView(picture,new LinearLayout.LayoutParams(-1,dp(imageHeight)));
        TextView label=homeText(title,largeLayout()?16:13,true);label.setTextColor(0xff493421);
        label.setGravity(Gravity.CENTER);label.setMinLines(2);label.setMaxLines(3);
        label.setEllipsize(TextUtils.TruncateAt.END);add(tile,label,3);
        click(tile,title,action);return tile;
    }
    private void masterFeatured(JSONObject recipe){
        LinearLayout row=horizontal();masterCard(row,7,7);
        int height=largeLayout()?160:116;
        ImageView picture=photo(recipe,height*2);row.addView(picture,new LinearLayout.LayoutParams(0,dp(height),.48f));
        LinearLayout copy=column();copy.setPadding(dp(9),0,dp(3),0);
        TextView badge=masterTitle("Рецепт дня",largeLayout()?18:14);
        badge.setBackground(bg(0xfff0cc87,0xffd6b36f));badge.setPadding(dp(5),dp(4),dp(5),dp(4));add(copy,badge,0);
        TextView title=masterTitle(homeRecipeTitle(recipe),largeLayout()?25:19);title.setGravity(Gravity.LEFT);
        title.setMaxLines(3);title.setEllipsize(TextUtils.TruncateAt.END);add(copy,title,6);
        TextView time=homeText(knownRecipeTime(recipe),12,false);time.setTextColor(MUTED);add(copy,time,4);
        TextView open=homeText("Открыть рецепт  ›",13,true);open.setTextColor(OLIVE);add(copy,open,6);
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,.52f));
        click(row,"Рецепт дня: "+recipe.optString("title"),()->selectRecipe(recipe));add(body,row,2);
    }
    private View masterRecipeTile(JSONObject recipe){
        LinearLayout tile=column();masterCard(tile,5,5);
        FrameLayout cover=new FrameLayout(this);
        int height=largeLayout()?118:74;
        cover.addView(photo(recipe,height*2),new FrameLayout.LayoutParams(-1,dp(height)));
        favorite(cover,recipe.optInt("id"),Color.WHITE,true);add(tile,cover,0);
        TextView title=homeText(homeRecipeTitle(recipe),largeLayout()?15:12,true);
        title.setGravity(Gravity.CENTER);title.setMinLines(3);title.setMaxLines(3);title.setEllipsize(TextUtils.TruncateAt.END);add(tile,title,5);
        click(tile,"Открыть рецепт "+recipe.optString("title"),()->selectRecipe(recipe));return tile;
    }
    private void masterSuggestions(){
        if(homeRecipes.size()<2)return;
        masterHeading("Сегодня можно приготовить");
        final int count=Math.min(12,homeRecipes.size()-1);
        final int[] start={0};
        LinearLayout container=column();
        LinearLayout row=horizontal();row.setGravity(Gravity.TOP);add(container,row,0);
        LinearLayout control=horizontal();
        TextView page=homeText("",13,false);page.setGravity(Gravity.CENTER);
        Runnable paint=()->{
            row.removeAllViews();
            for(int i=start[0];i<Math.min(start[0]+3,count);i++)weight(row,masterRecipeTile(homeRecipes.get(i+1)));
            page.setText((start[0]/3+1)+" / "+((count+2)/3));
        };
        control.addView(iconButton("back","Предыдущие блюда",INK,()->{start[0]=start[0]==0?((count-1)/3)*3:start[0]-3;paint.run();}),new LinearLayout.LayoutParams(dp(44),dp(44)));
        control.addView(page,new LinearLayout.LayoutParams(0,-2,1));
        control.addView(iconButton("chevron","Следующие блюда",INK,()->{start[0]=start[0]+3<count?start[0]+3:0;paint.run();}),new LinearLayout.LayoutParams(dp(44),dp(44)));
        add(container,control,0);paint.run();add(body,container,3);
    }
    private void showHome087(){
        if(uiV11()){showHome11();return;}
        chooseHomeRecipes();
        if(!homeRecipes.isEmpty())masterFeatured(homeRecipes.get(0));
        attachInbox();
        JSONObject resume=latestCookingRecipe();
        if(resume!=null)homeCooking(resume);
        masterHeading("Категории рецептов");
        String[] titles={"Первые\nблюда","Основные\nблюда","Салаты","Выпечка","Десерты","Все\nкатегории"};
        String[] cats={"Супы","Основные блюда","Салаты","Выпечка","Десерты",""};
        String[] pics={"categories/soups","categories/main_dishes","categories/salads","categories/baking","categories/desserts","kitchen/cookbook"};
        for(int start=0;start<6;start+=3){
            LinearLayout row=horizontal();row.setGravity(Gravity.TOP);
            for(int i=start;i<start+3;i++){
                final String category=cats[i];
                weight(row,masterTile(titles[i],pics[i],()->{if(category.isEmpty())navigate("categories");else showCategory(category,false);},largeLayout()?75:53));
            }add(body,row,5);
        }
        home11Family();
        masterSuggestions();
        String[] labels={"Таймеры","Список\nпокупок","Продукты\nдома","Калькулятор"};
        String[] icons={"timer","shopping","pantry","calculator"};
        Runnable[] actions={()->navigate("timers"),()->navigate("shopping"),()->navigate("pantry"),this::calculatorPicker};
        int columns=homeWidth()>=350?4:2;
        for(int start=0;start<4;start+=columns){
            LinearLayout row=horizontal();row.setGravity(Gravity.TOP);
            for(int i=start;i<Math.min(start+columns,4);i++)weight(row,masterTile(labels[i],"ui_v1/icons/"+icons[i],actions[i],largeLayout()?70:44));
            add(body,row,7);
        }
        homeDivider(body,true);
    }

    // V1.1 phone QA: new home-only composition, separate approved artwork and live controls.
    private ImageView home11Art(String asset,int size){
        return art.view("ui_v11/"+asset,dp(size*2));
    }
    private FrameLayout home11Button(String asset,String label,boolean framed,boolean reverse,Runnable action){
        FrameLayout touch=new FrameLayout(this);
        if(framed){
            FrameLayout disc=new FrameLayout(this);ChefRelief.disc(disc,false);
            touch.addView(disc,new FrameLayout.LayoutParams(dp(39),dp(39),Gravity.CENTER));
        }
        ImageView icon=home11Art("icons/"+asset,48);
        if(reverse)icon.setScaleX(-1);
        int size=framed?24:32;
        if(framed){
            // The embossed face has elevation. Keep the glyph inside its drawing layer.
            ((FrameLayout)touch.getChildAt(0)).addView(icon,new FrameLayout.LayoutParams(dp(size),dp(size),Gravity.CENTER));
        }else touch.addView(icon,new FrameLayout.LayoutParams(dp(size),dp(size),Gravity.CENTER));
        click(touch,label,action);return touch;
    }
    private void home11Settings(){
        navigate("profile");
        if(uiV11()){profileSettings11();return;}
        ScrollView target=scroll;
        target.post(()->{
            View settings=body.findViewWithTag("gnome-settings-anchor");
            if(settings==null||target!=scroll)return;
            android.graphics.Rect r=new android.graphics.Rect();
            settings.getDrawingRect(r);target.offsetDescendantRectToMyCoords(settings,r);
            target.smoothScrollTo(0,Math.max(0,r.top-dp(6)));
        });
    }
    private void addCookbookBrandBanner(FrameLayout header,int width){
        ImageView banner=art.view(art.exists("branding/header-home")?"branding/header-home":"ui_v1/headers/home",dp(width));
        banner.setScaleType(ImageView.ScaleType.FIT_CENTER);
        header.addView(banner,new FrameLayout.LayoutParams(-1,dp(width/4f)));
        header.addView(new CookbookBrandTitle(this),new FrameLayout.LayoutParams(-1,dp(width/4f)));
    }
    private View masterHomeHeader11(){
        FrameLayout header=new FrameLayout(this);
        header.setClipChildren(false);header.setClipToPadding(false);
        int width=homeWidth();
        addCookbookBrandBanner(header,width);
        LinearLayout controls=horizontal();
        FrameLayout bell=home11Button("bell","Таймеры",true,false,()->navigate("timers"));
        FrameLayout settings=home11Button("settings","Настройки",true,false,this::home11Settings);
        controls.addView(bell,new LinearLayout.LayoutParams(dp(44),dp(44)));
        LinearLayout.LayoutParams gap=new LinearLayout.LayoutParams(dp(44),dp(44));gap.leftMargin=dp(3);controls.addView(settings,gap);
        FrameLayout.LayoutParams pos=new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.RIGHT);
        pos.topMargin=dp(3);pos.rightMargin=dp(3);header.addView(controls,pos);
        // Notification indicator reflects actual active timers, not raster artwork.
        View dot=new View(this);GradientDrawable red=new GradientDrawable();red.setShape(GradientDrawable.OVAL);red.setColor(0xffdf402e);red.setStroke(dp(1),Color.WHITE);dot.setBackground(red);
        FrameLayout.LayoutParams indicator=new FrameLayout.LayoutParams(dp(9),dp(9),Gravity.TOP|Gravity.RIGHT);indicator.topMargin=dp(6);indicator.rightMargin=dp(6);dot.setTranslationZ(dp(6));bell.addView(dot,indicator);
        List<String> keys=timerKeys();
        Runnable refresh=()->{
            int count=0;for(String key:keys)if(timers.remaining(key)>0)count++;
            dot.setVisibility(count>0?View.VISIBLE:View.GONE);
            bell.setContentDescription(count>0?"Таймеры, активных: "+count:"Таймеры");
        };
        clocks.add(refresh);refresh.run();return header;
    }
    private void home11Search(){
        LinearLayout row=horizontal();
        LinearLayout search=horizontal();masterCard(search,12,8);
        search.addView(new LineIcon(this,"search",0xff493421),new LinearLayout.LayoutParams(dp(23),dp(23)));
        TextView hint=homeText("Найти рецепт…",16,false);hint.setTextColor(MUTED);hint.setPadding(dp(9),0,0,0);hint.setSingleLine(true);hint.setEllipsize(TextUtils.TruncateAt.END);
        search.addView(hint,new LinearLayout.LayoutParams(0,-2,1));
        click(search,"Найти рецепт",()->{
            showCategory("",false);
            View field=body.findViewWithTag("gnome-catalog-search");
            if(field instanceof EditText)field.post(()->{
                field.requestFocus();
                android.view.inputmethod.InputMethodManager keyboard=(android.view.inputmethod.InputMethodManager)getSystemService(INPUT_METHOD_SERVICE);
                if(keyboard!=null)keyboard.showSoftInput(field,android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT);
            });
        });
        row.addView(search,new LinearLayout.LayoutParams(0,dp(44),1));
        LinearLayout.LayoutParams filterSlot=new LinearLayout.LayoutParams(dp(48),dp(44));filterSlot.leftMargin=dp(5);
        row.addView(home11Button("filter","Фильтры рецептов",true,false,this::homeFilters),filterSlot);
        add(body,row,7);
    }
    private void home11Heading(String label,boolean compact){
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
        int leaf=compact?Math.min(24,homeWidth()/13):Math.min(33,homeWidth()/10);
        row.addView(home11Art("decor/heading_olive_left",leaf),new LinearLayout.LayoutParams(dp(leaf),dp(23)));
        View left=new View(this);left.setBackgroundColor(0xff98764a);
        LinearLayout.LayoutParams l=new LinearLayout.LayoutParams(0,dp(1),1);l.setMargins(dp(2),0,dp(4),0);row.addView(left,l);
        TextView heading=masterTitle(label,largeLayout()?(compact?21:24):(compact?15:19));
        heading.setSingleLine(true);heading.setEllipsize(TextUtils.TruncateAt.END);
        float available=dp(Math.max(80,homeWidth()-2*leaf-42));
        float measured=heading.getPaint().measureText(label);
        if(measured>available)heading.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX,heading.getTextSize()*available/measured);
        row.addView(heading,new LinearLayout.LayoutParams(-2,-2));
        View right=new View(this);right.setBackgroundColor(0xff98764a);
        LinearLayout.LayoutParams r=new LinearLayout.LayoutParams(0,dp(1),1);r.setMargins(dp(4),0,dp(2),0);row.addView(right,r);
        row.addView(home11Art("decor/heading_olive_right",leaf),new LinearLayout.LayoutParams(dp(leaf),dp(23)));
        add(body,row,7);
    }
    private void home11Featured(JSONObject recipe){
        LinearLayout card=horizontal();card.setGravity(Gravity.CENTER_VERTICAL);
        int frame=getResources().getIdentifier("chef087_featured_v11","drawable",getPackageName());
        if(frame!=0)card.setBackgroundResource(frame);else masterCard(card,8,8);
        card.setPadding(dp(9),dp(8),dp(9),dp(8));
        int height=largeLayout()?175:Math.max(102,Math.round(homeWidth()*.27f));
        card.setMinimumHeight(dp(height+16));
        ImageView picture=photo(recipe,height*2);picture.setBackground(bg(EDGE,0));picture.setClipToOutline(true);
        card.addView(picture,new LinearLayout.LayoutParams(0,-1,.48f));
        LinearLayout copy=column();copy.setPadding(dp(7),0,0,0);
        LinearLayout top=horizontal();top.setGravity(Gravity.CENTER_VERTICAL);
        top.addView(home11Art("icons/chef_hat",23),new LinearLayout.LayoutParams(dp(22),dp(23)));
        TextView badge=masterTitle("Рецепт дня",largeLayout()?18:13);
        badge.setSingleLine(true);badge.setEllipsize(TextUtils.TruncateAt.END);
        if(Build.VERSION.SDK_INT>=26)badge.setAutoSizeTextTypeUniformWithConfiguration(9,largeLayout()?18:13,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        badge.setBackground(bg(0xffefd39b,0xffd5b37a));badge.setPadding(dp(3),dp(2),dp(3),dp(2));
        LinearLayout.LayoutParams badgeSlot=new LinearLayout.LayoutParams(0,dp(25),1);badgeSlot.leftMargin=dp(2);top.addView(badge,badgeSlot);
        int leaves=largeLayout()?65:Math.max(28,Math.round(homeWidth()*.10f));
        top.addView(home11Art("decor/featured_olive_pepper",leaves),new LinearLayout.LayoutParams(dp(leaves),dp(33)));
        add(copy,top,0);
        TextView title=masterTitle(homeRecipeTitle(recipe),largeLayout()?25:19);title.setGravity(Gravity.LEFT);
        title.setMaxLines(3);title.setEllipsize(TextUtils.TruncateAt.END);add(copy,title,3);
        LinearLayout bottom=horizontal();TextView time=homeText(knownRecipeTime(recipe),largeLayout()?15:12,false);time.setTextColor(MUTED);time.setMaxLines(2);
        bottom.addView(time,new LinearLayout.LayoutParams(0,-2,1));
        bottom.addView(home11Button("action_next","Открыть рецепт",false,false,()->selectRecipe(recipe)),new LinearLayout.LayoutParams(dp(44),dp(44)));
        add(copy,bottom,0);card.addView(copy,new LinearLayout.LayoutParams(0,-2,.52f));
        click(card,"Рецепт дня: "+recipe.optString("title"),()->selectRecipe(recipe));
        card.setElevation(dp(1));add(body,card,-4);
    }
    private View home11Tile(String label,String asset,Runnable action,int iconHeight,boolean quick){
        LinearLayout tile=column();tile.setGravity(Gravity.CENTER);masterCard(tile,5,6);
        ImageView picture=art.view(asset,dp(iconHeight*2));
        tile.addView(picture,new LinearLayout.LayoutParams(-1,dp(iconHeight)));
        int font=largeLayout()?(quick?14:16):(quick?12:14);
        TextView name=homeText(label,font,true);name.setTypeface(Typeface.DEFAULT,Typeface.BOLD);name.setTextColor(0xff35251b);name.setGravity(Gravity.CENTER);
        name.setMaxLines(2);name.setEllipsize(TextUtils.TruncateAt.END);
        if(Build.VERSION.SDK_INT>=26)name.setAutoSizeTextTypeUniformWithConfiguration(quick?9:11,font,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        LinearLayout.LayoutParams textSlot=new LinearLayout.LayoutParams(-1,dp(largeLayout()?38:34));textSlot.topMargin=dp(1);tile.addView(name,textSlot);
        click(tile,label.replace('\n',' '),action);return tile;
    }
    private void home11Family(){
        if(!familyCloud.hasSession())return;
        FrameLayout slot=new FrameLayout(this);slot.setVisibility(View.GONE);
        slot.setClipChildren(false);slot.setClipToPadding(false);add(body,slot,7);
        final int[] generation={0};
        homeFamilyRefresh=()->{
            final int request=++generation[0];
            if(!familyCloud.hasSession()){slot.removeAllViews();slot.setVisibility(View.GONE);return;}
            String account=prefs.getString("cloud:owner","");long ui=familyUiEpoch,session=familyCloud.sessionEpoch();
            new Thread(()->{
            try{
                JSONArray families=(JSONArray)familyCloud.scoped(account,session,()->familyCloud.families());
                JSONObject selected=familyCloud.selected(families);
                if(families.length()==0){
                    handler.post(()->{
                        if(!foreground||request!=generation[0]||!slot.isAttachedToWindow()||ui!=familyUiEpoch||session!=familyCloud.sessionEpoch()||!account.equals(prefs.getString("cloud:owner",""))||!familyCloud.hasSession())return;
                        slot.removeAllViews();slot.setVisibility(View.GONE);clearInbox();
                        if(familySheet!=null)familySheet.dismiss();
                        handler.postDelayed(inboxPoll,45000);
                    });
                    return;
                }
                handler.post(()->{
                    if(!foreground||request!=generation[0]||ui!=familyUiEpoch||session!=familyCloud.sessionEpoch()||isFinishing()||isDestroyed()||!screen.equals("home")||!slot.isAttachedToWindow()
                      ||!familyCloud.hasSession()||!account.equals(prefs.getString("cloud:owner","")))return;
                    int width=homeWidth();
                    slot.removeAllViews();
                    int bookWidth=Math.min(largeLayout()?178:110,Math.round(width*.30f));
                    int height=Math.max(largeLayout()?114:76,Math.round(width*.225f));
                    FrameLayout surface=new FrameLayout(this);masterCard(surface,6,6);surface.setClipChildren(false);surface.setClipToPadding(false);
                    LinearLayout row=horizontal();
                    row.setGravity(Gravity.CENTER_VERTICAL);row.setMinimumHeight(dp(height-12));
                    row.addView(new View(this),new LinearLayout.LayoutParams(dp(Math.max(1,bookWidth-6)),1));
                    LinearLayout words=column();
                    TextView title=masterTitle("Семейные секреты",largeLayout()?25:19);title.setMaxLines(2);
                    add(words,title,0);
                    TextView sub=homeText("Записки с домашней кухни",largeLayout()?16:13,false);sub.setGravity(Gravity.CENTER);sub.setMinHeight(dp(48));add(words,sub,3);
                    row.addView(words,new LinearLayout.LayoutParams(0,-2,1));
                    FrameLayout side=new FrameLayout(this);
                    side.addView(home11Art("decor/family_olive_corner",50),new FrameLayout.LayoutParams(dp(largeLayout()?60:42),dp(largeLayout()?55:31),Gravity.TOP|Gravity.RIGHT));
                    side.addView(home11Button("action_next","Семейные секреты",false,false,this::familyNotebook),new FrameLayout.LayoutParams(dp(44),dp(44),Gravity.BOTTOM|Gravity.RIGHT));
                    row.addView(side,new LinearLayout.LayoutParams(dp(largeLayout()?64:45),dp(height-12)));
                    surface.addView(row,new FrameLayout.LayoutParams(-1,-2,Gravity.CENTER_VERTICAL));
                    FrameLayout.LayoutParams frameSlot=new FrameLayout.LayoutParams(-1,-2,Gravity.CENTER_VERTICAL);frameSlot.topMargin=dp(7);frameSlot.bottomMargin=dp(7);slot.addView(surface,frameSlot);
                    ImageView book=art.view("ui_v1/decor/family_notebook",dp(bookWidth*2));
                    FrameLayout.LayoutParams bookSlot=new FrameLayout.LayoutParams(dp(bookWidth),dp(height+14),Gravity.CENTER_VERTICAL|Gravity.LEFT);bookSlot.leftMargin=dp(3);
                    slot.addView(book,bookSlot);
                    click(slot,"Семейные секреты",this::familyNotebook);
                    slot.setVisibility(View.VISIBLE);
                });
            }catch(Exception ignored){
                handler.post(()->{if(request==generation[0]&&ui==familyUiEpoch&&session==familyCloud.sessionEpoch()){slot.removeAllViews();slot.setVisibility(View.GONE);}});
            }
            },"chef-home-family").start();
        };
        if(foreground)homeFamilyRefresh.run();
    }
    private void home11Suggestions(){
        if(homeRecipes.size()<2)return;
        home11Heading("Сегодня можно приготовить",true);
        final int count=Math.min(12,homeRecipes.size()-1),pages=(count+2)/3;
        final int[] page={0};
        FrameLayout overlay=new FrameLayout(this);overlay.setClipChildren(false);overlay.setClipToPadding(false);
        LinearLayout row=horizontal();row.setGravity(Gravity.TOP);row.setPadding(dp(7),0,dp(7),0);
        overlay.addView(row,new FrameLayout.LayoutParams(-1,-2));
        LinearLayout dots=horizontal();dots.setGravity(Gravity.CENTER);
        Runnable paint=()->{
            row.removeAllViews();dots.removeAllViews();
            int start=Math.min(page[0]*3,Math.max(0,count-3));
            for(int i=0;i<3;i++){
                if(start+i<count)weight(row,masterRecipeTile(homeRecipes.get(start+i+1)));
                else weight(row,new View(this));
            }
            for(int i=0;i<pages;i++){
                final int selected=i;
                FrameLayout touch=new FrameLayout(this);
                View mark=new View(this);GradientDrawable circle=new GradientDrawable();circle.setShape(GradientDrawable.OVAL);
                circle.setColor(i==page[0]?0xff82913e:Color.TRANSPARENT);circle.setStroke(dp(1.5f)>0?dp(1.5f):1,0xffa48745);
                mark.setBackground(circle);touch.addView(mark,new FrameLayout.LayoutParams(dp(9),dp(9),Gravity.CENTER));
                click(touch,"Страница "+(i+1)+" из "+pages,()->{});touch.setSelected(i==page[0]);
                dots.addView(touch,new LinearLayout.LayoutParams(dp(22),dp(22)));
            }
        };
        Runnable[] redraw={null};
        redraw[0]=()->{
            paint.run();
            for(int i=0;i<dots.getChildCount();i++){
                final int target=i;dots.getChildAt(i).setOnClickListener(v->{page[0]=target;redraw[0].run();});
            }
        };
        if(pages>1){
            overlay.addView(home11Button("carousel_next","Предыдущие блюда",false,true,()->{page[0]=(page[0]+pages-1)%pages;redraw[0].run();}),new FrameLayout.LayoutParams(dp(44),dp(44),Gravity.CENTER_VERTICAL|Gravity.LEFT));
            overlay.addView(home11Button("carousel_next","Следующие блюда",false,false,()->{page[0]=(page[0]+1)%pages;redraw[0].run();}),new FrameLayout.LayoutParams(dp(44),dp(44),Gravity.CENTER_VERTICAL|Gravity.RIGHT));
        }
        redraw[0].run();add(body,overlay,3);if(pages>1)add(body,dots,0);
    }
    private LinearLayout inboxSlot;
    private Dialog familySheet;
    private final DeliveryGate gate=new DeliveryGate();
    private boolean foreground;
    private final BroadcastReceiver inboxSignal=new BroadcastReceiver(){
        @Override public void onReceive(Context c,Intent intent){ refreshInbox(); }
    };
    private boolean familyRecheckRunning;
    // Private-window access must not depend on the home inbox or render() clearing it.
    private final Runnable familyAccessPoll=new Runnable(){public void run(){
        if(!foreground)return;
        verifyPrivateFamily();handler.postDelayed(this,30000);
    }};
    private final Runnable inboxPoll=()->{
        refreshInbox();
        if(homeFamilyRefresh!=null)homeFamilyRefresh.run();
    };
    private void startInbox(){
        foreground=true;handler.removeCallbacks(familyAccessPoll);handler.postDelayed(familyAccessPoll,30000);
        IntentFilter filter=new IntentFilter("home.gnome.chef.INBOX");
        if(Build.VERSION.SDK_INT>=33)registerReceiver(inboxSignal,filter,Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(inboxSignal,filter);
        Intent intent=getIntent();
        String id=intent.getStringExtra("delivery");
        if(id!=null){
            intent.removeExtra("delivery");
            if(DeliveryGate.allowTap(prefs.getString("chef:tap",""),intent.getStringExtra("chef:tap"),id)){
                prefs.edit().remove("chef:tap").apply();
                openDelivery(id);
            }
        }
        refreshInbox();
    }
    private void stopInbox(){
        if(foreground)unregisterReceiver(inboxSignal);
        foreground=false;++familyUiEpoch;handler.removeCallbacks(familyAccessPoll);closeSecondaryFamilyDialog();
        clearInbox();
        if(captureFamilyDraft!=null){captureFamilyDraft.run();captureFamilyDraft=null;}
        if(familySheet!=null)familySheet.dismiss();
        if(screen.equals("memberCatalog")){clearMemberCatalog();screen="profile";memberCatalogResume=true;if(body!=null)body.removeAllViews();}
    }
    private void clearInbox(){
        handler.removeCallbacks(inboxPoll);gate.next();
        if(inboxSlot!=null){inboxSlot.removeAllViews();inboxSlot.setVisibility(View.GONE);}
    }
    private void refreshInbox(){
        if(!foreground)return;
        handler.removeCallbacks(inboxPoll);
        if(!familyCloud.hasSession()){clearInbox();ChefPush.reconcile(this,null);return;}
        int generation=gate.next();
        String account=prefs.getString("cloud:owner","");long session=familyCloud.sessionEpoch();String before=familyCloud.confirmedSignature();
        new Thread(()->{
            JSONObject result=null;boolean success=false;
            try{result=(JSONObject)familyCloud.scoped(account,session,()->familyCloud.incoming(null));success=true;}catch(Exception ignored){}
            final JSONObject item=result;final boolean ok=success;
            handler.post(()->{
                if(isDestroyed()||isFinishing()||session!=familyCloud.sessionEpoch()||!gate.accepts(generation,foreground,familyCloud.hasSession(),account,prefs.getString("cloud:owner","")))return;
                if(!familyCloud.hasSession()||!account.equals(prefs.getString("cloud:owner",""))){clearInbox();return;}
                ChefPush.reconcile(this,ok&&item!=null?item.optString("delivery"):null);
                if(screen.equals("profile")&&familySheet==null&&secondaryFamilyDialog==null&&(!ok||!before.equals(familyCloud.confirmedSignature())))renderAtSameScroll();
                if(inboxSlot==null||!screen.equals("home")){handler.postDelayed(inboxPoll,45000);return;}
                if(!ok){inboxSlot.removeAllViews();inboxSlot.setVisibility(View.GONE);}
                if(ok){
                    inboxSlot.removeAllViews();inboxSlot.setVisibility(View.GONE);
                    if(item!=null)drawDelivery(item);
                }
                handler.postDelayed(inboxPoll,45000);
            });
        },"chef-inbox").start();
    }
    private void drawDelivery(JSONObject item){
        String id=item.optString("delivery"),kind=item.optString("kind");
        boolean note=kind.equals("note");
        JSONObject dish=kind.equals("public")?findRecipe(item.optInt("id",-1)):null;
        boolean wide=largeLayout();
        LinearLayout panel=column();masterCard(panel,9,8);
        Runnable open=()->openDelivery(id);
        LinearLayout ornament=horizontal();ornament.setGravity(Gravity.CENTER);
        ornament.addView(art.view("ui_v12/decor/olive_flourish",dp(72)),new LinearLayout.LayoutParams(dp(wide?65:42),dp(22)));
        ornament.addView(home11Art("icons/chef_hat",27),new LinearLayout.LayoutParams(dp(27),dp(27)));
        ImageView right=art.view("ui_v12/decor/olive_flourish",dp(72));right.setScaleX(-1);
        ornament.addView(right,new LinearLayout.LayoutParams(dp(wide?65:42),dp(22)));
        add(panel,ornament,0);
        TextView heading=masterTitle("С вами поделились "+(note?"запиской":"рецептом"),wide?24:18);
        heading.setMaxLines(2);heading.setEllipsize(TextUtils.TruncateAt.END);add(panel,heading,2);
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
        int pictureWidth=wide?176:Math.max(92,Math.min(126,Math.round(homeWidth()*.30f)));
        FrameLayout picture=new FrameLayout(this);
        ImageView pic=dish!=null?photo(dish,pictureWidth*2):art.view("ui_v1/decor/family_notebook",dp(pictureWidth*2));
        if(dish!=null){pic.setBackground(bg(EDGE,0));pic.setClipToOutline(true);}
        FrameLayout.LayoutParams pp=new FrameLayout.LayoutParams(-1,-1);pp.topMargin=dp(12);picture.addView(pic,pp);
        ImageView badge=art.view("ui_v12/decor/badge_new",dp(110));
        picture.addView(badge,new FrameLayout.LayoutParams(dp(wide?86:66),dp(wide?45:35),Gravity.TOP|Gravity.LEFT));
        row.addView(picture,new LinearLayout.LayoutParams(dp(pictureWidth),dp(wide?190:140)));
        LinearLayout copy=column();copy.setPadding(dp(7),0,0,0);
        LinearLayout senderRow=horizontal();senderRow.setGravity(Gravity.CENTER_VERTICAL);
        String senderName=item.optString("name","Участник семьи");
        int avatarSize=wide?60:41;
        senderRow.addView(profileAvatar11(senderName,false,false,avatarSize),new LinearLayout.LayoutParams(dp(avatarSize),dp(avatarSize)));
        LinearLayout senderCopy=column();senderCopy.setPadding(dp(4),0,0,0);
        TextView sender=homeText(senderName,wide?19:15,true);sender.setMaxLines(2);sender.setEllipsize(TextUtils.TruncateAt.END);
        add(senderCopy,sender,0);
        if(!item.optString("family_name").isEmpty())add(senderCopy,homeText(item.optString("family_name"),12,false),1);
        TextView verb=homeText(note?"Поделились запиской":"Поделились рецептом",wide?15:11,false);verb.setTypeface(Typeface.create("serif",Typeface.ITALIC));verb.setMaxLines(2);
        add(senderCopy,verb,2);senderRow.addView(senderCopy,new LinearLayout.LayoutParams(0,-2,1));
        senderRow.addView(art.view("ui_v12/decor/lavender_corner_bow",dp(110)),new LinearLayout.LayoutParams(dp(wide?52:32),dp(wide?50:38)));
        add(copy,senderRow,0);
        LinearLayout ribbon=column();
        int ribbonId=getResources().getIdentifier("chef087_parchment_ribbon","drawable",getPackageName());
        if(ribbonId!=0)ribbon.setBackgroundResource(ribbonId);else ribbon.setBackground(bg(0xffefd39b,0xffd5b37a));
        ribbon.setPadding(dp(8),dp(6),dp(8),dp(6));
        TextView title=masterTitle(item.optString("title"),wide?22:16);
        title.setMaxLines(3);title.setEllipsize(TextUtils.TruncateAt.END);add(ribbon,title,0);
        LinearLayout action=horizontal();action.setGravity(Gravity.CENTER_VERTICAL);
        action.addView(ribbon,new LinearLayout.LayoutParams(0,-2,1));
        action.addView(home11Button("action_next","Открыть",false,false,open),new LinearLayout.LayoutParams(dp(44),dp(44)));
        add(copy,action,4);
        LinearLayout bottom=horizontal();bottom.setGravity(Gravity.CENTER_VERTICAL);
        TextView cta=homeText(note?"Откройте записку":"Откройте рецепт",wide?16:12,true);
        cta.setTypeface(Typeface.create("serif",Typeface.ITALIC));cta.setGravity(Gravity.CENTER);cta.setMaxLines(2);
        bottom.addView(cta,new LinearLayout.LayoutParams(0,-2,1));
        bottom.setPadding(0,0,dp(44),0);
        add(copy,bottom,0);row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        add(panel,row,4);click(panel,heading.getText()+": "+item.optString("title")+", "+senderName,open);
        add(inboxSlot,panel,0);inboxSlot.setVisibility(View.VISIBLE);
    }
    private void familyMessage(String message){
        reviewMenu("Семейная книга",message,new String[0],new Runnable[0],"Закрыть");
    }
    private void familyTask(CloudWork work,CloudResult done){
        if(!familyCloud.hasSession()){familyMessage("Войдите в семейный аккаунт.");return;}
        String owner=prefs.getString("cloud:owner","");long ui=familyUiEpoch,session=familyCloud.sessionEpoch();
        cloudTask(()->familyCloud.scoped(owner,session,work::run),value->{
            if(FamilySelection.accepts(ui,familyUiEpoch,owner,prefs.getString("cloud:owner",""),familyCloud.hasSession(),foreground)&&session==familyCloud.sessionEpoch())done.run(value);
        });
    }
    private CookingFamilyBridge.ReturnPoint deliveryReturn;
    private void openDelivery(String id){
        familyTask(()->familyCloud.incoming(id),value->{
            JSONObject item=(JSONObject)value;
            if(item==null||!id.equals(item.optString("delivery"))){familyMessage("Эта запись уже открыта или недоступна.");refreshInbox();return;}
            if("public".equals(item.optString("kind"))){
                JSONObject r=catalogRecipe(item.optInt("id",-1));
                if(r==null||!DeliveryGate.sameRecipe(item.optInt("id"),item.optString("title"),r.optInt("id"),r.optString("title"))){
                    familyMessage("Рецепта нет в текущей книге. Обновите каталог.");return;
                }
                deliveryReturn=null;
                int active=prefs.getInt("cooking:recipe",-1);
                if(active>0&&savedCookingAvailable(findRecipe(active))){
                    if(!checkpointCooking(false,false)){cookingStorageError();return;}
                    deliveryReturn=CookingFamilyBridge.capture(cookingSessions.state(),ingredientAccount(),active,r.optInt("id"));
                }
                selectRecipe(r);
                acknowledgeAfterLayout(body,id);
            }else showFamilyItem(item.optString("family"),item,id);
        });
    }
    private void acknowledgeAfterLayout(View view,String id){
        String account=prefs.getString("cloud:owner","");long session=familyCloud.sessionEpoch();
        view.getViewTreeObserver().addOnPreDrawListener(new android.view.ViewTreeObserver.OnPreDrawListener(){
            public boolean onPreDraw(){
                view.getViewTreeObserver().removeOnPreDrawListener(this);
                view.post(()->{
                    if(!foreground||!view.isShown()||!view.isAttachedToWindow()||view.getHeight()==0)return;
                    new Thread(()->{
                        try{
                            if(!account.equals(prefs.getString("cloud:owner",""))||!familyCloud.hasSession())return;
                            if(!Boolean.TRUE.equals(familyCloud.scoped(account,session,()->familyCloud.ack(id))))throw new java.io.IOException();
                            getSystemService(NotificationManager.class).cancel("family:"+id,1);
                            handler.post(()->{clearInbox();refreshInbox();});
                        }catch(Exception e){
                            handler.post(()->{if(foreground)Toast.makeText(MainActivity.this,"Прочтение не подтверждено. Повторите открытие при подключении.",Toast.LENGTH_LONG).show();});
                        }
                    },"chef-read").start();
                });
                return true;
            }
        });
    }
    private void privateSheet(Dialog dialog){privateSheet(dialog,"*");}
    private Dialog secondaryFamilyDialog;
    private String secondaryFamilySnapshot="";
    private void closeSecondaryFamilyDialog(){if(secondaryFamilyDialog!=null){Dialog d=secondaryFamilyDialog;secondaryFamilyDialog=null;d.dismiss();}}
    private void showSecondaryFamilyDialog(Dialog d){closeSecondaryFamilyDialog();secondaryFamilyDialog=d;secondaryFamilySnapshot=familyCloud.confirmedSignature();Window w=d.getWindow();if(w!=null)w.addFlags(WindowManager.LayoutParams.FLAG_SECURE);d.setOnDismissListener(x->{if(secondaryFamilyDialog==d)secondaryFamilyDialog=null;});d.show();}
    private void familyMenuOptions(String family,String title,String message,String[] labels,Runnable[] actions){
        LinearLayout content=column();Dialog d=reviewDialog(content,true);add(content,masterTitle(title,22),0);add(content,homeText(message,15,false),6);
        for(int i=0;i<labels.length;i++){final Runnable action=actions[i];View button=reviewCapsule(labels[i],"",false,true,()->{d.dismiss();action.run();});button.setMinimumHeight(dp(48));add(content,button,5);}
        add(content,reviewCapsule("Закрыть","",false,false,d::dismiss),8);privateSheet(d,family);
    }
    private void privateSheet(Dialog dialog,String family){
        if(familySheet!=null)familySheet.dismiss();
        familySheet=dialog;familySheetFamily=family;familySheetSnapshot=familyCloud.confirmedSignature();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.setOnDismissListener(d->{if(familySheet==dialog)familySheet=null;});
        showReviewDialog(dialog);
    }
    private void verifyPrivateFamily(){
        final Dialog d=familySheet,secondary=secondaryFamilyDialog;
        final boolean primary=d!=null&&d.isShowing()&&!familySheetFamily.isEmpty(),extra=secondary!=null&&secondary.isShowing();
        final String family=familySheetFamily,owner=prefs.getString("cloud:owner",""),shown=familySheetSnapshot,secondaryShown=secondaryFamilySnapshot;
        final long session=familyCloud.sessionEpoch(),ui=familyUiEpoch;
        if(!foreground||familyRecheckRunning||!primary&&!extra)return;
        familyRecheckRunning=true;
        new Thread(()->{
            boolean allowed=false;
            try{allowed=Boolean.TRUE.equals(familyCloud.scoped(owner,session,()->{
                JSONArray current=familyCloud.families();
                if(primary){if("*".equals(family)){if(!shown.equals(familyCloud.confirmedSignature()))return false;}else familyCloud.require(current,family);}
                return !extra||secondaryShown.equals(familyCloud.confirmedSignature());
            }));}catch(Exception ignored){}
            final boolean ok=allowed;
            handler.post(()->{
                familyRecheckRunning=false;
                if(!foreground||ui!=familyUiEpoch||session!=familyCloud.sessionEpoch()||!owner.equals(prefs.getString("cloud:owner","")))return;
                boolean primaryStillOpen=primary&&familySheet==d&&d.isShowing()&&family.equals(familySheetFamily),secondaryStillOpen=extra&&secondaryFamilyDialog==secondary&&secondary.isShowing();
                if(ok){if(primaryStillOpen&&activeNotebook!=null&&activeNotebook.dialog==d)activeNotebook.refreshFamilySelector();return;}
                if(!primaryStillOpen&&!secondaryStillOpen)return;
                closeSecondaryFamilyDialog();
                if(primaryStillOpen){if(captureFamilyDraft!=null){captureFamilyDraft.run();captureFamilyDraft=null;}d.dismiss();}
                familyMessage("Состав или доступ к семье изменился либо нет связи. Откройте раздел заново.");
            });
        },"chef-family-recheck").start();
    }
    private void shareDish(JSONObject dish){
        if(CombinedRecipeRules.mixed(dish)){familyMessage("Экспериментальный формат: отправка до согласования отключена.");return;}
        if(isReviewDemo(dish)){chefAlert().setTitle("Демонстрация не предназначена для отправки").setPositiveButton("Закрыть",null).show();return;}
        Runnable external=()->shareText(dish.optString("title")+"\n\n"+dish.optString("sourceMarkdown"));
        int id=dish.optInt("id");
        if(id<=0||id>=1000){external.run();return;}
        reviewMenu("Поделиться",dish.optString("title"),new String[]{"Отправить участнику семьи","Через другие приложения"},
            new Runnable[]{()->pickRecipient(null,"public",String.valueOf(id)),external},"Отмена");
    }
    private void pickRecipient(String expected,String kind,String object){
        if(expected==null){familyTask(()->familyCloud.families(),v->{JSONArray rows=(JSONArray)v;JSONObject chosen=null;try{chosen=familyCloud.selected(rows);}catch(Exception ignored){}if(chosen==null){showFamilyPicker(rows,new JSONArray(),false,f->pickRecipient(f.optString("id"),kind,object),null);}else pickRecipient(chosen.optString("id"),kind,object);});return;}
        familyTask(()->familyCloud.people(expected),value->{
            JSONObject data=(JSONObject)value;String family=data.optString("family");
            if(expected!=null&&!expected.equals(family)){familyMessage("Состав семьи изменился.");return;}
            JSONArray people=data.optJSONArray("people");
            if(people==null||people.length()==0){familyMessage("В семье пока нет других участников.");return;}
            LinearLayout content=column();Dialog dialog=reviewDialog(content,true);
            add(content,masterTitle("Кому отправить?",20),0);
            String label=familyLabel(family),common=familyCommon(family);
            add(content,homeText("Семья: "+label+(label.equals(common)?"":"\nОбщее название: "+common),14,true),4);
            if("public".equals(kind))add(content,reviewCapsule("Сменить семью","family",false,false,()->{dialog.dismiss();familyTask(()->familyCloud.families(),v->showFamilyPicker((JSONArray)v,new JSONArray(),false,f->pickRecipient(f.optString("id"),kind,object),null));}),5);
            add(content,homeText("Получатель",14,true),4);
            for(int i=0;i<people.length();i++){
                JSONObject person=people.optJSONObject(i);
                String recipient=person.optString("id"),name=person.optString("name");
                LinearLayout row=horizontal();reviewFrame(row,10,6);
                row.addView(profileAvatar11(name,false,false,38),new LinearLayout.LayoutParams(dp(38),dp(38)));
                TextView text=homeText(name,15,true);text.setPadding(dp(8),0,0,0);weight(row,text);
                click(row,name,()->{
                    if(!dialog.isShowing()||cloudBusy)return;
                    dialog.dismiss();showSecondaryFamilyDialog(chefAlert().setTitle("Отправить рецепт или записку?").setMessage("Семья: "+label+(label.equals(common)?"":"\nОбщее название: "+common)+"\nПолучатель: "+name).setPositiveButton("Отправить",(d,w)->sendOne(family,recipient,kind,object,UUID.randomUUID().toString())).setNegativeButton("Отмена",null).create());
                });add(content,row,6);
            }
            add(content,reviewCapsule("Отмена","",false,false,dialog::dismiss),8);privateSheet(dialog,family);
        });
    }
    private void sendOne(String family,String recipient,String kind,String object,String request){
        familyTask(()->{
            try{return familyCloud.send(family,recipient,kind,object,request);}
            catch(FamilyFailure e){
                if(e.kind==FamilyFailure.Kind.NETWORK||e.kind==FamilyFailure.Kind.SERVER)return e;
                throw e;
            }
        },value->{
            if(value instanceof FamilyFailure){
                reviewMenu("Нет подтверждения",FamilyFailure.safe((FamilyFailure)value),
                    new String[]{"Повторить"},new Runnable[]{()->sendOne(family,recipient,kind,object,request)},"Закрыть");
                return;
            }
            switch(String.valueOf(value)){
                case "sent":familyMessage("Отправлено.");break;
                case "busy":familyMessage("Получатель ещё не открыл предыдущую запись. Попробуйте позже.");break;
                case "membership":familyMessage("Один из вас больше не состоит в этой семье.");break;
                case "missing":familyMessage("Запись недоступна для отправки.");break;
                case "conflict":familyMessage("Этот запрос уже относится к другой отправке. Откройте отправку заново.");break;
                default:reviewMenu("Нет подтверждения","Проверьте связь и доступ к семейной книге.",
                    new String[]{"Повторить"},new Runnable[]{()->sendOne(family,recipient,kind,object,request)},"Закрыть");
            }
        });
    }
    // Section 6 approved reader: only header, photo on page one, ruled handwritten text and arrows.
    private Typeface notebookTypeface;
    private NotebookReader activeNotebook;
    private Typeface notebookHandwriting(){
        if(notebookTypeface==null)notebookTypeface=Typeface.createFromAsset(getAssets(),"fonts/MarckScript-Regular.ttf");
        return notebookTypeface;
    }
    private void familyNotebook(){
        chooseFamily(()->{String family=familyCloud.selectedId();if(screen.equals("home")&&!family.isEmpty()){
            String key=FamilySelection.positionKey(personalOwner(),family);int index=prefs.getInt(key,0);
            String object=prefs.getString(key+":object",""),kind=prefs.getString(key+":kind","");
            notebookPage(family,index,object.isEmpty()?null:object,kind.isEmpty()?null:kind,0,true);
        }});
    }
    private void showNotebookSheet(Dialog dialog,String family){
        if(familySheet!=null)familySheet.dismiss();
        familySheet=dialog;familySheetFamily=family;familySheetSnapshot=familyCloud.confirmedSignature();Window window=dialog.getWindow();
        if(window!=null)window.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.setOnDismissListener(d->{if(familySheet==dialog)familySheet=null;if(activeNotebook!=null&&activeNotebook.dialog==dialog){activeNotebook.abort();activeNotebook=null;}});
        dialog.show();if(window!=null){
            window.setBackgroundDrawableResource(android.R.color.transparent);
            window.setLayout(-1,-1);
        }
    }
    private FrameLayout notebookPhoto(String encoded){
        FrameLayout frame=new FrameLayout(this);
        android.graphics.Bitmap bitmap=recipeBitmap(encoded);
        if(bitmap==null){
            frame.addView(art.view("ui_v1/decor/recipe_photo_placeholder",dp(250)),new FrameLayout.LayoutParams(-1,-1));
        }else{
            ImageView image=new ImageView(this);image.setImageBitmap(bitmap);image.setScaleType(ImageView.ScaleType.CENTER_CROP);
            FrameLayout.LayoutParams pic=new FrameLayout.LayoutParams(-1,-1);pic.setMargins(dp(22),dp(15),dp(22),dp(19));frame.addView(image,pic);
            ImageView outline=art.view("ui_v1/decor/recipe_photo_frame",dp(280));outline.setScaleType(ImageView.ScaleType.FIT_XY);
            frame.addView(outline,new FrameLayout.LayoutParams(-1,-1));
        }
        return frame;
    }
    private FrameLayout notebookControl(String symbol,String description,Runnable action){
        FrameLayout touch=new FrameLayout(this);ChefRelief.disc(touch,false);touch.setDuplicateParentStateEnabled(false);
        TextView glyph=homeText(symbol,26,true);glyph.setTextColor(0xff675b37);glyph.setGravity(Gravity.CENTER);
        glyph.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        touch.addView(glyph,new FrameLayout.LayoutParams(-1,-1));click(touch,description,action);return touch;
    }
    // Reuse the approved round parchment/gold arrow art, not a rectangular card or text glyph.
    private FrameLayout notebookPageArrow(boolean reverse,Runnable action){
        FrameLayout touch=new FrameLayout(this);
        ImageView arrow=home11Art("icons/carousel_next",48);
        arrow.setScaleType(ImageView.ScaleType.FIT_CENTER);
        if(reverse)arrow.setScaleX(-1f);
        touch.addView(arrow,new FrameLayout.LayoutParams(dp(40),dp(40),Gravity.CENTER));
        click(touch,reverse?"Предыдущая страница":"Следующая страница",action);
        return touch;
    }
    private String notebookValue(JSONObject item,String key){
        return item==null||item.isNull(key)?"":item.optString(key,"");
    }
    private String notebookManuscript(JSONObject item){
        if(item==null)return "Семейный блокнот пока пуст.";
        StringBuilder text=new StringBuilder(notebookValue(item,"title"));
        String ingredients=notebookValue(item,"ingredients").trim();
        String preparation=notebookValue(item,"preparation");
        if(!ingredients.isEmpty()){
            text.append("\nИнгредиенты:\n").append(ingredients.replaceAll(";[ \\t]*","\n"));
        }
        if(!item.isNull("preparation")){
            text.append("\nПриготовление:\n").append(preparation);
        }else{
            // Legacy free text is kept as it was written; no invented ingredients or section headings.
            String legacy=notebookValue(item,"body");
            if(!legacy.isEmpty())text.append("\n").append(legacy);
        }
        return text.toString().replace("\r\n","\n").replace('\r','\n');
    }
    private final class NotebookPaper extends FrameLayout{
        final NotebookReader reader;
        final int slop;
        float x,y;
        int direction;
        VelocityTracker velocity;
        NotebookPaper(NotebookReader reader){
            super(MainActivity.this);this.reader=reader;
            slop=ViewConfiguration.get(getContext()).getScaledTouchSlop();
        }
        void reset(){
            direction=0;
            if(velocity!=null){velocity.recycle();velocity=null;}
        }
        @Override public boolean dispatchTouchEvent(MotionEvent e){
            int action=e.getActionMasked();
            if(action==MotionEvent.ACTION_DOWN){
                reset();x=e.getX();y=e.getY();
                velocity=VelocityTracker.obtain();
            }
            if(velocity!=null)velocity.addMovement(e);
            float dx=x-e.getX();
            if(action==MotionEvent.ACTION_MOVE&&direction==0&&Math.abs(dx)>slop
                    &&Math.abs(dx)>Math.abs(y-e.getY())*.85f){
                direction=dx>0?1:-1;
                MotionEvent cancel=MotionEvent.obtain(e);cancel.setAction(MotionEvent.ACTION_CANCEL);
                super.dispatchTouchEvent(cancel);cancel.recycle();
                reader.start(direction,true,y/getHeight());
            }
            if(direction!=0){
                float distance=Math.max(0,dx*direction-slop)/Math.max(1,getWidth());
                if(action==MotionEvent.ACTION_MOVE)reader.drag(distance,e.getY()/getHeight());
                if(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL){
                    float speed=0;
                    if(velocity!=null){velocity.computeCurrentVelocity(1000);speed=-direction*velocity.getXVelocity();}
                    reader.release(action==MotionEvent.ACTION_UP&&speed>-dp(450)
                            &&(distance>.32f||speed>dp(520)));
                    reset();
                }
                return true;
            }
            if(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL)reset();
            return super.dispatchTouchEvent(e);
        }
        @Override public boolean onTouchEvent(MotionEvent e){return true;}
        @Override protected void onDetachedFromWindow(){reset();reader.abort();super.onDetachedFromWindow();}
    }
    // Text is drawn from Android's real shaped text layout, not a bitmap. Rule baselines use the same layout.
    private final class NotebookInk extends View{
        final android.text.StaticLayout layout;
        final int first,end,row;
        final android.graphics.Paint rule=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
        NotebookInk(android.text.StaticLayout layout,int first,int end,int row,String manuscript){
            super(MainActivity.this);this.layout=layout;this.first=first;this.end=end;this.row=row;
            rule.setColor(0x50876a40);rule.setStrokeWidth(Math.max(1f,dp(.65f)));
            setContentDescription(manuscript.substring(layout.getLineStart(first),layout.getLineEnd(end-1)));
            setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        }
        @Override protected void onDraw(android.graphics.Canvas canvas){
            super.onDraw(canvas);
            int top=layout.getLineTop(first);
            float last=0;
            for(int i=first;i<end;i++){
                last=layout.getLineBaseline(i)-top+dp(3);
                if(last<getHeight())canvas.drawLine(0,last,getWidth(),last,rule);
            }
            for(float y=last+row;y<getHeight();y+=row)canvas.drawLine(0,y,getWidth(),y,rule);
            canvas.save();canvas.clipRect(0,0,getWidth(),Math.min(getHeight(),layout.getLineTop(end)-top));
            canvas.translate(0,-top);layout.draw(canvas);canvas.restore();
        }
    }
    private void notebookPage(String family,int pageIndex,String id,String kind,int direction){notebookPage(family,pageIndex,id,kind,direction,false);}
    private void notebookPage(String family,int pageIndex,String id,String kind,int direction,boolean restore){
        familyTask(()->new JSONObject(familyCloud.call("chef_notebook_page","p_family",family,"p_index",pageIndex,
            "p_id",id==null?JSONObject.NULL:id,"p_kind",kind==null?JSONObject.NULL:kind)),value->{
            if(!screen.equals("home"))return;
            JSONObject result=(JSONObject)value;int total=result.optInt("total"),index=result.optInt("index");
            JSONObject item=result.optJSONObject("item");
            if(item==null&&total>0&&id!=null){notebookPage(family,0,null,null,0);return;}
            new NotebookReader(family,index,total,item,direction,restore).show();
        });
    }
    // Only the lavender area is softened; the master artwork is left intact.
    private void notebookPaperArt(FrameLayout surface){
        ImageView paper=art.view("ui_v1/notebook/page",dp(900));paper.setScaleType(ImageView.ScaleType.FIT_XY);
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(-1,-1);lp.leftMargin=dp(9);surface.addView(paper,lp);
        if(!(paper.getDrawable() instanceof android.graphics.drawable.BitmapDrawable))return;
        android.graphics.Bitmap original=((android.graphics.drawable.BitmapDrawable)paper.getDrawable()).getBitmap();
        // Keep the original bouquet as a separate masked layer over adjacent clean parchment.
        int w=original.getWidth(),h=original.getHeight();
        if(w<32||h<32)return;
        android.graphics.Bitmap base=original.copy(android.graphics.Bitmap.Config.ARGB_8888,true);
        android.graphics.Bitmap decor=android.graphics.Bitmap.createBitmap(w,h,android.graphics.Bitmap.Config.ARGB_8888);
        int x0=Math.round(w*.026f),x1=Math.round(w*.36f),y0=Math.round(h*.61f),y1=Math.round(h*.98f);
        int[] row=new int[x1-x0],overlay=new int[x1-x0];
        for(int y=y0;y<y1;y++){
            for(int x=x0;x<x1;x++){
                float nx=x/(float)w,ny=y/(float)h;
                float a=Math.min(Math.min((nx-.026f)/.032f,(.36f-nx)/.055f),Math.min((ny-.61f)/.045f,(.98f-ny)/.025f));
                a=Math.max(0,Math.min(1,a));a=a*a*(3-2*a);
                int source=original.getPixel(x,y),clean=original.getPixel(Math.min(w-1,x+Math.round(w*.36f)),y);
                float blend=a;
                int red=Math.round(Color.red(source)*(1-blend)+Color.red(clean)*blend);
                int green=Math.round(Color.green(source)*(1-blend)+Color.green(clean)*blend);
                int blue=Math.round(Color.blue(source)*(1-blend)+Color.blue(clean)*blend);
                row[x-x0]=Color.argb(Color.alpha(source),red,green,blue);
                overlay[x-x0]=Color.argb(Math.round(Color.alpha(source)*a*.25f),Color.red(source),Color.green(source),Color.blue(source));
            }
            base.setPixels(row,0,row.length,x0,y,row.length,1);
            decor.setPixels(overlay,0,overlay.length,x0,y,overlay.length,1);
        }
        paper.setImageBitmap(base);
        ImageView lavender=new ImageView(this);lavender.setImageBitmap(decor);lavender.setScaleType(ImageView.ScaleType.FIT_XY);
        lavender.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        FrameLayout.LayoutParams layer=new FrameLayout.LayoutParams(-1,-1);layer.leftMargin=dp(9);surface.addView(lavender,layer);
    }
    // A detached leaf can be laid out and photographed before touching the visible text.
    private final class NotebookLeaf {
        final JSONObject item;
        final int index,total,entryDirection;
        final String manuscript;
        final FrameLayout sheet=new FrameLayout(MainActivity.this);
        android.text.StaticLayout layout;
        java.util.List<NotebookPagination.Page> pages=java.util.Collections.emptyList();
        int current,bodyLeft,bodyRight,bodyTop,bodyBottom,bodyWidth,bodyHeight,photoHeight,rowHeight;
        int measuredWidth=-1,measuredHeight=-1;
        NotebookLeaf(int index,int total,JSONObject item,int direction){
            this.index=index;this.total=total;this.item=item;entryDirection=direction;
            manuscript=notebookManuscript(item);
        }
        NotebookLeaf(NotebookLeaf source,int next){
            this(source.index,source.total,source.item,0);
            layout=source.layout;pages=source.pages;current=next;
            bodyLeft=source.bodyLeft;bodyRight=source.bodyRight;bodyTop=source.bodyTop;
            bodyBottom=source.bodyBottom;bodyWidth=source.bodyWidth;bodyHeight=source.bodyHeight;
            photoHeight=source.photoHeight;rowHeight=source.rowHeight;
            measuredWidth=source.measuredWidth;measuredHeight=source.measuredHeight;
            render(0);
        }
        void measure(int w,int h){
            if(w<=dp(120)||h<=dp(100)||(w==measuredWidth&&h==measuredHeight))return;
            boolean firstMeasure=measuredWidth<0;
            int anchor=pages.isEmpty()?0:layout.getLineStart(pages.get(current).first);
            measuredWidth=w;measuredHeight=h;
            bodyLeft=Math.max(dp(47),Math.round(w*.16f));bodyRight=Math.max(dp(24),Math.round(w*.085f));
            bodyTop=Math.max(dp(36),Math.round(h*.055f));bodyBottom=Math.max(dp(80),Math.round(h*.13f));
            bodyWidth=Math.max(dp(48),w-bodyLeft-bodyRight);
            bodyHeight=Math.max(dp(20),h-bodyTop-bodyBottom);
            android.text.TextPaint ink=new android.text.TextPaint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            ink.setTypeface(notebookHandwriting());ink.setColor(Color.BLACK);
            ink.setTextSize(android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP,largeLayout()?26:21,getResources().getDisplayMetrics()));
            android.graphics.Paint.FontMetrics fm=ink.getFontMetrics();
            float natural=(float)Math.ceil(fm.descent-fm.ascent);
            rowHeight=Math.max(dp(largeLayout()?37:30),(int)Math.ceil(natural+dp(3)));
            // A minimum of two handwritten lines must fit under the first-page photo.
            photoHeight=item==null?0:Math.max(0,Math.min(Math.min(dp(largeLayout()?225:158),Math.round(bodyHeight*.30f)),bodyHeight-2*rowHeight-dp(8)));
            int photoSpace=photoHeight>0?photoHeight+dp(8):0;
            android.text.SpannableString shaped=new android.text.SpannableString(manuscript);
            int titleEnd=manuscript.indexOf('\n');if(titleEnd<0)titleEnd=manuscript.length();
            if(item!=null&&titleEnd>0){
                int paragraphEnd=Math.min(manuscript.length(),titleEnd+1);
                shaped.setSpan(new android.text.style.RelativeSizeSpan(1.38f),0,titleEnd,android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                shaped.setSpan(new android.text.style.AlignmentSpan.Standard(android.text.Layout.Alignment.ALIGN_CENTER),0,paragraphEnd,android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            layout=android.text.StaticLayout.Builder.obtain(shaped,0,shaped.length(),ink,bodyWidth)
                .setAlignment(android.text.Layout.Alignment.ALIGN_NORMAL).setIncludePad(false)
                .setLineSpacing(Math.max(0,rowHeight-natural),1f).setBreakStrategy(android.text.Layout.BREAK_STRATEGY_SIMPLE)
                .setHyphenationFrequency(android.text.Layout.HYPHENATION_FREQUENCY_NONE).build();
            int[] tops=new int[layout.getLineCount()+1];for(int i=0;i<tops.length;i++)tops[i]=layout.getLineTop(i);
            pages=NotebookPagination.split(tops,Math.max(1,bodyHeight-photoSpace),Math.max(1,bodyHeight));
            current=firstMeasure&&entryDirection<0?pages.size()-1:0;
            if(!firstMeasure)for(int i=0;i<pages.size();i++){if(layout.getLineStart(pages.get(i).first)<=anchor)current=i;else break;}
            render(0);
        }
        void render(int direction){
            if(pages.isEmpty())return;
            sheet.removeAllViews();int top=bodyTop;
            if(current==0&&photoHeight>0){
                FrameLayout picture=notebookPhoto(notebookValue(item,"photo"));
                int pictureWidth=Math.min(bodyWidth,Math.round(photoHeight*1.65f));
                FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(pictureWidth,photoHeight,Gravity.TOP|Gravity.LEFT);p.leftMargin=bodyLeft+(bodyWidth-pictureWidth)/2;p.topMargin=top;
                sheet.addView(picture,p);top+=photoHeight+dp(8);
            }
            NotebookPagination.Page page=pages.get(current);
            NotebookInk ink=new NotebookInk(layout,page.first,page.end,rowHeight,manuscript);
            FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(bodyWidth,Math.max(1,measuredHeight-bodyBottom-top),Gravity.TOP|Gravity.LEFT);p.leftMargin=bodyLeft;p.topMargin=top;sheet.addView(ink,p);
        }
        void prepare(){
            sheet.measure(View.MeasureSpec.makeMeasureSpec(measuredWidth,View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(measuredHeight,View.MeasureSpec.EXACTLY));
            sheet.layout(0,0,measuredWidth,measuredHeight);
        }
    }

    private final class NotebookReader{
        String family;
        final String account;
        final Dialog dialog;
        final NotebookPaper book;
        TextView familyName;
        boolean switching;
        boolean restorePosition;
        FrameLayout surface,left,right;
        NotebookLeaf page,target;
        NotebookCurl curl;
        android.animation.ValueAnimator animator;
        int generation,direction;
        boolean busy,dragging;
        float progress,grip;
        NotebookReader(String family,int index,int total,JSONObject item,int direction,boolean restore){
            this.family=family;this.account=personalOwner();restorePosition=restore;page=new NotebookLeaf(index,total,item,direction);
            dialog=new Dialog(MainActivity.this);dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
            book=new NotebookPaper(this);
        }
        void show(){
            LinearLayout root=column();root.setBackground(paperBackground());root.setPadding(dp(3),0,dp(3),dp(3));
            int width=getResources().getConfiguration().screenWidthDp;
            int headerHeight=Math.max(54,Math.min(180,(width-6)/4));
            FrameLayout header=new FrameLayout(MainActivity.this);
            ImageView headerArt=art.view("ui_v1/headers/family_secrets",dp(Math.min(width,1000)));headerArt.setScaleType(ImageView.ScaleType.FIT_CENTER);
            header.addView(headerArt,new FrameLayout.LayoutParams(-1,-1));
            FrameLayout close=notebookControl("×","Закрыть семейный блокнот",dialog::dismiss);
            FrameLayout.LayoutParams closeLp=new FrameLayout.LayoutParams(dp(42),dp(42),Gravity.TOP|Gravity.RIGHT);closeLp.topMargin=dp(3);closeLp.rightMargin=dp(3);header.addView(close,closeLp);
            root.addView(header,new LinearLayout.LayoutParams(-1,dp(headerHeight)));
            familyName=homeText(familyLabel(family)+" ▾",15,true);familyName.setMinHeight(dp(48));familyName.setGravity(Gravity.CENTER);click(familyName,"Сменить семью",this::pickNotebookFamily);add(root,familyName,0);refreshFamilySelector();
            root.addView(book,new LinearLayout.LayoutParams(-1,0,1));
            surface=new FrameLayout(MainActivity.this);book.addView(surface,new FrameLayout.LayoutParams(-1,-1));
            notebookPaperArt(surface);
            surface.addView(page.sheet,new FrameLayout.LayoutParams(-1,-1));
            ImageView rings=art.view("ui_v1/notebook/rings",dp(800));rings.setScaleType(ImageView.ScaleType.FIT_XY);
            FrameLayout.LayoutParams ringsLp=new FrameLayout.LayoutParams(dp(32),-1,Gravity.LEFT);ringsLp.topMargin=dp(27);ringsLp.bottomMargin=dp(30);book.addView(rings,ringsLp);
            left=notebookPageArrow(true,()->turn(-1));
            right=notebookPageArrow(false,()->turn(1));
            LinearLayout arrows=horizontal();arrows.setGravity(Gravity.CENTER);
            arrows.addView(left,new LinearLayout.LayoutParams(dp(48),dp(48)));
            LinearLayout.LayoutParams rightSlot=new LinearLayout.LayoutParams(dp(48),dp(48));rightSlot.leftMargin=dp(8);arrows.addView(right,rightSlot);
            FrameLayout.LayoutParams arrowSlot=new FrameLayout.LayoutParams(-2,-2,Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL);arrowSlot.bottomMargin=dp(22);book.addView(arrows,arrowSlot);
            book.addOnLayoutChangeListener((v,a,b,c,d,oa,ob,oc,od)->{if(dialog.isShowing())measure(c-a,d-b);});
            dialog.setContentView(root);showNotebookSheet(dialog,family);activeNotebook=this;
            book.post(()->{if(dialog.isShowing())measure(book.getWidth(),book.getHeight());});
        }
        void refreshFamilySelector(){
            if(familyName==null)return;
            familyName.setText(familyLabel(family)+" ▾");
            familyName.setVisibility(familyCloud.multiple()?View.VISIBLE:View.GONE);
            familyName.setEnabled(!switching);
        }
        void pickNotebookFamily(){
            if(switching||!dialog.isShowing()||!familyCloud.multiple())return;
            familyTask(()->familyCloud.families(),value->{
                if(!dialog.isShowing()||activeNotebook!=this)return;
                JSONArray rows=(JSONArray)value;refreshFamilySelector();
                if(rows.length()<2)return;
                Dialog picker=FamilyPicker.show(MainActivity.this,rows,new JSONArray(),family,false,false,
                    f->switchNotebookFamily(f.optString("id")),null,i->{},()->{},()->{},null,null);
                showSecondaryFamilyDialog(picker);
                if(picker.getWindow()!=null)picker.getWindow().setLayout(Math.min(dp(660),getResources().getDisplayMetrics().widthPixels-dp(24)),FamilyPicker.dialogHeight(MainActivity.this));
            });
        }
        void switchNotebookFamily(String next){
            if(next.isEmpty()||next.equals(family)||switching||!dialog.isShowing())return;
            abort();remember();switching=true;refreshFamilySelector();arrows();
            final int token=++generation;final String previous=family,owner=prefs.getString("cloud:owner","");
            final long session=familyCloud.sessionEpoch(),ui=familyUiEpoch;
            final String key=FamilySelection.positionKey(account,next);
            final int index=prefs.getInt(key,0);
            final String object=prefs.getString(key+":object",""),kind=prefs.getString(key+":kind","");
            new Thread(()->{
                try{
                    JSONObject result=(JSONObject)familyCloud.scoped(owner,session,()->{
                        JSONArray rows=familyCloud.families();familyCloud.require(rows,previous);familyCloud.require(rows,next);
                        JSONObject loaded=new JSONObject(familyCloud.call("chef_notebook_page","p_family",next,"p_index",index,"p_id",object.isEmpty()?JSONObject.NULL:object,"p_kind",kind.isEmpty()?JSONObject.NULL:kind));
                        if(loaded.optJSONObject("item")==null&&loaded.optInt("total")>0)
                            loaded=new JSONObject(familyCloud.call("chef_notebook_page","p_family",next,"p_index",0));
                        if(!loaded.has("total")||!loaded.has("index")||loaded.optInt("total",-1)<0||loaded.optInt("index",-1)<0||loaded.optInt("total")>0&&loaded.optJSONObject("item")==null)throw new java.io.IOException("Invalid notebook page");
                        familyCloud.select(next);return loaded;
                    });
                    handler.post(()->{
                        if(ui!=familyUiEpoch||session!=familyCloud.sessionEpoch()||!valid(token,owner)||activeNotebook!=this)return;
                        family=next;familySheetFamily=next;familySheetSnapshot=familyCloud.confirmedSignature();
                        page=new NotebookLeaf(result.optInt("index"),result.optInt("total"),result.optJSONObject("item"),0);
                        restorePosition=true;switching=false;mount(page);refreshFamilySelector();measure(book.getWidth(),book.getHeight());
                        clearInbox();refreshInbox();if(homeFamilyRefresh!=null)homeFamilyRefresh.run();
                    });
                }catch(Exception error){handler.post(()->{
                    if(ui!=familyUiEpoch||session!=familyCloud.sessionEpoch()||!valid(token,owner)||activeNotebook!=this)return;
                    switching=false;refreshFamilySelector();arrows();
                    if(familyCloud.familyName(previous,true).isEmpty()){dialog.dismiss();familyMessage(FamilyFailure.safe(error));}
                    else Toast.makeText(MainActivity.this,FamilyFailure.safe(error),Toast.LENGTH_LONG).show();
                });}
            },"notebook-family-switch").start();
        }
        void measure(int w,int h){
            if(w==page.measuredWidth&&h==page.measuredHeight)return;
            abort();page.measure(w,h);
            if(restorePosition&&!page.pages.isEmpty()){
                restorePosition=false;String key=FamilySelection.positionKey(account,family);
                String object=page.item==null?"":page.item.optString("id"),kind=page.item==null?"":page.item.optString("kind");
                if(object.equals(prefs.getString(key+":object",""))&&kind.equals(prefs.getString(key+":kind",""))){
                    page.current=FamilySelection.clampLeaf(prefs.getInt(key+":leaf",0),page.pages.size());page.render(0);
                }
            }
            remember();arrows();
        }
        void remember(){
            if(!account.equals(personalOwner())||!familyCloud.hasSession()||page.pages.isEmpty())return;
            String key=FamilySelection.positionKey(account,family);
            prefs.edit().putInt(key,page.index).putInt(key+":leaf",page.current).putString(key+":object",page.item==null?"":page.item.optString("id")).putString(key+":kind",page.item==null?"":page.item.optString("kind")).apply();
        }
        void arrows(){
            boolean canBack=page.current>0||page.index>0;
            boolean canNext=page.current+1<page.pages.size()||page.index+1<page.total;
            left.setEnabled(canBack&&!switching);left.setAlpha(canBack&&!switching?1f:.38f);
            right.setEnabled(canNext&&!switching);right.setAlpha(canNext&&!switching?1f:.38f);
        }
        void turn(int dir){start(dir,false,.89f);}
        void start(int dir,boolean touch,float y){
            if(switching||busy||page.pages.isEmpty()||!dialog.isShowing()||cloudBusy)return;
            int next=page.current+dir,entry=page.index+dir;
            boolean local=next>=0&&next<page.pages.size();
            if(!local&&(entry<0||entry>=page.total))return;
            busy=true;dragging=touch;direction=dir;grip=y;progress=0;
            int token=++generation;
            if(local)ready(new NotebookLeaf(page,next));
            else loadEntry(entry,token);
        }
        void loadEntry(int entry,int token){
            if(!familyCloud.hasSession()){abort();familyMessage("Войдите в семейный аккаунт.");return;}
            String owner=prefs.getString("cloud:owner",""),requestedFamily=family;long session=familyCloud.sessionEpoch(),ui=familyUiEpoch;
            // No modal progress dialog: it would cancel the pointer stream.
            new Thread(()->{
                try{
                    JSONObject result=(JSONObject)familyCloud.scoped(owner,session,()->new JSONObject(familyCloud.call("chef_notebook_page","p_family",requestedFamily,"p_index",entry)));
                    handler.post(()->{
                        if(ui!=familyUiEpoch||session!=familyCloud.sessionEpoch()||!valid(token,owner))return;
                        JSONObject item=result.optJSONObject("item");
                        if(item==null||result.optInt("index",-1)!=entry){abort();familyMessage("Запись недоступна.");return;}
                        acceptEntry(entry,result.optInt("total"),item);
                    });
                }catch(Exception error){
                    handler.post(()->{if(ui==familyUiEpoch&&session==familyCloud.sessionEpoch()&&valid(token,owner)){abort();dialog.dismiss();familyMessage(FamilyFailure.safe(error));}});
                }
            },"notebook-page").start();
        }
        boolean valid(int token,String owner){
            if(generation!=token||!dialog.isShowing())return false;
            if(!foreground||!screen.equals("home")||!familyCloud.hasSession()
                    ||!owner.equals(prefs.getString("cloud:owner",""))){abort();dialog.dismiss();return false;}
            return true;
        }
        void acceptEntry(int entry,int total,JSONObject item){
            NotebookLeaf leaf=new NotebookLeaf(entry,total,item,direction);
            leaf.measure(book.getWidth(),book.getHeight());ready(leaf);
        }
        boolean motion(){
            return android.provider.Settings.Global.getFloat(getContentResolver(),
                    android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,1f)>0
                    &&(Build.VERSION.SDK_INT<26||android.animation.ValueAnimator.areAnimatorsEnabled());
        }
        void mount(NotebookLeaf leaf){
            if(leaf.sheet.getParent()==surface)return;
            surface.removeViewAt(surface.getChildCount()-1);
            surface.addView(leaf.sheet,new FrameLayout.LayoutParams(-1,-1));
        }
        void ready(NotebookLeaf leaf){
            target=leaf;leaf.prepare();
            if(!motion()){if(!dragging)finish(true);return;}
            int w=surface.getWidth(),h=surface.getHeight();
            if(w<=0||h<=0){abort();return;}
            float scale=Math.min(1f,1600f/Math.max(w,h));
            int bw=Math.max(1,Math.round(w*scale)),bh=Math.max(1,Math.round(h*scale));
            // Paint the original parchment (including the masked lavender) once, without ink.
            android.graphics.Bitmap paper=android.graphics.Bitmap.createBitmap(bw,bh,android.graphics.Bitmap.Config.ARGB_8888);
            android.graphics.Canvas canvas=new android.graphics.Canvas(paper);
            canvas.scale(bw/(float)w,bh/(float)h);
            for(int i=0;i<surface.getChildCount()-1;i++){
                View artLayer=surface.getChildAt(i);
                canvas.save();canvas.translate(artLayer.getLeft(),artLayer.getTop());artLayer.draw(canvas);canvas.restore();
            }
            android.graphics.Bitmap face=paper.copy(android.graphics.Bitmap.Config.ARGB_8888,true);
            canvas=new android.graphics.Canvas(face);canvas.scale(bw/(float)w,bh/(float)h);
            (direction>0?page:target).sheet.draw(canvas);
            curl=new NotebookCurl(MainActivity.this,face,paper,direction<0,dp(16));
            book.addView(curl,1,new FrameLayout.LayoutParams(-1,-1));
            if(direction>0)mount(target);
            curl.position(progress,grip);
            // Wait for layout and one traversal. A delayed callback must never start another turn.
            NotebookCurl pending=curl;
            book.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener(){
                @Override public boolean onPreDraw(){
                    book.getViewTreeObserver().removeOnPreDrawListener(this);
                    if(!dragging)pending.postOnAnimation(()->{
                        if(curl==pending&&dialog.isShowing()&&!dragging&&animator==null)settle(true);
                    });
                    return true;
                }
            });
        }
        void drag(float distance,float y){
            if(!dragging)return;
            grip=y;
            // A folded edge travels roughly twice as far as the crease.
            progress=Math.min(1f,distance*(.63f+.24f*distance));
            if(curl!=null)curl.position(progress,grip);
        }
        void release(boolean commit){
            if(!dragging)return;
            dragging=false;
            if(target==null){if(!commit)abort();else progress=0;return;}
            settle(commit);
        }
        void settle(boolean commit){
            if(curl==null||!motion()){finish(commit);return;}
            float end=commit?1:0;
            animator=android.animation.ValueAnimator.ofFloat(progress,end);
            animator.setDuration(Math.max(160,Math.round((commit?1040:570)*Math.abs(end-progress))));
            animator.setInterpolator(new android.view.animation.AccelerateDecelerateInterpolator());
            animator.addUpdateListener(a->{
                progress=(Float)a.getAnimatedValue();
                curl.position(progress,grip);
            });
            animator.addListener(new android.animation.AnimatorListenerAdapter(){
                @Override public void onAnimationEnd(android.animation.Animator a){finish(commit);}
            });
            animator.start();
        }
        void abort(){
            if(animator!=null){animator.removeAllListeners();animator.removeAllUpdateListeners();animator.cancel();}
            if(busy)finish(false);
        }
        void finish(boolean commit){
            ++generation;
            if(commit){page=target;remember();}
            mount(page);
            // Drop references instead of recycling bitmaps still in the RenderThread queue.
            if(curl!=null)book.removeView(curl);
            curl=null;target=null;animator=null;busy=false;dragging=false;arrows();
        }
    }
    private static final int NOTEBOOK_PHOTO_REQUEST=218;
    private NotebookForm pendingNotebookPhoto,returnNotebookPhoto;
    private final class NotebookForm{
        final String family,id,expected,account;
        final boolean own,showAdd;
        String title,ingredients,preparation,photo;
        NotebookForm(String family,JSONObject item,boolean own,boolean showAdd){
            this.family=family;this.own=own;this.showAdd=showAdd;account=prefs.getString("cloud:owner","");
            id=item==null?java.util.UUID.randomUUID().toString():item.optString("id");
            expected=item==null?null:item.optString("updated_at",null);
            title=item==null?"":item.optString("title");ingredients=item==null||item.isNull("ingredients")?"":item.optString("ingredients");
            preparation=item==null?"":item.isNull("preparation")?item.optString("body"):item.optString("preparation");
            photo=item==null||item.isNull("photo")?"":item.optString("photo");
        }
        void back(){if(own){if(showAdd)listOwnNotes(family);else profileMyRecipesAdd();}else notebookPage(family,0,expected==null?null:id,expected==null?null:"note",0);}
        void resume(){
            if(!account.equals(prefs.getString("cloud:owner",""))||!familyCloud.hasSession())return;
            familyTask(()->familyCloud.people(family).getString("family"),value->{if(family.equals(String.valueOf(value)))show();else familyMessage("Состав семьи изменился.");});
        }
        void show(){
            LinearLayout form=column();Dialog d=reviewDialog(form,false);add(form,masterTitle(expected==null?"Новая кулинарная записка":"Редактировать записку",22),0);
            add(form,homeText("Запись доступна только участникам семьи «"+familyCommon(family)+"».",13,false),4);
            EditText name=workshopField(recipeEditorPanel(form,"Название"),"Название блюда *","Например, бабушкины пирожки",1,200);name.setText(title);
            EditText ing=workshopField(recipeEditorPanel(form,"Ингредиенты"),"По желанию","Продукты и количество",4,30000);ing.setText(ingredients);
            EditText prep=workshopField(recipeEditorPanel(form,"Приготовление"),"Текст записки *","Ваш способ приготовления или секрет",6,30000);prep.setText(preparation);
            Runnable capture=()->{title=name.getText().toString();ingredients=ing.getText().toString();preparation=prep.getText().toString();};
            final Runnable captureThis=()->{capture.run();familyDrafts.put(draftKey(account,family,id),this);};
            LinearLayout pictures=recipeEditorPanel(form,"Фотография");add(pictures,notebookPhoto(photo),3);
            // Give the preview a real height; the original master frame remains unchanged.
            pictures.getChildAt(pictures.getChildCount()-1).setLayoutParams(new LinearLayout.LayoutParams(-1,dp(152)));
            LinearLayout photoActions=horizontal();
            weight(photoActions,reviewCapsule("Выбрать фото","",false,false,()->{capture.run();pendingNotebookPhoto=this;
                try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE),NOTEBOOK_PHOTO_REQUEST);}
                catch(RuntimeException e){pendingNotebookPhoto=null;familyMessage("Не удалось открыть выбор фотографии.");}
            }));
            weight(photoActions,reviewCapsule("Убрать фото","",false,false,()->{capture.run();photo="";d.dismiss();show();}));add(pictures,photoActions,3);
            final boolean[] switchAfter={false};
            Runnable saveDraft=()->{
                capture.run();if(title.trim().isEmpty()){name.setError("Введите название");return;}if(preparation.trim().isEmpty()){prep.setError("Введите текст");return;}
                if(ingredients.trim().length()+preparation.trim().length()+40>30000){prep.setError("Сократите текст записки");return;}
                familyTask(()->familyCloud.call("chef_notebook_save","p_family",family,"p_id",id,"p_expected_updated",expected==null?JSONObject.NULL:expected,
                    "p_title",title,"p_ingredients",ingredients,"p_preparation",preparation,"p_photo",photo),value->{
                    if(!"true".equals(String.valueOf(value))){familyMessage("Запись изменена или недоступна. Ваш черновик сохранён в этой форме.");return;}
                    captureFamilyDraft=null;familyDrafts.remove(draftKey(account,family,id));d.dismiss();if(switchAfter[0]){familyMenu();return;}if(own){refreshProfileOwnNotesCount();loadOwnNote(family,id,showAdd);}else notebookPage(family,0,id,"note",0);
                });
            };
            add(form,reviewCapsule("Сохранить для семьи","note",false,false,()->{switchAfter[0]=false;saveDraft.run();}),8);
            Runnable discard=()->{captureFamilyDraft=null;familyDrafts.remove(draftKey(account,family,id));d.dismiss();};
            add(form,reviewCapsule("Сменить семью","family",false,false,()->chefAlert().setTitle("Несохранённая записка").setMessage("Семья: "+familyCommon(family)).setPositiveButton("Сохранить в «"+familyCommon(family)+"»",(x,w)->{switchAfter[0]=true;saveDraft.run();}).setNeutralButton("Не сохранять",(x,w)->{discard.run();familyMenu();}).setNegativeButton("Остаться",null).show()),4);
            add(form,reviewCapsule("Отмена","",false,false,()->chefAlert().setTitle("Несохранённая записка").setMessage("Семья: "+familyCommon(family)).setPositiveButton("Остаться",null).setNegativeButton("Не сохранять",(x,w)->{discard.run();back();}).show()),4);
            d.setCancelable(false);privateSheet(d,family);captureFamilyDraft=captureThis;
            d.setOnDismissListener(x->{if(familySheet==d)familySheet=null;if(captureFamilyDraft==captureThis){captureThis.run();captureFamilyDraft=null;}});
        }
    }

    private void listOwnNotes(String family){listOwnNotes(family,true);}
    private void listOwnNotes(String family,boolean showAdd){
        familyTask(()->new JSONArray(familyCloud.call("chef_own_notes","p_family",family)),value->{
            if(!screen.equals("profile"))return;
            JSONArray items=(JSONArray)value;
            LinearLayout content=column();Dialog dialog=reviewDialog(content,true);
            add(content,masterTitle(showAdd?"Семейные секреты":"Мои записки",22),0);
            profileOwnNotesCount(items.length());
            if(showAdd)add(content,reviewCapsule("Добавить записку","note",false,false,()->{dialog.dismiss();writeNote(family,true);}),8);
            if(items.length()==0)add(content,homeText("У вас пока нет записок.",15,false),8);
            for(int i=0;i<items.length();i++){
                JSONObject item=items.optJSONObject(i);if(item==null)continue;
                add(content,reviewCapsule(item.optString("title"),"note",false,true,()->{
                    dialog.dismiss();loadOwnNote(family,item.optString("id"),showAdd);
                }),6);
            }
            add(content,reviewCapsule("Закрыть","",false,false,dialog::dismiss),8);privateSheet(dialog,family);
        });
    }
    private void loadOwnNote(String family,String id,boolean showAdd){
        familyTask(()->new JSONArray(familyCloud.call("chef_own_notes","p_family",family,"p_id",id)).optJSONObject(0),value->{
            if(!screen.equals("profile"))return;
            JSONObject item=(JSONObject)value;
            if(item==null||!id.equals(item.optString("id"))){familyMessage("Записка недоступна.");return;}
            LinearLayout content=column();Dialog dialog=reviewDialog(content,true);
            add(content,masterTitle(item.optString("title"),22),0);
            TextView note=homeText(item.optString("body"),16,false);
            note.setTypeface(Typeface.create("serif",Typeface.ITALIC));add(content,note,10);
            if(!item.isNull("photo")&&!item.optString("photo").isEmpty()){
                FrameLayout picture=notebookPhoto(item.optString("photo"));content.addView(picture,new LinearLayout.LayoutParams(-1,dp(152)));
            }
            if(!item.isNull("updated_at")&&!item.optString("updated_at").isEmpty())
                add(content,reviewCapsule("Редактировать записку","note",false,false,()->{dialog.dismiss();openNotebookForm(family,item,true,showAdd);}),5);
            add(content,reviewCapsule("Отправить участнику семьи","share",false,true,()->{
                dialog.dismiss();pickRecipient(family,"note",id);
            }),10);
            add(content,reviewCapsule("Удалить","",false,false,()->{
                dialog.dismiss();
                LinearLayout confirm=column();Dialog question=reviewDialog(confirm,true);
                add(confirm,masterTitle("Удалить записку?",22),0);
                add(confirm,homeText("Записка будет удалена из семейной книги и станет недоступна всем участникам.",15,false),8);
                add(confirm,reviewCapsule("Удалить","",false,false,()->{
                    question.dismiss();
                    familyTask(()->familyCloud.call("chef_delete_own_note","p_family",family,"p_id",id),result->{
                        if("true".equals(String.valueOf(result)))listOwnNotes(family,showAdd);
                        else familyMessage("Записка уже удалена или недоступна.");
                    });
                }),8);
                add(confirm,reviewCapsule("Отмена","",false,false,()->{question.dismiss();loadOwnNote(family,id,showAdd);}),6);
                privateSheet(question,family);
            }),6);
            add(content,reviewCapsule("Назад","",false,false,()->{dialog.dismiss();listOwnNotes(family,showAdd);}),6);
            privateSheet(dialog,family);
        });
    }
    private void listBook(String family){
        familyTask(()->familyCloud.book(family),value->{
            JSONArray items=(JSONArray)value;
            LinearLayout content=column();Dialog dialog=reviewDialog(content,true);
            add(content,masterTitle("Семейные секреты",22),0);
            add(content,reviewCapsule("Добавить записку","note",false,false,()->{dialog.dismiss();writeNote(family);}),8);
            if(items.length()==0)add(content,homeText("Здесь пока нет записей.",15,false),8);
            for(int i=0;i<items.length();i++){
                JSONObject item=items.optJSONObject(i);String kind=item.optString("kind");
                add(content,reviewCapsule(item.optString("title"),kind.equals("note")?"note":"catalog",false,true,()->{
                    dialog.dismiss();loadFamilyItem(family,kind,item.optString("id"));
                }),6);
            }
            add(content,reviewCapsule("Закрыть","",false,false,dialog::dismiss),8);privateSheet(dialog,family);
        });
    }
    private void loadFamilyItem(String family,String kind,String id){
        familyTask(()->new JSONArray(familyCloud.call("chef_book","p_family",family,"p_kind",kind,"p_id",id)).optJSONObject(0),
            value->showFamilyItem(family,(JSONObject)value,null));
    }
    private void showFamilyItem(String family,JSONObject item,String delivery){
        if(item==null||item.isNull("body")||item.optString("body").trim().isEmpty()){familyMessage("Запись недоступна.");return;}
        LinearLayout content=column();Dialog dialog=reviewDialog(content,true);
        add(content,masterTitle(item.optString("title"),22),0);
        add(content,homeText("Семья: "+familyLabel(family)+(familyLabel(family).equals(familyCommon(family))?"":" · "+familyCommon(family)),13,false),3);
        TextView text=homeText(item.optString("body").replaceAll("(?m)^#{1,6} +",""),16,false);
        if("note".equals(item.optString("kind")))text.setTypeface(Typeface.create("serif",Typeface.ITALIC));
        add(content,text,10);
        add(content,reviewCapsule("Отправить участнику семьи","share",false,true,()->{
            dialog.dismiss();pickRecipient(family,item.optString("kind"),item.optString("id"));
        }),10);
        add(content,reviewCapsule("Закрыть","",false,false,dialog::dismiss),6);
        privateSheet(dialog,family);
        if(delivery!=null)acknowledgeAfterLayout(text,delivery);
    }
    private void writeNote(String family){writeNote(family,false);}
    private void writeNote(String family,boolean own){writeNote(family,own,true);}
    private void writeNote(String family,boolean own,boolean showAdd){
        openNotebookForm(family,null,own,showAdd);
    }
    private void openNotebookForm(String family,JSONObject item,boolean own,boolean showAdd){
        NotebookForm draft=null;String account=personalOwner();
        if(item!=null)draft=familyDrafts.get(draftKey(account,family,item.optString("id")));
        else for(NotebookForm f:familyDrafts.values())if(f.expected==null&&f.account.equals(account)&&f.family.equals(family)){draft=f;break;}
        if(draft!=null){draft.resume();return;}new NotebookForm(family,item,own,showAdd).show();
    }

    private void attachInbox(){
        inboxSlot=column();inboxSlot.setVisibility(View.GONE);add(body,inboxSlot,7);
        refreshInbox();
    }
    private void showHome11(){
        chooseHomeRecipes();
        if(!homeRecipes.isEmpty())home11Featured(homeRecipes.get(0));
        attachInbox();
        JSONObject resume=latestCookingRecipe();
        if(resume!=null)homeCooking(resume);
        homeActiveTimers12();
        home11Heading("Категории рецептов",false);
        String[] titles={"Первые\nблюда","Основные\nблюда","Салаты","Выпечка","Десерты","Все\nкатегории"};
        String[] cats={"Супы","Основные блюда","Салаты","Выпечка","Десерты",""};
        String[] pics={"categories/soups","categories/main_dishes","categories/salads","categories/baking","categories/desserts","kitchen/cookbook"};
        for(int start=0;start<6;start+=3){
            LinearLayout row=horizontal();row.setGravity(Gravity.TOP);
            for(int i=start;i<start+3;i++){
                final String category=cats[i];
                weight(row,home11Tile(titles[i],pics[i],()->{if(category.isEmpty())navigate("categories");else showCategory(category,false);},largeLayout()?77:52,false));
            }add(body,row,4);
        }
        home11Family();home11Suggestions();
        String[] labels={"Таймеры","Список\nпокупок","Продукты\nдома","Калькулятор\nрецептов"};
        String[] icons={"timer","shopping","pantry","calculator"};
        Runnable[] actions={()->navigate("timers"),()->navigate("shopping"),()->navigate("pantry"),this::calculatorPicker};
        LinearLayout quick=horizontal();quick.setGravity(Gravity.TOP);
        int iconHeight=largeLayout()?62:Math.min(44,Math.max(30,homeWidth()/8));
        for(int i=0;i<4;i++){
            LinearLayout.LayoutParams cell=new LinearLayout.LayoutParams(0,-2,1);cell.leftMargin=dp(2);cell.rightMargin=dp(2);
            quick.addView(home11Tile(labels[i],"ui_v1/icons/"+icons[i],actions[i],iconHeight,true),cell);
        }
        add(body,quick,7);
        ImageView footer=home11Art("decor/footer_divider",homeWidth());footer.setScaleType(ImageView.ScaleType.FIT_CENTER);
        body.addView(footer,new LinearLayout.LayoutParams(-1,dp(Math.max(28,homeWidth()/8f))));
    }

    private String homeTimerCount(int n){
        int last=n%10, lastTwo=n%100;
        if(lastTwo>=11&&lastTwo<=14)return n+" активных таймеров";
        if(last==1)return n+" активный таймер";
        if(last>=2&&last<=4)return n+" активных таймера";
        return n+" активных таймеров";
    }

    private ProgressBar homeTimerTrack(){
        ProgressBar bar=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        GradientDrawable base=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xffd8be90,0xffffedcb});
        base.setCornerRadius(dp(7));base.setStroke(dp(1),0xffcfb47d);
        GradientDrawable fill=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xffb5c45b,0xff75892f});
        fill.setCornerRadius(dp(7));fill.setStroke(dp(1),0xff798a37);
        android.graphics.drawable.ClipDrawable clip=new android.graphics.drawable.ClipDrawable(fill,Gravity.LEFT,android.graphics.drawable.ClipDrawable.HORIZONTAL);
        android.graphics.drawable.LayerDrawable layers=new android.graphics.drawable.LayerDrawable(new android.graphics.drawable.Drawable[]{base,clip});
        layers.setId(0,android.R.id.background);layers.setId(1,android.R.id.progress);
        bar.setProgressDrawable(layers);bar.setProgressTintList(null);bar.setProgressBackgroundTintList(null);
        bar.setMax(10000);bar.setProgress(0);return bar;
    }

    private void homeActiveTimers12(){
        if(!uiV12())return;
        boolean wide=largeLayout();
        LinearLayout panel=column();masterCard(panel,7,8);
        panel.setTag("gnome-home-active-timers");
        panel.setVisibility(View.GONE);
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
        int width=homeWidth()-14;
        int artWidth=Math.round(width*.30f);
        ImageView timerArt=art.view("ui_v12/decor/timer_main_art",dp(artWidth*2));
        timerArt.setScaleType(ImageView.ScaleType.FIT_CENTER);
        row.addView(timerArt,new LinearLayout.LayoutParams(dp(artWidth),-1));
        LinearLayout copy=column();copy.setGravity(Gravity.CENTER_HORIZONTAL);
        int right=width-artWidth;
        int hat=Math.round(right*.096f), leaf=Math.round(right*.212f);
        LinearLayout headingRow=horizontal();headingRow.setGravity(Gravity.CENTER);
        ImageView sprig=art.view("ui_v12/decor/profile_family_olive_left",dp(leaf*2));
        sprig.setScaleType(ImageView.ScaleType.FIT_CENTER);
        headingRow.addView(sprig,new LinearLayout.LayoutParams(dp(leaf),dp(leaf*.72f)));
        LinearLayout group=horizontal();group.setGravity(Gravity.CENTER);
        group.addView(home11Art("icons/chef_hat",hat),new LinearLayout.LayoutParams(dp(hat),dp(hat)));
        TextView heading=masterTitle("Таймеры",Math.round(right*.105f));
        heading.setPadding(dp(6),0,0,0);heading.setMaxLines(1);heading.setHorizontallyScrolling(false);
        if(Build.VERSION.SDK_INT>=26)heading.setAutoSizeTextTypeUniformWithConfiguration(14,Math.round(right*.105f),1,android.util.TypedValue.COMPLEX_UNIT_DIP);
        group.addView(heading,new LinearLayout.LayoutParams(-2,dp(leaf*.68f)));
        headingRow.addView(group,new LinearLayout.LayoutParams(0,-2,1));
        ImageView olive=art.view("ui_v12/decor/timer_olive_corner",dp(leaf*2));
        olive.setScaleType(ImageView.ScaleType.FIT_CENTER);
        headingRow.addView(olive,new LinearLayout.LayoutParams(dp(leaf),dp(leaf*.72f)));
        add(copy,headingRow,0);
        int ribbonWidth=Math.round(right*.76f);
        TextView count=masterTitle("",Math.round(right*.063f));
        int ribbon=getResources().getIdentifier("chef087_parchment_ribbon","drawable",getPackageName());
        if(ribbon!=0)count.setBackgroundResource(ribbon);
        count.setPadding(dp(ribbonWidth*.085f),0,dp(ribbonWidth*.085f),dp(2));
        count.setMaxLines(1);count.setHorizontallyScrolling(false);
        if(Build.VERSION.SDK_INT>=26)count.setAutoSizeTextTypeUniformWithConfiguration(9,Math.round(right*.063f),1,android.util.TypedValue.COMPLEX_UNIT_DIP);
        copy.addView(count,new LinearLayout.LayoutParams(dp(ribbonWidth),dp(ribbonWidth*.205f)));

        final int previewCount=2;
        LinearLayout[] previews=new LinearLayout[previewCount];
        FrameLayout[] pictures=new FrameLayout[previewCount];
        TextView[] titles=new TextView[previewCount],times=new TextView[previewCount];
        ProgressBar[] tracks=new ProgressBar[previewCount];
        String[] displayed=new String[previewCount];
        int pictureSize=Math.round(right*.155f);
        LinearLayout lower=horizontal();lower.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout list=column();
        lower.addView(list,new LinearLayout.LayoutParams(0,-2,1));
        for(int i=0;i<previewCount;i++){
            final int index=i;
            LinearLayout preview=column();preview.setMinimumHeight(dp(48));previews[i]=preview;
            if(i>0){View divider=new View(this);divider.setBackgroundColor(0xffc7aa72);preview.addView(divider,new LinearLayout.LayoutParams(-1,dp(1)));}
            LinearLayout item=horizontal();item.setGravity(Gravity.CENTER_VERTICAL);
            FrameLayout icon=new FrameLayout(this);pictures[i]=icon;
            item.addView(icon,new LinearLayout.LayoutParams(dp(pictureSize),dp(pictureSize)));
            LinearLayout data=column();data.setPadding(dp(6),0,0,0);
            LinearLayout line=horizontal();line.setGravity(Gravity.CENTER_VERTICAL);
            TextView title=new TextView(this){
                @Override protected void onMeasure(int w,int h){
                    int available=MeasureSpec.getSize(w);
                    float size=dp(right*.054f);
                    if(available>0){
                        android.text.TextPaint paint=new android.text.TextPaint(getPaint());
                        paint.setTextSize(size);
                        float longest=1;
                        for(String word:getText().toString().split("\\s+"))longest=Math.max(longest,paint.measureText(word));
                        size=Math.min(size,size*(available-2)/longest);
                    }
                    setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX,Math.max(dp(9),size));
                    super.onMeasure(w,h);
                }
            };
            title.setIncludeFontPadding(false);title.setTextColor(0xff48311f);
            title.setTypeface(Typeface.create("serif",Typeface.BOLD));
            title.setHyphenationFrequency(android.text.Layout.HYPHENATION_FREQUENCY_NONE);
            title.setMaxLines(4);title.setEllipsize(TextUtils.TruncateAt.END);titles[i]=title;
            line.addView(title,new LinearLayout.LayoutParams(0,-2,1));
            TextView clock=masterTitle("",wide?23:15);
            clock.setTypeface(Typeface.create("serif",Typeface.BOLD));clock.setMaxLines(1);clock.setHorizontallyScrolling(false);times[i]=clock;
            LinearLayout timeBox=horizontal();timeBox.setGravity(Gravity.CENTER);
            GradientDrawable plate=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xfffff9e9,0xffffedc6});
            plate.setStroke(dp(1),0xffdcb87c);plate.setCornerRadius(dp(right*.029f));
            timeBox.setBackground(plate);timeBox.setElevation(dp(1.5f));
            timeBox.setPadding(dp(3),0,dp(3),0);
            ImageView dial=art.view("ui_v12/icons/icon_timer_small",dp(72));
            dial.setScaleType(ImageView.ScaleType.FIT_CENTER);
            timeBox.addView(dial,new LinearLayout.LayoutParams(dp(right*.061f),dp(right*.061f)));
            if(Build.VERSION.SDK_INT>=26)clock.setAutoSizeTextTypeUniformWithConfiguration(8,Math.round(right*.069f),1,android.util.TypedValue.COMPLEX_UNIT_DIP);
            timeBox.addView(clock,new LinearLayout.LayoutParams(0,-1,1));
            LinearLayout.LayoutParams tp=new LinearLayout.LayoutParams(dp(right*.294f),dp(right*.103f));tp.leftMargin=dp(3);
            line.addView(timeBox,tp);
            add(data,line,0);
            ProgressBar track=homeTimerTrack();tracks[i]=track;
            LinearLayout.LayoutParams tr=new LinearLayout.LayoutParams(-1,dp(right*.031f));tr.topMargin=dp(5);tr.bottomMargin=dp(2);data.addView(track,tr);
            item.addView(data,new LinearLayout.LayoutParams(0,-2,1));add(preview,item,5);
            preview.setPadding(0,0,0,dp(4));add(list,preview,3);
            click(preview,"Продолжить приготовление",()->{
                String key=displayed[index];
                if(key!=null)openTimerDestination(key,TimerAlarm.token(prefs,key));
            });
        }
        TextView more=homeText("",wide?14:11,false);more.setGravity(Gravity.CENTER);more.setTextColor(MUTED);add(list,more,0);click(more,"Все таймеры",()->navigate("timers"));
        add(copy,lower,0);
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        add(panel,row,0);add(body,panel,7);
        Runnable refresh=()->{
            List<String> active=new ArrayList<>();
            for(TimerAlarm.Entry entry:TimerAlarm.list(this))active.add(entry.key);

            panel.setVisibility(active.isEmpty()?View.GONE:View.VISIBLE);
            if(active.isEmpty())return;
            updateLabel(count,homeTimerCount(active.size()));
            for(int i=0;i<previewCount;i++){
                if(i>=active.size()){previews[i].setVisibility(View.GONE);displayed[i]=null;continue;}
                String key=active.get(i);long left=timers.remaining(key);
                previews[i].setVisibility(View.VISIBLE);
                if(!key.equals(displayed[i])){
                    pictures[i].removeAllViews();
                    JSONObject dish=findRecipe(prefs.getInt("timer:recipe:"+key,-1));
                    ImageView pic=dish!=null?photo(dish,pictureSize*2):art.view("ui_v12/icons/icon_timer_small",dp(pictureSize*2));
                    if(dish!=null){GradientDrawable frame=new GradientDrawable();frame.setColor(0xfff4dfb8);frame.setCornerRadius(dp(7));pic.setBackground(frame);pic.setClipToOutline(true);}
                    pictures[i].addView(pic,new FrameLayout.LayoutParams(-1,-1));displayed[i]=key;
                }
                JSONObject dish=findRecipe(prefs.getInt("timer:recipe:"+key,-1));
                String label=prefs.getString("timer:label:"+key,"Кухонный таймер");
                String name=dish==null?label:homeRecipeTitle(dish);
                updateLabel(titles[i],(timers.paused(key)?"Пауза · ":left<=0?"Время вышло · ":"")+name);
                String value=fmt((left+999)/1000);
                if(value.length()!=times[i].length()){
                    View box=(View)times[i].getParent();
                    android.view.ViewGroup.LayoutParams lp=box.getLayoutParams();
                    lp.width=dp(right*(value.length()>5?.365f:.294f));
                    box.setLayoutParams(lp);
                }
                updateLabel(times[i],value);
                tracks[i].setProgress(timers.progress(key,left));
                previews[i].setContentDescription((dish==null?name:dish.optString("title",name))+", "+label+", "+(timers.paused(key)?"пауза, ":"")+times[i].getText());
            }
            more.setVisibility(active.size()>previewCount?View.VISIBLE:View.GONE);
            if(active.size()>previewCount)updateLabel(more,"Ещё "+(active.size()-previewCount)+" · Все таймеры");
        };
        clocks.add(refresh);refresh.run();
    }

    private void showQuietKitchen(){
        LinearLayout content=column();Dialog dialog=reviewDialog(content,true);
        content.setGravity(Gravity.CENTER_HORIZONTAL);
        ImageView reader=art.view("chef_guide/book",dp(250));
        content.addView(reader,new LinearLayout.LayoutParams(-1,dp(Math.min(224,getResources().getConfiguration().screenHeightDp/3))));
        TextView heading=recipeHeading("Что сегодня приготовим?",largeLayout()?28:22,Typeface.BOLD_ITALIC);
        heading.setGravity(Gravity.CENTER);add(content,heading,6);
        TextView message=recipePageText("Сейчас вы ничего не готовите. Загляните в книгу и выберите блюдо по душе.",16,Typeface.NORMAL,RECIPE_INK);
        message.setGravity(Gravity.CENTER);message.setPadding(dp(8),0,dp(8),0);add(content,message,8);
        add(content,reviewCapsule("Открыть рецепты","",true,false,()->{
            dialog.dismiss();catalogPageFromCatalog=false;showCategory("",false);
        }),14);
        add(content,recipePageLink("Закрыть","",dialog::dismiss),1);
        showReviewDialog(dialog);
    }
    private final Set<String> dismissedBells=new HashSet<>();
    private String previousTimerScreen,previousTimerKey;
    private int previousTimerY;
    private long lastBellTap=-1000;
    private void openLivePage(TimerAlarm.Entry e){
        openTimerDestination(e.key,e.id);
    }
    private boolean backFromTimers(){
        if(!screen.equals("timers")||previousTimerScreen==null)return false;
        String old=previousTimerScreen;previousTimerScreen=null;timerKey=previousTimerKey;
        screen=old;render();ScrollView target=scroll;int y=previousTimerY;
        target.post(()->{if(scroll==target)target.scrollTo(0,y);});
        return true;
    }
    private void silence(TimerAlarm.Entry e){
        long now=SystemClock.uptimeMillis();
        if(now-lastBellTap<350||!TimerAlarm.valid(prefs,e.key,e.id))return;
        lastBellTap=now;timers.acknowledge(e.key);
    }
    private View liveBanner(TimerAlarm.Entry e,int count){
        FrameLayout rim=new FrameLayout(this);rim.setBackground(timerPageFrame(false));
        rim.setElevation(dp(6));rim.setPadding(dp(5),dp(5),dp(5),dp(5));
        LinearLayout row=horizontal();row.setBackground(timerPagePaper(false));row.setPadding(dp(4),dp(4),dp(4),dp(4));
        rim.addView(row,new FrameLayout.LayoutParams(-1,-2));
        ImageView gold=new ImageView(this);gold.setImageBitmap(LiveClock.cell(this,3));
        int side=dp(homeWidth()<360?48:58);
        row.addView(gold,new LinearLayout.LayoutParams(side,side));
        LinearLayout copy=column();copy.setGravity(Gravity.CENTER);
        TextView title=timerPageText("Время вышло!"+(count>1?" ("+count+")":""),homeWidth()<360?17:20,Typeface.BOLD,0xff96361a);
        title.setGravity(Gravity.CENTER);add(copy,title,0);
        ImageView leaf=art.view("decor/olive",dp(60));copy.addView(leaf,new LinearLayout.LayoutParams(-1,dp(12)));
        TextView dish=timerPageText(e.title,15,Typeface.BOLD,0xff553019);
        dish.setGravity(Gravity.CENTER);dish.setMaxLines(2);dish.setEllipsize(TextUtils.TruncateAt.END);add(copy,dish,0);
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        click(copy,"Открыть таймер "+e.title+" "+e.label,()->{dismissedBells.add(e.id);openLivePage(e);});
        float[] down={0};
        copy.setOnTouchListener((v,event)->{
            if(event.getActionMasked()==MotionEvent.ACTION_DOWN)down[0]=event.getRawX();
            if(event.getActionMasked()==MotionEvent.ACTION_UP&&Math.abs(event.getRawX()-down[0])>dp(40)){
                v.setPressed(false);dismissedBells.add(e.id);rim.setVisibility(View.GONE);return true;
            }
            return false;
        });
        ImageView confirm=new ImageView(this);confirm.setImageBitmap(LiveClock.cell(this,4));
        click(confirm,"Выключить звонок "+e.title,()->{silence(e);rim.setVisibility(View.GONE);});
        row.addView(confirm,new LinearLayout.LayoutParams(dp(56),dp(56)));
        return rim;
    }
    private void bindLive(final LinearLayout item,TextView label){
        View hat=item.getChildAt(0);
        LiveClock lcd=new LiveClock(this);lcd.setVisibility(View.GONE);
        item.addView(lcd,0,new LinearLayout.LayoutParams(-1,dp(30)));item.setMinimumHeight(dp(48));
        label.setSingleLine(true);label.setEllipsize(TextUtils.TruncateAt.END);
        FrameLayout host=findViewById(android.R.id.content);
        final View[] banner={null};final String[] last={""};final long[] next={0};
        item.setOnClickListener(v->{
            if(SystemClock.uptimeMillis()-lastBellTap<350)return;
            openCentralCooking();
        });
        Runnable update=()->{
            long now=SystemClock.elapsedRealtime();
            if(now<next[0])return;
            next[0]=now+450;
            List<TimerAlarm.Entry> all=TimerAlarm.list(this);
            TimerAlarm.Entry e=all.isEmpty()?null:all.get(0);
            if(e!=null)lcd.bind(e,all.size());
            int ringing=0;for(TimerAlarm.Entry t:all)if(t.state==0)ringing++;
            boolean show=ringing>0&&LiveRules.banner(screen)&&!dismissedBells.contains(e.id);
            String signature=e==null?"none":e.id+"/"+e.state+"/"+show+"/"+ringing+"/"+all.size();
            if(signature.equals(last[0]))return;
            last[0]=signature;
            hat.setVisibility(e==null?View.VISIBLE:View.GONE);lcd.setVisibility(e==null?View.GONE:View.VISIBLE);
            String action=e==null||e.state>1?"Готовим":"Готово";
            boolean fullAlarm=e!=null&&e.state<=1;
            // Expired timers still use the full-height bell; tapping navigates, never silences it.
            label.setText(action);
            // Give the alarm the exact space of the ordinary icon and caption.
            label.measure(View.MeasureSpec.makeMeasureSpec(0,View.MeasureSpec.UNSPECIFIED),
                    View.MeasureSpec.makeMeasureSpec(0,View.MeasureSpec.UNSPECIFIED));
            LinearLayout.LayoutParams captionSlot=(LinearLayout.LayoutParams)label.getLayoutParams();
            int clockHeight=dp(30)+(fullAlarm?label.getMeasuredHeight()+captionSlot.topMargin+captionSlot.bottomMargin:0);
            label.setVisibility(fullAlarm?View.GONE:View.VISIBLE);
            LinearLayout.LayoutParams clockSlot=(LinearLayout.LayoutParams)lcd.getLayoutParams();
            if(clockSlot.height!=clockHeight){clockSlot.height=clockHeight;lcd.setLayoutParams(clockSlot);}
            item.setContentDescription(e==null?"Готовим":(cookingList().size()>1?"Открыть таймеры":"Готовим")+", "+e.title+", "+e.label+", "+all.size());
            if(banner[0]!=null){host.removeView(banner[0]);banner[0]=null;}
            if(ringing>0)TimerAlarm.sync(this);
            if(show){
                View v=liveBanner(e,ringing);banner[0]=v;
                FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(Math.min(dp(480),dp(homeWidth())), -2, Gravity.TOP|Gravity.CENTER_HORIZONTAL);
                lp.setMargins(dp(8),dp(6)+shell.getPaddingTop(),dp(8),0);
                host.addView(v,lp);
                v.post(()->{if(v.getParent()==host){lp.topMargin=dp(6)+shell.getPaddingTop();v.setLayoutParams(lp);}});
            }
        };
        clocks.add(update);update.run();
    }
    private View masterNavigation(){
        LinearLayout nav=horizontal();nav.setBackground(bg(0xfffff5df,EDGE));nav.setPadding(dp(3),dp(4),dp(3),dp(4));
        String[] labels={"Главная","Рецепты","Готовим","План","Профиль"};
        String[] icons={"home","recipes","cook","plan","profile"};
        final int activeSection=NavigationSection.activeIndex(screen,shoppingReturnScreen);
        for(int i=0;i<5;i++){
            final int index=i;
            LinearLayout item=column();item.setGravity(Gravity.CENTER);item.setPadding(dp(2),dp(4),dp(2),dp(4));
            boolean current=activeSection==i;
            item.setSelected(current);
            if(current)item.setBackground(bg(OLIVE,0));
            item.addView(art.view("ui_v1/icons/"+icons[i],dp(64)),new LinearLayout.LayoutParams(dp(30),dp(30)));
            TextView label=homeText(labels[i],12,true);label.setGravity(Gravity.CENTER);label.setTextColor(current?Color.WHITE:INK);add(item,label,2);
            click(item,labels[i],()->{
                switch(index){
                    case 0:navigate("home");break;
                    case 1:showCategory("",false);break;
                    case 2:openCentralCooking();break;
                    case 3:navigate("plan");break;
                    default:navigate("profile");
                }
            });
            if(index==2)bindLive(item,label);
            nav.addView(item,new LinearLayout.LayoutParams(0,-2,1));
        }return nav;
    }

    private static final String[][] CATEGORY_TILES={
        {"Блины и оладьи","breakfast"},{"Чай и напитки","drinks"},{"Выпечка","baking","Выпечка"},
        {"Основные блюда","main_dishes"},{"Супы","soups"},{"Салаты","salads"},{"Мясные блюда","meat"},
        {"Рыба и морепродукты","seafood"},{"Паста и лапша","pasta"},{"Десерты","desserts"},
        {"Аэрогриль","air_fryer"},{"Хлебопечка","bread_maker"},
        {"Пароварка","steamer"},{"Тестомес","mixer"},{"Духовка","oven"},{"Сковорода","frying_pan"}
    };

    private boolean matchesCategory(JSONObject recipe,String category) {
        String actual=recipe.optString("category");
        if (category.equals(actual)) return true;
        String title=pantryKey(recipe.optString("title"));
        if (category.equals("Блины и оладьи"))
            return title.matches("(?:.* )?(?:блин|олад|панкейк).*");
        if (category.equals("Чай и напитки"))
            return actual.equals("Напитки")||title.matches("(?:.* )?(?:чай|лимонад|компот|морс).*");
        if (Arrays.asList("Аэрогриль","Хлебопечка","Пароварка","Тестомес","Духовка","Сковорода").contains(category)) {
            if (category.equals(equipment(recipe))) return true;
            String stem=pantryKey(category);
            if (category.equals("Сковорода")) stem="сковород";
            else if (category.equals("Пароварка")) stem="паровар";
            else if (category.equals("Духовка")) stem="духовк";
            if (title.contains(stem)) return true;
            JSONArray groups=recipe.optJSONArray("groups");
            for (int i=0;groups!=null&&i<groups.length();i++) {
                JSONObject group=groups.optJSONObject(i);
                if (group!=null && pantryKey(group.optString("title")).contains(stem)) return true;
            }
        }
        if (category.equals("Мясные блюда") || category.equals("Рыба и морепродукты")) {
            JSONArray ingredients=recipe.optJSONArray("ingredients");
            if (ingredients==null) return false;
            for (int i=0;i<ingredients.length();i++) {
                JSONObject ingredient=ingredients.optJSONObject(i);
                if (ingredient==null) continue;
                String art=Art.ingredient(ingredient.optString("name"));
                if (category.equals("Мясные блюда") && Arrays.asList("ingredients/beef","ingredients/pork","ingredients/chicken").contains(art)) return true;
                if (category.equals("Рыба и морепродукты") && Arrays.asList("ingredients/fish","ingredients/shrimp","product_icons/crab_sticks","product_icons/roe").contains(art)) return true;
            }
        }
        return false;
    }

    private final CategoriesPageRules.State categoriesState=new CategoriesPageRules.State();
    private int categoriesPreviousSoftInput=-1;
    private void showCategories() {
        catalogPageIndex();
        final ScrollView owner=scroll;
        final int y=categoriesState.scrollY;
        new CategoriesPage(this,art,homeWidth()-2,categoriesState,catalogPageEntries,match->{
            categoriesState.open(categoriesState.query,owner.getScrollY());
            catalogPageResetAdvanced();favoritesOnly=false;fastFilter=false;
            query=match.catalogQuery;categoryFilter=match.tile.category;navigate("catalog");
        }).attach(body);
        owner.addOnLayoutChangeListener(new View.OnLayoutChangeListener(){
            @Override public void onLayoutChange(View v,int left,int top,int right,int bottom,int ol,int ot,int oright,int ob){
                owner.removeOnLayoutChangeListener(this);
                if(scroll!=owner||!screen.equals("categories"))return;
                owner.scrollTo(0,y);categoriesState.scrollY=owner.getScrollY();
                owner.setOnScrollChangeListener((view,x,next,oldX,oldY)->{
                    if(scroll==owner&&screen.equals("categories"))categoriesState.scrollY=next;
                });
            }
        });
    }

    private void homeDivider(LinearLayout target,boolean lower) {
        FrameLayout band=new FrameLayout(this);
        if (art.ready()) band.addView(art.view("decor/divider_heart",dp(250)),
                new FrameLayout.LayoutParams(dp(228),dp(62),Gravity.CENTER));
        LinearLayout.LayoutParams spacing=new LinearLayout.LayoutParams(-1,dp(29));
        if (lower) spacing.topMargin=dp(8);
        target.addView(band,spacing);
    }

    private void homeFilters() {
        String[] names=new String[CATEGORY_TILES.length+1];
        names[0]="Все";
        for (int i=0;i<CATEGORY_TILES.length;i++) names[i+1]=CATEGORY_TILES[i][0];
        chefAlert().setTitle("Фильтры рецептов").setItems(names,(dialog,index)->{
            if (index==0) showCategory("",false);
            else {
                String[] tile=CATEGORY_TILES[index-1];
                showCategory(tile.length==3?tile[2]:tile[0],false);
            }
        }).show();
    }

    private TextView homeText(String label,int size,boolean heading) {
        TextView view=text(label,size,heading);
        view.setIncludeFontPadding(false);
        view.setLineSpacing(0,1);
        return view;
    }

    private void addIcon(LinearLayout row,String name,int color,int size) {
        row.addView(new LineIcon(this,name,color),new LinearLayout.LayoutParams(dp(size),dp(size)));
    }

    private int homeWidth() {
        return Math.min(840,getResources().getConfiguration().screenWidthDp)-18;
    }

    private String homeRecipeTitle(JSONObject recipe) {
        switch (recipe.optInt("id")) {
            case 3:return "Куриная грудка с черносливом";
            case 4:return "Куриные рулетики";
            case 5:return "Ленивые хачапури";
            case 7:return "Свинина в аэрогриле";
            case 8:return "Цельнозерновой хлеб";
            default:return shortTitle(recipe);
        }
    }

    private String knownRecipeTime(JSONObject recipe) {
        int minutes=prefs.getInt("duration:"+recipe.optInt("id"),0);
        if(hasMethodGroups(recipe)){String duration=RecipeMethodGroups.duration(recipe,selectedMethods(recipe),logicalSteps(recipe));return duration.isEmpty()?(MethodDialogRules.nativeGroups(recipe)?"—":recipe.optString("cookingTime","—")):duration;}
        if (minutes>0) return human(minutes*60L);
        return recipe.optString("cookingTime","—");
    }

    private void editRecipeTime(JSONObject recipe) {
        String key="duration:"+recipe.optInt("id");
        EditText value=new EditText(this);
        value.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);
        value.setHint("Время приготовления, мин");
        if (prefs.contains(key)) value.setText(String.valueOf(prefs.getInt(key,0)));
        AlertDialog dialog=chefAlert().setTitle("Время приготовления").setView(value)
                .setNegativeButton("Отмена",null).setPositiveButton("Сохранить",null).create();
        dialog.setOnShowListener(v->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(clicked->{
            int minutes=durationMinutes(value);
            if (minutes==0) return;
            prefs.edit().putInt(key,minutes).apply();
            dialog.dismiss();renderAtSameScroll();
        }));
        dialog.show();
    }

    private int durationMinutes(EditText value) {
        try {
            int minutes=Integer.parseInt(value.getText().toString().trim());
            if (minutes>0 && minutes<=10080) return minutes;
        } catch(NumberFormatException ignored){}
        value.setError("Укажи время от 1 до 10 080 мин");
        return 0;
    }

    private void showHomeHero(FrameLayout slot,JSONObject featured) {
        int width=homeWidth();
        int height=Math.max(152,Math.round(width/2.42f));
        FrameLayout hero=new FrameLayout(this);
        hero.setBackground(bg(EDGE,0));hero.setClipToOutline(true);
        hero.addView(photo(featured,width),new FrameLayout.LayoutParams(-1,-1));
        View shade=new View(this);
        shade.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0xe32d2417,0xb02d2417,0x1e2d2417,0x002d2417}));
        hero.addView(shade,new FrameLayout.LayoutParams(-1,-1));
        if (art.ready()) hero.addView(art.view("decor/daisies",dp(51)),
                new FrameLayout.LayoutParams(dp(41),dp(65),Gravity.BOTTOM|Gravity.LEFT));
        LinearLayout copy=column();
        copy.setPadding(dp(18),dp(8),dp(2),dp(9));
        copy.setGravity(Gravity.CENTER_VERTICAL|Gravity.LEFT);
        LinearLayout tag=horizontal();tag.setPadding(dp(6),dp(4),dp(7),dp(4));tag.setBackground(bg(PAPER,0));
        addIcon(tag,"star",0xffb8893e,13);
        TextView tagLabel=homeText("Рецепт дня",11,false);
        tagLabel.setTextColor(DARK_ROSE);tagLabel.setPadding(dp(4),0,0,0);tag.addView(tagLabel);
        copy.addView(tag,new LinearLayout.LayoutParams(-2,-2));
        String name=homeRecipeTitle(featured);
        TextView title=homeText(name,23,true);
        title.setTextColor(Color.WHITE);
        title.setMaxLines(3);
        title.setEllipsize(TextUtils.TruncateAt.END);
        if (Build.VERSION.SDK_INT>=26)
            title.setAutoSizeTextTypeUniformWithConfiguration(15,24,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        else title.setTextSize(18);
        copy.addView(title,new LinearLayout.LayoutParams(-1,dp(height<175?53:70)));
        LinearLayout meta=horizontal();
        String time=knownRecipeTime(featured);
        addIcon(meta,"clock",Color.WHITE,13);
        TextView info=homeText(time,12,false);
        info.setPadding(dp(4),0,0,0);info.setTextColor(Color.WHITE);
        info.setMaxLines(1);info.setEllipsize(TextUtils.TruncateAt.END);
        meta.addView(info,new LinearLayout.LayoutParams(0,-2,1));add(copy,meta,3);
        Button cook=fieldButton("Готовить →",ROSE,Color.WHITE,0,()->selectRecipe(featured));
        LinearLayout.LayoutParams buttonPosition=new LinearLayout.LayoutParams(-2,dp(34));
        buttonPosition.topMargin=dp(6);
        copy.addView(cook,buttonPosition);
        hero.addView(copy,new FrameLayout.LayoutParams(Math.round(dp(width)*.57f),-1,Gravity.LEFT));
        slot.addView(hero,new FrameLayout.LayoutParams(-1,dp(height)));
    }

    private void homeHeading(LinearLayout target,String label,String icon,String ornament,String action,Runnable onAction) {
        LinearLayout row=horizontal();
        if (icon!=null) addIcon(row,icon,OLIVE,19);
        else image(row,"decor/olive",19,25);
        TextView heading=homeText(label,17,true);
        heading.setPadding(dp(5),0,dp(3),0);
        row.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
        if (ornament!=null && art.ready() && homeWidth()>=340) {
            FrameLayout band=new FrameLayout(this);
            band.addView(art.view(ornament,dp(180)),new FrameLayout.LayoutParams(dp(Math.min(169,homeWidth()-244)),dp(66),Gravity.CENTER));
            FrameLayout overlay=new FrameLayout(this);
            overlay.addView(band,new FrameLayout.LayoutParams(-1,dp(34)));
            overlay.addView(row,new FrameLayout.LayoutParams(-1,-2));
            Button link=fieldButton(action,Color.TRANSPARENT,INK,0,onAction);
            link.setTextSize(11);
            row.addView(link,new LinearLayout.LayoutParams(-2,dp(34)));
            add(target,overlay,3);
            return;
        }
        Button link=fieldButton(action,Color.TRANSPARENT,INK,0,onAction);
        link.setTextSize(11);
        row.addView(link,new LinearLayout.LayoutParams(-2,dp(34)));
        add(target,row,3);
    }

    private void homeCooking(JSONObject recipe) {
        boolean available=savedCookingAvailable(recipe);
        LinearLayout panel;
        if(uiV11()){panel=column();masterCard(panel,9,8);add(body,panel,8);}else panel=card(body);
        LinearLayout heading=horizontal();
        addIcon(heading,"pot",OLIVE,19);
        TextView headingText=homeText("Продолжить готовить",17,true);headingText.setPadding(dp(5),0,dp(3),0);
        heading.addView(headingText,new LinearLayout.LayoutParams(0,-2,1));
        Button recipeLink=fieldButton("К рецепту →",Color.TRANSPARENT,INK,0,()->selectRecipe(recipe));recipeLink.setTextSize(11);
        if(available)heading.addView(recipeLink,new LinearLayout.LayoutParams(-2,dp(34)));
        Button cancel=fieldButton("×",Color.TRANSPARENT,DARK_ROSE,0,()->cancelCooking(recipe));cancel.setTextSize(23);cancel.setContentDescription("Отменить приготовление");cancel.setPadding(0,0,0,0);
        heading.addView(cancel,new LinearLayout.LayoutParams(dp(42),dp(44)));add(panel,heading,3);
        LinearLayout row=horizontal();
        int width=Math.round(homeWidth()*.28f);
        row.addView(photo(recipe,width),new LinearLayout.LayoutParams(dp(width),dp(Math.round(width/1.94f))));
        LinearLayout copy=column();
        copy.setPadding(dp(9),0,dp(4),0);
        TextView title=homeText(homeRecipeTitle(recipe),16,true);
        title.setMaxLines(2);title.setEllipsize(TextUtils.TruncateAt.END);
        add(copy,title,0);
        String active=sessionString(recipe.optInt("id"),"cooking:focus","");
        ArrayList<JSONObject> steps=available?activeSteps(recipe):new ArrayList<>();int total=steps.size(),position=0;
        if(!available)add(copy,subdued("Приготовление недоступно",12),4);
        String stepTitle="";
        for(int i=0;i<steps.size();i++)if(steps.get(i).optString("id").equals(active)){position=i;stepTitle=stepTitle(steps.get(i));break;}
        if (total>0) {
            TextView stage=homeText("Шаг "+(position+1)+" из "+total+(stepTitle.isEmpty()?"":" · "+stepTitle),11,false);
            stage.setTextColor(MUTED);stage.setSingleLine();stage.setEllipsize(TextUtils.TruncateAt.END);
            add(copy,stage,4);
            add(copy,subdued("◷  "+knownRecipeTime(recipe),11),3);
            // V1.2 has a dedicated active timer card immediately below this resume card.
            if(!uiV12()){
            List<String> stepTimers=new ArrayList<>();
            for (String key:timerKeys()) if (stepOf(key).equals(active)&&CookingSessions.owns(cookingSessions.state(),key,recipe.optInt("id"))) stepTimers.add(key);
            LinearLayout timer=column();
            TextView countdown=subdued("",12);
            add(timer,countdown,0);
            ProgressBar track=progress(10000,0);
            add(timer,track,2);
            add(copy,timer,5);
            Runnable update=()->{
                for (String key:stepTimers) {
                    long left=timers.remaining(key);
                    if (left<=0) continue;
                    updateLabel(countdown,(timers.paused(key)?"Пауза · ":"Осталось ")+fmt((left+999)/1000));
                    track.setProgress(timers.progress(key,left));
                    timer.setVisibility(View.VISIBLE);
                    return;
                }
                timer.setVisibility(View.GONE);
            };
            clocks.add(update);update.run();
            }
        }
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        if(available){
            View play=iconButton("play","Продолжить готовить "+homeRecipeTitle(recipe),Color.WHITE,()->resumeCooking(recipe));
            ChefRelief.disc(play,true);play.setDuplicateParentStateEnabled(false);
            row.addView(play,new LinearLayout.LayoutParams(dp(33),dp(33)));
            click(row,"Продолжить готовить "+homeRecipeTitle(recipe),()->resumeCooking(recipe));
        }
        add(panel,row,2);
        int count=CookingSessions.ids(cookingSessions.state()).size();
        if(count>1)add(panel,recipePageLink("Все приготовления · "+count+" →","",this::showCookingChooser),0);
    }

    private View homeRecipeCard(JSONObject recipe) {
        LinearLayout tile=column();tile.setBackground(bg(PAPER,EDGE));tile.setClipToOutline(true);
        int height=Math.round(homeWidth()*.18f);
        FrameLayout cover=new FrameLayout(this);
        cover.addView(photo(recipe,height),new FrameLayout.LayoutParams(-1,dp(height)));
        favorite(cover,recipe.optInt("id"),Color.WHITE,true);
        add(tile,cover,0);
        LinearLayout textPanel=column();textPanel.setPadding(dp(7),dp(5),dp(6),dp(6));
        TextView title=homeText(homeRecipeTitle(recipe),13,true);
        title.setMinLines(2);title.setMaxLines(2);title.setEllipsize(TextUtils.TruncateAt.END);add(textPanel,title,0);
        String time=knownRecipeTime(recipe);
        LinearLayout detail=horizontal();
        addIcon(detail,"clock",MUTED,12);
        TextView label=homeText(time,10,false);
        label.setSingleLine();label.setEllipsize(TextUtils.TruncateAt.END);label.setTextColor(MUTED);
        label.setPadding(dp(4),0,0,0);detail.addView(label,new LinearLayout.LayoutParams(0,-2,1));
        add(textPanel,detail,3);add(tile,textPanel,0);
        click(tile,"Открыть рецепт "+recipe.optString("title"),()->selectRecipe(recipe));
        return tile;
    }

    private View homeShortcut(String title,String caption,String icon,String picture,String greens,Runnable action) {
        FrameLayout card=new FrameLayout(this);
        card.setBackground(bg(PAPER,EDGE));card.setMinimumHeight(dp(65));card.setClipToOutline(true);
        if (art.ready()) {
            boolean shopping=picture.equals("kitchen/vegetable_basket");
            FrameLayout composition=new FrameLayout(this);
            card.addView(composition,new FrameLayout.LayoutParams(dp(128),dp(53),Gravity.RIGHT|Gravity.BOTTOM));
            ImageView branch=art.view(greens,dp(80));
            branch.setRotation(shopping?-72:-76);
            FrameLayout.LayoutParams leaves=new FrameLayout.LayoutParams(dp(shopping?87:42),dp(shopping?34:42),
                    Gravity.RIGHT|Gravity.BOTTOM);
            boolean fridge=picture.equals("functions/pantry");
            leaves.rightMargin=dp(shopping?37:fridge?11:47);
            if (fridge) branch.setRotation(63);
            if (!shopping) leaves.bottomMargin=dp(fridge?1:-5);
            composition.addView(branch,leaves);
            ImageView artView=art.view(picture,dp(95));
            composition.addView(artView,new FrameLayout.LayoutParams(dp(81),dp(51),Gravity.RIGHT|Gravity.BOTTOM));
        }
        LinearLayout label=horizontal();label.setGravity(Gravity.TOP);label.setPadding(dp(7),dp(8),dp(22),0);
        addIcon(label,icon,ROSE,19);
        LinearLayout copy=column();copy.setPadding(dp(5),0,0,0);
        add(copy,homeText(title,15,true),0);
        if (!caption.isEmpty()) {
            TextView detail=homeText(caption,11,false);
            detail.setTag("shortcut-caption");
            add(copy,detail,2);
        }
        label.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        card.addView(label,new FrameLayout.LayoutParams(-1,-2));
        FrameLayout.LayoutParams arrow=new FrameLayout.LayoutParams(dp(12),dp(12),Gravity.RIGHT|Gravity.TOP);
        arrow.setMargins(0,dp(10),dp(8),0);
        card.addView(new LineIcon(this,"chevron",INK),arrow);
        click(card,title,action);
        return card;
    }

    private View shortcut(String title,String caption,String picture,Runnable action) {
        LinearLayout row=horizontal();
        row.setPadding(dp(8),dp(4),dp(3),dp(4));
        row.setMinimumHeight(dp(62));
        row.setBackground(bg(PAPER,EDGE));
        LinearLayout words=column();
        add(words,text(title,16,true),0);
        add(words,subdued(caption,12),2);
        row.addView(words,new LinearLayout.LayoutParams(0,-2,1));
        image(row,picture,largeLayout()?82:51,57);
        click(row,title,action);
        return row;
    }

    private ProgressBar progress(int maximum,int value) {
        ProgressBar bar=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        bar.setMax(maximum);bar.setProgress(value);
        bar.setProgressTintList(android.content.res.ColorStateList.valueOf(OLIVE));
        bar.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(SAGE));
        return bar;
    }

    private List<JSONObject> cookingList(){
        List<JSONObject> result=new ArrayList<>();
        Map<String,?> p=cookingSessions.state();
        for(int id:CookingSessions.ids(p)){JSONObject r=CookingSessions.snapshot(CookingSessions.record(p,id));if(r!=null)result.add(r);}
        return result;
    }
    private JSONObject latestCookingRecipe(){
        List<JSONObject> recipes=cookingList();return recipes.isEmpty()?null:recipes.get(0);
    }
    private void resumeCooking(JSONObject recipe) {
        if(!savedCookingAvailable(recipe)){
            familyMessage("Сохранённый маршрут или шаг приготовления недоступен. Прогресс и таймеры сохранены; другой маршрут не выбран.");navigate("timers");return;
        }
        if(!activateCooking(recipe.optInt("id"))){cookingStorageError();navigate("timers");return;}
        recipeId=recipe.optInt("id");focusStep=prefs.getString("cooking:focus","");
        timerKey="";navigate("cook");
    }
    private boolean savedCookingAvailable(JSONObject recipe){
        if(recipe==null)return false;
        int id=recipe.optInt("id");
        boolean available=catalogRecipe(id)!=null;
        JSONObject snapshot=cookingSessions.recipe(id);boolean saved=snapshot!=null;
        if(!available||!saved||IngredientChoices.present(snapshot)&&!ingredientSessionOwned(id)||!conditionalSelectionReady(snapshot)||
            !CombinedRecipeRules.sessionAccessible(cookingSessions.record(id),ingredientAccount()))return false;
        try{
            boolean locked=(!hasMethodGroups(snapshot)&&routeOptions(snapshot).length<=1)||
                (cookingRouteLocked(snapshot)&&(!hasMethodGroups(snapshot)||sessionField(id,"cooking:selectedMethods")!=null));
            List<JSONObject> steps=activeSteps(snapshot);
            return CookingPanelRules.canResume(available,saved,locked,locked&&methodSelectionReady(snapshot)&&!steps.isEmpty()
                &&CookingSessions.focusAvailable(sessionString(id,"cooking:focus",""),steps));
        }catch(RuntimeException invalid){return false;}
    }
    private CookingPanelRules.Destination timerRoute(String key){
        int owner=prefs.getInt("timer:recipe:"+key,-1);
        JSONObject recipe=owner>0?findRecipe(owner):null;
        boolean ready=savedCookingAvailable(recipe);
        if(ready)try{ready=isStepVisible(recipe,stepOf(key));}catch(RuntimeException invalid){ready=false;}
        return CookingSessions.route(cookingSessions.state(),key,recipe!=null,ready);
    }
    private String timerDestination(String key,String run){
        if(!TimerAlarm.valid(prefs,key,run))return null;
        if(timerRoute(key)==CookingPanelRules.Destination.COOK){
            int owner=prefs.getInt("timer:recipe:"+key,-1);
            if(activateCooking(owner)){
                recipeId=owner;focusStep=prefs.getString("cooking:focus","");timerKey="";homeTimerFocus="";
                return "cook";
            }
        }
        homeTimerFocus=key;return "timers";
    }
    private void openTimerDestination(String key,String run){
        String oldKey=timerKey;String target=timerDestination(key,run);
        if(target==null)return;
        if(target.equals("timers")&&!screen.equals("timers")){
            previousTimerScreen=screen;previousTimerY=scroll==null?0:scroll.getScrollY();previousTimerKey=oldKey;
        }
        navigate(target);
    }
    private void openCentralCooking(){
        List<TimerAlarm.Entry> pending=TimerAlarm.list(this);List<JSONObject> processes=cookingList();
        JSONObject active=latestCookingRecipe();
        switch(CookingPanelRules.central(pending.size(),processes.size(),savedCookingAvailable(active))){
            case COOK:resumeCooking(active);break;
            case CHOOSE:showCookingChooser();break;
            case TIMERS:navigate("timers");break;
            default:showQuietKitchen();
        }
    }
    private void showCookingChooser(){
        LinearLayout content=column();Dialog dialog=reviewDialog(content,true);
        add(content,masterTitle("Сейчас готовим",22),0);recipePageDivider(content,5);
        for(JSONObject recipe:cookingList()){
            int id=recipe.optInt("id");boolean available=savedCookingAvailable(recipe);
            LinearLayout row=horizontal();row.setPadding(dp(4),dp(5),dp(4),dp(5));row.setMinimumHeight(dp(64));
            row.addView(photo(recipe,80),new LinearLayout.LayoutParams(dp(76),dp(54)));
            LinearLayout copy=column();copy.setPadding(dp(8),0,dp(3),0);
            TextView title=recipeHeading(recipe.optString("title"),largeLayout()?20:16,Typeface.BOLD);add(copy,title,0);
            String step="Приготовление недоступно";
            if(available){
                List<JSONObject> steps=activeSteps(recipe);String focus=sessionString(id,"cooking:focus","");int position=0;
                for(int i=0;i<steps.size();i++)if(focus.equals(steps.get(i).optString("id"))){position=i;break;}
                step="Шаг "+(position+1)+" из "+steps.size();
                for(TimerAlarm.Entry timer:TimerAlarm.list(this))if(CookingSessions.owns(cookingSessions.state(),timer.key,id)){
                    step+=" · "+(timer.state<=LiveRules.QUIET?"Время вышло":(timer.state==LiveRules.PAUSE?"Пауза ":"")+PhotoTimerState.time(timer.left));break;
                }
            }
            add(copy,recipePageText(step,14,Typeface.ITALIC,RECIPE_GREEN),3);
            row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
            if(available){addIcon(row,"arrowRight",RECIPE_GREEN,20);click(row,"Продолжить "+recipe.optString("title"),()->{dialog.dismiss();resumeCooking(recipe);});}
            else {TextView cancel=homeText("×",22,true);cancel.setGravity(Gravity.CENTER);row.addView(cancel,new LinearLayout.LayoutParams(dp(48),dp(48)));click(cancel,"Отменить недоступное приготовление",()->{dialog.dismiss();removeCooking(recipe,false);});}
            add(content,row,3);recipePageDivider(content,1);
        }
        add(content,reviewCapsule("Закрыть","",false,false,dialog::dismiss),8);showReviewDialog(dialog);
    }
    private JSONArray localArray(String key){
        try{return new JSONArray(prefs.getString(key,"[]"));}catch(JSONException e){return new JSONArray();}
    }
    private void saveArray(String key,JSONArray array){prefs.edit().putString(key,array.toString()).apply();}
    private void addShoppingBatch(ArrayList<Integer> ids,int index){
        for(int i=index;i<ids.size();i++){
            JSONObject r=findRecipe(ids.get(i));if(r==null)continue;
            if(IngredientChoices.present(r)){
                if(CombinedRecipeRules.mixed(r)&&MethodDialogRules.shoppingDepends(r)&&!cookingRouteLocked(r)&&MethodDialogRules.needsChoice(methodModel(r))){
                    final int next=i+1;showMethodDialog(r,methodInitial(r),true,selection->{rememberMethodChoice(r,selection);handler.post(()->combinedShoppingConfirmed(r,selection,()->addShoppingBatch(ids,next),false));return true;});return;
                }
                if(!updateIngredientV1Shopping(r))return;continue;
            }
            if(hasMethodGroups(r)){
                final int next=i+1;Runnable continuation=()->addShoppingBatch(ids,next);
                if(MethodDialogRules.shoppingDepends(r)&&!cookingRouteLocked(r)&&MethodDialogRules.needsChoice(methodModel(r))){
                    showMethodDialog(r,methodInitial(r),true,selection->{rememberMethodChoice(r,selection);handler.post(()->methodShoppingConfirmed(r,selection,continuation));return true;});return;
                }
                methodShoppingConfirmed(r,selectedMethods(r),continuation);return;
            }
            addShopping(r);
        }
        renderAtSameScroll();
    }
    private void addShopping(JSONObject r){
        if(IngredientChoices.present(r)){if(CombinedRecipeRules.mixed(r))recipePageShopping(r);else updateIngredientV1Shopping(r);return;}
        JSONArray list=localArray("shopping"),ingredients=r.optJSONArray("ingredients");
        if(ingredients==null)return;
        Set<String> existing=new HashSet<>();
        for(int i=0;i<list.length();i++){JSONObject item=list.optJSONObject(i);if(item!=null)existing.add(item.optString("source"));}
        for(int i=0;i<ingredients.length();i++){
            JSONObject ingredient=ingredients.optJSONObject(i);if(ingredient==null)continue;
            JSONObject detail=recipePageDetail(r,i);
            if(!optionalShoppingSelected(r,i,ingredient,detail)||!ingredient.optBoolean("shopping",true)||
               (detail!=null&&!detail.isNull("shopping")&&!detail.optBoolean("shopping",true)))continue;
            String source=r.optInt("id")+":"+i;
            String quantity=ingredient.optString("quantity");
            double factor=Quantity.parse(prefs.getString("appliedFactor:"+r.optInt("id"),"1"));
            String scaled=factor==1?null:Quantity.scale(quantity,factor);
            if(existing.contains(source))continue;
            try{
                JSONObject item=new JSONObject();
                item.put("id",UUID.randomUUID().toString()).put("source",source)
                    .put("name",legacyOptional(ingredient,detail)?RecipePageRules.optionalName(ingredient.optString("name")):ingredient.optString("name")).put("quantity",scaled==null?quantity:scaled)
                    .put("recipe",r.optString("title")).put("checked",false);
                list.put(item);
            }catch(JSONException ignored){}
        }
        saveArray("shopping",list);
    }

    // Shopping-specific masthead: one compact composition, no tall empty band.
    private GradientDrawable shoppingSurface(int top,int bottom,int edge,int radius){
        GradientDrawable g=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{top,bottom});
        g.setCornerRadius(dp(radius));g.setStroke(dp(1),edge);return g;
    }
    private LinearLayout shoppingCard(int margin){
        LinearLayout panel=column();panel.setPadding(dp(7),dp(5),dp(7),dp(5));
        panel.setBackground(shoppingSurface(0xfffff9ef,0xfff4e7d6,0xfffdf9f0,15));panel.setElevation(dp(1.5f));
        add(body,panel,margin);return panel;
    }
    private View shoppingButton(String caption,String icon,boolean primary,Runnable action){
        LinearLayout b=horizontal();b.setGravity(Gravity.CENTER);b.setPadding(dp(5),dp(3),dp(5),dp(3));b.setMinimumHeight(dp(40));
        b.setBackground(primary?shoppingSurface(0xffbf8270,0xff9a5243,0xffffe8d8,22):shoppingSurface(0xfffffaf0,0xfff4ecd8,OLIVE,22));
        if(uiV11())reviewFrame(b,5,3);else b.setElevation(dp(1.5f));int color=primary&&!uiV11()?Color.WHITE:INK;addIcon(b,icon,primary&&!uiV11()?Color.WHITE:OLIVE,19);
        TextView t=homeText(caption,largeLayout()?15:12,false);t.setTextColor(color);t.setGravity(Gravity.CENTER);t.setPadding(dp(5),0,0,0);t.setSingleLine(true);
        if(Build.VERSION.SDK_INT>=26)t.setAutoSizeTextTypeUniformWithConfiguration(9,largeLayout()?15:12,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        b.addView(t,new LinearLayout.LayoutParams(0,dp(27),1));click(b,caption,action);return b;
    }
    private final class ShoppingCheckDrawable extends android.graphics.drawable.Drawable{
        final android.graphics.Paint p=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
        @Override public int getIntrinsicWidth(){return dp(29);}
        @Override public int getIntrinsicHeight(){return dp(29);}
        @Override public boolean isStateful(){return true;}
        @Override protected boolean onStateChange(int[] state){invalidateSelf();return true;}
        @Override public void draw(android.graphics.Canvas canvas){
            boolean checked=false;for(int x:getState())if(x==android.R.attr.state_checked)checked=true;
            android.graphics.Rect b=getBounds();float x=b.exactCenterX(),y=b.exactCenterY(),h=dp(9.5f);
            android.graphics.RectF square=new android.graphics.RectF(x-h,y-h,x+h,y+h);
            p.setShader(new android.graphics.LinearGradient(0,y-h,0,y+h,checked?0xff929b63:0xfffffbf4,checked?OLIVE:0xfff0e2ce,android.graphics.Shader.TileMode.CLAMP));
            p.setStyle(android.graphics.Paint.Style.FILL);canvas.drawRoundRect(square,dp(3.5f),dp(3.5f),p);p.setShader(null);
            p.setStyle(android.graphics.Paint.Style.STROKE);p.setStrokeWidth(dp(1.5f));p.setColor(checked?OLIVE:0xff766747);canvas.drawRoundRect(square,dp(3.5f),dp(3.5f),p);
            if(checked){p.setColor(Color.WHITE);p.setStrokeWidth(dp(2));p.setStrokeCap(android.graphics.Paint.Cap.ROUND);p.setStrokeJoin(android.graphics.Paint.Join.ROUND);
                android.graphics.Path path=new android.graphics.Path();path.moveTo(x-dp(5),y);path.lineTo(x-dp(1),y+dp(4));path.lineTo(x+dp(6),y-dp(4));canvas.drawPath(path,p);}
            p.setStyle(android.graphics.Paint.Style.FILL);
        }
        @Override public void setAlpha(int a){p.setAlpha(a);}
        @Override public void setColorFilter(android.graphics.ColorFilter f){p.setColorFilter(f);}
        @Override public int getOpacity(){return android.graphics.PixelFormat.TRANSLUCENT;}
    }
    private void showShopping() {
        // The shared header supplies the centered floral separator.
        LinearLayout caption=column();caption.setGravity(Gravity.CENTER_HORIZONTAL);
        LinearLayout heading=horizontal();heading.setGravity(Gravity.CENTER);
        addIcon(heading,"basket",DARK_ROSE,largeLayout()?32:25);
        TextView shoppingTitle=homeText("Список покупок",largeLayout()?25:21,true);
        shoppingTitle.setGravity(Gravity.CENTER);
        shoppingTitle.setPadding(dp(6),0,0,0);
        heading.addView(shoppingTitle,new LinearLayout.LayoutParams(-2,-2));
        caption.addView(heading,new LinearLayout.LayoutParams(-2,-2));
        TextView desc=homeText("— На неделю —",largeLayout()?13:11,false);
        desc.setTextColor(MUTED);desc.setGravity(Gravity.CENTER);
        add(caption,desc,2);
        caption.setPadding(0,0,0,dp(7));
        add(body,caption,0);
        JSONArray list=localArray("shopping");
        LinearLayout actions=horizontal();
        weight(actions,shoppingButton("Добавить рецепт →","catalog",true,this::shoppingPicker));
        weight(actions,shoppingButton("Поделиться","share",false,()->shareShopping(list)));
        add(body,actions,4);
        Map<String,List<JSONObject>> categories=new LinkedHashMap<>();
        for (String name:new String[]{"Овощи","Мясо и рыба","Молочное","Бакалея","Другое"})
            categories.put(name,new ArrayList<>());
        Set<Integer> recipeIds=new LinkedHashSet<>();
        int bought=0;
        for (int i=0;i<list.length();i++) {
            JSONObject product=list.optJSONObject(i);
            if (product==null) continue;
            int sourceId=ShoppingSelection.recipeId(product.optString("source"));
            if(sourceId>0)recipeIds.add(sourceId);
            if (product.optBoolean("checked")) bought++;
            if (product.optBoolean("checked")==showBought) categories.get(shoppingCategory(product.optString("name"))).add(product);
        }
        if (!recipeIds.isEmpty()) {
            LinearLayout panel=shoppingCard(6),row=horizontal();row.setClipChildren(false);row.setClipToPadding(false);panel.setClipChildren(false);
            int collageWidth=largeLayout()?162:116;
            ArrayList<android.graphics.Bitmap> previews=new ArrayList<>();
            for(int id:recipeIds){
                JSONObject recipe=findRecipe(id);if(recipe==null||previews.size()>=3)continue;
                ImageView image=art.view(Art.recipe(recipe),dp(collageWidth));
                if(image.getDrawable() instanceof android.graphics.drawable.BitmapDrawable)
                    previews.add(((android.graphics.drawable.BitmapDrawable)image.getDrawable()).getBitmap());
            }
            View collage=new ShoppingRecipeCollage(this,previews);
            row.addView(collage,new LinearLayout.LayoutParams(dp(collageWidth),dp(collageWidth/2)));
            LinearLayout copy=column();copy.setPadding(dp(7),0,dp(3),0);
            TextView title=homeText("Рецептов выбрано: "+recipeIds.size(),largeLayout()?17:14,true);add(copy,title,0);
            StringBuilder namesPreview=new StringBuilder();int n=0;
            for(int id:recipeIds){JSONObject recipe=findRecipe(id);if(recipe==null)continue;if(n++>=3)break;if(namesPreview.length()>0)namesPreview.append(", ");namesPreview.append(shortTitle(recipe));}
            if(recipeIds.size()>3)namesPreview.append(" и ещё ").append(recipeIds.size()-3);
            TextView namesLabel=homeText(namesPreview.toString(),largeLayout()?12:10,false);namesLabel.setTextColor(MUTED);namesLabel.setMaxLines(2);namesLabel.setEllipsize(TextUtils.TruncateAt.END);add(copy,namesLabel,2);
            row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
            FrameLayout arrow=new FrameLayout(this);arrow.setBackground(bg(0xffeddfc7,0));arrow.addView(new LineIcon(this,"chevron",OLIVE),new FrameLayout.LayoutParams(dp(16),dp(16),Gravity.CENTER));row.addView(arrow,new LinearLayout.LayoutParams(dp(26),dp(26)));
            click(row,"Выбранные рецепты",this::showShoppingRecipeManager);
            add(panel,row,0);
        }
        LinearLayout toggle=shoppingCard(5),toggleRow=horizontal();addIcon(toggleRow,"bagCheck",OLIVE,23);
        Switch checked=new Switch(this);
        checked.setText("Куплено · "+bought);checked.setTextSize(largeLayout()?15:13);checked.setTextColor(INK);checked.setTypeface(Typeface.create("serif",Typeface.BOLD));
        checked.setMinHeight(dp(34));checked.setChecked(showBought);checked.setPadding(dp(7),0,dp(4),0);
        applySwitchStyle(checked);
        checked.setOnCheckedChangeListener((v,value)->{showBought=value;renderAtSameScroll();});
        toggleRow.addView(checked,new LinearLayout.LayoutParams(0,-2,1));add(toggle,toggleRow,0);
        catalogDivider(body,"decor/divider_rose",headerDividerWidth(),65,65,0);
        boolean visible=false;
        for (Map.Entry<String,List<JSONObject>> entry:categories.entrySet()) {
            if (entry.getValue().isEmpty()) continue;
            visible=true;
            shoppingGroup(entry.getKey(),entry.getValue(),list);
        }
        if (!visible) add(body,subdued(showBought?"Пока нет купленных продуктов":"Список покупок пуст",15),8);
        LinearLayout bottom=horizontal();weight(bottom,outline("Добавить продукт",this::manualShopping));
        if (bought>0) weight(bottom,outline("Убрать купленное",()->{
            JSONArray kept=new JSONArray();
            for (int i=0;i<list.length();i++) {
                JSONObject product=list.optJSONObject(i);
                if (product!=null&&!product.optBoolean("checked")) kept.put(product);
            }
            saveArray("shopping",kept);render();
        }));
        add(body,bottom,8);
        if(list.length()>0)add(body,shoppingRemovalButton("Очистить весь список покупок",true,
                ()->confirmShoppingRemoval("Очистить весь список покупок?","Будут удалены все продукты, включая добавленные вручную.",()->{
                    saveArray("shopping",new JSONArray());showBought=false;renderAtSameScroll();
                })),6);
        catalogDivider(body,"decor/divider_heart",headerDividerWidth(),65,65,0);
    }

    private void confirmShoppingRemoval(String title,String message,Runnable confirmed){
        chefAlert().setTitle(title).setMessage(message+" Кулинарная книга и меню недели останутся без изменений.")
                .setNegativeButton("Отмена",null).setPositiveButton("Удалить",(dialog,which)->confirmed.run()).show();
    }

    private View shoppingRemovalButton(String label,boolean filled,Runnable action){
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER);row.setPadding(dp(8),dp(8),dp(8),dp(8));
        row.setMinimumHeight(dp(44));
        row.setBackground(shoppingSurface(filled?0xffbe806f:0xfffff8ef,filled?0xffa15c4d:0xfff4e3db,filled?0xfff1d9d1:DARK_ROSE,16));
        if(uiV11())reviewFrame(row,8,8);
        int color=filled&&!uiV11()?Color.WHITE:DARK_ROSE;
        TextView text=homeText(label,largeLayout()?15:13,true);text.setTextColor(color);text.setGravity(Gravity.CENTER);
        text.setMaxLines(2);row.addView(text,new LinearLayout.LayoutParams(0,-2,1));
        click(row,label,action);return row;
    }

    private void removeShoppingRecipes(int recipeId){
        JSONArray latest=localArray("shopping"),kept=new JSONArray();
        for(int i=0;i<latest.length();i++){
            JSONObject item=latest.optJSONObject(i);
            if(item!=null&&!ShoppingSelection.remove(item.optString("source"),recipeId))kept.put(item);
        }
        saveArray("shopping",kept);
    }

    private void showShoppingRecipeManager(){
        JSONArray latest=localArray("shopping");
        LinkedHashMap<Integer,Integer> counts=new LinkedHashMap<>();
        Map<Integer,String> titles=new HashMap<>();
        for(int i=0;i<latest.length();i++){
            JSONObject item=latest.optJSONObject(i);if(item==null)continue;
            int id=ShoppingSelection.recipeId(item.optString("source"));if(id<=0)continue;
            counts.put(id,counts.getOrDefault(id,0)+1);
            titles.put(id,item.optString("recipe","Рецепт № "+id));
        }
        LinearLayout content=column();content.setPadding(dp(12),dp(8),dp(12),dp(12));
        Dialog[] dialog=new Dialog[1];
        weekDialogTitle(content,"Выбранные рецепты","Рецептов: "+counts.size()+" · Продуктов: "+latest.length(),()->dialog[0].dismiss());
        catalogDivider(content,"decor/divider_rose",190,44,32,1);
        ScrollView scrollItems=new ScrollView(this);scrollItems.setVerticalScrollBarEnabled(false);
        LinearLayout items=column();scrollItems.addView(items,new FrameLayout.LayoutParams(-1,-2));
        if(counts.isEmpty()){
            TextView empty=homeText("Нет выбранных рецептов",15,false);empty.setGravity(Gravity.CENTER);empty.setTextColor(MUTED);
            empty.setPadding(dp(5),dp(12),dp(5),dp(12));add(items,empty,0);
        }
        for(Map.Entry<Integer,Integer> pair:counts.entrySet()){
            final int id=pair.getKey();
            JSONObject recipe=findRecipe(id);
            String name=recipe==null?titles.get(id):recipe.optString("title");
            if(name==null||name.isEmpty())name="Рецепт № "+id;
            final String label=name;
            LinearLayout tile=horizontal();tile.setPadding(dp(5),dp(5),dp(5),dp(5));
            tile.setBackground(shoppingSurface(0xfffffaf1,0xfff2e5d4,EDGE,13));
            if(recipe!=null){
                ImageView thumb=photo(recipe,58);
                tile.addView(thumb,new LinearLayout.LayoutParams(dp(largeLayout()?88:65),dp(58)));
                click(thumb,"Открыть "+label,()->{dialog[0].dismiss();selectRecipe(recipe);});
            }else image(tile,"kitchen/cookbook",65,58);
            LinearLayout copy=column();copy.setPadding(dp(8),0,dp(4),0);
            TextView title=homeText(label,largeLayout()?16:14,true);title.setMaxLines(3);title.setEllipsize(TextUtils.TruncateAt.END);add(copy,title,0);
            TextView count=homeText("Позиций: "+pair.getValue(),12,false);count.setTextColor(MUTED);add(copy,count,3);
            tile.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
            if(recipe!=null)click(copy,"Открыть "+label,()->{dialog[0].dismiss();selectRecipe(recipe);});
            TextView remove=homeText("×",26,true);remove.setTextColor(DARK_ROSE);remove.setGravity(Gravity.CENTER);
            remove.setBackground(bg(BLUSH,0));
            tile.addView(remove,new LinearLayout.LayoutParams(dp(42),dp(44)));
            click(remove,"Убрать "+label+" из покупок",()->confirmShoppingRemoval("Убрать рецепт из покупок?",label+". Все его позиции будут удалены из покупок.",()->{
                removeShoppingRecipes(id);dialog[0].dismiss();renderAtSameScroll();
                if(localArray("shopping").length()>0)showShoppingRecipeManager();
            }));
            add(items,tile,4);
        }
        // Only the list scrolls. Keep both destructive actions reachable on small screens.
        int maxHeight=Math.max(dp(72),getResources().getDisplayMetrics().heightPixels-dp(290));
        int wanted=dp(Math.max(66,counts.size()*92));
        content.addView(scrollItems,new LinearLayout.LayoutParams(-1,Math.min(maxHeight,wanted)));
        if(!counts.isEmpty())add(content,shoppingRemovalButton("Удалить все выбранные рецепты",false,()->
                confirmShoppingRemoval("Удалить все выбранные рецепты?","Ингредиенты рецептов будут удалены. Продукты, добавленные вручную, останутся.",()->{
                    removeShoppingRecipes(ShoppingSelection.ALL_RECIPES);dialog[0].dismiss();renderAtSameScroll();
                })),8);
        if(latest.length()>0)add(content,shoppingRemovalButton("Очистить весь список покупок",true,()->
                confirmShoppingRemoval("Очистить весь список покупок?","Будут удалены все продукты, включая добавленные вручную.",()->{
                    saveArray("shopping",new JSONArray());showBought=false;dialog[0].dismiss();renderAtSameScroll();
                })),6);
        dialog[0]=weekDialog(content,false);
    }

    private String shoppingCategory(String name) {
        String ingredient=Art.ingredient(name);
        if (Arrays.asList("ingredients/tomato","ingredients/potato","ingredients/carrot","ingredients/onion","ingredients/garlic","ingredients/greens","ingredients/mushrooms").contains(ingredient))return "Овощи";
        if (Arrays.asList("ingredients/beef","ingredients/pork","ingredients/chicken","ingredients/fish","ingredients/shrimp","product_icons/crab_sticks","product_icons/roe").contains(ingredient))return "Мясо и рыба";
        if (Arrays.asList("ingredients/milk","ingredients/cream","ingredients/cheese","ingredients/cottage_cheese","ingredients/butter","ingredients/sour_cream").contains(ingredient))return "Молочное";
        if (Arrays.asList("ingredients/rice","ingredients/flour","ingredients/yeast","ingredients/sugar","ingredients/salt","ingredients/dry_pasta","ingredients/honey","ingredients/vegetable_oil","ingredients/spices","ingredients/teriyaki","ingredients/soy_sauce","product_icons/mayonnaise","product_icons/nori").contains(ingredient))return "Бакалея";
        return "Другое";
    }

    private void shoppingGroup(String name,List<JSONObject> products,JSONArray list) {
        String[] scenes={"vegetables","meat","dairy","grains"};
        String[] existing={"ingredients/tomato","ingredients/pork","ingredients/cheese","ingredients/flour"};
        String[] glyphs={"tomato","steak","milkJar","wheat"};
        int index=Arrays.asList("Овощи","Мясо и рыба","Молочное","Бакалея").indexOf(name);
        LinearLayout panel=column();panel.setBackground(shoppingSurface(0xfffffaf2,0xfff7ebdc,0xfffdf9ef,15));panel.setClipToOutline(true);panel.setElevation(dp(1.5f));
        LinearLayout heading=horizontal();heading.setPadding(dp(8),0,dp(6),0);
        boolean green=index<0||index%2==0;int tone=green?OLIVE:DARK_ROSE;
        GradientDrawable headerFill=new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,green?new int[]{0xffe6e5c8,0xfff0ead4}:new int[]{0xffefd2c7,0xfff5e1d7});
        headerFill.setCornerRadii(new float[]{dp(15),dp(15),dp(15),dp(15),0,0,0,0});heading.setBackground(headerFill);
        addIcon(heading,index<0?"basket":glyphs[index],index==0?0xffae6c39:tone,largeLayout()?26:22);
        TextView title=homeText(name+" ("+products.size()+")",largeLayout()?18:15,true);title.setPadding(dp(7),0,0,0);title.setMaxLines(1);title.setEllipsize(TextUtils.TruncateAt.END);
        heading.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        String artPath=index<0?"kitchen/vegetable_basket":"shopping/"+scenes[index];
        String fallback=index<0?"kitchen/vegetable_basket":existing[index];
        String path=art.exists(artPath)?artPath:fallback;
        image(heading,path,largeLayout()?122:82,largeLayout()?42:34);
        LineIcon arrow=new LineIcon(this,"chevron",OLIVE);arrow.setRotation(90);heading.addView(arrow,new LinearLayout.LayoutParams(dp(21),dp(21)));
        panel.addView(heading,new LinearLayout.LayoutParams(-1,dp(largeLayout()?44:37)));
        LinearLayout items=column();items.setPadding(dp(5),0,dp(5),dp(2));
        click(heading,name,()->{boolean open=items.getVisibility()==View.VISIBLE;items.setVisibility(open?View.GONE:View.VISIBLE);arrow.setRotation(open?0:90);});
        for(JSONObject product:products){
            String description=product.optString("recipe"),quantity=product.optString("quantity");
            boolean narrow=getResources().getConfiguration().screenWidthDp<400;
            LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(0,dp(2),0,dp(2));
            CheckBox box=new CheckBox(this);box.setButtonDrawable(new ShoppingCheckDrawable());box.setBackgroundColor(Color.TRANSPARENT);box.setText("");box.setContentDescription("Куплено: "+product.optString("name"));box.setPadding(0,0,0,0);box.setMinHeight(dp(40));box.setMinimumWidth(dp(32));box.setChecked(product.optBoolean("checked"));
            box.setOnCheckedChangeListener((v,value)->{try{product.put("checked",value);saveArray("shopping",list);renderAtSameScroll();}catch(JSONException ignored){}});
            row.addView(box,new LinearLayout.LayoutParams(dp(33),dp(40)));
            LinearLayout details=column();details.setPadding(dp(2),0,dp(3),0);
            LinearLayout line=horizontal();TextView item=homeText(product.optString("name"),largeLayout()?14:12,false);item.setTypeface(Typeface.create("serif",Typeface.NORMAL));item.setMaxLines(2);item.setEllipsize(TextUtils.TruncateAt.END);
            line.addView(item,new LinearLayout.LayoutParams(0,-2,1));
            if(!quantity.isEmpty()){TextView amount=homeText(quantity,largeLayout()?12:11,false);amount.setGravity(Gravity.CENTER);amount.setTextColor(INK);amount.setPadding(dp(6),dp(3),dp(6),dp(3));amount.setBackground(bg(0xffeae7cf,0));amount.setMaxLines(2);
                amount.setMaxWidth(dp(largeLayout()?115:83));LinearLayout.LayoutParams qp=new LinearLayout.LayoutParams(-2,-2);qp.leftMargin=dp(3);line.addView(amount,qp);}
            add(details,line,0);
            if(narrow&&!description.isEmpty()){TextView source=homeText(description,10,false);source.setTextColor(MUTED);source.setTypeface(Typeface.create("serif",Typeface.ITALIC));source.setMaxLines(1);source.setEllipsize(TextUtils.TruncateAt.END);add(details,source,2);}
            row.addView(details,new LinearLayout.LayoutParams(0,-2,1.4f));click(details,"Отметить "+product.optString("name"),()->box.setChecked(!box.isChecked()));
            if(!narrow&&!description.isEmpty()){
                View rule=new View(this);rule.setBackgroundColor(0xffd9c7af);LinearLayout.LayoutParams sep=new LinearLayout.LayoutParams(dp(1),dp(22));sep.setMargins(dp(2),0,dp(5),0);row.addView(rule,sep);
                TextView source=homeText(description,largeLayout()?12:11,false);source.setTextColor(MUTED);source.setTypeface(Typeface.create("serif",Typeface.ITALIC));source.setMaxLines(2);source.setEllipsize(TextUtils.TruncateAt.END);row.addView(source,new LinearLayout.LayoutParams(0,-2,.85f));
            }
            TextView remove=homeText("×",18,false);remove.setTextColor(DARK_ROSE);remove.setGravity(Gravity.CENTER);click(remove,"Удалить "+product.optString("name"),()->{
                JSONArray kept=new JSONArray();for(int i=0;i<list.length();i++){JSONObject p=list.optJSONObject(i);if(p!=null&&!p.optString("id").equals(product.optString("id")))kept.put(p);}
                saveArray("shopping",kept);renderAtSameScroll();
            });row.addView(remove,new LinearLayout.LayoutParams(dp(33),dp(40)));
            if(items.getChildCount()>0){View rule=new View(this);rule.setBackgroundColor(0xffe3d3bd);items.addView(rule,new LinearLayout.LayoutParams(-1,dp(1)));}
            add(items,row,0);
        }
        add(panel,items,0);add(body,panel,6);
    }

    private void renderAtSameScroll() {
        int position=scroll.getScrollY();
        render();
        ScrollView view=scroll;view.post(()->view.scrollTo(0,position));
    }

    private void shareShopping(JSONArray list) {
        StringBuilder output=new StringBuilder("Список покупок — Кулинарная книга Гнома\n");
        for (int i=0;i<list.length();i++) {
            JSONObject product=list.optJSONObject(i);
            if (product!=null&&!product.optBoolean("checked")) output.append(product.optString("name"))
                    .append(" — ").append(product.optString("quantity")).append('\n');
        }
        shareText(output.toString());
    }

    private void shareText(String content) {
        Intent send=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,content);
        startActivity(Intent.createChooser(send,"Поделиться"));
    }
    private void manualShopping(){
        LinearLayout form=column();form.setPadding(dp(20),dp(8),dp(20),dp(8));
        EditText name=new EditText(this);name.setSingleLine(true);name.setHint("Продукт");add(form,name,0);
        EditText qty=new EditText(this);qty.setSingleLine(true);qty.setHint("Количество");add(form,qty,6);
        AlertDialog d=chefAlert().setTitle("Добавить продукт").setView(form).setNegativeButton("Отмена",null).setPositiveButton("Добавить",null).create();
        d.setOnShowListener(v->d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(w->{
            if(name.getText().toString().trim().isEmpty()){name.setError("Введите название");return;}
            try{JSONArray list=localArray("shopping");list.put(new JSONObject().put("id",UUID.randomUUID().toString()).put("source","manual").put("name",name.getText().toString().trim()).put("quantity",qty.getText().toString().trim()).put("checked",false));saveArray("shopping",list);d.dismiss();render();}catch(JSONException ignored){}
        }));d.show();
    }
    interface RecipeAction{void run(JSONObject r);}
    private void chooseRecipe(String title,RecipeAction action){
        String[] names=new String[recipes.length()];
        for(int i=0;i<recipes.length();i++)names[i]=recipes.optJSONObject(i).optString("title");
        chefAlert().setTitle(title).setItems(names,(d,pos)->action.run(recipes.optJSONObject(pos))).setNegativeButton("Отмена",null).show();
    }

    private static final String[] PLAN_MEALS={"Завтрак","Обед","Ужин","Перекус","Второй завтрак","Полдник","Поздний ужин"};
    private static final int[] PLAN_DEFAULTS={8*60,13*60,19*60,16*60};
    private String planDate(Calendar day){return MealPlanRules.date(day);}
    private Calendar planCalendar(String date){
        Calendar day=Calendar.getInstance();day.clear();
        try{day.set(Integer.parseInt(date.substring(0,4)),Integer.parseInt(date.substring(5,7))-1,Integer.parseInt(date.substring(8,10)),0,0);}
        catch(Exception e){day=Calendar.getInstance();}
        return day;
    }
    private String planTime(int minute){return String.format(Locale.ROOT,"%02d:%02d",minute/60,minute%60);}
    private String planClock(long millis){return new java.text.SimpleDateFormat("HH:mm",Locale.ROOT).format(new Date(millis));}
    private long planDeadline(String date,int minute){
        Calendar c=planCalendar(date);c.set(Calendar.HOUR_OF_DAY,minute/60);c.set(Calendar.MINUTE,minute%60);return c.getTimeInMillis();
    }
    private int planDuration(JSONObject recipe){
        return PlanMath.minutes(knownRecipeTime(recipe));
    }
    private int planStartMinutes(JSONObject recipe){
        return planLegacyStartMinutes(recipe,selectedRoute(recipe));
    }
    private int planLegacyStartMinutes(JSONObject recipe,int route){
        int declared=planDuration(recipe);if(declared<=0)return 0;
        int main=0,parallel=0;boolean[] flags=routeFlags(recipe);
        JSONArray groups=recipe.optJSONArray("groups");
        for(int i=0;groups!=null&&i<groups.length();i++){
            JSONObject group=groups.optJSONObject(i);if(group==null||!CookingRoute.visible(recipe.optInt("id"),flags,route,i))continue;
            boolean rice=recipe.optInt("id")==10&&group.optString("title").contains("риса");
            JSONArray steps=group.optJSONArray("steps");
            for(int j=0;steps!=null&&j<steps.length();j++){
                JSONObject step=steps.optJSONObject(j);if(step==null||!RecipeMethodGroups.actionable(step))continue;
                int minimum=Math.max(1,planStepMinutes(step));
                if(rice)parallel+=minimum;else main+=minimum;
            }
        }
        return Math.max(declared,Math.max(main,parallel));
    }
    private int planPortions(JSONObject recipe){
        return Math.max(1,recipeBase(recipe));
    }
    private JSONObject planEntry(String uid,JSONObject recipe,int meal,int ready,int portions){
        JSONObject item=new JSONObject();
        try{item.put("uid",uid).put("recipe",recipe.optInt("id")).put("meal",meal).put("ready",ready).put("portions",portions);
            if(IngredientChoices.present(recipe)&&!uid.startsWith("legacy-")){
                item.put("ingredientChoicesOwner",IngredientChoices.owner(ingredientAccount()));
                if(ConditionalInstructions.present(recipe))planFreezeChoices(recipe,item);
            }
        }catch(JSONException e){throw new IllegalStateException(e);}
        return item;
    }
    private JSONArray planEntries(String date){
        String key="plan:v2:"+date;
        if(prefs.contains(key))return localArray(key);
        JSONArray result=new JSONArray();
        JSONObject old=findRecipe(prefs.getInt("plan:"+date,-1));
        if(old!=null){
            JSONObject migrated=planEntry("legacy-"+date,old,2,prefs.getInt("plan:target",19*60),planPortions(old));
            result.put(migrated);saveArray(key,result);planReminder(date,migrated);
        }
        return result;
    }
    private void planStore(String date,JSONObject original,JSONObject replacement){
        JSONArray entries=planEntries(date),result=original==null?entries:planWithout(entries,original.optString("uid"));
        if(original!=null)PlanAlarm.cancel(this,original.optString("uid"));
        if(replacement!=null)result.put(replacement);
        saveArray("plan:v2:"+date,result);
        if(replacement!=null)planReminder(date,replacement);
    }
    private void planReminder(String date,JSONObject entry){
        String uid=entry.optString("uid");if(uid.isEmpty())return;
        JSONObject recipe=findRecipe(entry.optInt("recipe"));int ready=entry.optInt("ready",-1);
        long start=recipe==null||ready<0?-1:MealPlanRules.start(planDeadline(date,ready),planStartMinutes(recipe,entry));
        if(entry.optLong("cookedAt",0)>0||!planNotificationsAllowed()||!MealPlanRules.reminderAllowed(planLeftover(entry),entry.optBoolean("reminder",true),start,System.currentTimeMillis())){
            PlanAlarm.cancel(this,uid);return;
        }
        PlanAlarm.schedule(this,uid,start,shortTitle(recipe));
    }
    private boolean planNotificationsAllowed(){
        return (Build.VERSION.SDK_INT<33||checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)==android.content.pm.PackageManager.PERMISSION_GRANTED)&&getSystemService(NotificationManager.class).areNotificationsEnabled();
    }
    private void openPlanIntent(Intent intent){
        screen="plan";planReturnRecipe=-1;planExtraMeals.clear();planSelectedDate=planDate(Calendar.getInstance());
        if(intent.getData()!=null){String uid=intent.getData().getLastPathSegment();if(uid!=null){MealPlanData.Entry entry=MealPlanData.find(planAllDated(),uid);if(entry!=null)planSelectedDate=entry.date;}}
    }
    private void planRestoreReminders(){
        planNotificationPermission=planNotificationsAllowed();Set<String> active=new HashSet<>();
        for(String key:prefs.getAll().keySet())if(key.startsWith("plan:v2:")){
            String date=key.substring("plan:v2:".length());JSONArray a=localArray(key);
            for(int i=0;i<a.length();i++){JSONObject e=a.optJSONObject(i);if(e!=null){active.add(e.optString("uid"));planReminder(date,e);}}
        }
        for(String key:prefs.getAll().keySet())if(key.startsWith("plan:alarm:")){
            String uid=key.substring("plan:alarm:".length());if(!active.contains(uid))PlanAlarm.cancel(this,uid);
        }
    }
    // Plan-only compact panels. Keep the timing panel on recipePanel().
    private LinearLayout compactPlanPanel(int gap){
        LinearLayout panel=column();panel.setBackground(recipePanelBorder());
        panel.setClipChildren(false);panel.setClipToPadding(false);add(body,panel,gap);return panel;
    }
    private View planDayAction(String glyph,String description,boolean filled,Runnable action){
        FrameLayout hit=new FrameLayout(this);
        boolean more=glyph.equals("•••"),arrow=glyph.equals("‹")||glyph.equals("›");
        FrameLayout surface=new FrameLayout(this);
        if(!more)ChefRelief.disc(surface,filled);
        LineIcon icon=new LineIcon(this,more?"planMore":arrow?"chevron":glyph.equals("+")?"planAdd":"planClose",
                filled?Color.WHITE:arrow?RECIPE_INK:RECIPE_GREEN);
        if(glyph.equals("‹"))icon.setRotation(180);
        surface.addView(icon,new FrameLayout.LayoutParams(dp(23),dp(23),Gravity.CENTER));
        int size=dp(filled?36:32);hit.addView(surface,new FrameLayout.LayoutParams(size,size,Gravity.CENTER));
        click(hit,description,action);return hit;
    }
    private static final String[] WEEK_DAYS={"Понедельник","Вторник","Среда","Четверг","Пятница","Суббота","Воскресенье"};
    private Calendar planMonday(){
        return MealPlanRules.monday(Calendar.getInstance());
    }
    private String planWeek(){return planDate(planMonday());}
    private String planDayLabel(String date){
        String label=new java.text.SimpleDateFormat("EEEE, d MMMM",new Locale("ru")).format(planCalendar(date).getTime());
        return label.substring(0,1).toUpperCase(new Locale("ru"))+label.substring(1);
    }
    private static final class WeekDish {
        final String date;final JSONObject entry;
        WeekDish(String date,JSONObject entry){this.date=date;this.entry=entry;}
    }
    private List<WeekDish> weekDishes(String week){
        ArrayList<WeekDish> result=new ArrayList<>();
        JSONArray pool=localArray("plan:pool:"+week);
        for(int i=0;i<pool.length();i++)if(pool.optJSONObject(i)!=null)result.add(new WeekDish("",pool.optJSONObject(i)));
        Calendar day=planCalendar(week);
        for(int i=0;i<7;i++){
            String date=planDate(day);JSONArray entries=planEntries(date);
            for(int j=0;j<entries.length();j++)if(entries.optJSONObject(j)!=null)result.add(new WeekDish(date,entries.optJSONObject(j)));
            day.add(Calendar.DATE,1);
        }
        return result;
    }
    private void poolStore(String week,JSONObject original,JSONObject replacement){
        JSONArray old=localArray("plan:pool:"+week),next=original==null?old:planWithout(old,original.optString("uid"));
        if(replacement!=null)next.put(replacement);saveArray("plan:pool:"+week,next);
    }
    private void weekStore(String week,String date,JSONObject original,JSONObject replacement){
        if(date.isEmpty())poolStore(week,original,replacement);else planStore(date,original,replacement);
    }
    private void moveWeekDish(String week,String from,String to,JSONObject entry){
        if(from.equals(to))return;
        // Move the existing UID, portions and any explicitly chosen time, without duplicating.
        weekStore(week,from,entry,null);weekStore(week,to,null,entry);
    }
    private String dishPlanLabel(WeekDish dish){
        if(dish.date.isEmpty())return "Без дня";
        String day=new java.text.SimpleDateFormat("EEE, d MMM",new Locale("ru")).format(planCalendar(dish.date).getTime());
        int ready=dish.entry.optInt("ready",-1);
        return day+(ready>=0?" · к "+planTime(ready):"");
    }
    private View weekAction(String label,String icon,int fill,Runnable action){
        LinearLayout v=cookControl(label,icon,fill,Color.WHITE,0,action);
        v.setMinimumHeight(dp(44));return v;
    }
    private int weekTileHeight(){return largeLayout()?64:67;}
    private View weekDishCard(String week,WeekDish dish){
        JSONObject recipe=findRecipe(dish.entry.optInt("recipe"));
        LinearLayout tile=horizontal();tile.setPadding(dp(4),dp(3),dp(4),dp(3));
        GradientDrawable surface=cookingRelief(dish.date.isEmpty()?Color.TRANSPARENT:SAGE,dish.date.isEmpty()?EDGE:OLIVE);
        surface.setCornerRadius(dp(13));tile.setBackground(surface);
        if(recipe==null)return tile;
        tile.addView(photo(recipe,54),new LinearLayout.LayoutParams(dp(largeLayout()?66:44),dp(largeLayout()?52:48)));
        LinearLayout copy=column();copy.setPadding(dp(5),0,0,0);
        TextView name=homeText(shortTitle(recipe),largeLayout()?14:12,true);name.setMaxLines(2);name.setEllipsize(TextUtils.TruncateAt.END);
        add(copy,name,0);
        TextView state=homeText(dishPlanLabel(dish)+"  ›",largeLayout()?11:10,false);state.setTextColor(dish.date.isEmpty()?DARK_ROSE:OLIVE);state.setMaxLines(2);state.setEllipsize(TextUtils.TruncateAt.END);add(copy,state,1);
        tile.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        click(tile,"Настроить "+shortTitle(recipe)+", "+dishPlanLabel(dish),()->{if(dish.date.isEmpty())assignWeekDish(week,dish.date,dish.entry);else planMealSettings(week,dish.date,dish.entry);});return tile;
    }

    private void planSelectDate(String date){
        if(!date.equals(planSelectedDate))planExtraMeals.clear();planSelectedDate=date;render();
    }
    private String planWeekCaption(Calendar monday){
        Calendar sunday=MealPlanRules.plusDays(monday,6);
        Locale ru=new Locale("ru");
        boolean sameYear=monday.get(Calendar.YEAR)==sunday.get(Calendar.YEAR);
        boolean sameMonth=sameYear&&monday.get(Calendar.MONTH)==sunday.get(Calendar.MONTH);
        java.text.SimpleDateFormat full=new java.text.SimpleDateFormat(sameYear?"d MMMM":"d MMMM yyyy",ru);
        return (sameMonth?String.valueOf(monday.get(Calendar.DATE)):full.format(monday.getTime()))+"–"+full.format(sunday.getTime());
    }
    private void showPlan() {
        String today=planDate(Calendar.getInstance());
        if(planSelectedDate.isEmpty())planSelectedDate=today;
        final String date=planSelectedDate;
        Calendar monday=MealPlanRules.monday(planCalendar(date));
        String week=planDate(monday);
        LinearLayout titleRow=horizontal();titleRow.setGravity(Gravity.CENTER_VERTICAL);
        titleRow.addView(recipePageSprig(false,59),new LinearLayout.LayoutParams(dp(59),dp(34)));
        TextView title=recipeHeading("План питания",largeLayout()?34:27,Typeface.BOLD_ITALIC);title.setGravity(Gravity.CENTER);
        titleRow.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        titleRow.addView(recipePageSprig(true,59),new LinearLayout.LayoutParams(dp(59),dp(34)));add(body,titleRow,5);
        LinearLayout switcher=horizontal();
        switcher.addView(planDayAction("‹","Предыдущая неделя",false,()->planSelectDate(planDate(MealPlanRules.plusDays(planCalendar(date),-7)))),new LinearLayout.LayoutParams(dp(44),dp(46)));
        TextView range=recipeHeading(planWeekCaption(monday),largeLayout()?23:18,Typeface.BOLD);
        range.setGravity(Gravity.CENTER);range.setPadding(dp(4),dp(7),dp(4),dp(7));ChefRelief.card(range,14);
        switcher.addView(range,new LinearLayout.LayoutParams(0,-2,1));
        switcher.addView(planDayAction("›","Следующая неделя",false,()->planSelectDate(planDate(MealPlanRules.plusDays(planCalendar(date),7)))),new LinearLayout.LayoutParams(dp(44),dp(46)));add(body,switcher,5);
        if(!week.equals(planWeek()))add(body,recipePageLink("Сегодня","",()->planSelectDate(today)),0);
        String[] dayNames={"Пн","Вт","Ср","Чт","Пт","Сб","Вс"};
        LinearLayout calendar=horizontal();calendar.setGravity(Gravity.TOP);
        for(int i=0;i<7;i++){
            Calendar c=MealPlanRules.plusDays(monday,i);final String candidate=planDate(c);
            boolean selected=date.equals(candidate),current=today.equals(candidate),has=planEntries(candidate).length()>0;
            LinearLayout tile=column();tile.setGravity(Gravity.CENTER);tile.setPadding(0,dp(5),0,dp(5));tile.setMinimumHeight(dp(70));
            if(selected){tile.setBackground(recipeGlaze(true,12));tile.setElevation(dp(1));}
            else if(current)tile.setBackground(cookingRelief(PAPER,OLIVE));
            int color=selected?Color.WHITE:INK;
            TextView weekday=recipePageText(dayNames[i],largeLayout()?18:14,Typeface.BOLD,color);weekday.setGravity(Gravity.CENTER);add(tile,weekday,0);
            TextView number=recipePageText(String.valueOf(c.get(Calendar.DATE)),largeLayout()?24:20,Typeface.BOLD,color);number.setGravity(Gravity.CENTER);
            if(current)number.setPaintFlags(number.getPaintFlags()|android.graphics.Paint.UNDERLINE_TEXT_FLAG);
            add(tile,number,0);
            View dot=new View(this);GradientDrawable mark=new GradientDrawable();mark.setShape(GradientDrawable.OVAL);mark.setColor(has?(selected?Color.WHITE:OLIVE):Color.TRANSPARENT);dot.setBackground(mark);
            LinearLayout.LayoutParams point=new LinearLayout.LayoutParams(dp(6),dp(6));point.topMargin=dp(3);tile.addView(dot,point);
            LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(0,-2,1);slot.setMargins(dp(1),0,dp(1),0);calendar.addView(tile,slot);
            tile.setSelected(selected);click(tile,planDayLabel(candidate)+(current?", сегодня":"")+(has?", есть блюда":", нет блюд"),()->planSelectDate(candidate));
        }
        add(body,calendar,6);recipePageDivider(body,8);
        TextView day=recipeHeading(planDayLabel(date),largeLayout()?27:21,Typeface.BOLD);day.setGravity(Gravity.CENTER);add(body,day,7);
        JSONArray entries=planEntries(date);
        for(int meal=0;meal<3;meal++)planMealSection(week,date,meal,entries);
        boolean unassigned=false;Set<Integer> extras=new HashSet<>(planExtraMeals);
        for(int i=0;i<entries.length();i++){JSONObject e=entries.optJSONObject(i);if(e==null)continue;int m=e.optInt("meal",-1);if(m>=3&&m<PLAN_MEALS.length)extras.add(m);else if(m<0||m>=PLAN_MEALS.length)unassigned=true;}
        for(int meal=3;meal<PLAN_MEALS.length;meal++)if(extras.contains(meal))planMealSection(week,date,meal,entries);
        if(extras.size()<PLAN_MEALS.length-3)add(body,recipePageLink("Добавить приём пищи","planPlusCircle",()->{
            ArrayList<String> names=new ArrayList<>();ArrayList<Integer> ids=new ArrayList<>();
            for(int meal=3;meal<PLAN_MEALS.length;meal++)if(!extras.contains(meal)){ids.add(meal);names.add(PLAN_MEALS[meal]);}
            chefAlert().setTitle("Добавить приём пищи").setItems(names.toArray(new String[0]),(d,pos)->{planExtraMeals.add(ids.get(pos));renderAtSameScroll();}).setNegativeButton("Отмена",null).show();
        }),3);
        if(unassigned)planMealSection(week,date,-1,entries);
        JSONArray ideas=localArray("plan:pool:"+week);
        LinearLayout ideaRow=horizontal();ideaRow.setPadding(dp(8),dp(5),dp(8),dp(5));ChefRelief.card(ideaRow,13);
        ideaRow.addView(recipeIllustration("kitchen/journal",75),new LinearLayout.LayoutParams(dp(largeLayout()?86:66),dp(44)));
        TextView ideaText=recipeHeading("Идеи на неделю"+(ideas.length()>0?" · "+ideas.length():""),largeLayout()?23:18,Typeface.BOLD);
        ideaText.setPadding(dp(9),0,0,0);ideaRow.addView(ideaText,new LinearLayout.LayoutParams(0,-2,1));addIcon(ideaRow,"chevron",OLIVE,20);
        click(ideaRow,"Идеи на неделю",()->showPlanIdeas(week));add(body,ideaRow,8);
        FrameLayout basket=new FrameLayout(this);
        ChefRelief.card(basket,16);basket.setClipToOutline(true);
        ImageView leaves=art.view("ui_v12/decor/profile_footer_olive_right",dp(150));
        leaves.setAlpha(.46f);leaves.setScaleType(ImageView.ScaleType.FIT_END);
        basket.addView(leaves,new FrameLayout.LayoutParams(dp(84),dp(40),Gravity.BOTTOM|Gravity.RIGHT));
        LinearLayout shopping=horizontal();shopping.setPadding(dp(6),dp(5),dp(6),dp(5));
        basket.addView(shopping,new FrameLayout.LayoutParams(-1,-2));
        shopping.addView(recipeIllustration("kitchen/vegetable_basket",144),
                new LinearLayout.LayoutParams(dp(largeLayout()?154:Math.min(129,homeWidth()/3)),dp(largeLayout()?106:87)));
        TextView shop=recipePageText("Покупки\nна неделю",largeLayout()?30:homeWidth()<320?19:23,Typeface.BOLD,0xff536511);shop.setTextScaleX(.91f);shop.setShadowLayer(dp(1),0,dp(1),Color.WHITE);shop.setGravity(Gravity.CENTER);
        shopping.addView(shop,new LinearLayout.LayoutParams(0,-2,1));shopping.addView(planDayAction("›","Покупки по плану",true,()->choosePlanShopping(week,date)),new LinearLayout.LayoutParams(dp(44),dp(48)));
        click(basket,"Покупки на неделю",()->choosePlanShopping(week,date));add(body,basket,10);
    }
    private void planMealSection(String week,String date,int meal,JSONArray entries){
        String label=meal<0?"Без приёма пищи":PLAN_MEALS[meal];
        ArrayList<JSONObject> selected=new ArrayList<>();
        for(int i=0;i<entries.length();i++){JSONObject e=entries.optJSONObject(i);if(e==null)continue;int m=e.optInt("meal",-1);if(meal<0?(m<0||m>=PLAN_MEALS.length):m==meal)selected.add(e);}
        LinearLayout heading=horizontal();
        String picture=meal==0?"categories/breakfast":meal==1?"categories/soups":meal==2?"categories/main_dishes":meal>=3?"kitchen/tea_cups":"kitchen/cookbook";
        heading.addView(recipeIllustration(picture,88),new LinearLayout.LayoutParams(dp(largeLayout()?84:68),dp(largeLayout()?61:51)));
        TextView title=recipeHeading(label,largeLayout()?28:23,Typeface.BOLD_ITALIC);title.setPadding(dp(4),0,dp(7),0);title.setMaxWidth(dp(Math.max(100,homeWidth()-140)));title.setMaxLines(2);heading.addView(title);
        View line=new View(this);line.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0xffc48a2d,0x88daa23a}));heading.addView(line,new LinearLayout.LayoutParams(0,dp(1),1));
        if(meal>=0&&!selected.isEmpty())heading.addView(planDayAction("+","Добавить блюдо: "+label,false,()->planRecipePicker(week,date,meal)),new LinearLayout.LayoutParams(dp(42),dp(44)));
        add(body,heading,8);
        if(selected.isEmpty()&&meal>=0){
            LinearLayout empty=horizontal();empty.setGravity(Gravity.CENTER);empty.setMinimumHeight(dp(54));
            addIcon(empty,"planPlusCircle",RECIPE_GREEN,22);
            TextView invite=recipePageText("Добавить блюдо",largeLayout()?20:17,Typeface.BOLD,RECIPE_GREEN);
            invite.setPadding(dp(6),0,0,0);empty.addView(invite);
            GradientDrawable dashed=new GradientDrawable();dashed.setColor(0x55ffe5a4);dashed.setCornerRadius(dp(13));dashed.setStroke(dp(1.3f),0xffbf842c,dp(4),dp(3));empty.setBackground(dashed);
            click(empty,"Добавить блюдо: "+label,()->planRecipePicker(week,date,meal));add(body,empty,3);
        }else for(JSONObject e:selected)add(body,planDishCard(week,date,e),4);
    }
    private View planDishCard(String week,String date,JSONObject entry){
        JSONObject recipe=findRecipe(entry.optInt("recipe"));
        LinearLayout card=horizontal();card.setPadding(dp(5),dp(5),dp(5),dp(5));ChefRelief.card(card,14);card.setMinimumHeight(dp(84));
        if(recipe!=null)card.addView(photo(recipe,100),new LinearLayout.LayoutParams(dp(largeLayout()?132:99),dp(largeLayout()?91:77)));
        LinearLayout text=column();text.setPadding(dp(7),0,dp(2),0);
        TextView name=recipeHeading(recipe==null?"Рецепт недоступен":shortTitle(recipe),largeLayout()?22:18,Typeface.BOLD_ITALIC);
        name.setMaxLines(3);name.setEllipsize(TextUtils.TruncateAt.END);add(text,name,0);
        int ready=entry.optInt("ready",-1),portions=entry.optInt("portions",1);
        boolean linked=planLeftover(entry);
        int servings=linked?portions:entry.optInt("consumePortions",portions);
        String details=(ready>=0?planTime(ready)+" · ":"")+MealPlanRules.servings(servings);
        if(!linked&&entry.optInt("consumePortions",portions)!=portions)details+=" · готовим "+portions;
        LinearLayout facts=horizontal();
        if(ready>=0)addIcon(facts,"recipeClock",RECIPE_GREEN,18);
        TextView meta=recipePageText(details,largeLayout()?16:14,Typeface.NORMAL,RECIPE_INK);
        meta.setTextScaleX(.92f);meta.setPadding(ready>=0?dp(4):0,0,0,0);
        facts.addView(meta,new LinearLayout.LayoutParams(0,-2,1));add(text,facts,3);
        if(linked){TextView tag=recipePageText("Приготовлено ранее",14,Typeface.BOLD,OLIVE);add(text,tag,2);}
        else if(entry.optLong("cookedAt",0)>0){add(text,recipePageText("Приготовлено",14,Typeface.BOLD,OLIVE),2);}
        else if(recipe!=null&&ready>=0&&!date.isEmpty()){
            int minutes=planStartMinutes(recipe,entry);
            if(minutes>0){
                long start=MealPlanRules.start(planDeadline(date,ready),minutes);
                String startDate=planDateForMillis(start);
                String when=(startDate.equals(date)?"":new java.text.SimpleDateFormat("d MMM ",new Locale("ru")).format(new Date(start)))+planClock(start);
                TextView startLabel=recipePageText("Начать ≈ "+when,largeLayout()?16:14,Typeface.BOLD,Color.WHITE);
                startLabel.setPadding(dp(6),dp(3),dp(6),dp(3));startLabel.setBackground(recipeGlaze(true,8));startLabel.setGravity(Gravity.CENTER);
                startLabel.setTextScaleX(.94f);startLabel.setMinimumHeight(dp(29));
                LinearLayout.LayoutParams stamp=new LinearLayout.LayoutParams(-2,-2);stamp.topMargin=dp(4);text.addView(startLabel,stamp);
                click(startLabel,"Расписание приготовления",()->showPlanTiming(date,entry));
            }else add(text,homeText("Время начала не рассчитано",12,false),2);
        }
        card.addView(text,new LinearLayout.LayoutParams(0,-2,1));
        card.addView(planDayAction("•••","Действия с блюдом",false,()->planDishMenu(week,date,entry)),new LinearLayout.LayoutParams(dp(40),dp(46)));
        if(recipe!=null)click(card,"Открыть "+shortTitle(recipe),()->openPlanDish(recipe));return card;
    }
    private String planDateForMillis(long millis){
        Calendar c=Calendar.getInstance();c.setTimeInMillis(millis);return planDate(c);
    }
    private void showPlanIdeas(String week){
        LinearLayout content=column();content.setPadding(dp(10),dp(7),dp(10),dp(10));Dialog[] dialog=new Dialog[1];
        weekDialogTitle(content,"Идеи на неделю",planWeekCaption(planCalendar(week)),()->dialog[0].dismiss());
        ScrollView scroll=new ScrollView(this);LinearLayout list=column();scroll.addView(list,new FrameLayout.LayoutParams(-1,-2));content.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        JSONArray ideas=localArray("plan:pool:"+week);
        if(ideas.length()==0)add(list,homeText("Пока нет блюд без назначенного дня.",14,false),6);
        for(int i=0;i<ideas.length();i++){JSONObject e=ideas.optJSONObject(i);if(e==null)continue;
            JSONObject recipe=findRecipe(e.optInt("recipe"));LinearLayout row=horizontal();
            if(recipe!=null)row.addView(photo(recipe,64),new LinearLayout.LayoutParams(dp(75),dp(56)));
            TextView name=homeText(recipe==null?"Рецепт недоступен":shortTitle(recipe),16,true);name.setPadding(dp(7),0,0,0);row.addView(name,new LinearLayout.LayoutParams(0,-2,1));
            click(row,"Назначить день",()->{dialog[0].dismiss();assignWeekDish(week,"",e);});
            row.addView(planDayAction("•••","Действия с идеей",false,()->{dialog[0].dismiss();planDishMenu(week,"",e);}),new LinearLayout.LayoutParams(dp(42),dp(44)));add(list,row,5);
        }
        add(content,weekAction("Добавить идею","plus",OLIVE,()->{dialog[0].dismiss();planRecipePicker(week,"",-1);}),6);dialog[0]=weekDialog(content,true);
    }
    private boolean planLeftover(JSONObject entry){return !entry.optString("sourceUid","").isEmpty();}
    private JSONObject planClone(JSONObject value){try{return new JSONObject(value.toString());}catch(JSONException e){throw new IllegalStateException(e);}}
    private void planPut(JSONObject value,String key,Object item){try{value.put(key,item);}catch(JSONException e){throw new IllegalStateException(e);}}
    private JSONObject planMethods(JSONObject recipe,JSONObject entry){
        JSONObject saved=entry.optJSONObject("methods");
        return saved==null?selectedMethods(recipe):CombinedRecipeRules.mixed(recipe)?planClone(saved):RecipeMethodGroups.selection(recipe,saved);
    }
    private JSONObject planNewEntry(JSONObject recipe,int meal){
        JSONObject e=planEntry(UUID.randomUUID().toString(),recipe,meal,-1,planPortions(recipe));
        planPut(e,"reminder",false);planPut(e,"consumePortions",planPortions(recipe));
        if(hasMethodGroups(recipe))planPut(e,"methods",planClone(selectedMethods(recipe)));
        else if(routeOptions(recipe).length>1)planPut(e,"route",selectedRoute(recipe));
        return e;
    }
    private int planStartMinutes(JSONObject recipe,JSONObject entry){
        if(planLeftover(entry))return 0;
        if(hasMethodGroups(recipe)){
            JSONObject selection=planMethods(recipe,entry);
            if(!RecipeMethodGroups.ready(recipe,selection))return 0;
            return PlanMath.minutes(RecipeMethodGroups.duration(recipe,selection,RecipeMethodGroups.logicalSteps(recipe,selection)));
        }
        return planLegacyStartMinutes(recipe,entry.optInt("route",selectedRoute(recipe)));
    }
    private MealPlanData.Entry planData(String date,JSONObject entry){
        int portions=entry.optInt("portions");
        return new MealPlanData.Entry(entry.optString("uid"),entry.optString("sourceUid"),date,entry.optInt("recipe"),portions,entry.optInt("consumePortions",portions),entry.optInt("ready",-1));
    }
    private ArrayList<MealPlanData.Entry> planAllDated(){
        ArrayList<MealPlanData.Entry> all=new ArrayList<>();
        for(String key:prefs.getAll().keySet())if(key.startsWith("plan:v2:")){
            String date=key.substring("plan:v2:".length());JSONArray entries=localArray(key);
            for(int i=0;i<entries.length();i++){JSONObject e=entries.optJSONObject(i);if(e!=null)all.add(planData(date,e));}
        }
        return all;
    }
    private long planAllocated(String source,String excluding){return MealPlanData.allocated(planAllDated(),source,excluding);}
    private String planValidation(String date,JSONObject entry){return MealPlanData.validate(planAllDated(),planData(date,entry));}
    private void planError(String error){chefAlert().setTitle("План питания").setMessage(error).setPositiveButton("Закрыть",null).show();}
    private boolean planPersist(String week,String date,JSONObject original,JSONObject entry){
        String error=planValidation(date,entry);if(!error.isEmpty()){planError(error);return false;}
        weekStore(week,date,original,entry);return true;
    }
    private void planDishMenu(String week,String date,JSONObject entry){
        ArrayList<String> items=new ArrayList<>();ArrayList<Runnable> actions=new ArrayList<>();
        JSONObject recipe=findRecipe(entry.optInt("recipe"));boolean linked=planLeftover(entry);
        if(recipe!=null&&!linked&&!date.isEmpty()){
            items.add("Начать готовить");actions.add(()->planStartCooking(recipe,entry));
            if(entry.optInt("ready",-1)>=0){items.add("Расписание приготовления");actions.add(()->showPlanTiming(date,entry));}
        }
        if(recipe!=null){items.add("Изменить");actions.add(()->planMealSettings(week,date,entry));}
        items.add("Перенести");actions.add(()->assignWeekDish(week,date,entry));
        if(!linked&&!date.isEmpty()){items.add("Вернуть в идеи на неделю");actions.add(()->planReturnToIdeas(week,date,entry));}
        if(recipe!=null){
            items.add("Скопировать");actions.add(()->planChooseDestination(date,(target,meal)->{
                JSONObject copy=planClone(entry);planPut(copy,"uid",UUID.randomUUID().toString());planPut(copy,"meal",meal);
                if(planPersist(planDate(MealPlanRules.monday(planCalendar(target))),target,null,copy))planSelectDate(target);
            }));
            if(!linked&&!date.isEmpty()){items.add("Использовать приготовленное ранее");actions.add(()->planCreateLeftover(date,entry));}
        }
        items.add("Удалить из плана");actions.add(()->planRemove(week,date,entry));
        chefAlert().setTitle(recipe==null?"Запланированное блюдо":shortTitle(recipe)).setItems(items.toArray(new String[0]),(d,pos)->actions.get(pos).run()).setNegativeButton("Закрыть",null).show();
    }
    private interface PlanDestination {void choose(String date,int meal);}
    private void planChooseDestination(String initial,PlanDestination action){
        Calendar c=planCalendar(initial.isEmpty()?planSelectedDate.isEmpty()?planDate(Calendar.getInstance()):planSelectedDate:initial);
        new DatePickerDialog(this,(v,y,m,d)->{
            Calendar target=Calendar.getInstance();target.clear();target.set(y,m,d,0,0);String date=planDate(target);
            chefAlert().setTitle("Приём пищи · "+planDayLabel(date)).setItems(PLAN_MEALS,(x,meal)->action.choose(date,meal)).setNegativeButton("Отмена",null).show();
        },c.get(Calendar.YEAR),c.get(Calendar.MONTH),c.get(Calendar.DATE)).show();
    }
    private void planCreateLeftover(String date,JSONObject root){
        int prepared=root.optInt("portions"),consumed=root.optInt("consumePortions",prepared);
        long free=(long)prepared-consumed-planAllocated(root.optString("uid"),"");
        if(free<=0){planError("Свободных порций нет. В настройках исходного блюда укажите, сколько порций готовим и сколько съедим в этот день.");return;}
        planChooseDestination(date,(target,meal)->{
            JSONObject copy=planClone(root);planPut(copy,"uid",UUID.randomUUID().toString());planPut(copy,"sourceUid",root.optString("uid"));planPut(copy,"meal",meal);
            planPut(copy,"portions",(int)Math.min(free,Math.max(1,consumed)));copy.remove("consumePortions");planPut(copy,"ready",-1);planPut(copy,"reminder",false);
            if(!MealPlanRules.chronological(date,target)){planError("Употребление должно быть не раньше приготовления.");return;}
            planEdit(planDate(MealPlanRules.monday(planCalendar(target))),target,null,copy,true);
        });
    }
    private void planReturnToIdeas(String week,String date,JSONObject entry){
        String error=planValidation("",entry);if(!error.isEmpty()){planError(error);return;}
        String uid=entry.optString("uid"),source="plan:v2:"+date,target="plan:pool:"+week;
        JSONArray remaining=planWithout(planEntries(date),uid),ideas=planWithout(localArray(target),uid);ideas.put(entry);
        prefs.edit().putString(source,remaining.toString()).putString(target,ideas.toString()).apply();
        PlanAlarm.cancel(this,uid);renderAtSameScroll();showPlanIdeas(week);
    }
    private void planRemove(String week,String date,JSONObject entry){
        if(!planLeftover(entry)&&planAllocated(entry.optString("uid"),"")>0){
            planError("Есть связанные приёмы пищи. Сначала удалите или измените их; исходное приготовление сохранено.");return;
        }
        chefAlert().setMessage("Удалить запись из плана? Рецепт останется в книге.").setNegativeButton("Отмена",null).setPositiveButton("Удалить",(d,w)->{
            weekStore(week,date,entry,null);renderAtSameScroll();
        }).show();
    }
    // Session-local overrides: never change the recipe's global portions, methods or ingredient preferences.
    private boolean planCookingSession(JSONObject recipe){
        return hasActiveCookingForRecipe(recipe.optInt("id"))&&!sessionString(recipe.optInt("id"),"cooking:planUid","").isEmpty();
    }
    private boolean planCookingScreen(JSONObject recipe){
        return planCookingSession(recipe)&&(screen.equals("cook")||screen.equals("cookTimer"));
    }
    private void clearPlanCooking(SharedPreferences.Editor edit){
        edit.remove("cooking:planUid").remove("cooking:planRoute").remove("cooking:planPortions").remove("cooking:planIngredientChoices");
    }
    private void planStartCooking(JSONObject recipe,JSONObject entry){
        if(planLeftover(entry))return;
        if(!ingredientPlanOwned(recipe,entry)){planError("Принадлежность выбора в плане не подтверждена. Создайте новое блюдо.");return;}
        int id=recipe.optInt("id");if(!canStartSession(id))return;
        String uid=entry.optString("uid");
        if(hasActiveCookingForRecipe(id)){
            if(!MealPlanData.canResume(uid,sessionString(id,"cooking:planUid",""))){planError("Уже начато другое приготовление этого рецепта. Сначала завершите или отмените его.");return;}
            resumeCooking(recipe);return;
        }
        JSONObject initial=hasMethodGroups(recipe)?planMethods(recipe,entry):MethodDialogRules.legacyInitial(methodModel(recipe),entry.optInt("route",selectedRoute(recipe)));
        if(MethodDialogRules.needsChoice(methodModel(recipe))){showMethodDialog(recipe,initial,false,selection->{
            if(!canStartSession(id)||!MethodDialogRules.valid(recipe,methodModel(recipe),selection))return false;
            JSONObject chosen=planClone(entry);if(hasMethodGroups(recipe))planPut(chosen,"methods",selection);else planPut(chosen,"route",MethodDialogRules.route(methodModel(recipe),selection,selectedRoute(recipe)));
            rememberMethodChoice(recipe,selection);postCookingAction(recipe,()->planStartCookingConfirmed(recipe,chosen));return true;
        });return;}
        planStartCookingConfirmed(recipe,entry);
    }
    private void planStartCookingConfirmed(JSONObject recipe,JSONObject entry){
        if(!ingredientPlanOwned(recipe,entry)){planError("Выбор в плане принадлежит другому аккаунту или владелец не установлен.");return;}
        int id=recipe.optInt("id");if(!canStartSession(id))return;if(hasActiveCookingForRecipe(id)){planStartCooking(recipe,entry);return;}
        String uid=entry.optString("uid");JSONObject methods=hasMethodGroups(recipe)?planMethods(recipe,entry):new JSONObject();
        if(hasMethodGroups(recipe)&&(!MethodDialogRules.valid(recipe,recipe,methods)||!CombinedRecipeRules.ready(recipe,methods)||RecipeMethodGroups.activeSteps(recipe,methods).isEmpty())){
            planError("Уточните способ приготовления в настройках блюда.");return;
        }
        JSONObject snapshot=planClone(entry);
        JSONObject storedChoices=snapshot.optJSONObject("ingredientChoices");
        if(!ConditionalInstructions.validSelection(recipe,g->storedChoices==null?ingredientV1Selection(recipe,g):storedChoices.optString(ingredientV1Key(recipe,g),ingredientV1Selection(recipe,g)))){
            planError("Выбор ингредиента в плане устарел. Уточните его.");return;
        }
        planFreezeChoices(recipe,snapshot);
        JSONArray products=recipe.optJSONArray("ingredients");
        for(int i=0;products!=null&&i<products.length();i++){
            JSONObject item=products.optJSONObject(i);if(item==null)continue;JSONObject detail=recipePageDetail(recipe,i);
            if(hasMethodGroups(recipe)&&(!RecipeMethodGroups.matches(item,methods)||detail!=null&&!RecipeMethodGroups.matches(detail,methods)))continue;
            ArrayList<JSONObject> options=planChoices(recipe,item,detail,methods);
            if(!options.isEmpty()&&planIngredientChoice(recipe,snapshot,i,item,detail,options)==null){planError("Для выбранного способа уточните альтернативный ингредиент в настройках блюда: "+item.optString("name"));return;}
        }
        if(!prepareCooking(id)){cookingStorageError();return;}
        SharedPreferences.Editor edit=prefs.edit();clearPlanCooking(edit);
        edit.putInt("cooking:recipe",id).putInt("cooking:methodRecipe",id).putLong("cooking:startedAt",System.currentTimeMillis())
            .putString("cooking:recipeSnapshot",recipe.toString()).putString("cooking:planUid",uid).putInt("cooking:planPortions",entry.optInt("portions",planPortions(recipe)))
            .putString("cooking:planIngredientChoices",snapshot.optJSONObject("ingredientChoices").toString()).remove("cooking:focus");
        if(hasMethodGroups(recipe))edit.putString("cooking:selectedMethods",methods.toString());
        else edit.remove("cooking:selectedMethods").putInt("cooking:planRoute",entry.optInt("route",selectedRoute(recipe)));
        for(String step:CookingSessions.stepIds(recipe))edit.remove("step:"+step);
        edit.apply();if(!checkpointCooking(true,false)){cookingStorageError();return;}recipeId=id;focusStep="";startCooking();
    }
    private Dialog weekDialog(LinearLayout content,boolean tall){
        Dialog d=new Dialog(this);d.requestWindowFeature(Window.FEATURE_NO_TITLE);
        FrameLayout outer=new FrameLayout(this);GradientDrawable border=bg(CREAM,EDGE);border.setCornerRadius(dp(22));outer.setBackground(border);outer.setClipToOutline(true);
        content.setBackground(paperBackground());outer.addView(content,new FrameLayout.LayoutParams(-1,tall?-1:-2));
        d.setContentView(outer);d.show();Window w=d.getWindow();
        if(w!=null){w.setBackgroundDrawableResource(android.R.color.transparent);w.setGravity(Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL);w.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            WindowManager.LayoutParams a=w.getAttributes();a.dimAmount=.45f;w.setAttributes(a);
            android.util.DisplayMetrics metrics=getResources().getDisplayMetrics();
            w.setLayout(Math.min(metrics.widthPixels,dp(tall?840:560)),tall?Math.round(metrics.heightPixels*.92f):-2);
            w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE|WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);}
        return d;
    }
    private void weekDialogTitle(LinearLayout content,String title,String subtitle,Runnable close){
        LinearLayout head=horizontal();image(head,"characters/chef_spoon",44,47);
        LinearLayout words=column();TextView t=homeText(title,20,true);t.setGravity(Gravity.CENTER);add(words,t,0);
        TextView sub=homeText(subtitle,12,false);sub.setTextColor(DARK_ROSE);sub.setGravity(Gravity.CENTER);add(words,sub,2);
        head.addView(words,new LinearLayout.LayoutParams(0,-2,1));head.addView(planDayAction("×","Закрыть",false,close),new LinearLayout.LayoutParams(dp(42),dp(44)));add(content,head,0);
    }
    private ArrayList<Object> planJsonList(JSONArray input){
        ArrayList<Object> values=new ArrayList<>();for(int i=0;i<input.length();i++)values.add(input.opt(i));return values;
    }
    private JSONArray planJsonArray(List<?> values){JSONArray result=new JSONArray();for(Object value:values)result.put(value);return result;}
    private JSONArray planWithout(JSONArray input,String uid){
        return planJsonArray(MealPlanData.replace(planJsonList(input),uid,null,v->v instanceof JSONObject?((JSONObject)v).optString("uid"):""));
    }
    private void assignWeekDish(String week,String from,JSONObject entry){
        planChooseDestination(from,(target,meal)->{
            JSONObject moved=planClone(entry);planPut(moved,"meal",meal);
            String error=planValidation(target,moved);if(!error.isEmpty()){planError(error);return;}
            String sourceKey=from.isEmpty()?"plan:pool:"+week:"plan:v2:"+from,targetKey="plan:v2:"+target;
            JSONArray old=from.isEmpty()?localArray(sourceKey):planEntries(from);
            JSONArray next=planWithout(planEntries(target),entry.optString("uid"));next.put(moved);
            SharedPreferences.Editor edit=prefs.edit();
            if(!sourceKey.equals(targetKey))edit.putString(sourceKey,planWithout(old,entry.optString("uid")).toString());
            edit.putString(targetKey,next.toString()).apply();
            PlanAlarm.cancel(this,entry.optString("uid"));planReminder(target,moved);planSelectDate(target);
        });
    }
    private View weekSetting(String label,String value,String icon,Runnable action){
        LinearLayout row=horizontal();row.setPadding(dp(8),dp(7),dp(8),dp(7));if(uiV11())reviewFrame(row,8,7);else row.setBackground(bg(PAPER,EDGE));addIcon(row,icon,OLIVE,20);
        TextView name=homeText(label,13,true);name.setPadding(dp(6),0,dp(4),0);row.addView(name,new LinearLayout.LayoutParams(0,-2,1));
        TextView v=homeText(value,13,false);v.setTextColor(DARK_ROSE);v.setGravity(Gravity.END);v.setMaxLines(2);row.addView(v,new LinearLayout.LayoutParams(0,-2,1));
        addIcon(row,"chevron",OLIVE,16);row.setMinimumHeight(dp(43));click(row,label,action);return row;
    }
    private void planMealSettings(String week,String date,JSONObject entry){
        planEdit(week,date,entry,planClone(entry),false);
    }
    private void planNumber(String label,int value,int min,java.util.function.IntConsumer done){
        EditText n=new EditText(this);n.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);n.setText(String.valueOf(value));
        AlertDialog q=chefAlert().setTitle(label).setView(n).setNegativeButton("Отмена",null).setPositiveButton("Сохранить",null).create();
        q.setOnShowListener(v->q.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(x->{try{
            int count=Integer.parseInt(n.getText().toString());if(count<min||count>60)throw new NumberFormatException();q.dismiss();done.accept(count);
        }catch(NumberFormatException e){n.setError("От "+min+" до 60");}}));q.show();
    }
    private void planEdit(String week,String date,JSONObject original,JSONObject draft,boolean adding){
        JSONObject recipe=findRecipe(draft.optInt("recipe"));if(recipe==null){planError("Рецепт недоступен.");return;}
        boolean linked=planLeftover(draft);
        if(!linked&&!ingredientPlanOwned(recipe,draft)){planError("Владелец выбора в плане не подтверждён. Создайте новое блюдо.");return;}
        final String choiceAccount=ingredientAccount();
        if(!linked&&hasMethodGroups(recipe)&&!draft.has("methods"))planPut(draft,"methods",planClone(selectedMethods(recipe)));
        if(!linked&&!draft.has("consumePortions"))planPut(draft,"consumePortions",draft.optInt("portions",planPortions(recipe)));
        if(!linked)planFreezeChoices(recipe,draft);
        LinearLayout content=column();content.setPadding(dp(11),dp(8),dp(11),dp(11));Dialog[] d=new Dialog[1];
        weekDialogTitle(content,adding?"Добавить блюдо":"Настройки блюда",date.isEmpty()?"Идея на неделю":planDayLabel(date),()->d[0].dismiss());
        LinearLayout preview=horizontal();preview.addView(photo(recipe,85),new LinearLayout.LayoutParams(dp(95),dp(69)));
        LinearLayout description=column();description.setPadding(dp(7),0,0,0);add(description,recipeHeading(shortTitle(recipe),20,Typeface.BOLD),0);
        if(linked)add(description,homeText("Приготовлено ранее",13,true),2);
        preview.addView(description,new LinearLayout.LayoutParams(0,-2,1));add(content,preview,5);
        ScrollView scroller=new ScrollView(this);LinearLayout fields=column();scroller.addView(fields,new FrameLayout.LayoutParams(-1,-2));content.addView(scroller,new LinearLayout.LayoutParams(-1,0,1));
        Runnable[] repaint=new Runnable[1];repaint[0]=()->{
            fields.removeAllViews();int meal=draft.optInt("meal",-1),portions=draft.optInt("portions",1),ready=draft.optInt("ready",-1);
            if(!date.isEmpty()){
                if(adding&&meal>=0)add(fields,recipePageText(PLAN_MEALS[meal],17,Typeface.BOLD,OLIVE),5);
                else add(fields,weekSetting("Приём пищи",meal>=0&&meal<PLAN_MEALS.length?PLAN_MEALS[meal]:"Не задан","pot",()->chefAlert().setTitle("Приём пищи").setItems(PLAN_MEALS,(x,pos)->{planPut(draft,"meal",pos);repaint[0].run();}).setNegativeButton("Отмена",null).show()),4);
            }
            add(fields,weekSetting(linked?"Количество порций":"Готовим порций",String.valueOf(portions),"profile",()->planNumber("Количество порций",portions,1,count->{
                int consumed=draft.optInt("consumePortions",portions);
                planPut(draft,"portions",count);if(!linked)planPut(draft,"consumePortions",consumed==portions?count:Math.min(count,consumed));repaint[0].run();
            })),4);
            if(!linked&&!date.isEmpty()){
                int consumed=draft.optInt("consumePortions",portions);
                add(fields,weekSetting("Съедим в этот день",String.valueOf(consumed),"profile",()->planNumber("Съедим порций",consumed,0,count->{planPut(draft,"consumePortions",count);repaint[0].run();})),4);
                if(consumed<portions)add(fields,homeText("Остальные порции можно запланировать на другие дни.",12,false),2);
            }
            if(!date.isEmpty()){
                add(fields,weekSetting(linked?"Подать к":"Готово к",ready<0?"Не задано":planTime(ready),"clock",()->{
                    int value=ready<0?19*60:ready;new TimePickerDialog(this,(v,h,m)->{planPut(draft,"ready",h*60+m);repaint[0].run();},value/60,value%60,true).show();
                }),4);
                if(ready>=0)add(fields,recipePageLink("Не задавать время","",()->{planPut(draft,"ready",-1);planPut(draft,"reminder",false);repaint[0].run();}),0);
                if(!linked&&ready>=0){
                    boolean reminder=draft.optBoolean("reminder",!adding);
                    add(fields,weekSetting("Напоминание",reminder?"Включено":"Выключено","bell",()->{planPut(draft,"reminder",!reminder);repaint[0].run();}),3);
                    if(reminder&&!planNotificationsAllowed())add(fields,homeText("Уведомления отключены в настройках устройства. Разрешите их, чтобы получить напоминание.",12,false),3);
                    int minutes=planStartMinutes(recipe,draft);
                    if(minutes>0){long start=MealPlanRules.start(planDeadline(date,ready),minutes);add(fields,homeText("Начало: "+new java.text.SimpleDateFormat("d MMMM, HH:mm",new Locale("ru")).format(new Date(start)),13,true),3);}
                    else add(fields,homeText("Достоверное время начала неизвестно.",12,false),3);
                }
            }
            if(!linked&&hasMethodGroups(recipe)){
                JSONObject methods=planMethods(recipe,draft);JSONArray groups=RecipeMethodGroups.groups(recipe);
                for(int i=0;i<groups.length();i++){
                    JSONObject group=groups.optJSONObject(i);if(group==null)continue;
                    String key=group.optString("id");JSONObject option=RecipeMethodGroups.option(group,methods.optString(key));
                    add(fields,weekSetting(group.optString("title"),option==null?"Не выбрано":option.optString("title"),"pot",()->{
                        JSONArray options=group.optJSONArray("options");ArrayList<String> titles=new ArrayList<>(),ids=new ArrayList<>();
                        if(!group.optBoolean("required")){titles.add("Не выбрано");ids.add(null);}
                        for(int j=0;options!=null&&j<options.length();j++){JSONObject o=options.optJSONObject(j);if(o!=null){titles.add(o.optString("title"));ids.add(o.optString("id"));}}
                        chefAlert().setTitle(group.optString("title")).setItems(titles.toArray(new String[0]),(x,pos)->{
                            JSONObject next=planClone(methods);planPut(next,key,ids.get(pos)==null?JSONObject.NULL:ids.get(pos));planPut(draft,"methods",next);repaint[0].run();
                        }).setNegativeButton("Отмена",null).show();
                    }),4);
                }
            }else if(!linked&&routeOptions(recipe).length>1){
                String[] routes=routeOptions(recipe);int route=Math.max(0,Math.min(routes.length-1,draft.optInt("route",selectedRoute(recipe))));
                add(fields,weekSetting("Способ приготовления",routes[route],"pot",()->chefAlert().setTitle("Способ приготовления").setItems(routes,(x,pos)->{planPut(draft,"route",pos);repaint[0].run();}).setNegativeButton("Отмена",null).show()),4);
            }
            if(!linked)add(fields,weekSetting("Ингредиенты","Уточнить","",()->planIngredientSettings(recipe,draft)),5);
        };repaint[0].run();
        add(content,weekAction(adding?"Добавить в план":"Сохранить","check",OLIVE,()->{
            if(!linked&&hasMethodGroups(recipe)&&(!RecipeMethodGroups.ready(recipe,planMethods(recipe,draft))||!CombinedRecipeRules.ready(recipe,planMethods(recipe,draft)))){planError("Выберите совместимые способы приготовления.");return;}
            if(!choiceAccount.equals(ingredientAccount())||!linked&&!ingredientPlanOwned(recipe,draft)){planError("Аккаунт изменился.");return;}
            if(!linked){
                if(IngredientChoices.present(recipe))planPut(draft,"ingredientChoicesBasePortions",planPortions(recipe));
                else draft.remove("ingredientChoicesBasePortions");
                try{planPut(draft,"ingredientsSnapshot",planIngredients(recipe,draft));}
                catch(IllegalStateException invalid){planError(invalid.getMessage());return;}
            }
            if(planPersist(week,date,original,draft)){d[0].dismiss();if(date.isEmpty())renderAtSameScroll();else planSelectDate(date);}
        }),7);d[0]=weekDialog(content,true);
    }
    private ArrayList<JSONObject> planChoices(JSONObject recipe,JSONObject item,JSONObject detail,JSONObject methods){
        ArrayList<JSONObject> authored=authoredProductChoices(item);if(authored!=null)return authored;
        ArrayList<JSONObject> choices=new ArrayList<>();
        if(RecipePageRules.toTaste(item.optString("quantity")))return choices;
        JSONArray options=detail==null?null:detail.optJSONArray("alternatives32");
        if(options==null&&detail!=null)options=detail.optJSONArray("alternatives");
        if(options!=null&&options.length()>0){
            HashSet<String> seen=new HashSet<>();
            for(int i=0;i<options.length();i++){JSONObject option=options.optJSONObject(i);if(option!=null&&RecipeMethodGroups.matches(option,methods)&&!option.optString("name").trim().isEmpty()&&seen.add(recipePageChoiceId(option)))choices.add(option);}
        }else for(String name:RecipePageRules.legacyAlternatives(item.optString("name"),item.optString("quantity"))){
            JSONObject v=new JSONObject();planPut(v,"name",name);choices.add(v);
        }return choices;
    }
    private JSONObject planIngredientChoice(JSONObject recipe,JSONObject entry,int index,JSONObject item,JSONObject detail,ArrayList<JSONObject> choices){
        JSONObject stored=entry.optJSONObject("ingredientChoices");String key=recipePageChoiceKey(recipe,index,item,detail);
        String id=stored!=null&&stored.has(key)?stored.optString(key):prefs.getString(key,detail==null?"":detail.optString("defaultProductId",""));
        for(JSONObject option:choices)if(recipePageChoiceId(option).equals(id))return option;return item.has("choiceOptions")&&!choices.isEmpty()?choices.get(0):null;
    }
    private void planFreezeChoices(JSONObject recipe,JSONObject entry){
        JSONObject choices=entry.optJSONObject("ingredientChoices");
        if(choices==null){choices=new JSONObject();planPut(entry,"ingredientChoices",choices);}
        JSONArray groups=IngredientChoices.groups(recipe);
        for(int i=0;i<groups.length();i++){
            JSONObject group=groups.optJSONObject(i);String gid=group.optString("id"),key=ingredientV1Key(recipe,gid);
            if(!choices.has(key))planPut(choices,key,ConditionalInstructions.planChoice(recipe,group,ingredientV1Selection(recipe,gid)));
        }
        JSONArray ingredients=recipe.optJSONArray("ingredients");
        for(int i=0;ingredients!=null&&i<ingredients.length();i++){
            JSONObject item=ingredients.optJSONObject(i);if(item==null)continue;JSONObject detail=recipePageDetail(recipe,i);
            String key=recipePageChoiceKey(recipe,i,item,detail);
            if(!choices.has(key))planPut(choices,key,prefs.getString(key,detail==null?"":detail.optString("defaultProductId","")));
        }
    }
    private JSONArray planIngredients(JSONObject recipe,JSONObject entry){
        if(IngredientChoices.present(recipe)){
            try{
                JSONObject stored=entry.optJSONObject("ingredientChoices");
                IngredientChoices.Selection choice=gid->stored==null?ingredientV1Selection(recipe,gid):stored.optString(ingredientV1Key(recipe,gid),ingredientV1Selection(recipe,gid));
                if(!ConditionalInstructions.validSelection(recipe,choice))throw new IllegalStateException("Уточните устаревший выбор ингредиента в плане.");
                return IngredientChoices.projectRecipe(recipe,hasMethodGroups(recipe)?planMethods(recipe,entry):null,choice,1,true);
            }catch(JSONException invalid){throw new IllegalStateException(invalid);}
        }
        JSONArray result=new JSONArray(),ingredients=recipe.optJSONArray("ingredients");
        JSONObject methods=hasMethodGroups(recipe)?planMethods(recipe,entry):new JSONObject();
        for(int i=0;ingredients!=null&&i<ingredients.length();i++){
            JSONObject item=ingredients.optJSONObject(i);if(item==null)continue;
            JSONObject detail=recipePageDetail(recipe,i);
            if(hasMethodGroups(recipe)&&(!RecipeMethodGroups.matches(item,methods)||detail!=null&&!RecipeMethodGroups.matches(detail,methods)))continue;
            if(detail!=null&&!detail.optBoolean("shopping",true))continue;
            JSONObject option=planIngredientChoice(recipe,entry,i,item,detail,planChoices(recipe,item,detail,methods));
            JSONObject q=option==null?null:RecipeMethodGroups.quantity(option,methods);
            if(q==null&&detail!=null)q=RecipeMethodGroups.quantity(detail,methods);
            JSONObject value=new JSONObject();planPut(value,"index",i);
            planPut(value,"name",option==null?item.optString("name"):option.optString("name"));
            JSONObject identity=option==null?detail:option;planPut(value,"productId",identity==null||identity.isNull("productId")?"":identity.optString("productId",""));
            planPut(value,"quantity",q==null?item.optString("quantity"):q.optString("raw",item.optString("quantity")));
            planPut(value,"scalable",q==null||q.optBoolean("scalable",true));result.put(value);
        }
        return result;
    }
    private void planIngredientSettings(JSONObject recipe,JSONObject entry){
        JSONArray ingredients=recipe.optJSONArray("ingredients");JSONObject methods=hasMethodGroups(recipe)?planMethods(recipe,entry):new JSONObject();
        ArrayList<String> titles=new ArrayList<>();ArrayList<Runnable> edits=new ArrayList<>();
        JSONObject stored=entry.optJSONObject("ingredientChoices");
        if(stored==null){stored=new JSONObject();planPut(entry,"ingredientChoices",stored);}
        final JSONObject selection=stored;
        JSONArray groups=IngredientChoices.groups(recipe);
        for(int i=0;i<groups.length();i++){
            JSONObject group=groups.optJSONObject(i);String gid=group.optString("id"),key=ingredientV1Key(recipe,gid);
            JSONArray options=group.optJSONArray("options");boolean optional=IngredientChoices.optional(group);
            String rawChoice=selection.optString(key,ingredientV1Selection(recipe,gid));
            String chosen=ConditionalInstructions.planChoice(recipe,group,rawChoice);
            boolean staleChoice=ConditionalInstructions.present(recipe)&&!IngredientChoices.selected(group,rawChoice).equals(chosen);
            ArrayList<String> names=new ArrayList<>(),ids=new ArrayList<>();
            if(optional){names.add("Не добавлять");ids.add("");}
            String label=staleChoice?"Устаревший выбор — уточните":optional?"По желанию":"На выбор";
            for(int j=0;j<options.length();j++){
                JSONObject option=options.optJSONObject(j);names.add(option.optString("name")+" · "+option.optString("quantity"));ids.add(option.optString("id"));
                if(chosen.equals(option.optString("id")))label+=" · "+option.optString("name");
            }
            titles.add(label);edits.add(()->chefAlert().setTitle("Выбор ингредиента").setItems(names.toArray(new String[0]),(d,pos)->{
                planPut(selection,key,ids.get(pos));planIngredientSettings(recipe,entry);
            }).setNegativeButton("Отмена",null).show());
        }
        for(int i=0;ingredients!=null&&i<ingredients.length();i++){
            JSONObject item=ingredients.optJSONObject(i);if(item==null)continue;JSONObject detail=recipePageDetail(recipe,i);
            if(hasMethodGroups(recipe)&&(!RecipeMethodGroups.matches(item,methods)||detail!=null&&!RecipeMethodGroups.matches(detail,methods)))continue;
            ArrayList<JSONObject> choices=planChoices(recipe,item,detail,methods);if(choices.isEmpty())continue;
            JSONObject chosen=planIngredientChoice(recipe,entry,i,item,detail,choices);
            String key=recipePageChoiceKey(recipe,i,item,detail);
            titles.add(item.optString("name")+(chosen==null?"":" · "+chosen.optString("name")));
            edits.add(()->{
                ArrayList<String> options=new ArrayList<>();options.add("Исходный ингредиент");for(JSONObject v:choices)options.add(v.optString("name"));
                chefAlert().setTitle(item.optString("name")).setItems(options.toArray(new String[0]),(d,pos)->{planPut(selection,key,pos==0?"":recipePageChoiceId(choices.get(pos-1)));planIngredientSettings(recipe,entry);}).setNegativeButton("Закрыть",null).show();
            });
        }
        if(titles.isEmpty()){planError("Для выбранного способа нет альтернативных ингредиентов.");return;}
        chefAlert().setTitle("Ингредиенты и начинки").setItems(titles.toArray(new String[0]),(d,pos)->edits.get(pos).run()).setNegativeButton("Готово",null).show();
    }
    private void choosePlanShopping(String week,String date){
        chefAlert().setTitle("Покупки по плану").setItems(new String[]{"Сегодня","Выбранный день","Вся неделя"},(d,pos)->{
            String selected=pos==0?planDate(Calendar.getInstance()):date;
            String selectedWeek=pos==0?planDate(MealPlanRules.monday(planCalendar(selected))):week;
            planShopping(selectedWeek,pos==2?"":selected);
        }).setNegativeButton("Отмена",null).show();
    }
    private JSONArray planShoppingProjection(String week,String date,JSONArray previous,ArrayList<JSONObject> generated){
        ArrayList<WeekDish> dishes=new ArrayList<>();
        if(date.isEmpty())dishes.addAll(weekDishes(week));else{
            JSONArray entries=planEntries(date);for(int i=0;i<entries.length();i++)if(entries.optJSONObject(i)!=null)dishes.add(new WeekDish(date,entries.optJSONObject(i)));
        }
        HashMap<String,JSONObject> existing=new HashMap<>();
        for(int i=0;i<previous.length();i++){JSONObject p=previous.optJSONObject(i);if(p!=null&&!p.optString("planWeek").isEmpty())existing.put(p.optString("source"),p);}
        HashSet<String> sources=new HashSet<>(),uids=new HashSet<>();
        for(WeekDish dish:dishes){
            JSONObject entry=dish.entry;if(planLeftover(entry))continue;
            JSONObject recipe=findRecipe(entry.optInt("recipe"));if(recipe==null)continue;
            if(!ingredientPlanOwned(recipe,entry))throw new IllegalStateException("Владелец выбора в плане не подтверждён.");
            String uid=entry.optString("uid");if(uid.isEmpty())continue;uids.add(uid);
            JSONArray ingredients=entry.optJSONArray("ingredientsSnapshot");if(ingredients==null)ingredients=planIngredients(recipe,entry);
            double factor=(double)entry.optInt("portions",planPortions(recipe))/Math.max(1,entry.optInt("ingredientChoicesBasePortions",planPortions(recipe)));
            for(int i=0;i<ingredients.length();i++){
                JSONObject ingredient=ingredients.optJSONObject(i);if(ingredient==null)continue;
                String source=recipe.optInt("id")+":plan:"+uid+":"+IngredientChoices.planSuffix(ingredient,i);if(!sources.add(source))continue;
                String raw=ingredient.optString("quantity"),amount=ingredient.has("choiceGroup")?IngredientChoices.amount(ingredient,factor):MealPlanData.amount(raw,factor,ingredient.optBoolean("scalable",true));
                String name=ingredient.optString("name");JSONObject old=existing.get(source),row=new JSONObject();
                planPut(row,"id",old==null?UUID.randomUUID().toString():old.optString("id"));planPut(row,"source",source);planPut(row,"planWeek",week);planPut(row,"planDate",dish.date);
                planPut(row,"name",name);planPut(row,"quantity",amount);planPut(row,"recipe",recipe.optString("title"));planPut(row,"productId",ingredient.optString("productId",""));
                planPut(row,"checked",old!=null&&MealPlanData.keepChecked(old.optBoolean("checked"),old.optString("name"),old.optString("quantity"),name,amount));
                generated.add(row);
            }
        }
        ArrayList<Object> additions=new ArrayList<>(generated);
        return planJsonArray(MealPlanData.reconcile(planJsonList(previous),additions,uids,week,date,v->{
            if(!(v instanceof JSONObject))return new MealPlanData.ShoppingKey("","","");
            JSONObject p=(JSONObject)v;return new MealPlanData.ShoppingKey(p.optString("source"),p.optString("planWeek"),p.optString("planDate"));
        }));
    }
    private void planShopping(String week,String date){
        final String choiceAccount=ingredientAccount();
        JSONArray before=localArray("shopping");ArrayList<JSONObject> rows=new ArrayList<>();final JSONArray projection;
        try{projection=planShoppingProjection(week,date,before,rows);}catch(IllegalStateException invalid){planError(invalid.getMessage());return;}
        HashSet<String> checkedAfter=new HashSet<>();for(int i=0;i<projection.length();i++){JSONObject p=projection.optJSONObject(i);if(p!=null&&p.optBoolean("checked"))checkedAfter.add(p.optString("id"));}
        int changed=0;for(int i=0;i<before.length();i++){JSONObject p=before.optJSONObject(i);if(p!=null&&p.optBoolean("checked")&&!checkedAfter.contains(p.optString("id")))changed++;}
        LinearLayout content=column();content.setPadding(dp(11),dp(8),dp(11),dp(11));Dialog[] d=new Dialog[1];
        weekDialogTitle(content,"Покупки по плану",date.isEmpty()?planWeekCaption(planCalendar(week)):planDayLabel(date),()->d[0].dismiss());
        add(content,homeText("Позиций из плана: "+rows.size()+". Ручные покупки сохраняются.",15,true),6);
        if(date.isEmpty())add(content,homeText("В недельный расчёт входят идеи без назначенного дня.",12,false),3);
        if(changed>0)add(content,homeText("Внимание: "+changed+" отмеченных позиций будут изменены или убраны. Проверьте итог.",14,true),4);
        ScrollView scroll=new ScrollView(this);LinearLayout list=column();scroll.addView(list,new FrameLayout.LayoutParams(-1,-2));content.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        if(rows.isEmpty())add(list,homeText("Нет продуктов для выбранного периода.",14,false),6);
        ArrayList<MealPlanData.Need> needs=new ArrayList<>();
        for(JSONObject p:rows)needs.add(new MealPlanData.Need(p.optString("productId"),p.optString("name"),p.optString("quantity")));
        for(MealPlanData.Need need:MealPlanData.totals(needs)){
            LinearLayout line=horizontal();TextView name=homeText(need.name,14,true);line.addView(name,new LinearLayout.LayoutParams(0,-2,1));TextView quantity=homeText(need.amount,13,false);quantity.setGravity(Gravity.END);line.addView(quantity,new LinearLayout.LayoutParams(-2,-2));add(list,line,5);
        }
        if(!rows.isEmpty())add(list,homeText("Совместимые количества объединены в предварительном итоге. В покупках сохраняется связь каждого продукта с рецептом.",12,false),7);
        add(content,weekAction("Добавить в покупки","check",OLIVE,()->{
            if(!choiceAccount.equals(ingredientAccount())||!localArray("shopping").toString().equals(before.toString())){d[0].dismiss();planError("Список или аккаунт изменился. Откройте предварительный просмотр повторно.");return;}
            saveArray("shopping",projection);d[0].dismiss();navigate("shopping");
        }),7);d[0]=weekDialog(content,true);
    }
    private int planStepMinutes(JSONObject step){
        JSONObject timing=step.optJSONObject("timing");
        if(timing!=null){if("included".equals(timing.optString("mode")))return 0;JSONObject elapsed=timing.optJSONObject("elapsedSeconds");if(elapsed!=null){double max=elapsed.optDouble("max",-1);if(Double.isFinite(max)&&max>=0)return (int)Math.ceil(max/60.0);}}
        JSONArray timers=step.optJSONArray("timers");int seconds=0;
        for(int i=0;timers!=null&&i<timers.length();i++){
            JSONObject t=timers.optJSONObject(i);if(t!=null&&!t.optString("label").startsWith("ИЛИ "))seconds+=t.optInt("maxSeconds",t.optInt("minSeconds"));
        }
        return (seconds+59)/60;
    }
    private void planSchedule(LinearLayout target,List<JSONObject> steps,long end,int minutes){
        int[] known=new int[steps.size()];for(int i=0;i<known.length;i++)known[i]=planStepMinutes(steps.get(i));
        int[] allocated=PlanMath.allocate(minutes,known);long total=0;for(int value:allocated)total+=value;
        if(total>minutes){add(target,homeText("Длительности этапов не согласованы с общей оценкой. Точное расписание недоступно.",13,false),4);return;}
        long cursor=end-total*60000L;
        if(total<minutes)add(target,homeText("Резерв времени: "+(minutes-total)+" мин",12,false),3);
        for(int i=0;i<steps.size();i++){
            LinearLayout row=horizontal();TextView time=homeText(planClock(cursor),12,true);time.setGravity(Gravity.CENTER);time.setBackground(bg(SAGE,0));row.addView(time,new LinearLayout.LayoutParams(dp(52),dp(24)));
            TextView title=homeText(stepTitle(steps.get(i))+" · "+(known[i]==0?"≈ ":"")+allocated[i]+" мин",12,false);
            title.setPadding(dp(6),0,0,0);row.addView(title,new LinearLayout.LayoutParams(0,-2,1));add(target,row,3);cursor+=allocated[i]*60000L;
        }
    }
    private void showPlanTiming(String date,JSONObject entry){
        JSONObject recipe=findRecipe(entry.optInt("recipe"));if(recipe==null||planLeftover(entry))return;
        int ready=entry.optInt("ready",-1),minutes=planStartMinutes(recipe,entry);
        if(ready<0||minutes<=0){planError("Укажите достоверное время готовности и способ приготовления.");return;}
        long deadline=planDeadline(date,ready),start=MealPlanRules.start(deadline,minutes);
        LinearLayout content=column();content.setPadding(dp(11),dp(8),dp(11),dp(11));Dialog[] d=new Dialog[1];
        weekDialogTitle(content,"Расписание приготовления",shortTitle(recipe),()->d[0].dismiss());
        add(content,recipeHeading("Начать "+new java.text.SimpleDateFormat("d MMMM, HH:mm",new Locale("ru")).format(new Date(start)),21,Typeface.BOLD),6);
        add(content,homeText("Готово к "+planTime(ready)+" · ориентировочно "+human(minutes*60L),13,false),3);
        ScrollView scroll=new ScrollView(this);LinearLayout list=column();scroll.addView(list,new FrameLayout.LayoutParams(-1,-2));content.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        ArrayList<JSONObject> steps=new ArrayList<>(),parallel=new ArrayList<>();
        if(hasMethodGroups(recipe))steps.addAll(RecipeMethodGroups.activeSteps(recipe,planMethods(recipe,entry)));
        else{
            JSONArray groups=recipe.optJSONArray("groups");boolean[] flags=routeFlags(recipe);int route=entry.optInt("route",selectedRoute(recipe));
            for(int i=0;groups!=null&&i<groups.length();i++){
                JSONObject g=groups.optJSONObject(i);if(g==null||!CookingRoute.visible(recipe.optInt("id"),flags,route,i))continue;
                boolean rice=recipe.optInt("id")==10&&g.optString("title").contains("риса");
                JSONArray ss=g.optJSONArray("steps");for(int j=0;ss!=null&&j<ss.length();j++){JSONObject step=ss.optJSONObject(j);if(step!=null&&RecipeMethodGroups.actionable(step))(rice?parallel:steps).add(step);}
            }
        }
        planSchedule(list,steps,deadline,minutes);if(!parallel.isEmpty()){add(list,homeText("Параллельное приготовление",15,true),6);planSchedule(list,parallel,deadline,30);}
        add(content,weekAction("Начать готовить","play",OLIVE,()->{d[0].dismiss();planStartCooking(recipe,entry);}),6);d[0]=weekDialog(content,true);
    }
    private boolean planPantryMatch(JSONObject recipe){
        Set<String> selected=prefs.getStringSet("pantry",Collections.emptySet());if(selected.isEmpty())return false;
        JSONArray a=ingredientV1Pantry(recipe,false);int count=0;
        for(int i=0;a!=null&&i<a.length();i++){
            String name=a.optJSONObject(i).optString("name");if(pantryKey(name).contains("по желанию"))continue;
            count++;if(!selected.contains(pantryKey(name)))return false;
        }
        return count>0;
    }
    private View planChip(String label,String icon,boolean selected,Runnable action){
        LinearLayout v=horizontal();v.setGravity(Gravity.CENTER);v.setPadding(dp(7),dp(3),dp(7),dp(3));
        v.setBackground(cookingRelief(selected?OLIVE:Color.TRANSPARENT,selected?OLIVE:EDGE));
        if(!icon.isEmpty())addIcon(v,icon,selected?Color.WHITE:DARK_ROSE,14);
        TextView t=homeText(label,11,false);t.setTextColor(selected?Color.WHITE:INK);t.setPadding(dp(icon.isEmpty()?0:4),0,0,0);
        t.setGravity(Gravity.CENTER);t.setSingleLine(true);v.addView(t,new LinearLayout.LayoutParams(-2,-2));click(v,label,action);return v;
    }
    private void planChipRow(LinearLayout parent,LinearLayout content){
        HorizontalScrollView h=new HorizontalScrollView(this);h.setHorizontalScrollBarEnabled(false);h.setClipToPadding(false);
        h.addView(content,new FrameLayout.LayoutParams(-2,-2));add(parent,h,3);
    }
    // Reserve a separate navigation control; never show a truncated trailing category.

    private void appendPlanChip(LinearLayout row,View v){
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,dp(29));lp.rightMargin=dp(4);row.addView(v,lp);
    }
    private void weekPicker(String week,String date){recipePickerSheet(week,date,false,false);}
    private void calculatorPicker(){recipePickerSheet("","",true,false);}
    private void shoppingPicker(){recipePickerSheet("","",false,true);}
    private View pickerChip(String label,String icon,boolean selected,boolean shopping,Runnable action){
        if(!shopping)return planChip(label,icon,selected,action);
        LinearLayout chip=horizontal();chip.setGravity(Gravity.CENTER);
        chip.setPadding(dp(7),dp(3),dp(7),dp(3));
        chip.setBackground(cookingRelief(selected?DARK_ROSE:Color.TRANSPARENT,selected?DARK_ROSE:EDGE));
        if(!icon.isEmpty())addIcon(chip,icon,selected?Color.WHITE:DARK_ROSE,14);
        TextView text=homeText(label,11,false);text.setTextColor(selected?Color.WHITE:INK);
        text.setPadding(dp(icon.isEmpty()?0:4),0,0,0);text.setGravity(Gravity.CENTER);text.setSingleLine(true);
        chip.addView(text,new LinearLayout.LayoutParams(-2,-2));click(chip,label,action);return chip;
    }
    private void recipePickerSheet(String week,String date,boolean calculator,boolean shopping){
        final int accent=shopping?DARK_ROSE:OLIVE;
        final int selectedFill=shopping?BLUSH:SAGE;
        final LinkedHashSet<Integer> chosen=new LinkedHashSet<>();
        final int[] quick={0},order={0};final String[] category={""};
        LinearLayout content=column();content.setPadding(dp(9),dp(7),dp(9),dp(9));Dialog[] dialog=new Dialog[1];
        weekDialogTitle(content,calculator?"Выберите рецепт":shopping?"Добавить рецепты":"Что будем готовить?",calculator?"Для кулинарного калькулятора":shopping?"Выберите блюда для списка покупок":date.isEmpty()?"Выберите блюда на неделю":planDayLabel(date),()->dialog[0].dismiss());
        LinearLayout searchRow=horizontal();searchRow.setBackground(bg(PAPER,shopping?DARK_ROSE:EDGE));searchRow.setPadding(dp(8),0,dp(8),0);addIcon(searchRow,"search",MUTED,19);
        EditText search=new EditText(this);search.setSingleLine(true);search.setTextSize(13);search.setTextColor(INK);search.setBackgroundColor(Color.TRANSPARENT);search.setHint("Блюдо или ингредиент…");searchRow.addView(search,new LinearLayout.LayoutParams(0,dp(42),1));add(content,searchRow,5);
        LinearLayout filters=horizontal();add(content,filters,5);
        TextView count=homeText("",12,false);count.setTextColor(MUTED);add(content,count,4);
        ArrayList<JSONObject> visible=new ArrayList<>();
        ListView list=new ListView(this);list.setDivider(null);list.setCacheColorHint(Color.TRANSPARENT);list.setClipToPadding(false);list.setPadding(0,dp(2),0,dp(2));
        content.addView(list,new LinearLayout.LayoutParams(-1,0,1));
        LinearLayout footer=column();footer.setPadding(dp(7),dp(6),dp(7),dp(7));footer.setBackground(shopping?shoppingSurface(0xfffff6ef,0xffefd7ce,DARK_ROSE,16):cookingRelief(SAGE,OLIVE));
        LinearLayout summary=horizontal();TextView selected=homeText("Выбрано блюд: 0",15,true);summary.addView(selected,new LinearLayout.LayoutParams(0,-2,1));
        LinearLayout thumbs=horizontal();summary.addView(thumbs);add(footer,summary,0);
        View save=weekAction(calculator?"Открыть калькулятор":shopping?"Добавить в покупки":date.isEmpty()?"Добавить в меню":"Добавить на день","check",DARK_ROSE,()->{
            if(chosen.isEmpty())return;
            if(calculator){recipeId=chosen.iterator().next();dialog[0].dismiss();navigate("calculator");return;}
            if(shopping){ArrayList<Integer> pending=new ArrayList<>(chosen);dialog[0].dismiss();addShoppingBatch(pending,0);return;}
            for(int id:chosen){JSONObject recipe=findRecipe(id);if(recipe==null)continue;JSONObject entry=planEntry(UUID.randomUUID().toString(),recipe,-1,-1,planPortions(recipe));weekStore(week,date,null,entry);}
            if(!date.isEmpty())planByDay=true;dialog[0].dismiss();renderAtSameScroll();
        });add(footer,save,5);add(content,footer,4);
        Runnable update=()->{selected.setText(calculator?(chosen.isEmpty()?"Выберите один рецепт":"Рецепт выбран"):"Выбрано блюд: "+chosen.size());thumbs.removeAllViews();int n=0;for(int id:chosen){JSONObject recipe=findRecipe(id);if(recipe==null||n++>=3)break;LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(dp(34),dp(30));lp.leftMargin=dp(3);thumbs.addView(photo(recipe,34),lp);}save.setEnabled(!chosen.isEmpty());save.setAlpha(chosen.isEmpty()?.55f:1f);};
        BaseAdapter adapter=new BaseAdapter(){
            @Override public int getCount(){return visible.size();}
            @Override public Object getItem(int position){return visible.get(position);}
            @Override public long getItemId(int position){return visible.get(position).optInt("id");}
            @Override public View getView(int position,View convert,android.view.ViewGroup parent){
                JSONObject recipe=visible.get(position);int id=recipe.optInt("id");boolean active=chosen.contains(id);
                LinearLayout holder=convert instanceof LinearLayout?(LinearLayout)convert:column();holder.removeAllViews();holder.setPadding(dp(1),dp(1),dp(1),dp(3));
                LinearLayout row=horizontal();row.setPadding(dp(4),dp(3),dp(5),dp(3));GradientDrawable bg=shopping&&active?shoppingSurface(0xffffeee7,selectedFill,accent,15):cookingRelief(active?selectedFill:Color.TRANSPARENT,active?accent:EDGE);bg.setCornerRadius(dp(15));row.setBackground(bg);
                row.addView(photo(recipe,60),new LinearLayout.LayoutParams(dp(largeLayout()?115:78),dp(largeLayout()?57:54)));
                LinearLayout info=column();info.setPadding(dp(6),0,dp(4),0);TextView title=homeText(shortTitle(recipe),largeLayout()?16:14,true);title.setMaxLines(2);title.setEllipsize(TextUtils.TruncateAt.END);add(info,title,0);
                TextView meta=homeText(recipe.optString("category")+" · "+knownRecipeTime(recipe),11,false);meta.setTextColor(MUTED);meta.setMaxLines(2);add(info,meta,2);row.addView(info,new LinearLayout.LayoutParams(0,-2,1));
                FrameLayout tap=new FrameLayout(MainActivity.this);TextView mark=homeText(active?"✓":"",18,true);mark.setGravity(Gravity.CENTER);mark.setTextColor(Color.WHITE);
                GradientDrawable outline=new GradientDrawable();outline.setShape(GradientDrawable.OVAL);outline.setColor(active?accent:Color.TRANSPARENT);outline.setStroke(dp(1.5f),accent);mark.setBackground(outline);
                tap.addView(mark,new FrameLayout.LayoutParams(dp(25),dp(25),Gravity.CENTER));row.addView(tap,new LinearLayout.LayoutParams(dp(42),dp(44)));
                Runnable toggle=()->{if(calculator){boolean was=chosen.contains(id);chosen.clear();if(!was)chosen.add(id);}else if(!chosen.add(id))chosen.remove(id);update.run();notifyDataSetChanged();};
                click(row,(active?"Убрать ":"Выбрать ")+recipe.optString("title"),toggle);click(tap,active?"Снять выбор":"Выбрать",toggle);add(holder,row,0);return holder;
            }
        };list.setAdapter(adapter);
        Runnable populate=()->{
            visible.clear();String q=pantryKey(search.getText().toString());
            for(int i=0;i<recipes.length();i++){
                JSONObject recipe=recipes.optJSONObject(i);if(recipe==null)continue;int id=recipe.optInt("id");String hay=pantryKey(recipe.optString("title")+" "+recipe.optString("category")+" "+recipe.optJSONArray("ingredients"));
                boolean match=true;for(String word:q.split(" "))if(!hay.contains(word))match=false;
                if(!match||(!category[0].isEmpty()&&!matchesCategory(recipe,category[0])))continue;
                if(quick[0]==1&&!prefs.getBoolean("favorite:"+id,false))continue;
                if(quick[0]==2&&!prefs.contains("recipe:cooked:"+id))continue;
                if(quick[0]==3&&(planDuration(recipe)<=0||planDuration(recipe)>30))continue;
                if(quick[0]==4&&!planPantryMatch(recipe))continue;
                visible.add(recipe);
            }
            if(order[0]==1)visible.sort(Comparator.comparing(x->x.optString("title"),java.text.Collator.getInstance(new Locale("ru"))));
            else if(order[0]==2)visible.sort(Comparator.comparingInt(x->planDuration(x)>0?planDuration(x):Integer.MAX_VALUE));
            else if(order[0]==3)visible.sort(Comparator.comparingInt((JSONObject x)->x.optInt("id")).reversed());
            else visible.sort(Comparator.comparingLong((JSONObject x)->prefs.getLong(quick[0]==2?"recipe:cooked:"+x.optInt("id"):"recipe:opens:"+x.optInt("id"),0)).reversed());
            count.setText("Найдено: "+visible.size()+(visible.isEmpty()?" · попробуйте другой запрос":""));adapter.notifyDataSetChanged();
        };
        Runnable[] repaint=new Runnable[1];repaint[0]=()->{
            filters.removeAllViews();
            View all=pickerChip("Все","",quick[0]==0&&category[0].isEmpty(),shopping,()->{quick[0]=0;category[0]="";repaint[0].run();populate.run();});
            View fav=pickerChip("Избранное","heart",quick[0]==1,shopping,()->{quick[0]=quick[0]==1?0:1;repaint[0].run();populate.run();});
            String catLabel=category[0].isEmpty()?"Категории":category[0];View cat=pickerChip(catLabel+" ⌄","",!category[0].isEmpty(),shopping,()->{
                String[] names=new String[CATEGORY_TILES.length+1];names[0]="Все категории";for(int i=0;i<CATEGORY_TILES.length;i++)names[i+1]=CATEGORY_TILES[i][0];
                chefAlert().setTitle("Категории").setItems(names,(x,pos)->{category[0]=pos==0?"":(CATEGORY_TILES[pos-1].length==3?CATEGORY_TILES[pos-1][2]:CATEGORY_TILES[pos-1][0]);repaint[0].run();populate.run();}).setNegativeButton("Закрыть",null).show();
            });
            for(View v:new View[]{all,fav,cat}){
                LinearLayout chip=(LinearLayout)v;chip.setPadding(dp(3),dp(2),dp(3),dp(2));TextView t=(TextView)chip.getChildAt(chip.getChildCount()-1);t.setMaxLines(1);t.setEllipsize(TextUtils.TruncateAt.END);t.setLayoutParams(new LinearLayout.LayoutParams(0,dp(25),1));
                LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,dp(38),1);lp.rightMargin=dp(3);filters.addView(v,lp);
            }
            View more=iconButton("filters","Фильтры и сортировка",accent,()->{
                String[] names={"Все рецепты","Недавно приготовленные","До 30 минут","Из продуктов дома","По популярности","По алфавиту","По времени","Сначала новые"};
                chefAlert().setTitle("Фильтры и сортировка").setItems(names,(x,pos)->{if(pos<4)quick[0]=pos==0?0:pos+1;else order[0]=pos-4;repaint[0].run();populate.run();}).setNegativeButton("Закрыть",null).show();
            });more.setBackground(bg(quick[0]>1?selectedFill:PAPER,shopping?DARK_ROSE:EDGE));filters.addView(more,new LinearLayout.LayoutParams(dp(42),dp(38)));
        };repaint[0].run();populate.run();update.run();
        search.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int a,int c,int f){}public void onTextChanged(CharSequence s,int a,int b,int c){populate.run();}public void afterTextChanged(Editable e){}});
        content.setFocusableInTouchMode(true);content.requestFocus();dialog[0]=weekDialog(content,true);
    }

    private void planRecipePicker(String week,String date,int meal){
        final boolean calculator=false,shopping=false;
        final int accent=shopping?DARK_ROSE:OLIVE;
        final int selectedFill=shopping?BLUSH:SAGE;
        final LinkedHashSet<Integer> chosen=new LinkedHashSet<>();
        final int[] quick={0},order={0};final String[] category={""};
        LinearLayout content=column();content.setPadding(dp(9),dp(7),dp(9),dp(9));Dialog[] dialog=new Dialog[1];
        weekDialogTitle(content,calculator?"Выберите рецепт":shopping?"Добавить рецепты":"Что будем готовить?",calculator?"Для кулинарного калькулятора":shopping?"Выберите блюда для списка покупок":date.isEmpty()?"Идея на неделю":planDayLabel(date)+" · "+(meal>=0?PLAN_MEALS[meal]:"Без приёма пищи"),()->dialog[0].dismiss());
        LinearLayout searchRow=horizontal();searchRow.setBackground(bg(PAPER,shopping?DARK_ROSE:EDGE));searchRow.setPadding(dp(8),0,dp(8),0);addIcon(searchRow,"search",MUTED,19);
        EditText search=new EditText(this);search.setSingleLine(true);search.setTextSize(13);search.setTextColor(INK);search.setBackgroundColor(Color.TRANSPARENT);search.setHint("Блюдо или ингредиент…");searchRow.addView(search,new LinearLayout.LayoutParams(0,dp(42),1));add(content,searchRow,5);
        LinearLayout filters=horizontal();add(content,filters,5);
        TextView count=homeText("",12,false);count.setTextColor(MUTED);add(content,count,4);
        ArrayList<JSONObject> visible=new ArrayList<>();
        ListView list=new ListView(this);list.setDivider(null);list.setCacheColorHint(Color.TRANSPARENT);list.setClipToPadding(false);list.setPadding(0,dp(2),0,dp(2));
        content.addView(list,new LinearLayout.LayoutParams(-1,0,1));
        LinearLayout footer=column();footer.setPadding(dp(7),dp(6),dp(7),dp(7));footer.setBackground(shopping?shoppingSurface(0xfffff6ef,0xffefd7ce,DARK_ROSE,16):cookingRelief(SAGE,OLIVE));
        LinearLayout summary=horizontal();TextView selected=homeText("Выбрано блюд: 0",15,true);summary.addView(selected,new LinearLayout.LayoutParams(0,-2,1));
        LinearLayout thumbs=horizontal();summary.addView(thumbs);add(footer,summary,0);
        View save=weekAction("Выбрать блюдо","check",OLIVE,()->{
            if(chosen.isEmpty())return;
            JSONObject recipe=findRecipe(chosen.iterator().next());if(recipe==null)return;
            dialog[0].dismiss();planEdit(week,date,null,planNewEntry(recipe,meal),true);
        });add(footer,save,5);add(content,footer,4);
        Runnable update=()->{selected.setText(calculator?(chosen.isEmpty()?"Выберите один рецепт":"Рецепт выбран"):"Выбрано блюд: "+chosen.size());thumbs.removeAllViews();int n=0;for(int id:chosen){JSONObject recipe=findRecipe(id);if(recipe==null||n++>=3)break;LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(dp(34),dp(30));lp.leftMargin=dp(3);thumbs.addView(photo(recipe,34),lp);}save.setEnabled(!chosen.isEmpty());save.setAlpha(chosen.isEmpty()?.55f:1f);};
        BaseAdapter adapter=new BaseAdapter(){
            @Override public int getCount(){return visible.size();}
            @Override public Object getItem(int position){return visible.get(position);}
            @Override public long getItemId(int position){return visible.get(position).optInt("id");}
            @Override public View getView(int position,View convert,android.view.ViewGroup parent){
                JSONObject recipe=visible.get(position);int id=recipe.optInt("id");boolean active=chosen.contains(id);
                LinearLayout holder=convert instanceof LinearLayout?(LinearLayout)convert:column();holder.removeAllViews();holder.setPadding(dp(1),dp(1),dp(1),dp(3));
                LinearLayout row=horizontal();row.setPadding(dp(4),dp(3),dp(5),dp(3));GradientDrawable bg=shopping&&active?shoppingSurface(0xffffeee7,selectedFill,accent,15):cookingRelief(active?selectedFill:Color.TRANSPARENT,active?accent:EDGE);bg.setCornerRadius(dp(15));row.setBackground(bg);
                row.addView(photo(recipe,60),new LinearLayout.LayoutParams(dp(largeLayout()?115:78),dp(largeLayout()?57:54)));
                LinearLayout info=column();info.setPadding(dp(6),0,dp(4),0);TextView title=homeText(shortTitle(recipe),largeLayout()?16:14,true);title.setMaxLines(2);title.setEllipsize(TextUtils.TruncateAt.END);add(info,title,0);
                TextView meta=homeText(recipe.optString("category")+" · "+knownRecipeTime(recipe),11,false);meta.setTextColor(MUTED);meta.setMaxLines(2);add(info,meta,2);row.addView(info,new LinearLayout.LayoutParams(0,-2,1));
                FrameLayout tap=new FrameLayout(MainActivity.this);TextView mark=homeText(active?"✓":"",18,true);mark.setGravity(Gravity.CENTER);mark.setTextColor(Color.WHITE);
                GradientDrawable outline=new GradientDrawable();outline.setShape(GradientDrawable.OVAL);outline.setColor(active?accent:Color.TRANSPARENT);outline.setStroke(dp(1.5f),accent);mark.setBackground(outline);
                tap.addView(mark,new FrameLayout.LayoutParams(dp(25),dp(25),Gravity.CENTER));row.addView(tap,new LinearLayout.LayoutParams(dp(42),dp(44)));
                Runnable toggle=()->{boolean was=chosen.contains(id);chosen.clear();if(!was)chosen.add(id);update.run();notifyDataSetChanged();};
                click(row,(active?"Убрать ":"Выбрать ")+recipe.optString("title"),toggle);click(tap,active?"Снять выбор":"Выбрать",toggle);add(holder,row,0);return holder;
            }
        };list.setAdapter(adapter);
        Runnable populate=()->{
            visible.clear();String q=pantryKey(search.getText().toString());
            for(int i=0;i<recipes.length();i++){
                JSONObject recipe=recipes.optJSONObject(i);if(recipe==null)continue;int id=recipe.optInt("id");String hay=pantryKey(recipe.optString("title")+" "+recipe.optString("category")+" "+recipe.optJSONArray("ingredients"));
                boolean match=true;for(String word:q.split(" "))if(!hay.contains(word))match=false;
                if(!match||(!category[0].isEmpty()&&!matchesCategory(recipe,category[0])))continue;
                if(quick[0]==1&&!prefs.getBoolean("favorite:"+id,false))continue;
                if(quick[0]==2&&!prefs.contains("recipe:cooked:"+id))continue;
                if(quick[0]==3&&(planDuration(recipe)<=0||planDuration(recipe)>30))continue;
                if(quick[0]==4&&!planPantryMatch(recipe))continue;
                visible.add(recipe);
            }
            if(order[0]==1)visible.sort(Comparator.comparing(x->x.optString("title"),java.text.Collator.getInstance(new Locale("ru"))));
            else if(order[0]==2)visible.sort(Comparator.comparingInt(x->planDuration(x)>0?planDuration(x):Integer.MAX_VALUE));
            else if(order[0]==3)visible.sort(Comparator.comparingInt((JSONObject x)->x.optInt("id")).reversed());
            else visible.sort(Comparator.comparingLong((JSONObject x)->prefs.getLong(quick[0]==2?"recipe:cooked:"+x.optInt("id"):"recipe:opens:"+x.optInt("id"),0)).reversed());
            count.setText("Найдено: "+visible.size()+(visible.isEmpty()?" · попробуйте другой запрос":""));adapter.notifyDataSetChanged();
        };
        Runnable[] repaint=new Runnable[1];repaint[0]=()->{
            filters.removeAllViews();
            View all=pickerChip("Все","",quick[0]==0&&category[0].isEmpty(),shopping,()->{quick[0]=0;category[0]="";repaint[0].run();populate.run();});
            View fav=pickerChip("Избранное","heart",quick[0]==1,shopping,()->{quick[0]=quick[0]==1?0:1;repaint[0].run();populate.run();});
            String catLabel=category[0].isEmpty()?"Категории":category[0];View cat=pickerChip(catLabel+" ⌄","",!category[0].isEmpty(),shopping,()->{
                String[] names=new String[CATEGORY_TILES.length+1];names[0]="Все категории";for(int i=0;i<CATEGORY_TILES.length;i++)names[i+1]=CATEGORY_TILES[i][0];
                chefAlert().setTitle("Категории").setItems(names,(x,pos)->{category[0]=pos==0?"":(CATEGORY_TILES[pos-1].length==3?CATEGORY_TILES[pos-1][2]:CATEGORY_TILES[pos-1][0]);repaint[0].run();populate.run();}).setNegativeButton("Закрыть",null).show();
            });
            for(View v:new View[]{all,fav,cat}){
                LinearLayout chip=(LinearLayout)v;chip.setPadding(dp(3),dp(2),dp(3),dp(2));TextView t=(TextView)chip.getChildAt(chip.getChildCount()-1);t.setMaxLines(1);t.setEllipsize(TextUtils.TruncateAt.END);t.setLayoutParams(new LinearLayout.LayoutParams(0,dp(25),1));
                LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,dp(38),1);lp.rightMargin=dp(3);filters.addView(v,lp);
            }
            View more=iconButton("filters","Фильтры и сортировка",accent,()->{
                String[] names={"Все рецепты","Недавно приготовленные","До 30 минут","Из продуктов дома","По популярности","По алфавиту","По времени","Сначала новые"};
                chefAlert().setTitle("Фильтры и сортировка").setItems(names,(x,pos)->{if(pos<4)quick[0]=pos==0?0:pos+1;else order[0]=pos-4;repaint[0].run();populate.run();}).setNegativeButton("Закрыть",null).show();
            });more.setBackground(bg(quick[0]>1?selectedFill:PAPER,shopping?DARK_ROSE:EDGE));filters.addView(more,new LinearLayout.LayoutParams(dp(42),dp(38)));
        };repaint[0].run();populate.run();update.run();
        search.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int a,int c,int f){}public void onTextChanged(CharSequence s,int a,int b,int c){populate.run();}public void afterTextChanged(Editable e){}});
        content.setFocusableInTouchMode(true);content.requestFocus();dialog[0]=weekDialog(content,true);
    }

    private void noteDialog(JSONObject r){
        if(isReviewDemo(r))return;
        EditText note=new EditText(this);note.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE);note.setMinLines(4);note.setHint("Что получилось? Что изменить в следующий раз?");
        chefAlert().setTitle("Заметка о приготовлении").setView(note).setNegativeButton("Отмена",null).setPositiveButton("Сохранить",(d,w)->{
            String value=note.getText().toString().trim();if(value.isEmpty())return;
            try{JSONArray notes=localArray("journal");notes.put(new JSONObject().put("id",UUID.randomUUID().toString()).put("recipeId",r.optInt("id")).put("title",r.optString("title")).put("text",value).put("time",System.currentTimeMillis()));saveArray("journal",notes);Toast.makeText(this,"Заметка сохранена",Toast.LENGTH_SHORT).show();}catch(JSONException ignored){}
        }).show();
    }

    private void fitHomeHeaderLine(TextView view,int availablePx,int preferredSp){
        if(Build.VERSION.SDK_INT>=26)view.setAutoSizeTextTypeWithDefaults(TextView.AUTO_SIZE_TEXT_TYPE_NONE);
        view.setHorizontallyScrolling(false);view.setMaxLines(1);view.setEllipsize(null);
        view.setTextSize(preferredSp);
        float measured=view.getPaint().measureText(view.getText().toString());
        if(measured>availablePx-2&&measured>0){
            view.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX,
                    view.getTextSize()*Math.max(1,availablePx-2)/measured);
        }
    }

    private View profileMasthead(boolean home){
        if(uiV1())return masterMasthead(home);
        FrameLayout frame=new FrameLayout(this);frame.setMinimumHeight(dp(largeLayout()?125:113));frame.setClipChildren(false);frame.setClipToPadding(false);frame.setElevation(dp(3));
        ImageView chef=art.exists("decor/catalog_header")?art.catalogHeaderSide(false,dp(160)):art.portrait("characters/chef_spoon",dp(135),.74f);
        FrameLayout.LayoutParams cp=new FrameLayout.LayoutParams(dp(largeLayout()?150:94),dp(largeLayout()?104:83),Gravity.TOP|Gravity.LEFT);cp.topMargin=dp(1);frame.addView(chef,cp);
        LinearLayout title=column();title.setGravity(Gravity.CENTER);
        TextView heading=homeText("Кулинарная",largeLayout()?30:24,true);heading.setGravity(Gravity.CENTER);heading.setSingleLine(true);if(Build.VERSION.SDK_INT>=26)heading.setAutoSizeTextTypeUniformWithConfiguration(15,largeLayout()?30:24,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        title.addView(heading,new LinearLayout.LayoutParams(-1,dp(largeLayout()?35:30)));
        TextView sub=homeText("книга Гнома",largeLayout()?15:11,false);sub.setTextColor(DARK_ROSE);sub.setTypeface(Typeface.create("serif",Typeface.NORMAL));sub.setGravity(Gravity.CENTER);sub.setSingleLine(true);
        if(Build.VERSION.SDK_INT>=26)sub.setAutoSizeTextTypeUniformWithConfiguration(8,largeLayout()?15:11,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        title.addView(sub,new LinearLayout.LayoutParams(-1,dp(19)));
        FrameLayout.LayoutParams tp=new FrameLayout.LayoutParams(-1,-2,Gravity.TOP);tp.leftMargin=dp(largeLayout()?143:91);tp.rightMargin=dp(largeLayout()?206:64);tp.topMargin=dp(largeLayout()?16:8);frame.addView(title,tp);
        ImageView cottage=art.view("decor/cottage",dp(largeLayout()?245:157));cottage.setScaleType(ImageView.ScaleType.FIT_CENTER);
        FrameLayout.LayoutParams hp=new FrameLayout.LayoutParams(dp(largeLayout()?245:157),dp(largeLayout()?121:78),Gravity.BOTTOM|Gravity.RIGHT);hp.bottomMargin=dp(-16);hp.rightMargin=dp(0);frame.addView(cottage,hp);
        if(home){
            // Preserve the original artwork dimensions and position. Expand ONLY
            // the text layer if its original rectangle would truncate either line.
            int innerWidth=dp(homeWidth());
            int preferredWidth=innerWidth-tp.leftMargin-tp.rightMargin;
            int needed=(int)Math.ceil(Math.max(heading.getPaint().measureText(heading.getText().toString()),
                    sub.getPaint().measureText(sub.getText().toString())))+dp(4);
            int maxWidth=Math.max(1,innerWidth-tp.leftMargin-dp(40));
            tp.width=Math.min(maxWidth,Math.max(preferredWidth,needed));
            tp.rightMargin=0;
            title.setLayoutParams(tp);
            fitHomeHeaderLine(heading,tp.width,largeLayout()?30:24);
            fitHomeHeaderLine(sub,tp.width,largeLayout()?15:11);
            title.bringToFront();
        }
        frame.addView(iconButton("bell","Таймеры",OLIVE,()->navigate("timers")),new FrameLayout.LayoutParams(dp(40),dp(44),Gravity.TOP|Gravity.RIGHT));
        if(home){
            // Preserve the greeting, without the former search bar or extra header height.
            int hour=Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
            String greeting=hour<5?"Доброй ночи":hour<12?"Доброе утро":hour<18?"Добрый день":"Добрый вечер";
            LinearLayout hello=horizontal();
            addIcon(hello,hour<5||hour>=18?"moon":"sun",0xffc79849,17);
            TextView welcome=homeText(profileGreeting(greeting),largeLayout()?16:13,false);
            welcome.setSingleLine(true);welcome.setEllipsize(TextUtils.TruncateAt.END);
            welcome.setPadding(dp(5),0,dp(4),0);
            hello.addView(welcome,new LinearLayout.LayoutParams(0,-2,1));
            addIcon(hello,"heart",ROSE,14);
            FrameLayout.LayoutParams position=new FrameLayout.LayoutParams(-1,dp(26),Gravity.BOTTOM|Gravity.LEFT);
            position.leftMargin=dp(5);position.rightMargin=dp(largeLayout()?245:157);position.bottomMargin=dp(1);
            frame.addView(hello,position);
        }
        return frame;
    }

    private LinearLayout profilePanel(int top){
        LinearLayout panel=column();panel.setPadding(dp(7),dp(6),dp(7),dp(6));
        if(uiV1())masterCard(panel,7,6);else{panel.setBackground(shoppingSurface(0xfffffaf1,0xfff5e8d8,0xffe6d5bd,15));panel.setElevation(dp(1));}
        add(body,panel,top);return panel;
    }
    private void profileHeading(LinearLayout panel,String label,String icon,String action,Runnable run){
        LinearLayout header=horizontal();header.setGravity(Gravity.CENTER_VERTICAL);header.setMinimumHeight(dp(largeLayout()?36:33));
        addIcon(header,icon,DARK_ROSE,largeLayout()?24:21);
        TextView name=homeText(label,largeLayout()?19:16,true);name.setPadding(dp(6),0,dp(3),0);
        name.setMaxLines(2);header.addView(name,new LinearLayout.LayoutParams(0,-2,1.35f));
        boolean floralDivider=label.equals("Мои рецепты")||label.equals("Семейные рецепты");
        if(floralDivider&&art.ready()){
            // Same row as section title and link, never a separate ornament row.
            ImageView flowers=art.view("decor/divider_rose",dp(largeLayout()?180:112));flowers.setScaleType(ImageView.ScaleType.FIT_CENTER);
            LinearLayout.LayoutParams flowerSlot=new LinearLayout.LayoutParams(0,dp(largeLayout()?39:28),.75f);flowerSlot.setMargins(dp(2),0,dp(3),0);header.addView(flowers,flowerSlot);
        }
        if(action!=null){
            TextView link=homeText(action,largeLayout()?12:11,false);link.setTextColor(OLIVE);link.setGravity(Gravity.END|Gravity.CENTER_VERTICAL);link.setPadding(dp(3),0,dp(3),0);link.setMinHeight(dp(34));link.setMaxLines(2);click(link,action,run);
            if(floralDivider&&!largeLayout())header.addView(link,new LinearLayout.LayoutParams(0,-2,.87f));else header.addView(link,new LinearLayout.LayoutParams(-2,-2));
        }else if(art.ready()&&(label.equals("Настройки")||label.equals("Поделиться с семьёй"))){
            FrameLayout sprigs=new FrameLayout(this);sprigs.setClipChildren(false);sprigs.setClipToPadding(false);
            ImageView branch=art.view("decor/olive",dp(85));branch.setRotation(63);sprigs.addView(branch,new FrameLayout.LayoutParams(dp(largeLayout()?47:32),dp(largeLayout()?82:59),Gravity.CENTER));
            ImageView roses=art.view("decor/rosehip",dp(55));roses.setRotation(58);FrameLayout.LayoutParams flower=new FrameLayout.LayoutParams(dp(largeLayout()?37:26),dp(largeLayout()?55:42),Gravity.CENTER);flower.leftMargin=dp(largeLayout()?42:28);sprigs.addView(roses,flower);
            header.addView(sprigs,new LinearLayout.LayoutParams(dp(largeLayout()?119:83),dp(largeLayout()?35:31)));
        }
        add(panel,header,0);
    }

    private View profileStat(String icon,int count,String caption,Runnable action){
        LinearLayout tile=column();tile.setGravity(Gravity.CENTER);tile.setPadding(dp(6),dp(6),dp(6),dp(6));
        LinearLayout top=horizontal();top.setGravity(Gravity.CENTER);
        addIcon(top,icon,DARK_ROSE,largeLayout()?28:24);
        TextView number=homeText(String.valueOf(count),largeLayout()?24:20,true);number.setPadding(dp(7),0,0,0);top.addView(number);add(tile,top,0);
        TextView sub=homeText(caption,largeLayout()?12:11,false);sub.setGravity(Gravity.CENTER);sub.setMaxLines(2);sub.setMinLines(2);add(tile,sub,4);
        tile.setMinimumHeight(dp(71));click(tile,count+" "+caption,action);return tile;
    }

    private View profileRecipeTile(JSONObject recipe,boolean showTime){
        LinearLayout tile=column();tile.setPadding(dp(3),dp(3),dp(3),dp(4));tile.setBackground(shoppingSurface(0xfffffaf0,0xfff0e2d0,0xffe6d4bb,11));tile.setElevation(dp(1));
        FrameLayout picture=new FrameLayout(this);picture.addView(photo(recipe,75),new FrameLayout.LayoutParams(-1,-1));
        boolean favorite=prefs.getBoolean("favorite:"+recipe.optInt("id"),false);
        if(favorite){FrameLayout heart=new FrameLayout(this);heart.setBackground(bg(0xfffaf0df,0));heart.addView(new LineIcon(this,"heart",DARK_ROSE),new FrameLayout.LayoutParams(dp(14),dp(14),Gravity.CENTER));FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(dp(23),dp(23),Gravity.TOP|Gravity.RIGHT);p.setMargins(0,dp(2),dp(2),0);picture.addView(heart,p);}
        tile.addView(picture,new LinearLayout.LayoutParams(-1,dp(showTime?(largeLayout()?81:64):(largeLayout()?62:49))));
        TextView name=homeText(shortTitle(recipe),largeLayout()?14:12,true);name.setMaxLines(2);name.setEllipsize(TextUtils.TruncateAt.END);name.setMinLines(2);name.setPadding(dp(2),0,dp(2),0);add(tile,name,3);
        if(showTime){LinearLayout time=horizontal();addIcon(time,"clock",DARK_ROSE,12);TextView value=homeText(knownRecipeTime(recipe),10,false);value.setSingleLine(true);value.setEllipsize(TextUtils.TruncateAt.END);value.setPadding(dp(3),0,0,0);time.addView(value,new LinearLayout.LayoutParams(0,-2,1));add(tile,time,2);}
        click(tile,"Открыть "+shortTitle(recipe),()->selectRecipe(recipe));return tile;
    }
    private View profileAddTile(String caption,Runnable action){
        LinearLayout tile=column();tile.setGravity(Gravity.CENTER);tile.setPadding(dp(5),dp(5),dp(5),dp(5));tile.setBackground(shoppingSurface(0xffeff0d7,0xffe2e3bf,0xffd0d1a7,12));
        TextView plus=homeText("+",24,true);plus.setTextColor(Color.WHITE);plus.setGravity(Gravity.CENTER);ChefRelief.disc(plus,true);tile.addView(plus,new LinearLayout.LayoutParams(dp(29),dp(29)));
        TextView label=homeText(caption,12,true);label.setGravity(Gravity.CENTER);add(tile,label,5);image(tile,"decor/olive",42,22);click(tile,caption,action);return tile;
    }
    private View profileFamilyManage(boolean empty){
        LinearLayout tile=column();tile.setGravity(Gravity.CENTER);tile.setPadding(dp(4),dp(6),dp(4),dp(6));
        tile.setBackground(shoppingSurface(0xffeff0d7,0xffe2e3bf,0xffd0d1a7,12));
        TextView sign=homeText(empty?"+":"···",24,true);sign.setTextColor(Color.WHITE);sign.setGravity(Gravity.CENTER);ChefRelief.disc(sign,true);
        tile.addView(sign,new LinearLayout.LayoutParams(dp(29),dp(29)));
        String caption=empty?"Добавить":"Изменить";
        TextView label=homeText(caption,largeLayout()?12:11,true);label.setGravity(Gravity.CENTER);label.setSingleLine(true);
        if(Build.VERSION.SDK_INT>=26)label.setAutoSizeTextTypeUniformWithConfiguration(9,largeLayout()?12:11,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,dp(21));lp.topMargin=dp(4);tile.addView(label,lp);
        click(tile,caption,this::profileFamilyChoose);return tile;
    }
    private JSONArray migratePersonalRecipes() throws JSONException {
        JSONArray original=new JSONArray(prefs.getString("personalRecipes","[]"));
        JSONArray migrated=PersonalRecipeDelete.migrate(original);
        int high=PersonalRecipeDelete.maximum(migrated,prefs.getInt(PersonalRecipeDelete.HIGH_WATER,999));
        if(!original.toString().equals(migrated.toString())||high!=prefs.getInt(PersonalRecipeDelete.HIGH_WATER,999)){
            if(!prefs.edit().putString("personalRecipes",migrated.toString()).putInt(PersonalRecipeDelete.HIGH_WATER,high).commit())
                throw new JSONException("Не удалось сохранить идентификаторы личных рецептов");
        }
        return migrated;
    }
    private boolean personalRecipeOwned(JSONObject recipe){
        try{return PersonalRecipeDelete.owns(new JSONArray(prefs.getString("personalRecipes","[]")),recipe);}
        catch(JSONException invalid){return false;}
    }
    private View personalRecipeMore(JSONObject recipe,Runnable afterDelete){
        TextView more=homeText("⋯",24,true);more.setGravity(Gravity.CENTER);more.setTextColor(DARK_ROSE);
        click(more,"Действия личного рецепта",()->{
            if(!personalRecipeOwned(recipe))return;
            reviewMenu(recipe.optString("title"),"",new String[]{"Отправить на проверку","Удалить рецепт"},new Runnable[]{()->profileWorkshopSubmit(recipe),()->confirmPersonalDelete(recipe,afterDelete)},"Отмена");
        });
        return more;
    }
    private PersonalWorkshop personalWorkshop(){
        return new PersonalWorkshop(new PersonalWorkshop.Store(){
            public String read(String source){return prefs.getString(PersonalWorkshop.PREFIX+source,"");}
            public void write(String source,String value)throws Exception{
                if(!prefs.edit().putString(PersonalWorkshop.PREFIX+source,value).commit())throw new java.io.IOException("Не удалось сохранить журнал.");
            }
        },(owner,name,args)->{if("chef_workshop_personal_submit_v2".equals(name)){String family=String.valueOf(args[1]);return familyCloud.personalSubmit(owner,family,java.util.Arrays.copyOfRange(args,2,args.length));}return familyCloud.callAs(owner,name,args);});
    }
    private String personalSource(JSONObject recipe){return recipe.optString(PersonalRecipeDelete.UUID_KEY);}
    private String personalOwner(){return prefs.getString("cloud:owner","");}
    private boolean personalAccount(String owner){return !owner.isEmpty()&&owner.equals(personalOwner())&&familyCloud.hasSession();}
    private boolean personalDeletionAllowed(JSONObject recipe){
        if(!personalRecipeOwned(recipe)){familyMessage("Рецепт отсутствует или обнаружен конфликт идентификаторов.");return false;}
        String block=PersonalRecipeDelete.blocked(prefs.getAll(),recipe.optInt("id"));
        if(!block.isEmpty()){familyMessage(block);return false;}
        try{
            JSONArray canonical=RecipeSync.book();
            for(int i=0;i<canonical.length();i++)if(canonical.getJSONObject(i).optInt("id")==recipe.optInt("id")){
                familyMessage("Конфликт с рецептом общего каталога.");return false;
            }
            return true;
        }catch(Exception invalid){familyMessage("Не удалось проверить источник рецепта.");return false;}
    }
    private void personalTask(String owner,CloudWork work,CloudResult done,String errorMessage){
        if(cloudBusy)return;
        if(!personalAccount(owner)){familyMessage("Войдите в аккаунт, которому принадлежат заявки.");return;}
        cloudBusy=true;
        ProgressDialog wait=new ProgressDialog(this);wait.setMessage("Связь с мастерской Гнома…");wait.setCancelable(false);wait.show();
        new Thread(()->{
            Object result=null;Exception error=null;
            try{result=work.run();}catch(Exception failure){error=failure;}
            final Object value=result;final Exception failure=error;
            handler.post(()->{
                cloudBusy=false;if(isFinishing()||isDestroyed())return;wait.dismiss();
                if(!personalAccount(owner)||!foreground)return;
                if(failure!=null){familyMessage(errorMessage);return;}
                done.run(value);
            });
        },"chef-personal-workshop").start();
    }
    // A restart may occur after the server committed but before local deletion.
    // Only an already persisted, explicitly confirmed intent is eligible.
    private void recoverPersonalDeletion(){
        if(!foreground||cloudBusy||recipes==null||!familyCloud.hasSession())return;
        try{
            JSONArray local=new JSONArray(prefs.getString("personalRecipes","[]"));
            for(int i=0;i<local.length();i++){
                JSONObject recipe=local.getJSONObject(i);
                JSONObject j=personalWorkshop().read(personalSource(recipe));
                if(j==null||!j.has("deleteVersion")||!personalAccount(j.getString("owner")))continue;
                finishPersonalDeletion(recipe,j.getString("owner"),()->{
                    if(recipeId==recipe.optInt("id")&&screen.equals("recipe"))navigate("profile");
                    else if(scroll!=null)renderAtSameScroll();
                });
                return;
            }
        }catch(Exception invalid){familyMessage("Не удалось восстановить журнал удаления. Рецепт сохранён.");}
    }
    private void confirmPersonalDelete(JSONObject recipe,Runnable afterDelete){
        if(cloudBusy||!personalDeletionAllowed(recipe))return;
        String source=personalSource(recipe);
        try{
            JSONObject j=personalWorkshop().read(source);
            if(PersonalWorkshop.hasWork(j)){
                String owner=j.getString("owner");
                if(!personalAccount(owner)){familyMessage("Войдите в аккаунт, которому принадлежат заявки этого рецепта.");return;}
                if(j.has("pendingLink")){
                    reviewMenu("Незавершённая привязка","Сначала проверьте результат привязки заявки.",new String[]{"Повторить"},new Runnable[]{()->completePersonalLink(recipe,owner,afterDelete)},"Отмена");return;
                }
                if(j.has("deleteVersion")){
                    reviewMenu("Незавершённое удаление","Проверим ранее подтверждённый отзыв. Рецепт сохранён до получения результата.",new String[]{"Продолжить"},new Runnable[]{()->finishPersonalDeletion(recipe,owner,afterDelete)},"Отмена");return;
                }
                loadPersonalPreview(recipe,owner,afterDelete);return;
            }
            LinearLayout content=column();Dialog dialog=reviewDialog(content,true);
            add(content,masterTitle("Удалить «"+recipe.optString("title")+"» из личной книги?",22),0);
            add(content,homeText("Если вы отправляли этот рецепт отдельно, можно явно выбрать свою заявку. При удалении только местной копии заявки останутся без изменений.",15,false),8);
            if(familyCloud.hasSession())add(content,reviewCapsule("Выбрать свою заявку","",false,true,()->{dialog.dismiss();choosePersonalLegacy(recipe,personalOwner(),0,afterDelete);}),6);
            add(content,reviewCapsule("Отмена","",false,false,dialog::dismiss),8);
            add(content,reviewCapsule("Удалить только местную копию","",false,false,()->{
                if(!dialog.isShowing()||cloudBusy)return;
                dialog.dismiss();
                try{if(PersonalWorkshop.hasWork(personalWorkshop().read(source))){confirmPersonalDelete(recipe,afterDelete);return;}}
                catch(Exception invalid){familyMessage("Не удалось проверить журнал. Рецепт сохранён.");return;}
                if(personalDeletionAllowed(recipe)&&deletePersonalConfirmed(source))afterDelete.run();
            }),4);
            showReviewDialog(dialog);
        }catch(Exception invalid){familyMessage("Не удалось проверить журнал. Рецепт сохранён.");}
    }
    private void loadPersonalPreview(JSONObject recipe,String owner,Runnable afterDelete){
        personalTask(owner,()->personalWorkshop().preview(owner,personalSource(recipe)),value->showPersonalPreview(recipe,owner,(JSONObject)value,afterDelete),
            "Не удалось отозвать заявку. Рецепт сохранён. Повторите удаление при доступной сети.");
    }
    private void showPersonalPreview(JSONObject recipe,String owner,JSONObject response,Runnable afterDelete){
        if(!personalDeletionAllowed(recipe))return;
        JSONArray version=response.optJSONArray("version");
        if(version==null||"confirmed".equals(response.optString("result"))){familyMessage("Источник уже закрыт. Проверьте прежнее подтверждение; рецепт сохранён.");return;}
        int withdraw=0,preserve=0;
        for(int i=0;i<version.length();i++){JSONObject item=version.optJSONObject(i);if(item!=null&&item.optBoolean("withdraw"))withdraw++;else preserve++;}
        LinearLayout content=column();Dialog dialog=reviewDialog(content,true);
        add(content,masterTitle("Удалить «"+recipe.optString("title")+"»?",22),0);
        add(content,photo(recipe,100),4);
        String message="Рецепт исчезнет из личной книги.";
        if(withdraw==1)message+=" Заявка на проверку будет отозвана автоматически.";
        else if(withdraw>1)message+=" Все "+withdraw+" незавершённых заявок будут отозваны автоматически.";
        if(preserve>0)message+=" Готовые решения, опубликованные рецепты и история сохранятся.";
        if("conflict".equals(response.optString("result")))message="Статус заявок изменился. Проверьте новое решение. "+message;
        add(content,homeText(message,15,false),8);
        for(int i=0;i<version.length();i++){JSONObject item=version.optJSONObject(i);if(item==null)continue;
            String state=item.optBoolean("ready")&&"review".equals(item.optString("status"))?"Проверено":workshopStatus(item.optString("status"));
            add(content,homeText(state+" · "+("family".equals(item.optString("visibility"))?"Для семьи":"Для всех")+(item.optBoolean("withdraw")?" · будет отозвана":" · сохранится"),13,false),3);
        }
        add(content,reviewCapsule("Отмена","",false,false,dialog::dismiss),8);
        add(content,reviewCapsule(withdraw>0?"Удалить и отозвать":"Удалить","",false,false,()->{
            if(!dialog.isShowing()||cloudBusy)return;dialog.dismiss();
            if(!personalAccount(owner)||!personalDeletionAllowed(recipe))return;
            try{personalWorkshop().intent(owner,personalSource(recipe),version);}
            catch(Exception invalid){familyMessage("Не удалось сохранить намерение. Рецепт сохранён.");return;}
            finishPersonalDeletion(recipe,owner,afterDelete);
        }),4);
        showReviewDialog(dialog);
    }
    private void finishPersonalDeletion(JSONObject recipe,String owner,Runnable afterDelete){
        if(cloudBusy||!personalDeletionAllowed(recipe))return;
        String source=personalSource(recipe);
        personalTask(owner,()->personalWorkshop().finish(owner,source),value->{
            JSONObject result=(JSONObject)value;
            if("conflict".equals(result.optString("result"))){showPersonalPreview(recipe,owner,result,afterDelete);return;}
            if(!personalAccount(owner)||!personalDeletionAllowed(recipe))return;
            if(deletePersonalConfirmed(source)){
                afterDelete.run();refreshProfileWorkshopCount();
                JSONArray withdrawn=result.optJSONArray("withdrawn_ids");
                if(withdrawn!=null&&withdrawn.length()>0)Toast.makeText(this,"Рецепт удалён. "+(withdrawn.length()==1?"Заявка отозвана":"Заявки отозваны"),Toast.LENGTH_LONG).show();
            }
        },"Не удалось отозвать заявку. Рецепт сохранён. При повторе проверим исходный запрос.");
    }
    private void choosePersonalLegacy(JSONObject recipe,String owner,int offset,Runnable afterDelete){
        if(!personalDeletionAllowed(recipe))return;
        personalTask(owner,()->new JSONObject(familyCloud.callAs(owner,"chef_workshop_mine","p_offset",offset)),value->{
            JSONArray items=((JSONObject)value).optJSONArray("items");
            LinearLayout content=column();Dialog dialog=reviewDialog(content,true);
            add(content,masterTitle("Выберите свою заявку",22),0);
            add(content,homeText("Связь устанавливается только по вашему выбору. Проверьте состав и дату.",14,false),5);
            if(items!=null)for(int i=0;i<items.length();i++){
                JSONObject item=items.optJSONObject(i);if(item==null)continue;
                add(content,reviewCapsule(item.optString("title")+" · "+item.optString("created_at")+" · "+workshopStatus(item.optString("status")),"",false,true,()->{
                    dialog.dismiss();inspectPersonalLegacy(recipe,owner,item.optString("id"),afterDelete);
                }),4);
            }
            if(offset>0)add(content,reviewCapsule("Предыдущие","",false,true,()->{dialog.dismiss();choosePersonalLegacy(recipe,owner,Math.max(0,offset-50),afterDelete);}),4);
            if(items!=null&&items.length()==50)add(content,reviewCapsule("Ещё заявки","",false,true,()->{dialog.dismiss();choosePersonalLegacy(recipe,owner,offset+50,afterDelete);}),4);
            add(content,reviewCapsule("Отмена","",false,false,dialog::dismiss),8);showReviewDialog(dialog);
        },"Не удалось загрузить заявки. Рецепт сохранён.");
    }
    private void inspectPersonalLegacy(JSONObject recipe,String owner,String id,Runnable afterDelete){
        personalTask(owner,()->new JSONObject(familyCloud.callAs(owner,"chef_workshop_mine","p_id",id)),value->{
            JSONArray items=((JSONObject)value).optJSONArray("items");JSONObject item=items==null?null:items.optJSONObject(0);
            if(item==null||!id.equals(item.optString("id"))){familyMessage("Заявка недоступна.");return;}
            reviewMenu(item.optString("title"),item.optString("created_at")+" · "+workshopStatus(item.optString("status"))+"\n\n"+item.optString("ingredients")+"\n\n"+item.optString("preparation"),
                new String[]{"Связать эту заявку"},new Runnable[]{()->{
                    if(!personalAccount(owner)||!personalDeletionAllowed(recipe))return;
                    try{personalWorkshop().stageLink(owner,personalSource(recipe),id);}
                    catch(Exception invalid){familyMessage("Не удалось сохранить привязку.");return;}
                    completePersonalLink(recipe,owner,afterDelete);
                }},"Отмена");
        },"Не удалось проверить заявку. Рецепт сохранён.");
    }
    private void completePersonalLink(JSONObject recipe,String owner,Runnable afterDelete){
        personalTask(owner,()->personalWorkshop().link(owner,personalSource(recipe)),value->{
            if(!Boolean.TRUE.equals(value)){familyMessage("Заявка недоступна или уже связана с другим рецептом.");return;}
            loadPersonalPreview(recipe,owner,afterDelete);
        },"Не удалось подтвердить привязку. Рецепт сохранён. Повторите операцию.");
    }
    private void resumePersonalSubmission(JSONObject recipe,String owner){
        if(!personalRecipeOwned(recipe))return;
        personalTask(owner,()->personalWorkshop().submit(owner,personalSource(recipe)),value->{
            refreshProfileWorkshopCount();
            familyMessage("Гном получил вашу заявку. Статус можно посмотреть в разделе «На проверке у Гнома».");
        },"Не удалось подтвердить отправку. Запрос сохранён; повторите отправку из меню рецепта.");
    }
    private boolean deletePersonalConfirmed(String uuid){
        try{
            JSONArray current=new JSONArray(prefs.getString("personalRecipes","[]"));
            JSONObject row=PersonalRecipeDelete.find(current,uuid);
            if(row==null)throw new IllegalStateException("Рецепт отсутствует или обнаружен конфликт идентификаторов.");
            int id=row.getInt("id");
            JSONArray canonical=RecipeSync.book();
            for(int i=0;i<canonical.length();i++)if(canonical.getJSONObject(i).optInt("id")==id)
                throw new IllegalStateException("Конфликт с рецептом общего каталога.");
            JSONArray remaining=PersonalRecipeDelete.remove(current,uuid,prefs.getAll());
            int high=PersonalRecipeDelete.maximum(current,prefs.getInt(PersonalRecipeDelete.HIGH_WATER,999));
            SharedPreferences.Editor edit=prefs.edit().putString("personalRecipes",remaining.toString()).putInt(PersonalRecipeDelete.HIGH_WATER,high);
            for(String flag:PersonalRecipeDelete.flags(id))edit.remove(flag);
            if(!edit.commit())throw new IllegalStateException("Не удалось сохранить изменения.");
            applySyncedBook();
            Toast.makeText(this,"Рецепт удалён из личной книги",Toast.LENGTH_SHORT).show();
            return true;
        }catch(Exception failure){
            chefAlert().setTitle("Не удалось завершить удаление").setMessage(failure.getMessage()).setPositiveButton("Закрыть",null).show();
            return false;
        }
    }
    private void showPersonalList(){
        profileRecipeList("Личные рецепты",profilePersonal(),this::newRecipe);
    }
    private List<JSONObject> profilePersonal(){
        ArrayList<JSONObject> result=new ArrayList<>();JSONArray local=localArray("personalRecipes");
        for(int i=0;i<local.length();i++){JSONObject recipe=local.optJSONObject(i);if(recipe!=null)result.add(recipe);}
        Collections.reverse(result);return result;
    }
    private List<JSONObject> profileFamily(){
        ArrayList<JSONObject> result=new ArrayList<>();
        for(int i=0;i<recipes.length();i++){JSONObject recipe=recipes.optJSONObject(i);if(recipe!=null&&prefs.getBoolean("profile:family:"+recipe.optInt("id"),false))result.add(recipe);}
        return result;
    }
    private void profileFamilyChoose(){
        ArrayList<JSONObject> items=new ArrayList<>();for(int i=0;i<recipes.length();i++)if(recipes.optJSONObject(i)!=null)items.add(recipes.optJSONObject(i));
        String[] titles=new String[items.size()];boolean[] marked=new boolean[items.size()];
        for(int i=0;i<items.size();i++){titles[i]=items.get(i).optString("title");marked[i]=prefs.getBoolean("profile:family:"+items.get(i).optInt("id"),false);}
        chefAlert().setTitle("Семейные рецепты").setMultiChoiceItems(titles,marked,(d,index,checked)->marked[index]=checked)
            .setNegativeButton("Отмена",null).setPositiveButton("Сохранить",(d,w)->{
                SharedPreferences.Editor edit=prefs.edit();for(int i=0;i<items.size();i++)edit.putBoolean("profile:family:"+items.get(i).optInt("id"),marked[i]);edit.apply();renderAtSameScroll();
            }).show();
    }
    private void profileRecipeList(String title,List<JSONObject> items,Runnable emptyAction){
        if(uiV12()){
            LinearLayout content=column();Dialog d=reviewDialog(content,true);add(content,masterTitle(title,22),0);
            if(items.isEmpty())add(content,homeText("Пока нет рецептов в этой подборке.",15,false),8);
            for(JSONObject item:items){
                String name=item.optString("title");
                if("Личные рецепты".equals(title)&&personalRecipeOwned(item)){
                    LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
                    row.addView(reviewCapsule(name,"",false,true,()->{d.dismiss();selectRecipe(item);}),new LinearLayout.LayoutParams(0,-2,1));
                    row.addView(personalRecipeMore(item,()->{d.dismiss();renderAtSameScroll();showPersonalList();}),new LinearLayout.LayoutParams(dp(48),dp(48)));
                    add(content,row,4);
                }else add(content,reviewCapsule(name,"",false,true,()->{d.dismiss();selectRecipe(item);}),4);
            }
            add(content,reviewCapsule("Добавить","",true,false,()->{d.dismiss();emptyAction.run();}),8);
            add(content,reviewCapsule("Закрыть","",false,false,d::dismiss),4);showReviewDialog(d);return;
        }
        if(items.isEmpty()){chefAlert().setTitle(title).setMessage("Пока нет рецептов в этой подборке.").setNegativeButton("Закрыть",null).setPositiveButton("Добавить",(d,w)->emptyAction.run()).show();return;}
        String[] names=new String[items.size()];for(int i=0;i<names.length;i++)names[i]=items.get(i).optString("title");
        chefAlert().setTitle(title).setItems(names,(d,i)->selectRecipe(items.get(i))).setNegativeButton("Закрыть",null).setPositiveButton("Добавить",(d,w)->emptyAction.run()).show();
    }
    private String profileNoteDate(JSONObject note){return new java.text.SimpleDateFormat("d MMM yyyy",new Locale("ru")).format(new Date(note.optLong("time")));}
    private void profileNoteDetail(JSONObject note){
        JSONObject recipe=findRecipe(note.optInt("recipeId"));
        if(uiV12()){
            ArrayList<String> labels=new ArrayList<>();ArrayList<Runnable> actions=new ArrayList<>();
            if(recipe!=null){labels.add("Открыть рецепт");actions.add(()->selectRecipe(recipe));}
            labels.add("Удалить");actions.add(()->deleteNote(note));
            reviewMenu(note.optString("title"),note.optString("text")+"\n\n"+profileNoteDate(note),labels.toArray(new String[0]),actions.toArray(new Runnable[0]),"Закрыть");return;
        }
        AlertDialog.Builder d=chefAlert().setTitle(note.optString("title")).setMessage(note.optString("text")+"\n\n"+profileNoteDate(note)).setNegativeButton("Закрыть",null).setNeutralButton("Удалить",(x,w)->deleteNote(note));
        if(recipe!=null)d.setPositiveButton("Открыть рецепт",(x,w)->selectRecipe(recipe));d.show();
    }
    private void profileNotes(JSONArray notes){
        ArrayList<JSONObject> items=new ArrayList<>();for(int i=notes.length()-1;i>=0;i--)if(notes.optJSONObject(i)!=null)items.add(notes.optJSONObject(i));
        if(uiV12()){
            LinearLayout content=column();Dialog d=reviewDialog(content,true);add(content,masterTitle("Мои заметки",22),0);
            if(items.isEmpty())add(content,homeText("Оставьте первую заметку в карточке рецепта.",15,false),8);
            for(JSONObject item:items){LinearLayout tile=column();reviewFrame(tile,8,7);add(tile,homeText(item.optString("title")+" · "+profileNoteDate(item),15,true),0);add(tile,homeText(item.optString("text"),14,false),3);click(tile,"Открыть заметку",()->{d.dismiss();profileNoteDetail(item);});add(content,tile,5);}
            add(content,reviewCapsule("Закрыть","",false,false,d::dismiss),8);showReviewDialog(d);return;
        }
        if(items.isEmpty()){chefAlert().setTitle("Заметки после готовки").setMessage("Оставьте первую заметку в карточке рецепта.").setPositiveButton("Закрыть",null).show();return;}
        String[] labels=new String[items.size()];for(int i=0;i<labels.length;i++){JSONObject n=items.get(i);labels[i]=n.optString("title")+" · "+profileNoteDate(n)+"\n"+n.optString("text");}
        chefAlert().setTitle("Все заметки").setItems(labels,(d,i)->profileNoteDetail(items.get(i))).setNegativeButton("Закрыть",null).show();
    }
    private View profileSetting(String icon,String name,String description,String state,Runnable action){
        LinearLayout tile=horizontal();tile.setPadding(dp(5),dp(6),dp(5),dp(6));tile.setMinimumHeight(dp(52));
        if(uiV12())reviewFrame(tile,8,7);else tile.setBackground(shoppingSurface(0xfffffaf1,0xfff2e7d8,0xffe5d5bf,12));addIcon(tile,icon,DARK_ROSE,largeLayout()?24:20);
        LinearLayout copy=column();copy.setPadding(dp(5),0,dp(2),0);
        TextView title=homeText(name,largeLayout()?14:12,true);title.setMaxLines(2);add(copy,title,0);
        TextView sub=homeText(description,largeLayout()?11:10,false);sub.setTextColor(MUTED);sub.setMaxLines(2);add(copy,sub,2);
        tile.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        if(!state.isEmpty()){TextView status=homeText(state,10,true);status.setTextColor(OLIVE);status.setMaxLines(2);status.setGravity(Gravity.CENTER);tile.addView(status,new LinearLayout.LayoutParams(-2,-2));}
        if(action!=null){addIcon(tile,"chevron",OLIVE,13);click(tile,name,action);}return tile;
    }
    private void profileExport(JSONArray notes){
        String[] options={"Мои рецепты (Markdown)","Все рецепты (Markdown)","Заметки (TXT)"};
        chefAlert().setTitle("Экспорт").setItems(options,(d,index)->{
            StringBuilder output=new StringBuilder();String filename;
            if(index==2){filename="GNOME-CHEF-notes.txt";output.append("Заметки — Кулинарная книга Гнома\n");for(int i=0;i<notes.length();i++){JSONObject note=notes.optJSONObject(i);if(note!=null)output.append("\n").append(note.optString("title")).append(" · ").append(profileNoteDate(note)).append("\n").append(note.optString("text")).append("\n");}}
            else{filename=index==0?"GNOME-CHEF-my-recipes.md":"GNOME-CHEF-recipes.md";output.append("# Кулинарная книга Гнома\n");List<JSONObject> items=profilePersonal();if(index==1){items=new ArrayList<>();for(int i=0;i<recipes.length();i++)if(recipes.optJSONObject(i)!=null)items.add(recipes.optJSONObject(i));}for(JSONObject recipe:items)output.append("\n# ").append(recipe.optString("title")).append("\n\n").append(recipe.optString("sourceMarkdown")).append("\n");}
            Intent create=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("text/plain").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,filename);
            pendingExport=output.toString();startActivityForResult(create,104);
        }).setNegativeButton("Отмена",null).show();
    }
    private GradientDrawable profileBannerBackground(){
        return new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{0xfffff8e9,0xffeddbbd,0xfff8ead6}){{
            setCornerRadius(dp(18));setStroke(dp(1.5f),0xfffffbf4);
        }};
    }
    private android.graphics.drawable.Drawable tornNotePaper(){
        return new android.graphics.drawable.Drawable(){
            final android.graphics.Paint p=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            @Override public void draw(android.graphics.Canvas c){
                android.graphics.Rect b=getBounds();float l=b.left+dp(1),t=b.top+dp(1),r=b.right-dp(1),bottom=b.bottom-dp(3);
                android.graphics.Path path=new android.graphics.Path();path.moveTo(l,t+dp(4));path.quadTo(l,t,l+dp(4),t);path.lineTo(r-dp(5),t);path.quadTo(r,t,r,t+dp(5));path.lineTo(r,bottom);
                int n=Math.max(2,(int)((r-l)/dp(8)));for(int i=1;i<=n;i++){float x=r-(r-l)*i/n;float y=bottom+dp(i%4==0?2:i%3==0?-2:0);path.lineTo(x,y);}path.lineTo(l,t+dp(4));path.close();
                p.setStyle(android.graphics.Paint.Style.FILL);p.setColor(0xffcbb494);c.save();c.translate(0,dp(2));c.drawPath(path,p);c.restore();
                p.setShader(new android.graphics.LinearGradient(l,t,r,bottom,0xfffffbef,0xfff1dfbd,android.graphics.Shader.TileMode.CLAMP));c.drawPath(path,p);p.setShader(null);
                p.setStyle(android.graphics.Paint.Style.STROKE);p.setStrokeWidth(dp(.7f));p.setColor(0xffe1cba5);c.drawPath(path,p);p.setStyle(android.graphics.Paint.Style.FILL);
            }
            @Override public void setAlpha(int a){p.setAlpha(a);}
            @Override public void setColorFilter(android.graphics.ColorFilter f){p.setColorFilter(f);}
            @Override public int getOpacity(){return android.graphics.PixelFormat.TRANSLUCENT;}
        };
    }
    private View profileNoteCharm(){
        FrameLayout charm=new FrameLayout(this);charm.setClipChildren(false);
        ImageView sprig=art.view("decor/olive",dp(70));sprig.setRotation(-24);
        charm.addView(sprig,new FrameLayout.LayoutParams(dp(largeLayout()?70:48),dp(34),Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL));
        FrameLayout paper=new FrameLayout(this);paper.setBackground(tornNotePaper());paper.setRotation(7);paper.setElevation(dp(1));
        paper.addView(new LineIcon(this,"heart",ROSE),new FrameLayout.LayoutParams(dp(24),dp(24),Gravity.CENTER));
        FrameLayout.LayoutParams pin=new FrameLayout.LayoutParams(dp(largeLayout()?43:35),dp(largeLayout()?43:36),Gravity.TOP|Gravity.CENTER_HORIZONTAL);pin.topMargin=dp(3);charm.addView(paper,pin);return charm;
    }
    private GradientDrawable switchShape(int color,int border,int width,int height){
        GradientDrawable shape=new GradientDrawable();shape.setColor(color);shape.setCornerRadius(dp(height)/2f);
        shape.setSize(dp(width),dp(height));shape.setStroke(dp(1),border);return shape;
    }
    private void applySwitchStyle(Switch toggle){
        // Opaque state drawables avoid the platform's translucent default switch track.
        android.graphics.drawable.StateListDrawable track=new android.graphics.drawable.StateListDrawable();
        track.addState(new int[]{-android.R.attr.state_enabled},switchShape(0xffdedede,0xffbdbdbd,46,24));
        track.addState(new int[]{android.R.attr.state_checked},switchShape(0xff299b43,0xff187632,46,24));
        track.addState(new int[]{},switchShape(0xffb9b9b9,0xff999999,46,24));
        android.graphics.drawable.StateListDrawable thumb=new android.graphics.drawable.StateListDrawable();
        thumb.addState(new int[]{-android.R.attr.state_enabled},switchShape(0xffeeeae1,0xffbdbdbd,22,22));
        thumb.addState(new int[]{android.R.attr.state_checked},switchShape(0xfffffcf4,0xff187632,22,22));
        thumb.addState(new int[]{},switchShape(0xfffffcf4,0xff999999,22,22));
        toggle.setTrackTintList(null);toggle.setThumbTintList(null);
        toggle.setTrackDrawable(track);toggle.setThumbDrawable(thumb);toggle.setSplitTrack(false);
        toggle.setSwitchMinWidth(dp(46));
    }
    private View profileSwitchSetting(String icon,String name,String description,boolean checked,boolean enabled,java.util.function.Consumer<Boolean> action){
        LinearLayout tile=horizontal();tile.setPadding(dp(6),dp(6),dp(6),dp(6));tile.setMinimumHeight(dp(58));if(uiV12())reviewFrame(tile,8,7);else tile.setBackground(shoppingSurface(0xfffffaf1,0xfff2e7d8,0xffe5d5bf,12));addIcon(tile,icon,DARK_ROSE,20);
        LinearLayout copy=column();copy.setPadding(dp(5),0,dp(2),0);TextView title=homeText(name,largeLayout()?14:12,true);title.setMaxLines(2);add(copy,title,0);
        TextView sub=homeText(description,largeLayout()?11:10,false);sub.setTextColor(MUTED);sub.setMaxLines(2);add(copy,sub,2);tile.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        Switch toggle=new Switch(this);toggle.setShowText(false);toggle.setChecked(checked);toggle.setEnabled(enabled);toggle.setContentDescription(name);
        applySwitchStyle(toggle);
        boolean showStatus="Новые рецепты".equals(name)&&enabled;
        if(showStatus){sub.setText(checked?"Push включены":"Push выключены");sub.setTextColor(checked?0xff217b35:MUTED);}
        if(enabled)toggle.setOnCheckedChangeListener((v,value)->{
            if(showStatus){sub.setText(value?"Push включены":"Push выключены");sub.setTextColor(value?0xff217b35:MUTED);}
            action.accept(value);
        });
        tile.addView(toggle,new LinearLayout.LayoutParams(-2,-2));return tile;
    }
    private FamilyCloud familyCloud;
    private long familyUiEpoch;
    private String familySheetFamily="",familySheetSnapshot="";
    private final java.util.Map<String,NotebookForm> familyDrafts=new java.util.LinkedHashMap<>();
    private Runnable captureFamilyDraft;
    private String draftKey(String account,String family,String object){return FamilySelection.draftKey(account,family,object);}
    private String familyLabel(String id){String name=familyCloud.familyName(id,false);return name.isEmpty()?"Семья":name;}
    private String familyCommon(String id){String name=familyCloud.familyName(id,true);return name.isEmpty()?"Семья":name;}
    private boolean returnFromDelivery(){
        CookingFamilyBridge.ReturnPoint point=deliveryReturn;deliveryReturn=null;
        if(point==null||point.deliveredRecipe!=recipeId||!CookingFamilyBridge.canReturn(point,cookingSessions.state(),ingredientAccount()))return false;
        JSONObject original=findRecipe(point.recipe);
        if(!savedCookingAvailable(original))return false;
        resumeCooking(original);return true;
    }
    private void resetAccountCookingViews(){
        deliveryReturn=null;if(activeMethodDialog!=null)activeMethodDialog.dismiss();methodProjection=null;methodProjectionId=-1;
        if((screen.equals("cook")||screen.equals("cookTimer"))&&!savedCookingAvailable(findRecipe(recipeId))){screen="timers";focusStep="";timerKey="";}
    }
    private void closeFamilyContext(){++familyUiEpoch;closeSecondaryFamilyDialog();if(captureFamilyDraft!=null){captureFamilyDraft.run();captureFamilyDraft=null;}if(familySheet!=null)familySheet.dismiss();familySheetFamily="";clearMemberCatalog();if(screen.equals("memberCatalog"))screen="profile";clearInbox();}
    private void familyChanged(){
        if(screen.equals("cook")||screen.equals("cookTimer"))checkpointCooking(false,false);
        closeFamilyContext();renderAtSameScroll();refreshInbox();
    }
    private void chooseActiveFamily(JSONObject f,Runnable after){String id=f.optString("id");familyTask(()->familyCloud.select(id),v->{familyChanged();if(after!=null)after.run();});}
    private void chooseFamily(Runnable after){familyTask(()->familyCloud.families(),value->{JSONArray rows=(JSONArray)value;JSONObject selected=null;try{selected=familyCloud.selected(rows);}catch(Exception ignored){}if(rows.length()==0){familyMenu();return;}if(selected!=null){after.run();return;}showFamilyPicker(rows,new JSONArray(),false,f->chooseActiveFamily(f,after),null);});}
    private void showFamilyPicker(JSONArray rows,JSONArray invites,boolean full,FamilyPicker.Pick pick,FamilyPicker.Pick manage){
        java.util.ArrayList<String> roles=new java.util.ArrayList<>();for(int i=0;i<rows.length();i++){JSONObject f=rows.optJSONObject(i);if(f!=null)roles.add(f.optString("role"));}
        Dialog d=FamilyPicker.show(this,rows,invites,familyCloud.selectedId(),full&&FamilySelection.canCreate(familyCloud.supportsV2(),roles),full&&(familyCloud.supportsV2()||rows.length()==0),pick,manage,i->{},this::createFamilyDialog,this::joinFamilyCodeDialog,full?this::cloudBackup:null,full?this::logoutFamily:null);
        privateSheet(d);if(d.getWindow()!=null)d.getWindow().setLayout(Math.min(dp(660),getResources().getDisplayMetrics().widthPixels-dp(24)),FamilyPicker.dialogHeight(this));
    }
    private void createFamilyDialog(){familyNameDialog("Создать семью","Название семьи", "",name->{String request=UUID.randomUUID().toString();createFamilyRequest(name,request);});}
    private void createFamilyRequest(String name,String request){familyTask(()->{try{return familyCloud.create(name,request);}catch(FamilyFailure e){if(e.kind==FamilyFailure.Kind.NETWORK||e.kind==FamilyFailure.Kind.SERVER)return e;throw e;}},v->{if(v instanceof FamilyFailure){reviewMenu("Нет подтверждения",FamilyFailure.safe((FamilyFailure)v),new String[]{"Повторить"},new Runnable[]{()->createFamilyRequest(name,request)},"Отмена");return;}familyChanged();});}
    private void familyNameDialog(String title,String hint,String value,CloudInput action){LinearLayout form=cloudForm();EditText input=cloudField(form,hint,1);input.setText(value);input.setHint(value.isEmpty()?"Например, Мамина кухня":hint);if(!"Название семьи".equals(hint))add(form,homeText(hint,13,false),4);AlertDialog d=chefAlert().setTitle(title).setView(form).setPositiveButton("Создать семью".equals(title)?"Создать":"Сохранить",null).setNegativeButton("Отмена",null).create();d.setOnShowListener(v->d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(x->{String name;try{name=FamilySelection.name(input.getText().toString());}catch(IllegalArgumentException e){input.setError("Введите от 1 до 80 символов без переносов строк");return;}d.dismiss();action.run(name);}));showSecondaryFamilyDialog(d);}
    private void renameFamily(JSONObject f,boolean common,boolean reset){
        String original=common?f.optString("name"):FamilyCloud.label(f);
        editFamilyName(f,common,reset,familyCloud.nameDraft(f.optString("id"),common,original));
    }
    private static final class FamilyRenameAttempt {
        final JSONObject result,latest;final FamilyFailure failure;
        FamilyRenameAttempt(JSONObject result,JSONObject latest,FamilyFailure failure){this.result=result;this.latest=latest;this.failure=failure;}
    }
    private void editFamilyName(JSONObject f,boolean common,boolean reset,String draft){
        String id=f.optString("id");
        Object revision;
        try{revision=common?f.get("name_version"):FamilyProtocol.aliasRevision(f);}
        catch(Exception e){familyMessage(FamilyFailure.safe(e));return;}
        CloudInput submit=name->{
            familyTask(()->{
                if(!reset)familyCloud.rememberNameDraft(id,common,name);
                try{
                    JSONObject result=familyCloud.rename(id,name,revision,common,reset), latest=null;
                    if("conflict".equals(result.optString("result"))){
                        try{latest=familyCloud.require(familyCloud.families(),id);}
                        catch(FamilyFailure e){
                            if(e.kind!=FamilyFailure.Kind.NETWORK&&e.kind!=FamilyFailure.Kind.SERVER)throw e;
                        }
                    }
                    return new FamilyRenameAttempt(result,latest,null);
                }catch(FamilyFailure e){
                    if(e.kind==FamilyFailure.Kind.NETWORK||e.kind==FamilyFailure.Kind.SERVER)return new FamilyRenameAttempt(null,null,e);
                    throw e;
                }
            },v->{
                FamilyRenameAttempt attempt=(FamilyRenameAttempt)v;
                if(attempt.failure!=null){
                    retryFamilyName(id,common,reset,name,FamilyFailure.safe(attempt.failure),null);return;
                }
                familyChanged();
                if("conflict".equals(attempt.result.optString("result"))){
                    JSONObject latest=attempt.latest==null?attempt.result:attempt.latest;
                    String current=latest.isNull(common?"name":"alias")?"Используется общее название":latest.optString(common?"name":"alias");
                    retryFamilyName(id,common,reset,name,"Название семьи изменилось на другом устройстве. Проверьте новое название и при необходимости повторите изменение.\n"+current,attempt.latest);
                }else familyMenu();
            });
        };
        if(reset){
            AlertDialog d=chefAlert().setTitle("Вернуть общее название?").setPositiveButton("Сбросить",(dialog,w)->submit.run("")).setNegativeButton("Отмена",null).create();
            showSecondaryFamilyDialog(d);
        }else familyNameDialog(common?"Переименовать для всех":"Назвать для себя",common?"Общее название изменится у всех участников":"Это название видите только вы",draft,submit);
    }
    private void retryFamilyName(String id,boolean common,boolean reset,String draft,String text,JSONObject fresh){
        reviewMenu("Название не сохранено",text,new String[]{"Проверить и повторить"},new Runnable[]{()->{
            if(fresh!=null){editFamilyName(fresh,common,reset,draft);return;}
            familyTask(()->{try{return familyCloud.require(familyCloud.families(),id);}catch(FamilyFailure e){
                if(e.kind==FamilyFailure.Kind.NETWORK||e.kind==FamilyFailure.Kind.SERVER)return e;throw e;
            }},v->{if(v instanceof FamilyFailure)retryFamilyName(id,common,reset,draft,FamilyFailure.safe((FamilyFailure)v),null);else editFamilyName((JSONObject)v,common,reset,draft);});
        }},"Закрыть");
    }
    private void manageFamily(JSONObject f){String id=f.optString("id");boolean owner="owner".equals(f.optString("role"));ArrayList<String> labels=new ArrayList<>();ArrayList<Runnable> actions=new ArrayList<>();if(familyCloud.supportsV2()){labels.add("Назвать для себя");actions.add(()->renameFamily(f,false,false));if(!f.isNull("alias")&&!f.optString("alias").isEmpty()){labels.add("Вернуть общее название");actions.add(()->renameFamily(f,false,true));}if(owner){labels.add("Переименовать для всех");actions.add(()->renameFamily(f,true,false));}}if(owner){labels.add("Пригласить родственника");actions.add(()->inviteRelative(id,this::familyMenu));labels.add("Участники семьи");actions.add(()->profileFamilyManage11(id));}labels.add("Добавить семью");actions.add(this::addFamilyAction);labels.add("Общие рецепты семьи");actions.add(()->listBook(id));labels.add("Поделиться рецептом с семьёй");actions.add(()->chooseRecipe("Выберите рецепт",recipe->familyTask(()->{familyCloud.share(id,new JSONObject(recipe.toString()));return null;},v->cloudNotice("Рецепт добавлен в семейную книгу."))));if(!owner){labels.add("Выйти из семьи");actions.add(()->chefAlert().setTitle("Выйти из семьи?").setMessage(f.optString("name")+". Общие рецепты будут недоступны. Личная книга останется.").setPositiveButton("Выйти",(d,w)->familyTask(()->{familyCloud.leave(id);return null;},v->{familyChanged();familyMenu();})).setNegativeButton("Отмена",null).show());}else{labels.add("Почему нельзя выйти?");actions.add(()->cloudNotice("Владелец пока не может выйти из своей семьи без передачи владения."));}familyMenuOptions(id,"Управление семьёй",f.optString("name")+(FamilyCloud.label(f).equals(f.optString("name"))?"":"\nЛичное название: "+FamilyCloud.label(f)),labels.toArray(new String[0]),actions.toArray(new Runnable[0]));}
    private void logoutFamily(){chefAlert().setTitle("Выйти из аккаунта?").setMessage("Личные данные останутся на этом устройстве. Повторный вход возможен только в тот же аккаунт.").setPositiveButton("Выйти",(d,w)->{closeFamilyContext();familyDrafts.clear();captureFamilyDraft=null;pendingNotebookPhoto=null;returnNotebookPhoto=null;cloudTask(()->{Exception problem=null;try{familyCloud.logout();}catch(Exception e){problem=e;}finally{ChefPush.reconcile(this,null);prefs.edit().remove("chef:tap").remove(INVITE_PREF).apply();}return problem;},x->{resetAccountCookingViews();renderAtSameScroll();if(x!=null)cloudNotice("Вы вышли на этом устройстве. Сервер не подтвердил отключение устройства или завершение сеанса.");});}).setNegativeButton("Отмена",null).show();}
    private static final String INVITE_PREF="cloud:pendingFamilyInvite";
    private void finishFamilyAuth(){
        prefs.edit().remove(INVITE_PREF).putBoolean("profile:nameConfigured",true).apply();
        resetAccountCookingViews();ChefPush.configure(this);renderAtSameScroll();refreshInbox();
    }
    private void joinFamilyCodeDialog(){
        LinearLayout form=cloudForm();EditText input=cloudField(form,"Код приглашения",1);
        input.setHint("XXXX-XXXX-XXXX");input.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.AllCaps(),new android.text.InputFilter.LengthFilter(32)});
        AlertDialog d=chefAlert().setTitle("Присоединиться к семье").setView(form).setPositiveButton("Присоединиться",null).setNegativeButton("Отмена",null).create();
        d.setOnShowListener(v->d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(x->{
            String code=input.getText().toString().replaceAll("[\\s-]","").toUpperCase(java.util.Locale.ROOT);
            if(!code.matches("[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}")){input.setError("Введите 12 символов кода семьи");return;}
            d.dismiss();familyTask(()->familyCloud.joinFamilyCode(code),value->{String status=((JSONObject)value).optString("result");
                if("joined".equals(status)||"already_member".equals(status)){familyChanged();return;}
                familyMessage("limited".equals(status)?"Слишком много попыток. Повторите через 15 минут.":"disabled".equals(status)?"Дополнительные членства пока недоступны.":"Код приглашения недействителен.");
            });
        }));showSecondaryFamilyDialog(d);
    }
    private void addFamilyAction(){
        familyTask(()->familyCloud.families(),value->{JSONArray rows=(JSONArray)value;boolean owns=false;for(int i=0;i<rows.length();i++){JSONObject f=rows.optJSONObject(i);if(f!=null&&"owner".equals(f.optString("role")))owns=true;}
            if(owns||(!familyCloud.supportsV2()&&rows.length()>0)){joinFamilyCodeDialog();return;}
            reviewMenu("Семья","",new String[]{"Присоединиться к семье","Создать семью"},new Runnable[]{this::joinFamilyCodeDialog,this::createFamilyDialog},"Отмена");
        });
    }
    private void inviteRelative(String family,Runnable refresh){showFamilyCode(family,false);}
    private void showFamilyCode(String family,boolean rotate){
        familyTask(()->familyCloud.familyCode(family,rotate),value->{String code=(String)value;
            LinearLayout form=cloudForm();TextView text=masterTitle(code,23);text.setGravity(Gravity.CENTER);text.setTextIsSelectable(true);add(form,text,6);
            add(form,homeText("Передайте код родственнику. Он вводится после входа в аккаунт.",14,false),6);
            add(form,reviewCapsule("Копировать код","",true,false,()->{android.content.ClipboardManager clipboard=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);if(clipboard!=null){clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Код семьи",code));cloudNotice("Код скопирован.");}}),5);
            add(form,reviewCapsule("Поделиться кодом","",false,false,()->shareText("Кулинарная книга Гнома. Код нашей семьи: "+code)),5);
            AlertDialog d=chefAlert().setTitle("Пригласить в семью").setView(form).setPositiveButton("Закрыть",null).setNeutralButton("Заменить код",(x,w)->chefAlert().setTitle("Заменить код?").setMessage("Прежний код перестанет действовать. Состав семьи сохранится.").setPositiveButton("Заменить",(a,b)->showFamilyCode(family,true)).setNegativeButton("Отмена",null).show()).create();
            showSecondaryFamilyDialog(d);
        });
    }

    private boolean cloudBusy;
    private interface CloudWork{Object run()throws Exception;}
    private interface CloudResult{void run(Object result);}
    private void cloudTask(CloudWork work,CloudResult done){
        if(cloudBusy)return;cloudBusy=true;
        ProgressDialog wait=new ProgressDialog(this);wait.setMessage("Связь с семейной книгой…");wait.setCancelable(false);wait.show();
        new Thread(()->{
            Object result=null;Exception failure=null;
            try{result=work.run();}catch(Exception e){failure=e;}
            final Object value=result;final Exception error=failure;
            handler.post(()->{cloudBusy=false;if(isFinishing()||isDestroyed())return;wait.dismiss();
                if(error!=null){if(foreground)familyMessage(FamilyFailure.safe(error));return;}
                done.run(value);
            });
        }).start();
    }
    private void cloudNotice(String message){chefAlert().setTitle("Кулинарная книга Гнома").setMessage(message).setPositiveButton("Хорошо",null).show();}
    private EditText cloudField(LinearLayout form,String hint,int type){
        EditText t=new EditText(this);t.setSingleLine(true);t.setHint(hint);t.setTextColor(INK);t.setTextSize(15);t.setInputType(type);add(form,t,6);return t;
    }
    private LinearLayout cloudForm(){LinearLayout form=column();form.setPadding(dp(18),dp(10),dp(18),dp(12));form.setBackgroundColor(PAPER);return form;}
    private String cloudEmail(EditText e){String value=e.getText().toString().trim();if(!android.util.Patterns.EMAIL_ADDRESS.matcher(value).matches()){e.setError("Введите адрес почты");return null;}return value;}
    private void accountMenu(){
        if(familyCloud.hasSession()){familyMenu();return;}
        if(uiV12()){reviewMenu("Семейный аккаунт","Вход привязывает эту локальную книгу к одному человеку. Личные данные не отправляются автоматически.",new String[]{"Вход","Регистрация"},new Runnable[]{()->accountCredentials(false),()->accountCredentials(true)},"Закрыть");return;}
        chefAlert().setTitle("Семейный аккаунт").setMessage("Вход привязывает эту локальную книгу к одному человеку. Личные данные не отправляются автоматически. На другом устройстве используйте свой аккаунт.").setPositiveButton("Войти",(d,w)->accountCredentials(false)).setNeutralButton("Регистрация",(d,w)->accountCredentials(true)).setNegativeButton("Отмена",null).show();
    }
    // Account dialogs share the cookbook's framed cream surface, compact buttons and secure window.
    private Dialog accountSheet(LinearLayout form,String heading){
        Dialog d=reviewDialog(form,true);
        add(form,masterTitle(heading,22),0);
        if(d.getWindow()!=null)d.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        return d;
    }
    private EditText accountField(LinearLayout form,String label,int type){
        add(form,homeText(label,13,true),8);
        EditText input=new EditText(this);
        input.setSingleLine(true);input.setInputType(type);input.setTextColor(INK);input.setTextSize(15);
        input.setBackground(shoppingSurface(0xfffffaf1,0xfff0e5d3,EDGE,10));
        input.setPadding(dp(12),dp(10),dp(12),dp(10));input.setMinHeight(dp(48));add(form,input,3);
        return input;
    }
    private void accountButtons(LinearLayout form,String positive,Runnable submit,Runnable cancel){
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams left=new LinearLayout.LayoutParams(0,-2,1);left.rightMargin=dp(4);
        LinearLayout.LayoutParams right=new LinearLayout.LayoutParams(0,-2,1);right.leftMargin=dp(4);
        row.addView(profileAction(positive,"",true,false,true,submit),left);
        row.addView(profileAction("Отмена","",false,false,true,cancel),right);
        add(form,row,12);
    }
    private void accountCredentials(boolean signup){
        LinearLayout form=column();Dialog d=accountSheet(form,signup?"Регистрация":"Вход");
        EditText name=signup?accountField(form,"Ваше имя",1):null;
        if(name!=null){name.setText(profileName());name.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(32)});}
        EditText email=accountField(form,"Электронная почта",33);email.setText(prefs.getString("cloud:email",""));
        EditText password=accountField(form,"Пароль",129);if(signup)password.setHint("Не менее 8 символов");
        Runnable submit=()->{
            String mail=cloudEmail(email),pass=password.getText().toString();
            if(mail==null)return;
            if(pass.length()<(signup?8:1)){password.setError(signup?"Не менее 8 символов":"Введите пароль");return;}
            if(signup){
                String display=name.getText().toString().trim();if(display.isEmpty()){name.setError("Введите имя");return;}
                cloudTask(()->{familyCloud.signup(mail,pass,display);return null;},result->{
                    prefs.edit().putString("profile:name",display).putBoolean("profile:nameConfigured",true).apply();
                    d.dismiss();accountCode(mail,false);
                });
            }else cloudTask(()->{familyCloud.login(mail,pass);return null;},result->{d.dismiss();finishFamilyAuth();});
        };
        accountButtons(form,signup?"Зарегистрироваться":"Войти",submit,d::dismiss);
        if(!signup)add(form,reviewCapsule("Восстановить пароль","",false,false,()->{d.dismiss();accountRecovery();}),6);
        form.setFocusableInTouchMode(true);form.requestFocus();showReviewDialog(d);
    }
    private void accountRecovery(){
        LinearLayout form=column();Dialog d=accountSheet(form,"Восстановление пароля");
        EditText email=accountField(form,"Электронная почта",33);email.setText(prefs.getString("cloud:email",""));
        accountButtons(form,"Отправить код",()->{String mail=cloudEmail(email);if(mail==null)return;cloudTask(()->{familyCloud.recover(mail);return null;},result->{d.dismiss();accountCode(mail,true);});},d::dismiss);
        form.setFocusableInTouchMode(true);form.requestFocus();showReviewDialog(d);
    }
    private void accountCode(String mail,boolean recovery){
        LinearLayout form=column();Dialog d=accountSheet(form,recovery?"Новый пароль":"Подтверждение почты");
        TextView instruction=homeText("Мы отправили код подтверждения на "+mail+". Проверьте входящие письма и папку «Спам».",14,false);
        add(form,instruction,8);
        EditText code=accountField(form,"Код подтверждения",2);code.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(10)});
        EditText password=recovery?accountField(form,"Новый пароль",129):null;if(password!=null)password.setHint("Не менее 8 символов");
        accountButtons(form,"Подтвердить",()->{
            String otp=code.getText().toString().trim(),pass=recovery?password.getText().toString():"";
            if(!otp.matches("[0-9]{6,10}")){code.setError("Введите цифровой код");return;}
            if(recovery&&pass.length()<8){password.setError("Не менее 8 символов");return;}
            cloudTask(()->{if(recovery)familyCloud.reset(mail,otp,pass);else familyCloud.confirm(mail,otp);return null;},result->{
                d.dismiss();if(recovery){cloudNotice("Пароль изменён. Теперь войдите с новым паролем.");}else finishFamilyAuth();
            });
        },d::dismiss);
        add(form,reviewCapsule("Отправить снова","",false,false,()->cloudTask(()->{if(recovery)familyCloud.recover(mail);else familyCloud.resend(mail);return null;},result->{code.setText("");instruction.setText("Новый код отправлен на "+mail+". Проверьте входящие письма и папку «Спам».");})),6);
        form.setFocusableInTouchMode(true);form.requestFocus();showReviewDialog(d);
    }
    private void familyMenu(){
        familyTask(()->familyCloud.menuSnapshot(),value->{
            JSONObject data=(JSONObject)value;JSONArray rows=data.optJSONArray("families"),invites=data.optJSONArray("invites");
            showFamilyPicker(rows,new JSONArray(),true,f->chooseActiveFamily(f,null),this::manageFamily);
        });
    }
    private interface CloudInput{void run(String text);}
    private void cloudPrompt(String title,String hint,CloudInput action){
        LinearLayout form=cloudForm();EditText input=cloudField(form,hint,1);
        AlertDialog d=chefAlert().setTitle(title).setView(form).setPositiveButton("Продолжить",null).setNegativeButton("Отмена",null).create();
        d.setOnShowListener(v->d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(x->{String value=input.getText().toString().trim();if(value.isEmpty()){input.setError("Заполните поле");return;}d.dismiss();action.run(value);}));d.show();
    }
    private void familyRead(JSONArray items){
        if(items.length()==0){cloudNotice("В семейной книге пока нет общих рецептов.");return;}
        String[] names=new String[items.length()];for(int i=0;i<names.length;i++)names[i]=items.optJSONObject(i).optString("title");
        chefAlert().setTitle("Общие рецепты семьи").setItems(names,(d,w)->{
            JSONObject recipe=items.optJSONObject(w).optJSONObject("recipe");
            if(recipe!=null)chefAlert().setTitle(names[w]).setMessage(recipe.optString("sourceMarkdown","Описание отсутствует")).setPositiveButton("Закрыть",null).show();
        }).setNegativeButton("Закрыть",null).show();
    }
    private void cloudBackup(){
        chefAlert().setTitle("Создать личную резервную копию?").setMessage("В облако будут отправлены избранное, личные рецепты, заметки, покупки, продукты дома и меню. Фотографии личных рецептов входят в копию. Аватар и активные таймеры не входят. Восстановление пока не подключено.").setNegativeButton("Отмена",null).setPositiveButton("Создать",(d,w)->{
            try{JSONObject payload=new JSONObject();
                for(Map.Entry<String,?> entry:prefs.getAll().entrySet()){
                    String k=entry.getKey();
                    if(k.startsWith(PersonalWorkshop.PREFIX)){
                        JSONObject record=new JSONObject((String)entry.getValue());
                        if(!personalOwner().equals(record.getString("owner")))continue;
                    }
                    if(k.equals("profile:name")||k.equals("personalRecipes")||k.equals(PersonalRecipeDelete.HIGH_WATER)||k.startsWith(PersonalWorkshop.PREFIX)||k.equals("journal")||k.equals("shopping")||k.equals("pantry")||k.startsWith("favorite:")||k.startsWith("plan:v2:")||k.startsWith("plan:pool:")||k.startsWith("profile:family:")||k.startsWith("recipe:cooked:")||k.startsWith("portions:")||k.startsWith("factor:")||k.startsWith("appliedFactor:")){
                        Object value=entry.getValue();payload.put(k,value instanceof Set?new JSONArray((Set<?>)value):value);
                    }
                }
                if(payload.toString().getBytes(StandardCharsets.UTF_8).length>2*1024*1024){cloudNotice("Копия слишком большая.");return;}
                cloudTask(()->{familyCloud.backup(payload);return null;},x->cloudNotice("Личная резервная копия сохранена."));
            }catch(JSONException e){cloudNotice("Не удалось подготовить копию.");}
        }).show();
    }

    private String profileName(){return prefs.getString("profile:name","").trim();}
    private String profileGreeting(String greeting){String name=profileName();return name.isEmpty()?greeting:greeting+", "+name;}
    private String profileInitial(){String name=profileName();return name.isEmpty()?"?":new String(Character.toChars(name.codePointAt(0))).toUpperCase(Locale.ROOT);}
    private void editLocalProfile(boolean first){
        LinearLayout form=column();form.setPadding(dp(18),dp(10),dp(18),dp(12));form.setBackgroundColor(PAPER);
        add(form,homeText(first?"Как к вам обращаться?":"Введите новое имя",16,true),0);
        EditText input=new EditText(this);input.setSingleLine(true);input.setHint("Ваше имя");input.setText(profileName());input.setTextColor(INK);input.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(32)});add(form,input,7);
        add(form,homeText("Имя хранится на этом устройстве. Ваши заметки, рецепты и покупки сохранятся.",12,false),4);
        if(uiV12()&&!first){
            Dialog d=reviewDialog(form,true);
            add(form,reviewCapsule("Сохранить","",true,false,()->{String value=input.getText().toString().trim();if(value.isEmpty()){input.setError("Введите имя");return;}prefs.edit().putString("profile:name",value).putBoolean("profile:nameConfigured",true).apply();d.dismiss();renderAtSameScroll();}),8);
            add(form,reviewCapsule("Отмена","",false,false,d::dismiss),3);showReviewDialog(d);return;
        }
        AlertDialog d=chefAlert().setTitle(first?"Добро пожаловать в «Кулинарная книга Гнома»":"Мой профиль").setView(form).setPositiveButton("Сохранить",null).setNegativeButton(first?"Позже":"Отмена",(x,w)->{if(first)prefs.edit().putBoolean("profile:nameConfigured",true).apply();}).create();
        d.setOnShowListener(v->d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(x->{String value=input.getText().toString().trim();if(value.isEmpty()){input.setError("Введите имя");return;}prefs.edit().putString("profile:name",value).putBoolean("profile:nameConfigured",true).apply();d.dismiss();renderAtSameScroll();}));d.show();
    }
    // No cached role grants access: the panel is revealed only after a fresh server check.
    private void attachFamilyAdminPanel(){
        if(!familyCloud.hasSession())return;
        LinearLayout panel=profilePanel(6);panel.setVisibility(View.GONE);
        loadFamilyAdminPanel(panel);
    }
    private void loadFamilyAdminPanel(LinearLayout panel){loadFamilyAdminPanel(panel,null);}
    private void loadFamilyAdminPanel(LinearLayout panel,String wanted){
        String account=prefs.getString("cloud:owner","");long ui=familyUiEpoch,session=familyCloud.sessionEpoch();
        new Thread(()->{
            try{
                try{familyCloud.syncDisplayName(profileName());}catch(Exception ignored){}
                JSONArray families=familyCloud.families();JSONObject family=wanted==null?familyCloud.selected(families):familyCloud.require(families,wanted);
                if(family==null||!account.equals(family.optString("owner_id")))return;
                String id=family.getString("id");
                JSONArray members;JSONArray invites;boolean complete;
                try{
                    JSONObject roster=familyCloud.adminRoster(id);
                    members=roster.getJSONArray("members");invites=roster.getJSONArray("invites");complete=true;
                }catch(Exception unavailable){
                    members=familyCloud.members(id);invites=new JSONArray();complete=false;
                }
                final JSONArray people=members,pending=invites;final boolean detailed=complete;
                handler.post(()->{
                    if(isFinishing()||isDestroyed()||ui!=familyUiEpoch||session!=familyCloud.sessionEpoch()||!panel.isAttachedToWindow()
                        ||!familyCloud.hasSession()||!account.equals(prefs.getString("cloud:owner","")))return;
                    boolean expanded=Boolean.TRUE.equals(panel.getTag());
                    panel.removeAllViews();panel.setVisibility(View.VISIBLE);
                    LinearLayout header=horizontal();header.setMinimumHeight(dp(44));header.setPadding(dp(4),dp(2),dp(4),dp(2));
                    addIcon(header,"family",OLIVE,25);
                    LinearLayout heading=column();heading.setPadding(dp(8),0,dp(4),0);
                    add(heading,homeText("Моя семья",largeLayout()?19:16,true),0);
                    TextView summary=homeText("Участников: "+people.length()+(detailed&&pending.length()>0?" · Приглашений: "+pending.length():""),12,false);
                    summary.setTextColor(MUTED);add(heading,summary,2);
                    header.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
                    LineIcon arrow=new LineIcon(this,"chevron",OLIVE);arrow.setRotation(expanded?90:0);
                    header.addView(arrow,new LinearLayout.LayoutParams(dp(24),dp(24)));
                    add(panel,header,0);
                    LinearLayout details=column();details.setVisibility(expanded?View.VISIBLE:View.GONE);
                    add(panel,details,0);
                    click(header,"Моя семья. Раскрыть или свернуть список",()->{
                        boolean open=details.getVisibility()!=View.VISIBLE;
                        panel.setTag(open);details.setVisibility(open?View.VISIBLE:View.GONE);arrow.setRotation(open?90:0);
                    });
                    profileHeading(details,family.optString("name")+" · Администратор","family", "Обновить ›",()->loadFamilyAdminPanel(panel,wanted));
                    for(int i=0;i<people.length();i++){
                        JSONObject member=people.optJSONObject(i);if(member==null)continue;
                        String uid=member.optString("user_id");boolean self=account.equals(uid);
                        String name=member.optString("display_name","");
                        if(self&&!profileName().isEmpty())name=profileName();
                        if(name.isEmpty()||"null".equals(name))name="";
                        String memberEmail=member.optString("email",self?prefs.getString("cloud:email",""):"");
                        if(name.isEmpty()||"null".equals(name))name=self?"Вы":"Участник "+(i+1);
                        final String label=name;
                        LinearLayout row=horizontal();row.setPadding(dp(6),dp(5),dp(6),dp(5));
                        row.setBackground(shoppingSurface(0xfffffaf1,0xfff0e5d3,EDGE,13));
                        addIcon(row,"family",OLIVE,25);
                        LinearLayout words=column();words.setPadding(dp(8),0,dp(4),0);
                        TextView title=homeText(label,15,true);add(words,title,0);
                        TextView role=homeText(self?"Администратор · Вы":"Участник · Подключён",12,false);role.setTextColor(MUTED);add(words,role,2);
                        if(!memberEmail.isEmpty()&&!"null".equals(memberEmail)){TextView mail=homeText(memberEmail,11,false);mail.setTextColor(MUTED);add(words,mail,2);}
                        row.addView(words,new LinearLayout.LayoutParams(0,-2,1));
                        if(!self&&"member".equals(member.optString("role"))){
                            TextView remove=homeText("×",25,true);remove.setGravity(Gravity.CENTER);remove.setTextColor(DARK_ROSE);
                            row.addView(remove,new LinearLayout.LayoutParams(dp(48),dp(48)));
                            click(remove,"Исключить "+label,()->chefAlert().setTitle("Исключить участника?")
                                .setMessage("Семья «"+family.optString("name")+"». "+label+" потеряет доступ к её семейным рецептам. Личный аккаунт и данные сохранятся.")
                                .setNegativeButton("Отмена",null).setPositiveButton("Исключить",(d,w)->familyTask(()->{familyCloud.remove(id,uid);return null;},x->loadFamilyAdminPanel(panel,wanted))).show());
                        }
                        add(details,row,4);
                    }
                    add(details,shoppingButton("Пригласить в семью","family",true,()->inviteRelative(id,()->loadFamilyAdminPanel(panel,wanted))),7);
                });
            }catch(Exception ignored){
                handler.post(()->{if(panel.isAttachedToWindow())panel.setVisibility(View.GONE);});
            }
        }).start();
    }


    // Profile V1.1 uses the accepted Home artwork, with the original profile kept for the dark/legacy mode.
    private View profileHeader11(){
        FrameLayout header=new FrameLayout(this);
        addCookbookBrandBanner(header,homeWidth());
        LinearLayout tools=horizontal();
        FrameLayout bell=home11Button("bell","Таймеры",true,false,()->navigate("timers"));
        tools.addView(bell,new LinearLayout.LayoutParams(dp(44),dp(44)));
        FrameLayout.LayoutParams pos=new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.RIGHT);pos.topMargin=dp(3);pos.rightMargin=dp(3);header.addView(tools,pos);
        View dot=new View(this);GradientDrawable red=new GradientDrawable();red.setShape(GradientDrawable.OVAL);red.setColor(0xffdf402e);red.setStroke(dp(1),Color.WHITE);dot.setBackground(red);
        FrameLayout.LayoutParams indicator=new FrameLayout.LayoutParams(dp(9),dp(9),Gravity.TOP|Gravity.RIGHT);indicator.topMargin=dp(6);indicator.rightMargin=dp(6);dot.setTranslationZ(dp(6));bell.addView(dot,indicator);
        List<String> keys=timerKeys();
        Runnable refresh=()->{int n=0;for(String key:keys)if(timers.remaining(key)>0)n++;dot.setVisibility(n>0?View.VISIBLE:View.GONE);bell.setContentDescription(n>0?"Таймеры, активных: "+n:"Таймеры");};
        clocks.add(refresh);refresh.run();return header;
    }
    private void profileChoosePhoto11(){
        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(pick,103);
    }
    private void profileEdit11(){
        reviewMenu("Изменить профиль","",new String[]{"Изменить имя","Выбрать фотографию"},new Runnable[]{()->editLocalProfile(false),this::profileChoosePhoto11},"Отмена");
    }

    private FrameLayout profileAvatar11(String name,boolean self,boolean decorated,int size){
        FrameLayout holder=new FrameLayout(this);
        int inner=decorated?Math.round(size*.81f):size-4;
        FrameLayout center=new FrameLayout(this);
        GradientDrawable circle=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xfffff7df,0xffe6cfa6});circle.setShape(GradientDrawable.OVAL);circle.setStroke(dp(2),0xfffffbef);
        center.setBackground(circle);center.setClipToOutline(true);
        ImageView own=new ImageView(this);
        String uri=self?prefs.getString("profile:avatar",""):"";
        if(!uri.isEmpty())try{own.setImageURI(android.net.Uri.parse(uri));}catch(RuntimeException ignored){}
        if(own.getDrawable()!=null){own.setScaleType(ImageView.ScaleType.CENTER_CROP);center.addView(own,new FrameLayout.LayoutParams(-1,-1));}
        else {
            String initial=name==null||name.trim().isEmpty()?"?":new String(Character.toChars(name.trim().codePointAt(0))).toUpperCase(Locale.ROOT);
            TextView letter=masterTitle(initial,Math.max(14,Math.round(inner*.43f)));letter.setTextColor(OLIVE);center.addView(letter,new FrameLayout.LayoutParams(-1,-1));
        }
        holder.addView(center,new FrameLayout.LayoutParams(dp(inner),dp(inner),Gravity.CENTER));
        if(decorated)holder.addView(art.view("ui_v1/decor/avatar_frame",dp(size*2)),new FrameLayout.LayoutParams(-1,-1));
        return holder;
    }
    private boolean uiV12(){return uiV11()&&art.exists("ui_v12/icons/family_account")&&getResources().getIdentifier("chef087_family_green_capsule","drawable",getPackageName())!=0;}
    private ImageView profileArt12(String path,int size){return art.view("ui_v12/"+path,dp(size*2));}
    private void profileOneLine(TextView text,int min,int max){
        text.setSingleLine(true);text.setEllipsize(TextUtils.TruncateAt.END);
        if(Build.VERSION.SDK_INT>=26)text.setAutoSizeTextTypeUniformWithConfiguration(min,max,1,android.util.TypedValue.COMPLEX_UNIT_SP);
    }
    private View profileSmallAction11(String title,String icon,boolean green,Runnable action){
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER);
        reviewFrame(row,9,4);
        row.setPadding(dp(9),dp(4),dp(9),dp(4));
        LinearLayout group=horizontal();group.setGravity(Gravity.CENTER_VERTICAL);row.addView(group,new LinearLayout.LayoutParams(-2,-2));
        String asset=icon.equals("note")?"profile_edit_pencil":icon.equals("info")?"profile_about":icon.equals("family_invite")?"family_invite":icon.equals("family")?"family_account":"";
        if(!icon.isEmpty()){
            if(uiV12()&&!asset.isEmpty())group.addView(profileArt12("icons/"+asset,22),new LinearLayout.LayoutParams(dp(18),dp(18)));
            else if(icon.equals("settings"))group.addView(home11Art("icons/settings",22),new LinearLayout.LayoutParams(dp(21),dp(21)));
            else addIcon(group,icon.equals("family_invite")?"family":icon,green?OLIVE:0xff62482d,20);
        }
        TextView label=homeText(title.replace('\n',' '),largeLayout()?15:12,true);label.setTextColor(green?OLIVE:0xff493421);label.setGravity(Gravity.CENTER);
        label.setPadding(dp(3),0,dp(3),0);profileOneLine(label,9,largeLayout()?15:12);group.addView(label,new LinearLayout.LayoutParams(-2,dp(36),1));
        row.setMinimumHeight(dp(48));click(row,title,action);return row;
    }

    // Compact visible capsule with an independent, accessible touch target.
    private View reviewCapsule(String title,String icon,boolean green,boolean arrow,Runnable action){
        return profileAction(title,icon,green,arrow,false,action);
    }
    private View profileAction(String title,String icon,boolean green,boolean arrow,boolean raised,Runnable action){
        FrameLayout touch=new FrameLayout(this);touch.setMinimumHeight(dp(48));
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER);
        if(raised)row.setBackground(vintageAction(green));else reviewFrame(row,6,0);
        row.setPadding(dp(6),0,dp(6),0);
        LinearLayout group=horizontal();group.setGravity(Gravity.CENTER_VERTICAL);row.addView(group,new LinearLayout.LayoutParams(-2,-1));
        String asset=icon.equals("note")?"profile_edit_pencil":icon.equals("family_invite")?"family_invite":icon.equals("family")?"family_account":icon.equals("info")?"profile_about":"";
        if(!icon.isEmpty()){
            if(uiV12()&&!asset.isEmpty())group.addView(profileArt12("icons/"+asset,20),new LinearLayout.LayoutParams(dp(16),dp(16)));
            else if(icon.equals("settings"))group.addView(home11Art("icons/settings",20),new LinearLayout.LayoutParams(dp(16),dp(16)));
            else addIcon(group,icon,raised&&green?Color.WHITE:0xff62482d,16);
        }
        TextView label=homeText(title,largeLayout()?14:11,true);label.setTextColor(raised&&green?Color.WHITE:0xff493421);label.setGravity(Gravity.CENTER);label.setPadding(dp(2),0,dp(2),0);
        label.setSingleLine(false);label.setMaxLines(2);label.setEllipsize(null);
        if(Build.VERSION.SDK_INT>=26)label.setAutoSizeTextTypeUniformWithConfiguration(8,largeLayout()?14:11,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        group.addView(label,new LinearLayout.LayoutParams(-2,dp(30),1));
        if(arrow)addIcon(group,"chevron",raised&&green?Color.WHITE:0xff62482d,12);
        touch.addView(row,new FrameLayout.LayoutParams(-1,dp(48),Gravity.CENTER));
        click(touch,title,action);return touch;
    }
    private void reviewFrame(View v,int h,int p){
        int frame=getResources().getIdentifier("chef087_card_v11","drawable",getPackageName());
        if(frame!=0)v.setBackgroundResource(frame);else v.setBackground(bg(0xfffff2d5,0xffd9ba84));
        v.setPadding(dp(h),dp(p),dp(h),dp(p));
    }
    // Style buttons created by the app without replacing validation listeners.
    private AlertDialog.Builder chefAlert(){
        return new AlertDialog.Builder(this){
            @Override public AlertDialog create(){
                AlertDialog dialog=super.create();
                if(uiV11())dialog.getWindow().getDecorView().post(()->{
                    for(int which:new int[]{DialogInterface.BUTTON_POSITIVE,DialogInterface.BUTTON_NEGATIVE,DialogInterface.BUTTON_NEUTRAL}){
                        Button button=dialog.getButton(which);
                        if(button!=null){reviewFrame(button,10,5);button.setTextColor(INK);button.setAllCaps(false);}
                    }
                });
                return dialog;
            }
        };
    }
    private Dialog reviewDialog(LinearLayout content,boolean framed){
        Dialog d=new Dialog(this);d.requestWindowFeature(Window.FEATURE_NO_TITLE);
        ScrollView sc=new ScrollView(this);sc.setFillViewport(false);
        if(framed)reviewFrame(content,12,12);else{content.setBackground(paperBackground());content.setPadding(dp(10),dp(10),dp(10),dp(12));}
        sc.addView(content);d.setContentView(sc);return d;
    }
    private void showReviewDialog(Dialog d){
        d.show();Window w=d.getWindow();if(w==null)return;
        w.setBackgroundDrawableResource(android.R.color.transparent);
        w.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        int width=Math.max(dp(240),Math.min(dp(660),getResources().getDisplayMetrics().widthPixels-dp(24)));
        int maxHeight=Math.max(dp(200),Math.min(dp(760),getResources().getDisplayMetrics().heightPixels-dp(80)));
        w.setLayout(width,-2);
        View decor=w.getDecorView();decor.post(()->{if(d.isShowing()&&decor.getHeight()>maxHeight)w.setLayout(width,maxHeight);});
    }
    private void reviewMenu(String title,String message,String[] labels,Runnable[] actions,String close){
        LinearLayout content=column();Dialog d=reviewDialog(content,true);
        add(content,masterTitle(title,22),0);
        if(!message.isEmpty())add(content,homeText(message,15,false),8);
        for(int i=0;i<labels.length;i++){final Runnable action=actions[i];add(content,reviewCapsule(labels[i],"",false,true,()->{d.dismiss();action.run();}),5);}
        add(content,reviewCapsule(close,"",false,false,d::dismiss),8);showReviewDialog(d);
    }
    private void profileIdentity11(){
        FrameLayout card=new FrameLayout(this);masterCard(card,8,8);
        int avatar=largeLayout()?118:82,buttonWidth=largeLayout()?166:Math.min(126,Math.round(homeWidth()*.36f));
        if(uiV12()){
            ImageView olive=profileArt12("decor/profile_identity_olive",96);olive.setAlpha(.46f);
            FrameLayout.LayoutParams deco=new FrameLayout.LayoutParams(dp(largeLayout()?100:68),dp(largeLayout()?86:60),Gravity.TOP|Gravity.RIGHT);deco.rightMargin=dp(buttonWidth+4);card.addView(olive,deco);
        }
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
        String name=profileName().isEmpty()?"Ваш профиль":profileName();
        FrameLayout portrait=profileAvatar11(name,true,true,avatar);click(portrait,"Выбрать аватар",this::profileChoosePhoto11);
        row.addView(portrait,new LinearLayout.LayoutParams(dp(avatar),dp(avatar)));
        LinearLayout copy=column();copy.setGravity(Gravity.LEFT);copy.setPadding(dp(6),0,dp(3),0);
        copy.addView(home11Art("icons/chef_hat",20),new LinearLayout.LayoutParams(dp(20),dp(20)));
        TextView who=masterTitle(name,largeLayout()?28:20);who.setGravity(Gravity.LEFT);who.setMaxLines(2);who.setEllipsize(TextUtils.TruncateAt.END);add(copy,who,0);
        TextView motto=homeText("Готовим вместе.\nС любовью к семье.",largeLayout()?17:12,false);
        motto.setTypeface(Typeface.create("serif",Typeface.ITALIC));motto.setTextColor(0xff493421);motto.setGravity(Gravity.LEFT);motto.setMaxLines(2);
        if(Build.VERSION.SDK_INT>=26)motto.setAutoSizeTextTypeUniformWithConfiguration(9,largeLayout()?17:12,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        copy.addView(motto,new LinearLayout.LayoutParams(-1,dp(largeLayout()?46:32)));
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        row.addView(profileAction("Изменить","note",false,false,true,this::profileEdit11),new LinearLayout.LayoutParams(dp(buttonWidth),dp(48)));
        card.addView(row,new FrameLayout.LayoutParams(-1,-2));add(body,card,-2);
    }

    private void profileFamilyManage11(){profileFamilyManage11(null);}
    private void profileFamilyManage11(String wanted){
        if(!familyCloud.hasSession()){accountMenu();return;}
        LinearLayout panel=column();masterCard(panel,7,7);
        if(uiV12()){
            LinearLayout content=column();Dialog d=reviewDialog(content,true);add(content,masterTitle("Управление семьёй",22),0);
            panel.setTag(Boolean.TRUE);add(panel,homeText("Загрузка состава семьи…",14,false),0);add(content,panel,6);
            add(content,reviewCapsule("Закрыть","",false,false,()->{d.dismiss();renderAtSameScroll();}),5);privateSheet(d,wanted==null?familyCloud.selectedId():wanted);loadFamilyAdminPanel(panel,wanted);return;
        }
        ScrollView viewport=new ScrollView(this);viewport.setFillViewport(false);viewport.addView(panel);
        AlertDialog d=chefAlert().setTitle("Управление семьёй").setView(viewport).setNegativeButton("Закрыть",(x,w)->renderAtSameScroll()).create();
        panel.setTag(Boolean.TRUE);add(panel,homeText("Загрузка состава семьи…",14,false),0);
        showSecondaryFamilyDialog(d);loadFamilyAdminPanel(panel,wanted);
    }
    private void profileFamily11(){
        LinearLayout card=column();add(body,card,9);
        profileFamily11Content(card,null,null,false,false);
        if(!familyCloud.hasSession())return;
        String account=prefs.getString("cloud:owner","");long ui=familyUiEpoch,session=familyCloud.sessionEpoch();
        new Thread(()->{
            try{
                JSONArray families=(JSONArray)familyCloud.scoped(account,session,()->familyCloud.families());JSONObject family=familyCloud.selected(families);
                if(family==null){handler.post(()->{if(ui==familyUiEpoch&&session==familyCloud.sessionEpoch()&&profileFamily11Live(card,account))profileFamily11Content(card,null,null,true,false);});return;}
                String id=family.getString("id");boolean owner=account.equals(family.optString("owner_id"));
                JSONArray people;boolean named=false;
                if(owner){try{people=familyCloud.adminRoster(id).getJSONArray("members");named=true;}catch(Exception ignored){people=familyCloud.members(id);}}
                else {
                    people=familyCloud.members(id);
                    try{
                        JSONObject data=familyCloud.people(id);
                        if(id.equals(data.optString("family"))){
                            JSONArray peers=data.getJSONArray("people");
                            for(int i=0;i<people.length();i++)for(int j=0;j<peers.length();j++){
                                JSONObject peer=peers.getJSONObject(j),member=people.getJSONObject(i);
                                if(peer.getString("id").equals(member.getString("user_id")))member.put("display_name",peer.getString("name"));
                            }
                            named=true;
                        }
                    }catch(Exception ignored){}
                }
                final JSONArray roster=people;final boolean namesAvailable=named;
                handler.post(()->{if(ui==familyUiEpoch&&session==familyCloud.sessionEpoch()&&profileFamily11Live(card,account))profileFamily11Content(card,family,roster,true,namesAvailable);});
            }catch(Exception ignored){handler.post(()->{
                if(ui==familyUiEpoch&&session==familyCloud.sessionEpoch()&&profileFamily11Live(card,account)){
                    card.removeAllViews();card.setBackground(null);card.setPadding(0,0,0,0);card.setElevation(0f);card.setTranslationZ(0f);
                    add(card,homeText("Не удалось проверить членство. Проверьте подключение.",13,false),5);
                    add(card,profileAction("Повторить","",true,false,true,this::renderAtSameScroll),5);
                }
            });}
        }).start();
    }
    private boolean profileFamily11Live(View card,String account){
        return !isFinishing()&&!isDestroyed()&&screen.equals("profile")&&card.isAttachedToWindow()&&familyCloud.hasSession()&&account.equals(prefs.getString("cloud:owner",""));
    }
    private void profileFamily11Content(LinearLayout card,JSONObject family,JSONArray people,boolean loaded,boolean named){
        card.removeAllViews();card.setBackground(null);card.setPadding(0,0,0,0);card.setElevation(0f);card.setTranslationZ(0f);
        // No family artwork, heading, or empty-state text until membership is confirmed.
        if(!familyCloud.hasSession()){
            LinearLayout actions=horizontal();actions.setGravity(Gravity.CENTER_VERTICAL);
            LinearLayout.LayoutParams left=new LinearLayout.LayoutParams(0,-2,1);left.rightMargin=dp(3);
            LinearLayout.LayoutParams right=new LinearLayout.LayoutParams(0,-2,1);right.leftMargin=dp(3);
            actions.addView(reviewCapsule("Вход","family",false,false,()->accountCredentials(false)),left);
            actions.addView(reviewCapsule("Регистрация","note",false,false,()->accountCredentials(true)),right);
            add(card,actions,0);
            return;
        }
        if(!loaded){
            add(card,homeText("Проверяем аккаунт…",13,false),0);
            return;
        }
        if(family==null&&!familyCloud.multiple()){
            add(card,reviewCapsule("Присоединиться к семье","family_invite",false,false,this::joinFamilyCodeDialog),0);
            add(card,reviewCapsule("Создать семью","home",false,false,this::createFamilyDialog),5);
            return;
        }
        reviewFrame(card,9,8);ChefRelief.lift(card,3);
        LinearLayout titleRow=horizontal();titleRow.setGravity(Gravity.CENTER);
        titleRow.addView(uiV12()?profileArt12("decor/profile_family_olive_left",56):home11Art("decor/heading_olive_left",32),new LinearLayout.LayoutParams(dp(largeLayout()?74:48),dp(largeLayout()?60:40)));
        LinearLayout title=horizontal();title.setGravity(Gravity.CENTER);int ribbon=getResources().getIdentifier("chef087_parchment_ribbon","drawable",getPackageName());if(ribbon!=0)title.setBackgroundResource(ribbon);else title.setBackground(bg(0xffefd39b,0xffd5b37a));title.setPadding(dp(8),dp(3),dp(8),dp(3));
        if(uiV12())title.addView(profileArt12("icons/profile_family_house",22),new LinearLayout.LayoutParams(dp(20),dp(20)));else addIcon(title,"home",0xff62482d,19);TextView header=masterTitle(loaded&&familyCloud.multiple()?"Мои семьи":family!=null?"Моя семья":"Семья",largeLayout()?24:19);header.setPadding(dp(5),0,dp(5),0);title.addView(header,new LinearLayout.LayoutParams(-2,-2));
        title.setMinimumHeight(dp(largeLayout()?56:36));titleRow.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        titleRow.addView(uiV12()?profileArt12("decor/profile_family_olive_right",56):home11Art("decor/heading_olive_right",32),new LinearLayout.LayoutParams(dp(largeLayout()?74:48),dp(largeLayout()?60:40)));add(card,titleRow,0);
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
        int artWidth=Math.min(largeLayout()?136:96,Math.round(homeWidth()*.26f));
        row.addView(uiV12()?profileArt12("decor/profile_family_still_life",artWidth):
                art.view("ui_v1/decor/family_kitchen",dp(artWidth*2)),
                new LinearLayout.LayoutParams(dp(artWidth),dp(largeLayout()?96:76)));
        LinearLayout copy=column();copy.setPadding(dp(6),0,dp(4),0);
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));add(card,row,3);
        if(family==null){
            add(copy,familyCardAction("Выбрать семью",true,this::familyMenu),0);
            add(copy,familyCardAction("Добавить семью",false,this::addFamilyAction),3);
            return;
        }
        final String familyId=family.optString("id");
        String account=prefs.getString("cloud:owner","");
        boolean owner=account.equals(family.optString("owner_id"));
        String label=FamilyCloud.label(family).trim();
        boolean showLabel=!label.isEmpty()&&!label.equalsIgnoreCase(header.getText().toString());
        if(showLabel){
            TextView familyName=homeText(label,largeLayout()?22:18,true);
            familyName.setGravity(Gravity.CENTER);familyName.setMaxLines(3);
            familyName.setEllipsize(TextUtils.TruncateAt.END);add(copy,familyName,0);
        }
        TextView summary=homeText("Участников: "+people.length()+"\n"+(owner?"Вы — администратор":"Вы — участник"),largeLayout()?15:13,false);
        summary.setGravity(Gravity.CENTER);summary.setTextColor(0xff664626);add(copy,summary,3);
        if(familyCloud.multiple()){
            TextView change=homeText("Сменить семью  ›",15,true);
            change.setGravity(Gravity.CENTER);change.setTextColor(OLIVE);change.setMinHeight(dp(48));
            click(change,"Сменить семью",this::familyMenu);add(copy,change,0);
        }
        if(people.length()>0){
            recipePageDivider(card,4);
            HorizontalScrollView strip=new HorizontalScrollView(this);
            strip.setHorizontalScrollBarEnabled(false);strip.setFillViewport(true);
            strip.setHorizontalFadingEdgeEnabled(true);strip.setFadingEdgeLength(dp(10));
            LinearLayout members=horizontal();members.setGravity(Gravity.TOP|Gravity.CENTER_HORIZONTAL);
            strip.addView(members,new FrameLayout.LayoutParams(-2,-2));
            int avatarSize=largeLayout()?60:48;
            int memberWidth=Math.max(largeLayout()?94:68,Math.round((largeLayout()?92:66)*getResources().getConfiguration().fontScale));
            for(int i=0;i<people.length();i++){
                JSONObject member=people.optJSONObject(i);if(member==null)continue;
                boolean self=account.equals(member.optString("user_id"));boolean admin="owner".equals(member.optString("role"))||family.optString("owner_id").equals(member.optString("user_id"));
                String display=self&&!profileName().isEmpty()?profileName():member.optString("display_name","");
                if(display.isEmpty()||display.equals("null"))display=self?"Вы":"Участник";
                LinearLayout tile=column();tile.setGravity(Gravity.CENTER_HORIZONTAL);
                FrameLayout avatar=profileAvatar11(display,self,false,avatarSize);
                if(admin){
                    TextView crown=homeText("★",10,true);crown.setTextColor(Color.WHITE);crown.setGravity(Gravity.CENTER);
                    GradientDrawable gold=new GradientDrawable();gold.setShape(GradientDrawable.OVAL);gold.setColor(0xffc28e32);gold.setStroke(dp(1),Color.WHITE);crown.setBackground(gold);
                    avatar.addView(crown,new FrameLayout.LayoutParams(dp(16),dp(16),Gravity.BOTTOM|Gravity.RIGHT));
                }
                tile.addView(avatar,new LinearLayout.LayoutParams(dp(avatarSize),dp(avatarSize)));
                TextView name=homeText(display,largeLayout()?15:13,true);
                name.setGravity(Gravity.CENTER);name.setMaxLines(2);name.setEllipsize(TextUtils.TruncateAt.END);
                name.setPadding(dp(2),0,dp(2),0);add(tile,name,3);
                final String relativeId=member.optString("user_id"),relativeName=display;
                if(!relativeId.isEmpty())click(tile,"Рецепты: "+relativeName+(admin?", администратор":""),()->openMemberCatalog(familyId,relativeId,relativeName,0));
                members.addView(tile,new LinearLayout.LayoutParams(dp(memberWidth),-2));
            }
            add(card,strip,8);
            if(!named&&people.length()>1){
                TextView status=homeText("Имена близких пока недоступны",12,false);
                status.setGravity(Gravity.CENTER);status.setTextColor(MUTED);add(card,status,4);
            }
        }
        recipePageDivider(card,8);
        View manage=familyCardAction("Управление семьёй",!owner,()->manageFamily(family));
        if(!owner){add(card,manage,7);return;}
        View invite=familyCardAction("Пригласить",true,()->inviteRelative(familyId,this::renderAtSameScroll));
        if(homeWidth()-54>=315*getResources().getConfiguration().fontScale){
            LinearLayout actions=horizontal();actions.setGravity(Gravity.CENTER_VERTICAL);
            LinearLayout.LayoutParams first=new LinearLayout.LayoutParams(0,-2,1.18f);
            first.rightMargin=dp(6);actions.addView(manage,first);
            actions.addView(invite,new LinearLayout.LayoutParams(0,-2,1));add(card,actions,7);
        }else{
            add(card,invite,7);add(card,manage,2);
        }
    }
    private View familyCardAction(String label,boolean primary,Runnable action){
        TextView v=homeText(label,largeLayout()?17:14,true);
        v.setGravity(Gravity.CENTER);v.setMinHeight(dp(48));
        if(primary){v.setBackground(vintageAction(true));v.setTextColor(Color.WHITE);ChefRelief.lift(v,2);}
        else{reviewFrame(v,8,6);v.setTextColor(OLIVE);}
        v.setPadding(dp(9),dp(7),dp(9),dp(7));click(v,label,action);return v;
    }
    // Section 5: use the original V1.0 thin frame and additive approved sprite art only.
    private TextView profileOwnNotesBadge,profileWorkshopBadge;
    private int profileWorkshopGeneration;
    private int profileOwnNotesGeneration;
    private boolean profileMyRecipesReady(){
        return uiV12()&&art.exists("ui_my_recipes/my_notes")&&art.exists("ui_my_recipes/personal_recipes")
            &&art.exists("ui_my_recipes/gnome_review")&&art.exists("ui_my_recipes/count_badge")
            &&getResources().getIdentifier("chef087_my_recipes_add","drawable",getPackageName())!=0
            &&getResources().getIdentifier("chef087_card","drawable",getPackageName())!=0;
    }
    private void profileOwnNotesCount(int size){
        TextView badge=profileOwnNotesBadge;
        if(badge!=null&&screen.equals("profile")&&badge.isAttachedToWindow()){
            ++profileOwnNotesGeneration;badge.setText(String.valueOf(size));
        }
    }
    private void refreshProfileOwnNotesCount(){
        final TextView badge=profileOwnNotesBadge;
        if(badge==null||!screen.equals("profile"))return;
        final int request=++profileOwnNotesGeneration;
        final String account=prefs.getString("cloud:owner","");
        if(!familyCloud.hasSession()){badge.setText("—");return;}
        new Thread(()->{
            String count="—";
            try{
                String family=familyCloud.people().getString("family");
                count=String.valueOf(new JSONArray(familyCloud.call("chef_own_notes","p_family",family)).length());
            }catch(Exception ignored){}
            final String result=count;
            handler.post(()->{if(request==profileOwnNotesGeneration&&badge==profileOwnNotesBadge&&profileFamily11Live(badge,account))badge.setText(result);});
        },"chef-profile-note-count").start();
    }
    private void profileMyRecipesTile(LinearLayout line,String label,String asset,String count,int kind,Runnable action){
        FrameLayout tile=new FrameLayout(this);
        ChefRelief.card(tile,10);tile.setPadding(dp(4),dp(3),dp(4),dp(3));
        LinearLayout contents=horizontal();contents.setGravity(Gravity.CENTER_VERTICAL);
        int iconSize=largeLayout()?32:21, badgeSize=largeLayout()?30:20;
        contents.addView(art.view("ui_my_recipes/"+asset,dp(iconSize*2)),new LinearLayout.LayoutParams(dp(iconSize),dp(iconSize)));
        TextView name=homeText(label,largeLayout()?15:12,true);name.setTextScaleX(.91f);name.setGravity(Gravity.CENTER_VERTICAL);name.setTextColor(INK);
        name.setMaxLines(3);name.setIncludeFontPadding(false);name.setPadding(dp(2),0,dp(1),0);
        if(Build.VERSION.SDK_INT>=26)name.setAutoSizeTextTypeUniformWithConfiguration(10,largeLayout()?15:12,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        contents.addView(name,new LinearLayout.LayoutParams(0,-1,1));
        FrameLayout bubble=new FrameLayout(this);
        bubble.addView(art.view("ui_my_recipes/count_badge",dp(badgeSize*2)),new FrameLayout.LayoutParams(-1,-1));
        TextView number=homeText(count,largeLayout()?15:11,true);number.setGravity(Gravity.CENTER);number.setTextColor(0xff4b4926);number.setSingleLine(true);number.setIncludeFontPadding(false);
        if(Build.VERSION.SDK_INT>=26)number.setAutoSizeTextTypeUniformWithConfiguration(7,largeLayout()?15:11,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        bubble.addView(number,new FrameLayout.LayoutParams(-1,-1));contents.addView(bubble,new LinearLayout.LayoutParams(dp(badgeSize),dp(badgeSize)));
        tile.addView(contents,new FrameLayout.LayoutParams(-1,-1));
        if(kind==0)profileOwnNotesBadge=number;
        if(kind==2)profileWorkshopBadge=number;
        click(tile,label.replace('\n',' '),action);
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,dp(largeLayout()?68:54),1);lp.leftMargin=dp(2);lp.rightMargin=dp(2);line.addView(tile,lp);
    }
    private void profileMyRecipesAddTile(LinearLayout line){
        FrameLayout tile=new FrameLayout(this);
        LinearLayout button=horizontal();button.setGravity(Gravity.CENTER);ChefRelief.card(button,10);
        button.setDuplicateParentStateEnabled(true);
        addIcon(button,"planAdd",RECIPE_GREEN,18);
        TextView text=recipeHeading("Добавить",largeLayout()?19:14,Typeface.BOLD_ITALIC);
        text.setTextColor(RECIPE_GREEN);text.setGravity(Gravity.CENTER);button.addView(text);
        FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(-1,dp(largeLayout()?46:38),Gravity.CENTER);
        p.leftMargin=p.rightMargin=dp(3);tile.addView(button,p);
        click(tile,"Добавить",this::profileMyRecipesAdd);
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,dp(largeLayout()?68:54),1);lp.leftMargin=dp(2);lp.rightMargin=dp(2);line.addView(tile,lp);
    }
    private void profileWorkshopCount(int active){
        if(profileWorkshopBadge!=null&&profileWorkshopBadge.isAttachedToWindow()&&screen.equals("profile")){
            ++profileWorkshopGeneration;profileWorkshopBadge.setText(String.valueOf(active));
        }
    }
    private void refreshProfileWorkshopCount(){
        final TextView badge=profileWorkshopBadge;
        if(badge==null||!screen.equals("profile"))return;
        final int request=++profileWorkshopGeneration;final String account=prefs.getString("cloud:owner","");
        if(!familyCloud.hasSession()){badge.setText("—");return;}
        new Thread(()->{
            String count="—";
            try{count=String.valueOf(new JSONObject(familyCloud.call("chef_workshop_mine")).getInt("active"));}catch(Exception ignored){}
            final String result=count;
            handler.post(()->{if(request==profileWorkshopGeneration&&badge==profileWorkshopBadge&&profileFamily11Live(badge,account))badge.setText(result);});
        },"chef-profile-workshop-count").start();
    }
    private boolean workshopAccount(){
        if(familyCloud.hasSession())return true;
        reviewMenu("Мастерская Гнома","Войдите в аккаунт, чтобы отправлять рецепты и видеть статус своих заявок.",new String[]{"Войти"},new Runnable[]{this::accountMenu},"Закрыть");return false;
    }
    private String workshopStatus(String status){
        switch(status){
            case "received":return "Рецепт получен";
            case "review":return "В мастерской Гнома";
            case "needs_info":return "Нужно уточнение";
            case "rejected":return "Не принят";
            case "withdrawn":return "Отозван";
            case "published":return "Рецепт опубликован";
            default:return "Статус неизвестен";
        }
    }
    private void profileMyRecipesWorkshop(){profileWorkshopList(0);}
    private void profileWorkshopList(int offset){
        if(!workshopAccount())return;
        familyTask(()->{familyCloud.families();return new JSONObject(familyCloud.call("chef_workshop_mine","p_offset",offset));},value->{
            if(!screen.equals("profile"))return;
            JSONObject result=(JSONObject)value;profileWorkshopCount(result.optInt("active",0));JSONArray items=result.optJSONArray("items");
            LinearLayout content=column();Dialog d=reviewDialog(content,true);add(content,masterTitle("На проверке у Гнома",22),0);
            add(content,homeText("Активных заявок: "+result.optInt("active"),14,true),4);
            if(items==null||items.length()==0)add(content,homeText("Заявок пока нет.",15,false),8);
            else for(int i=0;i<items.length();i++){
                JSONObject item=items.optJSONObject(i);if(item==null)continue;
                LinearLayout tile=column();reviewFrame(tile,8,7);
                add(tile,homeText(item.optString("title"),16,true),0);
                add(tile,homeText(workshopStatus(item.optString("status"))+" · "+("family".equals(item.optString("visibility"))?"Для семьи: "+familyLabel(item.optString("family")):"Для всех"),13,false),3);
                click(tile,item.optString("title"),()->{d.dismiss();profileWorkshopDetail(item.optString("id"),offset);});add(content,tile,5);
            }
            if(offset>0)add(content,reviewCapsule("Предыдущие","",false,false,()->{d.dismiss();profileWorkshopList(Math.max(0,offset-50));}),5);
            if(items!=null&&items.length()==50)add(content,reviewCapsule("Ещё заявки","",false,true,()->{d.dismiss();profileWorkshopList(offset+50);}),5);
            add(content,reviewCapsule("Закрыть","",false,false,d::dismiss),8);privateSheet(d);
        });
    }
    private void profileWorkshopDetail(String id,int offset){
        familyTask(()->{familyCloud.families();return new JSONObject(familyCloud.call("chef_workshop_mine","p_id",id));},value->{
            if(!screen.equals("profile"))return;
            JSONArray items=((JSONObject)value).optJSONArray("items");JSONObject item=items==null?null:items.optJSONObject(0);
            if(item==null){familyMessage("Заявка недоступна.");return;}
            LinearLayout content=column();Dialog d=reviewDialog(content,false);add(content,masterTitle(item.optString("title"),22),0);
            add(content,homeText(workshopStatus(item.optString("status")),15,true),5);
            add(content,homeText("family".equals(item.optString("visibility"))?"Готовый рецепт: "+familyLabel(item.optString("family")):"Готовый рецепт: для всех",13,false),3);
            if("published".equals(item.optString("status"))&&"family".equals(item.optString("visibility")))
                add(content,reviewCapsule("Открыть готовый рецепт","catalog",false,true,()->{d.dismiss();openOwnFamilyResult(id);}),6);
            String msg=item.optString("editor_message");if(!msg.isEmpty()){LinearLayout panel=recipeEditorPanel(content,"Сообщение Гнома");add(panel,homeText(msg,14,false),2);}
            LinearLayout ing=recipeEditorPanel(content,"Ингредиенты");add(ing,homeText(item.optString("ingredients"),14,false),2);
            LinearLayout prep=recipeEditorPanel(content,"Приготовление");add(prep,homeText(item.optString("preparation"),14,false),2);
            String details=item.optString("details");if(!details.isEmpty()&&!"null".equals(details)){LinearLayout extra=recipeEditorPanel(content,"Дополнительно");add(extra,homeText(details,14,false),2);}
            android.graphics.Bitmap image=recipeBitmap(item.optString("photo",""));if(image!=null){ImageView picture=new ImageView(this);picture.setImageBitmap(image);picture.setScaleType(ImageView.ScaleType.FIT_CENTER);content.addView(picture,new LinearLayout.LayoutParams(-1,dp(160)));}
            add(content,reviewCapsule("Назад","",false,false,()->{d.dismiss();profileWorkshopList(offset);}),8);privateSheet(d,"family".equals(item.optString("visibility"))&&!item.optString("family").isEmpty()?item.optString("family"):"*");
        });
    }
    // Section 8: private recipes never enter public/local recipe arrays, backups or external sharing.
    private void openOwnFamilyResult(String id){
        familyTask(()->familyCloud.call("chef_workshop_result","p_id",id),value->{
            try{
                if("null".equals(String.valueOf(value))){familyMessage("Готовый рецепт недоступен.");return;}
                JSONObject link=new JSONObject(String.valueOf(value));
                openFamilyResult(link.getString("family"),link.getString("id"));
            }catch(JSONException e){familyMessage("Готовый рецепт недоступен.");}
        });
    }
    // Author-filtered catalog: never insert private recipes into the public/local recipe array.
    private JSONArray memberCatalogItems;
    private String memberCatalogFamily="",memberCatalogAuthor="",memberCatalogName="",memberCatalogAccount="";
    private int memberCatalogOffset,memberCatalogGeneration;
    private boolean memberCatalogWindow,memberCatalogResume;
    private java.util.concurrent.ExecutorService memberCatalogMedia;
    private final Runnable memberCatalogCheck=new Runnable(){public void run(){
        if(!memberCatalogLive(memberCatalogGeneration))return;
        final int g=memberCatalogGeneration;final String family=memberCatalogFamily,author=memberCatalogAuthor;
        final int offset=memberCatalogOffset;
        new Thread(()->{
            JSONArray current=null;
            try{current=new JSONArray(familyCloud.call("chef_member_recipes","p_family",family,"p_member",author,"p_offset",offset));}catch(Exception ignored){}
            final JSONArray result=current;
            handler.post(()->{if(!memberCatalogLive(g))return;
                if(result==null){if(familySheet!=null)familySheet.dismiss();navigate("profile");familyMessage("Рецепты родственника больше недоступны.");}
                else if(!result.toString().equals(memberCatalogItems.toString())&&familySheet==null){memberCatalogItems=result;render();}
                else handler.postDelayed(this,30000);
            });
        },"chef-member-catalog-access").start();
    }};
    private boolean memberCatalogLive(int generation){
        return generation==memberCatalogGeneration&&foreground&&screen.equals("memberCatalog")&&memberCatalogItems!=null
            &&familyCloud.hasSession()&&memberCatalogAccount.equals(prefs.getString("cloud:owner",""))&&!isFinishing()&&!isDestroyed();
    }
    private void clearMemberCatalog(){
        memberCatalogGeneration++;handler.removeCallbacks(memberCatalogCheck);
        if(memberCatalogMedia!=null){memberCatalogMedia.shutdownNow();memberCatalogMedia=null;}
        memberCatalogItems=null;memberCatalogFamily="";memberCatalogAuthor="";memberCatalogName="";memberCatalogAccount="";
    }
    private void openMemberCatalog(String family,String author,String name,int offset){
        final String origin=screen;
        familyTask(()->new JSONArray(familyCloud.call("chef_member_recipes","p_family",family,"p_member",author,"p_offset",offset)),value->{
            if(!screen.equals(origin))return;
            memberCatalogFamily=family;memberCatalogAuthor=author;memberCatalogName=name;
            memberCatalogAccount=prefs.getString("cloud:owner","");memberCatalogOffset=offset;memberCatalogItems=(JSONArray)value;
            navigate("memberCatalog");
        });
    }
    private void showMemberCatalog(){
        if(memberCatalogMedia!=null)memberCatalogMedia.shutdownNow();
        memberCatalogMedia=java.util.concurrent.Executors.newSingleThreadExecutor();
        final int g=++memberCatalogGeneration;
        final String family=memberCatalogFamily,author=memberCatalogAuthor,name=memberCatalogName;
        final int offset=memberCatalogOffset;
        LinearLayout tools=horizontal();
        tools.addView(iconButton("back","Назад в профиль",INK,()->navigate("profile")),new LinearLayout.LayoutParams(dp(44),dp(40)));
        TextView heading=masterTitle("Рецепты: "+name,20);heading.setGravity(Gravity.CENTER);weight(tools,heading);add(body,tools,4);
        add(body,reviewCapsule("Все рецепты","catalog",false,false,()->showCategory("",false)),4);
        if(memberCatalogItems.length()==0){
            TextView empty=homeText(offset==0?name+" ещё не добавил(ла) ни одного рецепта":"Больше рецептов нет.",16,false);
            empty.setGravity(Gravity.CENTER);add(body,empty,16);
        }
        for(int i=0;i<memberCatalogItems.length();i+=2){
            LinearLayout row=horizontal();row.setGravity(Gravity.TOP);
            for(int j=0;j<2;j++){
                JSONObject item=memberCatalogItems.optJSONObject(i+j);
                if(item==null){weight(row,new View(this));continue;}
                final String id=item.optString("id"),kind=item.optString("kind");
                LinearLayout tile=column();tile.setBackground(bg(PAPER,EDGE));tile.setClipToOutline(true);
                int height=Math.round((Math.min(840,getResources().getConfiguration().screenWidthDp)-30)/3.52f);
                if("family".equals(kind)){
                    ImageView cover=new ImageView(this);cover.setBackgroundColor(PAPER);cover.setScaleType(ImageView.ScaleType.CENTER_CROP);
                    cover.setContentDescription("Обложка рецепта");tile.addView(cover,new LinearLayout.LayoutParams(-1,dp(height)));
                    memberCatalogMedia.submit(()->{
                        android.graphics.Bitmap decoded=null;
                        try{String raw=familyCloud.call("chef_family_result_media","p_family",family,"p_id",id,"p_slot","cover");
                            if(!"null".equals(raw))decoded=recipeBitmap(new JSONObject(raw).optString("jpeg"));
                        }catch(Exception ignored){}
                        final android.graphics.Bitmap bmp=decoded;handler.post(()->{if(!memberCatalogLive(g)){if(bmp!=null)bmp.recycle();return;}if(bmp!=null)cover.setImageBitmap(bmp);});
                    });
                }
                LinearLayout caption=column();caption.setPadding(dp(7),dp(7),dp(7),dp(8));
                TextView title=homeText(item.optString("title"),largeLayout()?17:15,true);title.setMaxLines(3);title.setEllipsize(TextUtils.TruncateAt.END);add(caption,title,0);
                String category=item.optString("category","");if(!category.isEmpty()&&!"null".equals(category))add(caption,homeText(category,12,false),3);
                add(caption,homeText("family".equals(kind)?"Только семье":"Поделились с семьёй",12,false),3);add(tile,caption,0);
                click(tile,item.optString("title"),()->{if(!memberCatalogLive(g))return;if("family".equals(kind))openFamilyResult(family,id);else if("shared".equals(kind))loadFamilyItem(family,"recipe",id);});
                weight(row,tile);
            }
            add(body,row,9);
        }
        LinearLayout pager=horizontal();
        if(offset>0)weight(pager,reviewCapsule("Предыдущие","",false,false,()->openMemberCatalog(family,author,name,Math.max(0,offset-40))));
        if(memberCatalogItems.length()==40)weight(pager,reviewCapsule("Ещё рецепты","",false,false,()->openMemberCatalog(family,author,name,offset+40)));
        if(pager.getChildCount()>0)add(body,pager,8);
        handler.removeCallbacks(memberCatalogCheck);handler.postDelayed(memberCatalogCheck,30000);
    }
    private void openFamilyResult(String family,String id){
        familyTask(()->new JSONArray(familyCloud.call("chef_family_results","p_family",family,"p_id",id)).optJSONObject(0),value->{
            JSONObject item=(JSONObject)value;
            if(item==null||!id.equals(item.optString("id"))||item.optJSONObject("recipe")==null){familyMessage("Рецепт недоступен.");return;}
            new FamilyResultReader(family,item).show();
        });
    }
    private final class FamilyResultReader{
        final String family,id,account;final JSONObject item,recipe;final Dialog dialog;final LinearLayout content;
        final ArrayList<android.os.CountDownTimer> active=new ArrayList<>();
        final java.util.concurrent.ExecutorService media=java.util.concurrent.Executors.newSingleThreadExecutor();
        boolean closed=false;int viewGeneration=0,step=-1,portions;
        final Runnable recheck=new Runnable(){public void run(){
            if(!live())return;
            new Thread(()->{
                boolean ok=false;
                try{JSONArray a=new JSONArray(familyCloud.call("chef_family_results","p_family",family,"p_id",id));ok=a.length()==1;}catch(Exception ignored){}
                final boolean valid=ok;handler.post(()->{if(!live())return;if(!valid){dialog.dismiss();familyMessage("Семейный рецепт больше недоступен.");}else handler.postDelayed(this,30000);});
            },"chef-family-result-access").start();
        }};
        FamilyResultReader(String family,JSONObject item){
            this.family=family;this.item=item;id=item.optString("id");recipe=item.optJSONObject("recipe");account=prefs.getString("cloud:owner","");
            portions=recipe.optInt("portions",1);content=column();dialog=reviewDialog(content,false);
        }
        boolean live(){return !closed&&foreground&&dialog.isShowing()&&familyCloud.hasSession()&&account.equals(prefs.getString("cloud:owner",""));}
        void show(){
            render();privateSheet(dialog,family);
            dialog.setOnDismissListener(d->{closed=true;viewGeneration++;handler.removeCallbacks(recheck);media.shutdownNow();
                for(android.os.CountDownTimer t:active)t.cancel();active.clear();content.removeAllViews();if(familySheet==dialog)familySheet=null;});
            handler.postDelayed(recheck,30000);
        }
        void picture(LinearLayout target,String slot,int height){
            ImageView image=new ImageView(MainActivity.this);image.setScaleType(ImageView.ScaleType.FIT_CENTER);image.setContentDescription("Иллюстрация рецепта");
            target.addView(image,new LinearLayout.LayoutParams(-1,dp(height)));final int generation=viewGeneration;
            media.submit(()->{
                android.graphics.Bitmap decoded=null;boolean denied=false;
                try{String raw=familyCloud.call("chef_family_result_media","p_family",family,"p_id",id,"p_slot",slot);
                    if(!"null".equals(raw))decoded=recipeBitmap(new JSONObject(raw).optString("jpeg"));else denied=true;
                }catch(Exception e){denied=true;}
                final android.graphics.Bitmap bmp=decoded;final boolean failure=denied;
                handler.post(()->{if(!live()||generation!=viewGeneration){if(bmp!=null)bmp.recycle();return;}
                    if(failure){dialog.dismiss();familyMessage("Не удалось получить закрытую иллюстрацию.");return;}
                    if(bmp!=null)image.setImageBitmap(bmp);else image.setContentDescription("Иллюстрация не декодирована");});
            });
        }
        void render(){
            viewGeneration++;for(android.os.CountDownTimer t:active)t.cancel();active.clear();content.removeAllViews();
            add(content,masterTitle(recipe.optString("title"),24),0);
            add(content,homeText("Только нашей семье",13,true),3);
            String credit=item.optString("credit");if(!credit.isEmpty())add(content,homeText("Автор: "+credit,13,false),3);
            JSONArray steps=recipe.optJSONArray("steps");
            if(step<0){
                picture(content,"cover",largeLayout()?260:180);
                add(content,homeText(human(recipe.optInt("minutes")*60L)+" · "+recipe.optString("difficulty")+" · "+recipe.optString("category"),14,false),6);
                LinearLayout ingredients=recipePanel(content);recipeSectionHeading(ingredients,"Ингредиенты","basket",null);
                LinearLayout control=horizontal();TextView count=homeText("Порции: "+portions,16,true);count.setGravity(Gravity.CENTER);
                weight(control,reviewCapsule("−","",false,false,()->{if(portions>1){portions--;render();}}));
                weight(control,count);weight(control,reviewCapsule("+","",false,false,()->{if(portions<60){portions++;render();}}));add(ingredients,control,3);
                JSONArray items=recipe.optJSONArray("ingredients");double factor=(double)portions/Math.max(1,recipe.optInt("portions",1));
                for(int i=0;items!=null&&i<items.length();i++){
                    JSONObject ing=items.optJSONObject(i);if(ing==null)continue;
                    String original=ing.optString("quantity"),scaled=Quantity.scale(original,factor);
                    add(ingredients,styledCheck(ing.optString("name")+" — "+(scaled==null?original:scaled)),2);
                }
                picture(ingredients,"ingredients",largeLayout()?220:145);
                if(steps!=null&&steps.length()>0)add(content,reviewCapsule("Начать готовить","",false,true,()->{step=0;render();}),8);
                String tip=recipe.optString("tip");if(!tip.isEmpty()){LinearLayout panel=recipeEditorPanel(content,"Совет Гнома");add(panel,homeText(tip,15,false),3);}
            }else if(steps!=null&&step<steps.length()){
                JSONObject part=steps.optJSONObject(step);
                add(content,homeText("Шаг "+(step+1)+" из "+steps.length(),14,true),5);
                picture(content,"step-"+(step+1),largeLayout()?270:190);
                add(content,masterTitle(part.optString("title"),21),6);add(content,homeText(part.optString("text"),17,false),4);
                JSONArray ts=part.optJSONArray("timers");for(int i=0;ts!=null&&i<ts.length();i++)timer(ts.optJSONObject(i));
                LinearLayout controls=horizontal();weight(controls,reviewCapsule("Назад","",false,false,()->{step--;render();}));
                weight(controls,reviewCapsule(step+1<steps.length()?"Следующий шаг":"Завершить","",false,true,()->{if(step+1<steps.length())step++;else step=-1;render();}));add(content,controls,8);
            }
            add(content,reviewCapsule("Закрыть","",false,false,dialog::dismiss),8);
        }
        void timer(JSONObject t){
            if(t==null)return;int seconds=t.optInt("minSeconds",0),maximum=t.optInt("maxSeconds",seconds);
            if(seconds<1||maximum<seconds||maximum>604800)return;
            LinearLayout panel=recipeEditorPanel(content,t.optString("label"));
            TextView remaining=homeText(human(seconds)+(maximum>seconds?" – "+human(maximum):""),18,true);add(panel,remaining,4);
            final android.os.CountDownTimer[] running={null};
            Runnable stop=()->{if(running[0]!=null){running[0].cancel();active.remove(running[0]);running[0]=null;}remaining.setText(human(seconds));};
            add(panel,reviewCapsule("Запустить таймер","clock",false,false,()->{
                stop.run();android.os.CountDownTimer countdown=new android.os.CountDownTimer(seconds*1000L,1000){
                    public void onTick(long ms){if(live())remaining.setText(human((ms+999)/1000));}
                    public void onFinish(){active.remove(this);running[0]=null;if(live())remaining.setText("Готово!");}
                };running[0]=countdown;active.add(countdown);countdown.start();
            }),4);
            add(panel,reviewCapsule("Сбросить","",false,false,stop),3);
            add(panel,homeText("Таймер работает, пока открыт этот шаг.",12,false),3);
        }
    }

    private EditText workshopField(LinearLayout panel,String label,String hint,int lines,int limit){
        EditText field=labeledRecipeField(panel,label,hint,lines);field.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(limit)});field.setSaveEnabled(false);return field;
    }
    private void profileWorkshopSubmit(){profileWorkshopSubmit(null);}
    private void profileWorkshopSubmit(JSONObject sourceRecipe){
        if(cloudBusy||!workshopAccount())return;
        final String sourceOwner=personalOwner();
        final String source=sourceRecipe==null?"":personalSource(sourceRecipe);
        if(sourceRecipe!=null){
            if(!personalRecipeOwned(sourceRecipe))return;
            try{
                JSONObject j=personalWorkshop().journal(sourceOwner,source);
                if(PersonalWorkshop.locked(j)){familyMessage("Сначала завершите предыдущую операцию с рецептом.");return;}
                if(PersonalWorkshop.pending(j)!=null){
                    reviewMenu("Незавершённая отправка","Повторим исходный запрос с теми же данными и согласием.",new String[]{"Повторить"},new Runnable[]{()->resumePersonalSubmission(sourceRecipe,sourceOwner)},"Отмена");return;
                }
            }catch(Exception invalid){familyMessage("Не удалось проверить принадлежность заявки.");return;}
        }
        final String requestId=java.util.UUID.randomUUID().toString();
        final String savedFamily=familyCloud.selectedId();final String[] targetFamily={familyCloud.familyName(savedFamily,true).isEmpty()?"":savedFamily};
        LinearLayout form=column();Dialog d=reviewDialog(form,false);add(form,masterTitle("Расскажите о своём рецепте",22),0);
        TextView destination=homeText(targetFamily[0].isEmpty()?"Семья не выбрана":"Семья: "+familyLabel(targetFamily[0]),14,true);add(form,destination,4);
        add(form,reviewCapsule("Выбрать семью для заявки","family",false,false,()->familyTask(()->familyCloud.families(),v->{JSONArray rows=(JSONArray)v;Dialog chooser=FamilyPicker.show(this,rows,new JSONArray(),targetFamily[0],false,false,f->{targetFamily[0]=f.optString("id");destination.setText("Семья: "+FamilyCloud.label(f));},null,i->{},()->{},()->{},null,null);showSecondaryFamilyDialog(chooser);if(chooser.getWindow()!=null)chooser.getWindow().setLayout(Math.min(getResources().getDisplayMetrics().widthPixels-dp(20),dp(520)),FamilyPicker.dialogHeight(this));})),4);
        add(form,homeText("Не беспокойтесь об оформлении — Гном позаботится об этом!",14,false),5);
        LinearLayout basic=recipeEditorPanel(form,"О рецепте");
        EditText title=workshopField(basic,"Название блюда *","Например, бабушкины пирожки",1,200);
        EditText ingredients=workshopField(recipeEditorPanel(form,"Ингредиенты"),"Продукты и количество *","Каждый продукт с новой строки",5,30000);
        EditText preparation=workshopField(recipeEditorPanel(form,"Приготовление"),"Как вы готовите *","Расскажите своими словами, по порядку",6,60000);
        EditText details=workshopField(recipeEditorPanel(form,"Дополнительные сведения"),"По желанию","Время, порции, техника, температура, режимы, замены, советы и история рецепта",4,20000);
        RecipePhotoField photo=new RecipePhotoField(recipeEditorPanel(form,"Домашняя фотография"),"Необязательно");
        if(sourceRecipe!=null){
            title.setText(sourceRecipe.optString("title"));
            StringBuilder ingText=new StringBuilder(),prepText=new StringBuilder();
            JSONArray products=sourceRecipe.optJSONArray("ingredients");
            if(products!=null)for(int i=0;i<products.length();i++){JSONObject item=products.optJSONObject(i);if(item!=null)ingText.append(item.optString("name")).append(" — ").append(item.optString("quantity")).append('\n');}
            JSONArray groups=sourceRecipe.optJSONArray("groups");
            if(groups!=null)for(int i=0;i<groups.length();i++){
                JSONObject groupRow=groups.optJSONObject(i);JSONArray steps=groupRow==null?null:groupRow.optJSONArray("steps");
                if(steps!=null)for(int k=0;k<steps.length();k++){JSONObject step=steps.optJSONObject(k);if(step!=null)prepText.append(step.optString("title")).append(" ").append(step.optString("text")).append('\n');}
            }
            ingredients.setText(ingText.toString().trim());preparation.setText(prepText.toString().trim());
            details.setText(sourceRecipe.optString("cookingTime")+" "+sourceRecipe.optString("yieldLabel"));
            photo.set(sourceRecipe.optString("userPhoto"));
        }
        LinearLayout visibility=recipeEditorPanel(form,"Кому будет доступен готовый рецепт");
        android.widget.RadioGroup group=new android.widget.RadioGroup(this);group.setOrientation(LinearLayout.VERTICAL);
        android.widget.RadioButton family=new android.widget.RadioButton(this),pub=new android.widget.RadioButton(this);
        family.setId(View.generateViewId());pub.setId(View.generateViewId());family.setText("Только нашей семье");pub.setText("Поделиться со всеми");family.setTextColor(INK);pub.setTextColor(INK);
        group.addView(family);group.addView(pub);group.check(family.getId());add(visibility,group,2);
        add(visibility,homeText("Для семейной публикации нужно состоять в семье. Заявка доступна только вам и уполномоченным редакторам.",12,false),4);
        CheckBox publicConsent=styledCheck("Согласен на публикацию оформленного рецепта в общем каталоге");publicConsent.setVisibility(View.GONE);add(visibility,publicConsent,3);
        group.setOnCheckedChangeListener((g,id)->{publicConsent.setChecked(false);publicConsent.setVisibility(id==pub.getId()?View.VISIBLE:View.GONE);});
        LinearLayout creditPanel=recipeEditorPanel(form,"Авторство");
        CheckBox credit=styledCheck("Указать моё имя при публикации");add(creditPanel,credit,3);
        EditText creditName=workshopField(creditPanel,"Имя автора","Имя или псевдоним",1,64);creditName.setVisibility(View.GONE);
        credit.setOnCheckedChangeListener((v,checked)->creditName.setVisibility(checked?View.VISIBLE:View.GONE));
        CheckBox consent=styledCheck("Согласен передать текст и выбранное фото редакторам Гнома для подготовки рецепта");add(form,consent,8);
        add(form,reviewCapsule("Отправить рецепт Гному","",false,false,()->{
            String t=title.getText().toString().trim(),ing=ingredients.getText().toString().trim(),prep=preparation.getText().toString().trim();
            if(t.isEmpty()){title.setError("Введите название");title.requestFocus();return;}
            if(ing.isEmpty()){ingredients.setError("Укажите ингредиенты");ingredients.requestFocus();return;}
            if(prep.isEmpty()){preparation.setError("Опишите приготовление");preparation.requestFocus();return;}
            boolean shared=group.getCheckedRadioButtonId()==pub.getId();
            final String targetId=shared?"":targetFamily[0];if(!shared&&targetId.isEmpty()){familyMessage("Выберите семью для заявки.");return;}
            if(!consent.isChecked()||(shared&&!publicConsent.isChecked())){familyMessage("Подтвердите согласие на обработку и, для общего каталога, публикацию.");return;}
            String author=credit.isChecked()?creditName.getText().toString().trim():"";
            if(credit.isChecked()&&author.isEmpty()){creditName.setError("Укажите имя");creditName.requestFocus();return;}
            try{
                JSONObject payload=FamilyCloud.object("title",t,"ingredients",ing,"preparation",prep,"details",details.getText().toString().trim(),"photo",photo.encoded,"credit",author,
                    "visibility",shared?"public":"family","editorial_consent",true,"public_consent",shared);
                if(payload.toString().getBytes(StandardCharsets.UTF_8).length>480000){familyMessage("Заявка слишком большая. Сократите текст или удалите фотографию.");return;}
                if(sourceRecipe!=null){
                    if(cloudBusy||!d.isShowing()||!personalAccount(sourceOwner)||!personalRecipeOwned(sourceRecipe))return;
                    try{personalWorkshop().stage(sourceOwner,source,requestId,payload,targetId);}
                    catch(Exception invalid){familyMessage("Не удалось сохранить запрос. Повторите исходную отправку из меню рецепта.");return;}
                    d.dismiss();resumePersonalSubmission(sourceRecipe,sourceOwner);return;
                }
                familyTask(()->new JSONObject(familyCloud.workshop(targetId,requestId,payload)),value->{
                    JSONObject receipt=(JSONObject)value;if(receipt.optString("id").isEmpty()){familyMessage("Не удалось подтвердить получение заявки.");return;}
                    d.dismiss();refreshProfileWorkshopCount();
                    reviewMenu("Рецепт получен","Гном получил вашу заявку. Статус можно посмотреть в разделе «На проверке у Гнома».",new String[]{"Мои заявки"},new Runnable[]{this::profileMyRecipesWorkshop},"Закрыть");
                });
            }catch(JSONException failure){familyMessage("Не удалось подготовить заявку.");}
        }),8);
        add(form,reviewCapsule("Отмена","",false,false,d::dismiss),4);privateSheet(d);
        d.setOnDismissListener(x->{if(familySheet==d)familySheet=null;if(pendingRecipePhoto==photo)pendingRecipePhoto=null;});
    }
    private void profileMyRecipesNotes(boolean create){
        if(!familyCloud.hasSession()){
            reviewMenu("Мои записки","Войдите в семейный аккаунт, чтобы работать с записками.",new String[]{"Семейный аккаунт"},new Runnable[]{this::accountMenu},"Закрыть");return;
        }
        chooseFamily(()->familyTask(()->familyCloud.people(),value->{
            if(!screen.equals("profile"))return;
            String family=((JSONObject)value).optString("family","");
            if(family.isEmpty()||"null".equals(family)){familyMessage("Создайте семью или примите приглашение.");return;}
            if(create)writeNote(family,true,false);else listOwnNotes(family,false);
        }));
    }
    private void profileMyRecipesAdd(){
        LinearLayout content=column();Dialog d=reviewDialog(content,false);add(content,masterTitle("Добавить",22),0);
        add(content,reviewCapsule("Создать личный рецепт","",false,true,()->{d.dismiss();newRecipe();}),8);
        add(content,reviewCapsule("Отправить рецепт Гному","",false,true,()->{d.dismiss();profileWorkshopSubmit();}),6);
        add(content,reviewCapsule("Добавить записку","note",false,true,()->{d.dismiss();profileMyRecipesNotes(true);}),6);
        add(content,reviewCapsule("Закрыть","",false,false,d::dismiss),8);showReviewDialog(d);
    }
    private void profileContribution11(){
        profileOwnNotesBadge=null;++profileOwnNotesGeneration;
        profileWorkshopBadge=null;++profileWorkshopGeneration;
        FrameLayout card=new FrameLayout(this);reviewFrame(card,8,8);ChefRelief.lift(card,3);
        if(uiV12()&&!profileMyRecipesReady()){
            ImageView olive=profileArt12("decor/profile_contribution_olive",60);
            FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(dp(largeLayout()?76:48),dp(largeLayout()?60:36),Gravity.TOP|Gravity.RIGHT);card.addView(olive,p);
        }
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
        int width=Math.min(largeLayout()?150:81,Math.round(homeWidth()*.22f));
        row.addView(recipeIllustration("ui_v1/decor/family_notebook",width*2),new LinearLayout.LayoutParams(dp(width),dp(largeLayout()?150:108)));
        LinearLayout copy=column();copy.setPadding(dp(4),0,0,0);
        LinearLayout header=horizontal();header.setGravity(Gravity.CENTER_VERTICAL);header.addView(uiV12()?profileArt12("icons/contribution_open_book",22):art.view("ui_v1/icons/recipes",dp(48)),new LinearLayout.LayoutParams(dp(20),dp(20)));
        TextView title=masterTitle("Мои рецепты",largeLayout()?23:17);profileOneLine(title,12,largeLayout()?23:17);header.addView(title,new LinearLayout.LayoutParams(0,dp(28),1));
        if(profileMyRecipesReady()){
            LinearLayout stack=column(),caption=horizontal();caption.setGravity(Gravity.CENTER);
            int oliveWidth=largeLayout()?66:42,oliveHeight=largeLayout()?50:34;
            caption.addView(profileArt12("decor/profile_family_olive_left",oliveWidth),new LinearLayout.LayoutParams(dp(oliveWidth),dp(oliveHeight)));
            for(int i=0;i<2;i++){
                View stroke=new View(this);stroke.setBackgroundColor(0xffbb8b44);
                LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(0,dp(1),1);
                slot.leftMargin=slot.rightMargin=dp(4);caption.addView(stroke,slot);
                if(i==0){
                    TextView heading=recipeHeading("Мои рецепты",largeLayout()?27:21,Typeface.BOLD_ITALIC);
                    heading.setGravity(Gravity.CENTER);heading.setMaxWidth(dp(homeWidth()*.58f));caption.addView(heading);
                }
            }
            caption.addView(profileArt12("decor/profile_family_olive_right",oliveWidth),new LinearLayout.LayoutParams(dp(oliveWidth),dp(oliveHeight)));
            add(stack,caption,1);
            LinearLayout top=horizontal();profileMyRecipesTile(top,"Мои\nзаписки","my_notes","—",0,()->profileMyRecipesNotes(false));
            profileMyRecipesTile(top,"Личные\nрецепты","personal_recipes",String.valueOf(profilePersonal().size()),1,()->profileRecipeList("Личные рецепты",profilePersonal(),this::newRecipe));
            add(copy,top,2);
            LinearLayout bottom=horizontal();profileMyRecipesTile(bottom,"На проверке\nу Гнома","gnome_review","—",2,this::profileMyRecipesWorkshop);
            profileMyRecipesAddTile(bottom);add(copy,bottom,6);
            row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));add(stack,row,3);
            card.addView(stack,new FrameLayout.LayoutParams(-1,-2));add(body,card,9);
            refreshProfileOwnNotesCount();refreshProfileWorkshopCount();return;
        }
        FrameLayout arrow=new FrameLayout(this);arrow.addView(home11Art("icons/action_next",24),new FrameLayout.LayoutParams(dp(20),dp(20),Gravity.CENTER));click(arrow,"Мои рецепты",this::profileContributionInfo11);add(copy,header,0);
        LinearLayout stats=horizontal();stats.setGravity(Gravity.TOP);
        String[] icons={"submitted","published","pending"};String[] labels={"Отправлено\nрецептов","Опубликовано\nв книге","На проверке\nу Гнома"};
        for(int i=0;i<3;i++){
            if(i>0){View line=new View(this);line.setBackgroundColor(0xffc7ab7b);stats.addView(line,new LinearLayout.LayoutParams(dp(1),dp(61)));}
            LinearLayout col=column();col.setGravity(Gravity.CENTER_HORIZONTAL);
            col.addView(uiV12()?(i==1?home11Art("icons/chef_hat",24):profileArt12("icons/contribution_"+icons[i],24)):art.view("ui_v1/icons/"+icons[i],dp(60)),new LinearLayout.LayoutParams(dp(19),dp(20)));
            TextView label=homeText(labels[i],largeLayout()?13:10,false);label.setGravity(Gravity.CENTER);label.setMaxLines(2);
            if(Build.VERSION.SDK_INT>=26)label.setAutoSizeTextTypeUniformWithConfiguration(8,largeLayout()?13:10,1,android.util.TypedValue.COMPLEX_UNIT_SP);
            col.addView(label,new LinearLayout.LayoutParams(-1,dp(largeLayout()?36:28)));
            TextView value=masterTitle("—",largeLayout()?22:18);add(col,value,1);
            stats.addView(col,new LinearLayout.LayoutParams(0,-2,1));
        }
        add(copy,stats,0);
        TextView status=homeText("Мастерская ещё не подключена",10,false);status.setTextColor(MUTED);status.setGravity(Gravity.CENTER);add(copy,status,2);
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));row.addView(arrow,new LinearLayout.LayoutParams(dp(36),dp(44)));card.addView(row,new FrameLayout.LayoutParams(-1,-2));
        click(card,"Мои рецепты",this::profileContributionInfo11);add(body,card,7);
    }

    private void profileContributionInfo11(){
        LinearLayout content=column();Dialog d=reviewDialog(content,false);add(content,masterTitle("Добавить рецепт",22),0);
        LinearLayout personal=column();reviewFrame(personal,12,10);add(personal,masterTitle("Добавить самостоятельно",18),0);
        add(personal,homeText("Создайте рецепт для своей кулинарной книги.",14,false),6);
        add(personal,reviewCapsule("Создать рецепт","",false,true,()->{d.dismiss();newRecipe();}),5);add(content,personal,8);
        LinearLayout workshop=column();reviewFrame(workshop,12,10);add(workshop,masterTitle("Рецепт от вас — оформление от Гнома",18),0);
        add(workshop,homeText("Расскажите, как готовите блюдо, а мы позаботимся об оформлении.",14,false),6);
        add(workshop,reviewCapsule("Отправить рецепт Гному","",false,true,()->{d.dismiss();profileWorkshopSubmit();}),5);add(content,workshop,8);
        add(content,reviewCapsule("Мои сохранённые рецепты","",false,true,()->{d.dismiss();profileRecipeList("Мои рецепты",profilePersonal(),this::profileContributionInfo11);}),6);
        add(content,reviewCapsule("Закрыть","",false,false,d::dismiss),5);showReviewDialog(d);
    }

    private void profileSettings11(){
        ScrollView viewport=new ScrollView(this);LinearLayout options=column();options.setPadding(dp(10),dp(8),dp(10),dp(12));options.setBackground(paperBackground());viewport.addView(options);
        Dialog dialog=new Dialog(this);dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);dialog.setContentView(viewport);add(options,masterTitle("Настройки приложения",22),3);
        boolean notifications=Build.VERSION.SDK_INT<24||getSystemService(NotificationManager.class).areNotificationsEnabled();
        boolean supported=Build.VERSION.SDK_INT>=29;
        add(options,profileSwitchSetting("moon","Тёмный режим",supported?"":"Android 10+",prefs.getBoolean("profile:dark",false),supported,v->{dialog.dismiss();profileDarkMode(v);}),2);
        add(options,profileSetting("bell","Уведомления",notifications?"Напоминания разрешены":"Напоминания выключены",notifications?"✓":"",()->{dialog.dismiss();startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName()));}),5);
        add(options,profileSetting("download","Офлайн-режим","Рецепты на устройстве","✓",null),5);
        add(options,profileSetting("export","Экспорт","Рецепты и заметки в файл","",()->{dialog.dismiss();profileExport(localArray("journal"));}),5);
        add(options,profileSetting("family","Семейный аккаунт",familyCloud.hasSession()?prefs.getString("cloud:email","Подключён"):"Вход, регистрация и семейная книга","",()->{dialog.dismiss();accountMenu();}),5);
        add(options,profileSwitchSetting("bell","Новые рецепты",ChefPush.available(this)?"Push о новых блюдах":"Push пока не подключён",prefs.getBoolean("push:recipes",true),ChefPush.available(this),enabled->{prefs.edit().putBoolean("push:recipes",enabled).apply();ChefPush.configure(this);}),5);
        add(options,profileSetting("catalog","Обновление книги","Рецепты и изображения","",()->{dialog.dismiss();showBookSyncSettings();}),5);
        add(options,profileSetting("download","Обновления приложения","Проверить новую версию","",()->{dialog.dismiss();ChefUpdates.check(this,true);}),5);
        add(options,profileSwitchSetting("filters","Масштабирование жестом","Увеличение страницы двумя пальцами",prefs.getBoolean("profile:gestureZoom",false),true,enabled->{prefs.edit().putBoolean("profile:gestureZoom",enabled).apply();if(pageZoom!=null)pageZoom.setZoomEnabled(enabled);}),5);
        add(options,profileSetting("catalog","Мои рецепты","Личная коллекция","",()->{dialog.dismiss();profileRecipeList("Мои рецепты",profilePersonal(),this::newRecipe);}),5);
        add(options,profileSetting("basket","Семейная подборка","Локально выбранные рецепты","",()->{dialog.dismiss();profileRecipeList("Семейная подборка",profileFamily(),this::profileFamilyChoose);}),5);
        add(options,profileSetting("share","Поделиться рецептом","Через другие приложения","",()->{dialog.dismiss();chooseRecipe("Поделиться рецептом",this::shareDish);}),5);
        if(reviewDemo()!=null)add(options,profileSetting("catalog","Демонстрация способов приготовления","Только review · 6 сочетаний · не рабочий рецепт","",()->{dialog.dismiss();openReviewDemo();}),5);
        add(options,profileSmallAction11("Закрыть","",false,dialog::dismiss),6);dialog.show();Window window=dialog.getWindow();if(window!=null){window.setBackgroundDrawableResource(android.R.color.transparent);window.setLayout(Math.min(dp(660),getResources().getDisplayMetrics().widthPixels-dp(24)),Math.min(dp(760),getResources().getDisplayMetrics().heightPixels-dp(80)));}
    }
    private void profileAbout11(){
        String version="";
        try{version=getPackageManager().getPackageInfo(getPackageName(),0).versionName;}catch(Exception ignored){}
        reviewMenu("Кулинарная книга Гнома","Кулинарная книга нашей семьи\nВерсия "+version+"\n\nГотовим вместе. С любовью к семье.",new String[]{"Обновления"},new Runnable[]{()->ChefUpdates.check(this,true)},"Закрыть");
    }

    // Footer actions use the approved recessed card frame, not raised button artwork.
    private View profileFooterAction(String title,String icon,Runnable action){
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);reviewFrame(row,7,4);
        if(icon.equals("settings"))row.addView(home11Art("icons/settings",20),new LinearLayout.LayoutParams(dp(18),dp(18)));
        else if(uiV12())row.addView(profileArt12("icons/profile_about",20),new LinearLayout.LayoutParams(dp(18),dp(18)));
        else addIcon(row,"info",INK,18);
        TextView label=homeText(title,largeLayout()?15:12,true);label.setGravity(Gravity.CENTER);label.setMaxLines(2);label.setPadding(dp(3),0,dp(3),0);
        if(Build.VERSION.SDK_INT>=26)label.setAutoSizeTextTypeUniformWithConfiguration(9,largeLayout()?15:12,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        row.addView(label,new LinearLayout.LayoutParams(0,dp(36),1));addIcon(row,"chevron",INK,12);
        click(row,title,action);return row;
    }
    private void profileAddFamilyNote(){
        if(!familyCloud.hasSession()){
            reviewMenu("Семейная записка","Для добавления записки войдите в семейный аккаунт.",new String[]{"Семейный аккаунт"},new Runnable[]{this::accountMenu},"Закрыть");
            return;
        }
        chooseFamily(()->familyTask(()->familyCloud.people(),value->{
            if(!screen.equals("profile"))return;
            String family=((JSONObject)value).optString("family","");
            if(family.isEmpty()||"null".equals(family)){
                reviewMenu("Семейная записка","Чтобы добавить записку, создайте семью или примите приглашение.",new String[]{"Семейный аккаунт"},new Runnable[]{this::accountMenu},"Закрыть");
                return;
            }
            listOwnNotes(family);
        }));
    }
    private void profileViewHistory(){
        ArrayList<JSONObject> viewed=new ArrayList<>();
        for(int i=0;i<recipes.length();i++){
            JSONObject r=recipes.optJSONObject(i);
            if(r!=null&&prefs.getLong("recipe:opens:"+r.optInt("id"),0)>0)viewed.add(r);
        }
        viewed.sort(Comparator.comparingLong((JSONObject r)->prefs.getLong("recipe:lastViewed:"+r.optInt("id"),0)).reversed()
            .thenComparing(r->r.optString("title")));
        LinearLayout content=column();Dialog d=reviewDialog(content,true);
        add(content,masterTitle("История просмотров",22),0);
        if(viewed.isEmpty())add(content,homeText("Вы ещё не открывали рецепты.",15,false),8);
        java.text.SimpleDateFormat date=new java.text.SimpleDateFormat("dd.MM.yyyy HH:mm",new Locale("ru"));
        for(JSONObject recipe:viewed){
            LinearLayout tile=horizontal();reviewFrame(tile,7,5);tile.setMinimumHeight(dp(56));
            tile.addView(photo(recipe,100),new LinearLayout.LayoutParams(dp(54),dp(48)));
            LinearLayout copy=column();copy.setPadding(dp(6),0,dp(3),0);
            add(copy,homeText(recipe.optString("title"),14,true),0);
            long last=prefs.getLong("recipe:lastViewed:"+recipe.optInt("id"),0);
            TextView detail=homeText(last>0?date.format(new Date(last)):"Просмотрено ранее",11,false);detail.setTextColor(MUTED);add(copy,detail,2);
            tile.addView(copy,new LinearLayout.LayoutParams(0,-2,1));addIcon(tile,"chevron",OLIVE,15);
            click(tile,recipe.optString("title"),()->{d.dismiss();selectRecipe(recipe);});add(content,tile,4);
        }
        add(content,reviewCapsule("Закрыть","",false,false,d::dismiss),8);showReviewDialog(d);
    }
    private void showProfile11(){
        profileIdentity11();profileFamily11();profileContribution11();
        boolean history=profileMyRecipesReady()&&art.exists("ui_my_recipes/view_history");
        String[] labels={"Избранные\nрецепты","Мои\nзаметки",history?"История\nпросмотров":"Добавить\nзаписку","Мои\nпокупки"};
        String[] icons={"favorites","notes","notes","shopping"};
        Runnable[] actions={()->{favoritesOnly=true;query="";categoryFilter="";fastFilter=false;navigate("catalog");},()->profileNotes(localArray("journal")),history?this::profileViewHistory:this::profileAddFamilyNote,()->navigate("shopping")};
        LinearLayout quick=horizontal();quick.setGravity(Gravity.TOP);
        int height=largeLayout()?62:Math.min(44,Math.max(30,homeWidth()/8));
        for(int i=0;i<4;i++){LinearLayout.LayoutParams cell=new LinearLayout.LayoutParams(0,-2,1);cell.leftMargin=dp(2);cell.rightMargin=dp(2);quick.addView(home11Tile(labels[i],i==2&&history?"ui_my_recipes/view_history":"ui_v1/icons/"+icons[i],actions[i],height,true),cell);}
        add(body,quick,7);
        FrameLayout footer=new FrameLayout(this);
        if(uiV12()){
            footer.addView(profileArt12("decor/profile_footer_olive_left",48),new FrameLayout.LayoutParams(dp(24),dp(48),Gravity.LEFT|Gravity.BOTTOM));
            footer.addView(profileArt12("decor/profile_footer_olive_right",48),new FrameLayout.LayoutParams(dp(24),dp(48),Gravity.RIGHT|Gravity.BOTTOM));
        }
        LinearLayout bottom=horizontal();bottom.setGravity(Gravity.CENTER_VERTICAL);bottom.setPadding(dp(6),0,dp(6),0);
        View settings=profileFooterAction("Настройки приложения","settings",this::profileSettings11);settings.setTag("gnome-settings-anchor");
        weight(bottom,settings);weight(bottom,profileFooterAction("О приложении","info",this::profileAbout11));
        footer.addView(bottom,new FrameLayout.LayoutParams(-1,dp(48)));add(body,footer,8);
    }

    private void showProfile() {
        if(uiV11()){showProfile11();return;}
        List<JSONObject> favorites=new ArrayList<>(),personal=profilePersonal(),familyRecipes=profileFamily();
        JSONArray notes=localArray("journal");
        for(int i=0;i<recipes.length();i++){JSONObject recipe=recipes.optJSONObject(i);if(recipe!=null&&prefs.getBoolean("favorite:"+recipe.optInt("id"),false))favorites.add(recipe);}
        Runnable openFavorites=()->{favoritesOnly=true;query="";categoryFilter="";fastFilter=false;navigate("catalog");};
        LinearLayout banner=profilePanel(3);if(!uiV1())banner.setBackground(profileBannerBackground());banner.setClipChildren(false);banner.setClipToPadding(false);banner.setPadding(dp(5),dp(8),dp(5),dp(5));LinearLayout row=horizontal();row.setClipChildren(false);row.setClipToPadding(false);row.setPadding(dp(3),0,dp(2),0);
        int avatarSize=largeLayout()?125:98;
        FrameLayout portrait=new FrameLayout(this);
        String avatar=prefs.getString("profile:avatar","");
        ImageView profilePhoto=new ImageView(this);
        if(!avatar.isEmpty()){try{profilePhoto.setImageURI(android.net.Uri.parse(avatar));}catch(RuntimeException ignored){}}
        int photoSize=uiV1()?Math.round(avatarSize*.68f):(largeLayout()?92:72);
        if(profilePhoto.getDrawable()!=null){profilePhoto.setScaleType(ImageView.ScaleType.CENTER_CROP);GradientDrawable circle=new GradientDrawable();circle.setShape(GradientDrawable.OVAL);circle.setColor(SAND);profilePhoto.setBackground(circle);profilePhoto.setClipToOutline(true);portrait.addView(profilePhoto,new FrameLayout.LayoutParams(dp(photoSize),dp(photoSize),Gravity.CENTER));}
        else {FrameLayout placeholder=new FrameLayout(this);GradientDrawable circle=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xfff8edd5,0xffdfc5a0});circle.setShape(GradientDrawable.OVAL);circle.setStroke(dp(1),0xffccb18a);placeholder.setBackground(circle);
            TextView monogram=homeText(profileInitial(),largeLayout()?34:29,true);monogram.setGravity(Gravity.CENTER);monogram.setTextColor(OLIVE);placeholder.addView(monogram,new FrameLayout.LayoutParams(-1,-1));
            portrait.addView(placeholder,new FrameLayout.LayoutParams(dp(photoSize),dp(photoSize),Gravity.CENTER));}
        if(art.ready())portrait.addView(art.view(uiV1()?"ui_v1/decor/avatar_frame":"decor/wreath_avatar",dp(avatarSize)),new FrameLayout.LayoutParams(-1,-1));
        click(portrait,"Выбрать аватар из файлов",()->{Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);startActivityForResult(pick,103);});
        row.addView(portrait,new LinearLayout.LayoutParams(dp(avatarSize),dp(avatarSize)));
        LinearLayout words=column();words.setPadding(dp(6),0,0,0);
        LinearLayout name=horizontal();TextView lena=homeText(profileName().isEmpty()?"Ваш профиль":profileName(),largeLayout()?27:23,true);lena.setMaxLines(2);lena.setEllipsize(TextUtils.TruncateAt.END);name.addView(lena,new LinearLayout.LayoutParams(0,-2,1));addIcon(name,"heart",ROSE,19);click(name,"Изменить имя профиля",()->editLocalProfile(false));add(words,name,0);
        TextView caption=homeText("Готовлю с любовью\nдля своей семьи",largeLayout()?15:12,false);caption.setTypeface(Typeface.create("serif",Typeface.ITALIC));caption.setTextColor(MUTED);add(words,caption,4);
        row.addView(words,new LinearLayout.LayoutParams(0,-2,1));
        // All stems converge behind the mouth of the existing illustrated jug.
        // Branches are rotated around their roots, never positioned as independent ornaments.
        int bouquetHeight=largeLayout()?120:94;
        FrameLayout flowers=new FrameLayout(this);flowers.setClipChildren(false);flowers.setClipToPadding(false);
        int branchHeight=Math.round(bouquetHeight*.60f),branchWidth=Math.round(branchHeight*2f/3f);
        int rootY=Math.round(bouquetHeight*.48f);
        String[] stems={"decor/lavender","decor/daisies"};
        float[] pivotFractions={.60f,.43f};
        float[] angles={-32f,32f};
        for(int i=0;i<stems.length;i++){
            ImageView stem=art.view(stems[i],dp(branchHeight*2));
            float pivotX=branchWidth*pivotFractions[i],pivotY=branchHeight*.98f;
            stem.setPivotX(dp(pivotX));stem.setPivotY(dp(pivotY));stem.setRotation(angles[i]);
            stem.setTranslationX(dp(branchWidth*.5f-pivotX+(i==0?-3:3)));
            FrameLayout.LayoutParams pos=new FrameLayout.LayoutParams(dp(branchWidth),dp(branchHeight),Gravity.TOP|Gravity.CENTER_HORIZONTAL);
            pos.topMargin=dp(rootY-pivotY);flowers.addView(stem,pos);
        }
        // The jug is drawn last: its original bouquet and rim conceal the stem ends.
        ImageView jug=art.view("kitchen/flower_jug",dp(160));jug.setScaleType(ImageView.ScaleType.FIT_CENTER);
        flowers.addView(jug,new FrameLayout.LayoutParams(-1,-1,Gravity.CENTER));
        row.addView(flowers,new LinearLayout.LayoutParams(dp(largeLayout()?175:103),dp(bouquetHeight)));add(banner,row,0);
        LinearLayout counts=horizontal();counts.setBackground(shoppingSurface(0xfffffbf3,0xfff6e8d7,0xffe4d3bc,13));counts.setPadding(dp(5),0,dp(5),0);
        View[] stats={profileStat("heart",favorites.size(),"Любимые\nрецепты",openFavorites),profileStat("journalCheck",notes.length(),"Заметки после\nготовки",()->profileNotes(notes)),profileStat("stopwatch",timerKeys().size(),"Сохранённые\nтаймеры",()->navigate("timers"))};
        for(int i=0;i<stats.length;i++){if(i>0){View rule=new View(this);rule.setBackgroundColor(0xffdbc9b1);counts.addView(rule,new LinearLayout.LayoutParams(dp(1),dp(43)));}counts.addView(stats[i],new LinearLayout.LayoutParams(0,-2,1));}
        add(banner,counts,3);
        attachFamilyAdminPanel();

        LinearLayout saved=profilePanel(6);profileHeading(saved,"Мои рецепты","catalog","Все мои рецепты ›",()->profileRecipeList("Мои рецепты",profilePersonal(),this::newRecipe));
        LinearLayout personalRow=horizontal();personalRow.setGravity(Gravity.TOP);personalRow.setClipChildren(false);
        if(personal.isEmpty()){
            LinearLayout empty=column();empty.setPadding(dp(5),dp(5),dp(5),0);add(empty,homeText("Сохраняйте свои фирменные блюда",14,true),0);TextView text=homeText("Создайте первый рецепт — он останется в вашей семейной книге.",12,false);text.setTextColor(MUTED);add(empty,text,3);personalRow.addView(empty,new LinearLayout.LayoutParams(0,-2,1));
            personalRow.addView(profileAddTile("Создать рецепт",this::newRecipe),new LinearLayout.LayoutParams(dp(largeLayout()?126:85),dp(92)));
        }else{
            HorizontalScrollView strip=new HorizontalScrollView(this);strip.setHorizontalScrollBarEnabled(false);strip.setClipToPadding(false);LinearLayout tiles=horizontal();tiles.setGravity(Gravity.TOP);tiles.setClipChildren(false);tiles.setPadding(dp(2),dp(2),dp(2),dp(3));strip.addView(tiles,new FrameLayout.LayoutParams(-2,-2));
            int width=largeLayout()?138:100;
            for(int i=0;i<Math.min(3,personal.size());i++){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(dp(width),-2);p.rightMargin=dp(4);tiles.addView(profileRecipeTile(personal.get(i),true),p);}
            tiles.addView(profileAddTile("Создать рецепт",this::newRecipe),new LinearLayout.LayoutParams(dp(largeLayout()?105:79),dp(largeLayout()?128:111)));
            personalRow.addView(strip,new LinearLayout.LayoutParams(-1,-2));
        }
        add(saved,personalRow,2);
        LinearLayout family=profilePanel(6);profileHeading(family,"Семейные рецепты","basket","Смотреть всё ›",()->profileRecipeList("Семейные рецепты",profileFamily(),this::profileFamilyChoose));
        LinearLayout familyRow=horizontal();image(familyRow,"kitchen/family_books",largeLayout()?77:53,largeLayout()?70:58);
        if(familyRecipes.isEmpty()){
            TextView message=homeText("Рецепты, которые хочется передавать из поколения в поколение.",largeLayout()?13:11,false);message.setTextColor(MUTED);message.setPadding(dp(5),0,dp(5),0);familyRow.addView(message,new LinearLayout.LayoutParams(0,-2,1));
        }else{
            for(int i=0;i<Math.min(2,familyRecipes.size());i++){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.setMargins(dp(2),0,dp(2),0);familyRow.addView(profileRecipeTile(familyRecipes.get(i),false),p);}
        }
        View manage=profileFamilyManage(familyRecipes.isEmpty());familyRow.addView(manage,new LinearLayout.LayoutParams(dp(largeLayout()?92:76),dp(78)));add(family,familyRow,2);

        LinearLayout journal=profilePanel(6);profileHeading(journal,"Заметки после готовки","note","Все заметки ›",()->profileNotes(notes));
        JSONObject latest=null;for(int i=notes.length()-1;i>=0&&latest==null;i--)latest=notes.optJSONObject(i);
        if(latest==null){LinearLayout empty=horizontal();empty.setPadding(dp(6),dp(5),dp(6),dp(8));empty.setBackground(tornNotePaper());image(empty,"kitchen/journal",65,56);TextView hint=homeText("Оставьте первую заметку в карточке рецепта.",13,false);hint.setTypeface(Typeface.create("serif",Typeface.ITALIC));hint.setTextColor(MUTED);hint.setPadding(dp(5),0,dp(3),0);empty.addView(hint,new LinearLayout.LayoutParams(0,-2,1));empty.addView(profileNoteCharm(),new LinearLayout.LayoutParams(dp(largeLayout()?83:53),dp(65)));add(journal,empty,3);}
        else{
            final JSONObject note=latest;LinearLayout item=horizontal();item.setPadding(dp(6),dp(7),dp(6),dp(9));item.setBackground(tornNotePaper());item.setClipChildren(false);item.setClipToPadding(false);
            JSONObject recipe=findRecipe(note.optInt("recipeId"));if(recipe!=null){FrameLayout frame=new FrameLayout(this);frame.setPadding(dp(4),dp(4),dp(4),dp(7));frame.setBackground(bg(0xfffffcf4,EDGE));frame.setRotation(-4);frame.setElevation(dp(2));frame.addView(photo(recipe,58),new FrameLayout.LayoutParams(-1,-1));item.addView(frame,new LinearLayout.LayoutParams(dp(largeLayout()?87:61),dp(largeLayout()?64:51)));}else image(item,"kitchen/journal",61,51);
            LinearLayout copy=column();copy.setPadding(dp(8),0,dp(3),0);TextView quote=homeText("«"+note.optString("text")+"»",largeLayout()?16:13,false);quote.setTypeface(Typeface.create("serif",Typeface.ITALIC));quote.setMaxLines(2);quote.setEllipsize(TextUtils.TruncateAt.END);add(copy,quote,0);
            TextView meta=homeText(note.optString("title")+" · "+profileNoteDate(note),largeLayout()?11:10,false);meta.setTextColor(MUTED);meta.setMaxLines(2);add(copy,meta,3);item.addView(copy,new LinearLayout.LayoutParams(0,-2,1));item.addView(profileNoteCharm(),new LinearLayout.LayoutParams(dp(largeLayout()?83:53),dp(largeLayout()?70:58)));click(item,"Открыть заметку",()->profileNoteDetail(note));add(journal,item,3);
        }

        LinearLayout sharing=profilePanel(6);sharing.setBackground(shoppingSurface(0xfffff8ed,0xfff1ded0,0xffe8d2bb,16));profileHeading(sharing,"Поделиться с семьёй","family",null,null);
        LinearLayout shareRow=horizontal();FrameLayout tea=new FrameLayout(this);tea.addView(art.view("kitchen/tea_cups",dp(145)),new FrameLayout.LayoutParams(-1,-1));ImageView floral=art.view("decor/daisies",dp(48));floral.setRotation(-20);tea.addView(floral,new FrameLayout.LayoutParams(dp(largeLayout()?43:28),dp(30),Gravity.BOTTOM|Gravity.LEFT));shareRow.addView(tea,new LinearLayout.LayoutParams(dp(largeLayout()?136:83),dp(largeLayout()?83:67)));
        TextView description=homeText("Отправьте любимый рецепт маме или дочке — сохраните семейные вкусы вместе.",largeLayout()?13:11,false);description.setTextColor(MUTED);description.setTypeface(Typeface.create("serif",Typeface.NORMAL));description.setPadding(dp(6),0,dp(4),0);shareRow.addView(description,new LinearLayout.LayoutParams(0,-2,1));
        shareRow.addView(shoppingButton("Поделиться","share",true,()->chooseRecipe("Поделиться рецептом",this::shareDish)),new LinearLayout.LayoutParams(dp(largeLayout()?144:106),dp(37)));add(sharing,shareRow,2);

        LinearLayout settings=profilePanel(6);settings.setTag("gnome-settings-anchor");profileHeading(settings,"Настройки","filters",null,null);
        boolean notifications=Build.VERSION.SDK_INT<24||getSystemService(NotificationManager.class).areNotificationsEnabled();
        boolean supported=Build.VERSION.SDK_INT>=29;
        LinearLayout first=horizontal();weight(first,profileSwitchSetting("moon","Тёмный режим",supported?"":"Android 10+",prefs.getBoolean("profile:dark",false),supported,this::profileDarkMode));
        weight(first,profileSetting("bell","Уведомления",notifications?"Напоминания разрешены":"Напоминания выключены",notifications?"✓":"",()->startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName()))));add(settings,first,3);
        LinearLayout second=horizontal();weight(second,profileSetting("download","Офлайн-режим","Рецепты на устройстве","✓",null));
        weight(second,profileSetting("export","Экспорт","Рецепты и заметки в файл","",()->profileExport(notes)));add(settings,second,4);
        add(settings,profileSetting("family","Семейный аккаунт",familyCloud.hasSession()?prefs.getString("cloud:email","Подключён"):"Вход, регистрация и семейная книга","",this::accountMenu),5);
        add(settings,profileSwitchSetting("bell","Новые рецепты",ChefPush.available(this)?"Push о новых блюдах":"Push пока не подключён",prefs.getBoolean("push:recipes",true),ChefPush.available(this),enabled->{prefs.edit().putBoolean("push:recipes",enabled).apply();ChefPush.configure(this);}),5);
        add(settings,profileSetting("catalog","Обновление книги","Рецепты и изображения","",this::showBookSyncSettings),5);
        add(settings,profileSetting("download","Обновления приложения","Проверить новую версию","",()->ChefUpdates.check(this,true)),5);
        LinearLayout accessibility=profilePanel(6);profileHeading(accessibility,"Специальные возможности","filters",null,null);
        add(accessibility,profileSwitchSetting("filters","Масштабирование жестом","Увеличение страницы двумя пальцами",prefs.getBoolean("profile:gestureZoom",false),true,enabled->{prefs.edit().putBoolean("profile:gestureZoom",enabled).apply();if(pageZoom!=null)pageZoom.setZoomEnabled(enabled);}),3);
        catalogDivider(body,"decor/divider_heart",largeLayout()?368:312,75,36,7);
    }


    private static final int RECIPE_IMAGE_REQUEST=105;
    private RecipePhotoField pendingRecipePhoto;
    private class RecipePhotoField {
        String encoded="";
        final ImageView preview;
        RecipePhotoField(LinearLayout parent,String label){
            add(parent,homeText(label,14,true),4);
            preview=new ImageView(MainActivity.this);preview.setScaleType(ImageView.ScaleType.FIT_CENTER);preview.setBackground(bg(SAND,EDGE));preview.setVisibility(View.GONE);
            parent.addView(preview,new LinearLayout.LayoutParams(-1,dp(140)));
            LinearLayout actions=horizontal();
            weight(actions,shoppingButton("Выбрать фото","catalog",false,()->{
                pendingRecipePhoto=this;
                Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
                startActivityForResult(pick,RECIPE_IMAGE_REQUEST);
            }));
            weight(actions,shoppingButton("Удалить фото","catalog",false,()->{encoded="";preview.setImageDrawable(null);preview.setVisibility(View.GONE);}));
            add(parent,actions,3);
        }
        void set(String data){encoded=data;android.graphics.Bitmap bitmap=recipeBitmap(data);preview.setImageBitmap(bitmap);preview.setVisibility(bitmap==null?View.GONE:View.VISIBLE);}
    }
    private android.graphics.Bitmap recipeBitmap(String encoded){
        if(encoded==null||encoded.isEmpty()||encoded.length()>300000)return null;
        try{byte[] bytes=android.util.Base64.decode(encoded,android.util.Base64.NO_WRAP);
            android.graphics.BitmapFactory.Options bounds=new android.graphics.BitmapFactory.Options();bounds.inJustDecodeBounds=true;
            android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length,bounds);
            if(bounds.outWidth<=0||bounds.outHeight<=0||bounds.outWidth>1600||bounds.outHeight>1600)return null;
            return android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length);
        }catch(RuntimeException e){return null;}
    }
    private String importRecipePhoto(android.net.Uri uri)throws java.io.IOException{
        android.graphics.BitmapFactory.Options bounds=new android.graphics.BitmapFactory.Options();bounds.inJustDecodeBounds=true;
        try(java.io.InputStream in=getContentResolver().openInputStream(uri)){android.graphics.BitmapFactory.decodeStream(in,null,bounds);}
        if(bounds.outWidth<=0||bounds.outHeight<=0)throw new java.io.IOException("image");
        android.graphics.BitmapFactory.Options opts=new android.graphics.BitmapFactory.Options();
        opts.inSampleSize=1;while(Math.max(bounds.outWidth,bounds.outHeight)/opts.inSampleSize>1600)opts.inSampleSize*=2;
        android.graphics.Bitmap bmp;
        try(java.io.InputStream in=getContentResolver().openInputStream(uri)){bmp=android.graphics.BitmapFactory.decodeStream(in,null,opts);}
        if(bmp==null)throw new java.io.IOException("image");
        float scale=Math.min(1f,960f/Math.max(bmp.getWidth(),bmp.getHeight()));
        if(scale<1){android.graphics.Bitmap scaled=android.graphics.Bitmap.createScaledBitmap(bmp,Math.max(1,Math.round(bmp.getWidth()*scale)),Math.max(1,Math.round(bmp.getHeight()*scale)),true);if(scaled!=bmp)bmp.recycle();bmp=scaled;}
        java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();
        try{for(int quality=82;quality>=32;quality-=10){out.reset();bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG,quality,out);if(out.size()<=150000)return android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP);}
            throw new java.io.IOException("size");
        }finally{bmp.recycle();}
    }
    private LinearLayout recipeEditorPanel(LinearLayout parent,String title){
        LinearLayout p=column();if(uiV12())reviewFrame(p,9,8);else{p.setPadding(dp(9),dp(8),dp(9),dp(8));p.setBackground(shoppingSurface(0xfffffaf1,0xfff4e7d6,EDGE,15));}
        add(p,homeText(title,18,true),0);add(parent,p,8);return p;
    }
    private EditText labeledRecipeField(LinearLayout p,String label,String hint,int lines){
        add(p,homeText(label,13,true),3);return editorField(p,hint,lines);
    }
    private EditText recipeNumber(LinearLayout p,String label,String hint){
        EditText e=labeledRecipeField(p,label,hint,1);e.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);return e;
    }
    private int optionalRecipeNumber(EditText e,int max){
        String v=e.getText().toString().trim();if(v.isEmpty())return 0;
        try{int n=Integer.parseInt(v);if(n>0&&n<=max)return n;}catch(NumberFormatException ignored){}
        e.setError("Введите число от 1 до "+max);return -1;
    }
    private void newRecipe() {
        ScrollView viewport=new ScrollView(this);viewport.setFillViewport(true);
        LinearLayout form=column();form.setPadding(dp(12),dp(8),dp(12),dp(14));if(uiV12())form.setBackground(paperBackground());else form.setBackgroundColor(PAPER);viewport.addView(form);
        if(uiV12())add(form,masterTitle("Мой рецепт",22),0);
        LinearLayout basic=recipeEditorPanel(form,"О рецепте");
        EditText title=labeledRecipeField(basic,"Название *","Название блюда",1);
        EditText category=labeledRecipeField(basic,"Категория","Семейные рецепты",1);
        EditText duration=recipeNumber(basic,"Время приготовления, мин","Например, 45");
        EditText portions=recipeNumber(basic,"Количество порций","Например, 4");
        EditText difficulty=labeledRecipeField(basic,"Сложность","Легко / Средне / Сложно",1);
        RecipePhotoField cover=new RecipePhotoField(recipeEditorPanel(form,"Фотография блюда"),"Главная фотография");
        LinearLayout productsPanel=recipeEditorPanel(form,"Ингредиенты");
        LinearLayout productRows=column();add(productsPanel,productRows,2);
        List<EditText[]> products=new ArrayList<>();
        Runnable addProduct=()->{
            LinearLayout row=horizontal();EditText name=new EditText(this),amount=new EditText(this);name.setSingleLine(true);amount.setSingleLine(true);name.setHint("Продукт");amount.setHint("Количество");name.setTextSize(14);amount.setTextSize(14);
            row.addView(name,new LinearLayout.LayoutParams(0,-2,1.3f));row.addView(amount,new LinearLayout.LayoutParams(0,-2,1));
            EditText[] fields={name,amount};products.add(fields);
            row.addView(iconButton("close","Удалить ингредиент",DARK_ROSE,()->{products.remove(fields);productRows.removeView(row);}),new LinearLayout.LayoutParams(dp(36),dp(40)));
            add(productRows,row,2);
        };
        addProduct.run();add(productsPanel,shoppingButton("+ Добавить ингредиент","catalog",false,addProduct),4);
        LinearLayout stepsPanel=recipeEditorPanel(form,"Приготовление");
        LinearLayout stepRows=column();add(stepsPanel,stepRows,2);
        class DraftStep {
            LinearLayout row;TextView number;EditText heading,description,timer;RecipePhotoField image;
        }
        List<DraftStep> drafts=new ArrayList<>();
        Runnable renumber=()->{for(int i=0;i<drafts.size();i++)drafts.get(i).number.setText("Шаг "+(i+1));};
        Runnable addStep=()->{
            DraftStep step=new DraftStep();step.row=column();step.row.setPadding(dp(7),dp(6),dp(7),dp(6));if(uiV12())reviewFrame(step.row,7,6);else step.row.setBackground(bg(PAPER,EDGE));
            LinearLayout head=horizontal();step.number=homeText("",16,true);head.addView(step.number,new LinearLayout.LayoutParams(0,-2,1));
            head.addView(iconButton("close","Удалить шаг",DARK_ROSE,()->{if(drafts.size()==1){Toast.makeText(this,"Нужен хотя бы один шаг",Toast.LENGTH_SHORT).show();return;}drafts.remove(step);stepRows.removeView(step.row);renumber.run();}),new LinearLayout.LayoutParams(dp(36),dp(36)));add(step.row,head,0);
            step.heading=labeledRecipeField(step.row,"Название шага","Например, замесить тесто",1);
            step.description=labeledRecipeField(step.row,"Описание *","Что нужно сделать",3);
            step.image=new RecipePhotoField(step.row,"Фотография шага");
            step.timer=recipeNumber(step.row,"Таймер, мин","Необязательно");
            drafts.add(step);add(stepRows,step.row,6);renumber.run();
        };
        addStep.run();add(stepsPanel,shoppingButton("+ Добавить шаг","catalog",false,addStep),4);
        EditText note=labeledRecipeField(recipeEditorPanel(form,"Заметки автора"),"Советы и особенности","Замены ингредиентов, температура, секреты приготовления…",4);
        final boolean styled=uiV12();
        final Dialog dialog;
        if(styled){dialog=new Dialog(this);dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);dialog.setContentView(viewport);}
        else dialog=chefAlert().setTitle("Мой рецепт").setView(viewport).setNegativeButton("Отмена",null).setPositiveButton("Сохранить",null).create();
        dialog.setOnDismissListener(d->pendingRecipePhoto=null);
        Runnable save=()->{
            String name=title.getText().toString().trim();if(name.isEmpty()){title.setError("Введите название");return;}
            int minutes=optionalRecipeNumber(duration,10080),servings=optionalRecipeNumber(portions,10000);if(minutes<0||servings<0)return;
            int next=PersonalRecipeDelete.nextId(recipes,prefs.getInt(PersonalRecipeDelete.HIGH_WATER,999));
            JSONArray ingredients=new JSONArray(),steps=new JSONArray(),notes=new JSONArray();StringBuilder source=new StringBuilder("## Ингредиенты\n");
            try{
                for(EditText[] f:products){String product=f[0].getText().toString().trim(),qty=f[1].getText().toString().trim();if(product.isEmpty()){if(!qty.isEmpty()){f[0].setError("Введите продукт");return;}continue;}
                    ingredients.put(new JSONObject().put("group","Ингредиенты").put("name",product).put("quantity",qty));source.append("- ").append(product).append(qty.isEmpty()?"":" — "+qty).append('\n');}
                source.append("\n## Приготовление\n");
                for(DraftStep draft:drafts){
                    String heading=draft.heading.getText().toString().trim(),description=draft.description.getText().toString().trim();
                    if(description.isEmpty()){draft.description.setError("Добавьте описание шага");draft.description.requestFocus();return;}
                    int timer=optionalRecipeNumber(draft.timer,10080);if(timer<0)return;
                    String sid=next+"-1-"+(steps.length()+1);
                    JSONArray timing=new JSONArray();if(timer>0)timing.put(new JSONObject().put("id",sid+"-t1").put("label",heading.isEmpty()?"Шаг "+(steps.length()+1):heading).put("minSeconds",timer*60).put("maxSeconds",timer*60));
                    JSONObject step=new JSONObject().put("id",sid).put("text",description).put("timers",timing);
                    if(!heading.isEmpty())step.put("title",heading);if(!draft.image.encoded.isEmpty())step.put("userPhoto",draft.image.encoded);
                    steps.put(step);source.append(steps.length()).append(". ").append(heading.isEmpty()?"":heading+" — ").append(description).append('\n');
                }
                String memo=note.getText().toString().trim();if(!memo.isEmpty()){notes.put(new JSONObject().put("title","Заметки автора").put("text",memo));source.append("\n## Заметки автора\n").append(memo).append('\n');}
                String cat=category.getText().toString().trim();
                JSONObject recipe=new JSONObject().put("id",next).put("title",name).put("category",cat.isEmpty()?"Семейные рецепты":cat).put("ingredients",ingredients).put("groups",new JSONArray().put(new JSONObject().put("title","Приготовление").put("steps",steps))).put("notes",notes).put("sourceMarkdown",source.toString()).put("cookingTime",minutes>0?human(minutes*60L):"").put("catalogLabel","Домашний рецепт").put("catalogIcon","heart");
                if(servings>0)recipe.put("basePortions",servings).put("yieldLabel",servings+" порц.");
                String level=difficulty.getText().toString().trim();if(!level.isEmpty())recipe.put("difficulty",level);
                if(!cover.encoded.isEmpty())recipe.put("userPhoto",cover.encoded);
                if(recipe.toString().getBytes(StandardCharsets.UTF_8).length>1500000){Toast.makeText(this,"Рецепт слишком большой. Уменьшите число фотографий.",Toast.LENGTH_LONG).show();return;}
                recipe.put(PersonalRecipeDelete.UUID_KEY,UUID.randomUUID().toString());
                JSONArray local=new JSONArray(prefs.getString("personalRecipes","[]"));local.put(recipe);
                if(!prefs.edit().putString("personalRecipes",local.toString()).putInt(PersonalRecipeDelete.HIGH_WATER,next).putBoolean("favorite:"+next,true).commit())throw new JSONException("Не удалось сохранить рецепт");
                recipes.put(recipe);dialog.dismiss();selectRecipe(recipe);
            }catch(JSONException e){Toast.makeText(this,"Не удалось сохранить рецепт",Toast.LENGTH_SHORT).show();}
        };
        if(styled){add(form,reviewCapsule("Сохранить","",true,false,save),8);add(form,reviewCapsule("Отмена","",false,false,dialog::dismiss),4);showReviewDialog(dialog);}
        else {AlertDialog legacy=(AlertDialog)dialog;legacy.setOnShowListener(v->legacy.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(clicked->save.run()));legacy.show();}
    }

    private EditText editorField(LinearLayout form,String hint,int lines) {
        EditText input=new EditText(this);
        input.setHint(hint);input.setTextSize(15);input.setTextColor(INK);
        input.setSingleLine(lines==1);
        input.setMinLines(lines);
        input.setGravity(Gravity.TOP|Gravity.START);
        add(form,input,7);
        return input;
    }

    private void deleteNote(JSONObject note) {
        chefAlert().setTitle("Удалить заметку?").setNegativeButton("Отмена",null)
                .setPositiveButton("Удалить",(dialog,button)->{
                    JSONArray kept=new JSONArray(), latest=localArray("journal");
                    for(int i=0;i<latest.length();i++) {
                        JSONObject item=latest.optJSONObject(i);
                        if(item!=null&&!item.optString("id").equals(note.optString("id")))kept.put(item);
                    }
                    saveArray("journal",kept);renderAtSameScroll();
                }).show();
    }

    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request==NOTEBOOK_PHOTO_REQUEST){
            NotebookForm form=pendingNotebookPhoto;pendingNotebookPhoto=null;
            if(form!=null){
                if(result==RESULT_OK&&data!=null&&data.getData()!=null){
                    try{form.photo=importRecipePhoto(data.getData());}catch(Exception e){Toast.makeText(this,"Не удалось загрузить фото.",Toast.LENGTH_LONG).show();}
                }
                returnNotebookPhoto=form;
                if(foreground){returnNotebookPhoto=null;handler.post(form::resume);}
            }
            return;
        }
        if (result!=RESULT_OK||data==null||data.getData()==null) return;
        android.net.Uri uri=data.getData();
        if(request==RECIPE_IMAGE_REQUEST){RecipePhotoField target=pendingRecipePhoto;pendingRecipePhoto=null;if(target!=null){try{target.set(importRecipePhoto(uri));}catch(Exception failure){Toast.makeText(this,"Не удалось загрузить фото. Выберите другое изображение.",Toast.LENGTH_LONG).show();}}return;}
        if (request==103) {
            int read=data.getFlags()&Intent.FLAG_GRANT_READ_URI_PERMISSION;
            try {
                getContentResolver().takePersistableUriPermission(uri,read);
                prefs.edit().putString("profile:avatar",uri.toString()).apply();renderAtSameScroll();
            } catch(SecurityException failure) {
                Toast.makeText(this,"Не удалось открыть выбранное фото",Toast.LENGTH_SHORT).show();
            }
        } else if (request==104 && pendingExport!=null) {
            try (java.io.OutputStream out=getContentResolver().openOutputStream(uri)) {
                if (out!=null) out.write(pendingExport.getBytes(StandardCharsets.UTF_8));
            } catch(java.io.IOException|SecurityException failure) {
                Toast.makeText(this,"Не удалось сохранить файл",Toast.LENGTH_SHORT).show();
            } finally {pendingExport=null;}
        }
    }

    private LinearLayout calculatorPanel(int margin){
        LinearLayout p=column();p.setPadding(dp(7),dp(5),dp(7),dp(6));p.setBackground(shoppingSurface(0xfffffaf1,0xfff5e8d8,0xffe6d5bd,15));p.setElevation(dp(1));add(body,p,margin);return p;
    }
    private View calculatorTab(String label,String icon,boolean selected,Runnable action){
        LinearLayout tab=horizontal();tab.setGravity(Gravity.CENTER);tab.setPadding(dp(4),dp(3),dp(4),dp(3));
        if(selected)tab.setBackground(shoppingSurface(0xffc68b79,0xffb37564,0xfffff5e8,7));
        addIcon(tab,icon,selected?Color.WHITE:OLIVE,21);TextView text=homeText(label,largeLayout()?16:14,false);text.setPadding(dp(7),0,0,0);text.setTextColor(selected?Color.WHITE:INK);tab.addView(text);click(tab,label,action);return tab;
    }
    private View calculatorStep(String sign,Runnable action){
        TextView t=homeText(sign,23,false);t.setGravity(Gravity.CENTER);t.setBackground(shoppingSurface(0xfffffbf2,0xffefe3d1,0xffd9c7ae,7));t.setTextColor(OLIVE);click(t,sign.equals("+")?"Увеличить порции":"Уменьшить порции",action);return t;
    }
    private String calculatorPortionTitle(int base,double value){
        double n=base*value;return base>0&&Math.abs(n-Math.round(n))<.01?"Ингредиенты (на "+Math.round(n)+" порц.)":"Ингредиенты";
    }
    private void showCalculator(JSONObject recipe) {
        LinearLayout heading=horizontal();image(heading,"decor/olive",largeLayout()?34:23,30);image(heading,"kitchen/scales",largeLayout()?40:30,35);
        TextView headingText=homeText("Кулинарный калькулятор",largeLayout()?24:18,true);headingText.setGravity(Gravity.CENTER);headingText.setSingleLine(true);if(Build.VERSION.SDK_INT>=26)headingText.setAutoSizeTextTypeUniformWithConfiguration(12,largeLayout()?24:18,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        heading.addView(headingText,new LinearLayout.LayoutParams(0,dp(36),1));ImageView sprig=art.view("decor/rosehip",dp(40));sprig.setRotation(35);heading.addView(sprig,new LinearLayout.LayoutParams(dp(largeLayout()?36:23),dp(32)));add(body,heading,1);
        LinearLayout tabs=horizontal();tabs.setPadding(dp(2),dp(2),dp(2),dp(2));tabs.setBackground(shoppingSurface(0xfff8ecdf,0xfff2e3d3,0xffe4d1ba,7));
        tabs.addView(calculatorTab("Пересчёт","calculator",!substitutionTab,()->{substitutionTab=false;render();}),new LinearLayout.LayoutParams(0,dp(40),1));
        tabs.addView(calculatorTab("Замены","swap",substitutionTab,()->{substitutionTab=true;render();}),new LinearLayout.LayoutParams(0,dp(40),1));
        add(body,tabs,4);
        if (substitutionTab) {substitutions();return;}

        LinearLayout preview=calculatorPanel(7),row=horizontal();preview.setPadding(dp(3),dp(3),dp(4),dp(3));
        int photoWidth=largeLayout()?200:112,photoHeight=largeLayout()?98:74;
        row.addView(photo(recipe,photoHeight),new LinearLayout.LayoutParams(dp(photoWidth),dp(photoHeight)));
        LinearLayout name=column();name.setPadding(dp(7),0,dp(3),0);
        LinearLayout titleRow=horizontal();TextView recipeName=homeText(shortTitle(recipe),largeLayout()?21:16,true);recipeName.setMaxLines(2);recipeName.setEllipsize(TextUtils.TruncateAt.END);titleRow.addView(recipeName,new LinearLayout.LayoutParams(0,-2,1));
        int rid=recipe.optInt("id");boolean favorite=prefs.getBoolean("favorite:"+rid,false);titleRow.addView(iconButton("heart",favorite?"Убрать из избранного":"В избранное",favorite?DARK_ROSE:ROSE,()->{prefs.edit().putBoolean("favorite:"+rid,!favorite).apply();renderAtSameScroll();}),new LinearLayout.LayoutParams(dp(32),dp(34)));add(name,titleRow,0);
        LinearLayout facts=horizontal();addIcon(facts,"stopwatch",DARK_ROSE,15);TextView time=homeText(knownRecipeTime(recipe),largeLayout()?13:11,false);time.setPadding(dp(4),0,dp(5),0);facts.addView(time);
        String difficulty=recipe.optString("difficulty","");if(!difficulty.isEmpty()){facts.addView(LineIcon.difficulty(this,difficulty),new LinearLayout.LayoutParams(dp(16),dp(16)));TextView level=homeText(difficulty,largeLayout()?13:11,false);level.setPadding(dp(3),0,0,0);level.setMaxLines(2);facts.addView(level,new LinearLayout.LayoutParams(0,-2,1));}add(name,facts,3);
        TextView change=homeText("Выбрать другой рецепт ›",largeLayout()?12:10,false);change.setTextColor(OLIVE);change.setMinHeight(dp(26));change.setGravity(Gravity.CENTER_VERTICAL);click(change,"Выбрать другой рецепт",this::calculatorPicker);add(name,change,2);
        row.addView(name,new LinearLayout.LayoutParams(0,-2,1));
        image(row,recipe.optString("category").equals("Хлебопечка")?"ingredients/flour":"decor/olive",largeLayout()?47:25,largeLayout()?65:44);add(preview,row,0);

        int base=recipeBase(recipe);
        int target=prefs.getInt("portions:target:"+recipeId,base);
        LinearLayout portions=horizontal();portions.setPadding(dp(6),dp(3),dp(5),dp(3));portions.setBackground(shoppingSurface(0xfffffaf0,0xfff5e8d7,0xffe5d5bf,7));
        addIcon(portions,"family",DARK_ROSE,22);TextView portionLabel=homeText("Порции:",largeLayout()?16:13,true);portionLabel.setPadding(dp(4),0,dp(5),0);portions.addView(portionLabel);
        TextView portionSummary=homeText("",largeLayout()?13:11,false);portionSummary.setGravity(Gravity.CENTER);portionSummary.setPadding(dp(5),dp(4),dp(5),dp(4));portionSummary.setBackground(bg(SAGE,0));portionSummary.setMinLines(2);
        TextView portionNumber=homeText(String.valueOf(target),20,true);portionNumber.setTextColor(DARK_ROSE);portionNumber.setGravity(Gravity.CENTER);portionNumber.setBackground(bg(BLUSH,0));
        if(base==0){View set=shoppingButton("Задать исходное число","family",false,()->chooseBasePortions(0));portions.addView(set,new LinearLayout.LayoutParams(0,dp(38),1));}
        else {
            portions.addView(calculatorStep("−",()->adjustPortions(base,prefs.getInt("portions:target:"+recipeId,base)-1)),new LinearLayout.LayoutParams(dp(34),dp(36)));
            portions.addView(portionNumber,new LinearLayout.LayoutParams(dp(35),dp(36)));
            portions.addView(calculatorStep("+",()->adjustPortions(base,prefs.getInt("portions:target:"+recipeId,base)+1)),new LinearLayout.LayoutParams(dp(34),dp(36)));
            LinearLayout.LayoutParams summarySlot=new LinearLayout.LayoutParams(0,-2,1);summarySlot.leftMargin=dp(6);portions.addView(portionSummary,summarySlot);click(portionSummary,"Изменить исходное количество порций",()->chooseBasePortions(base));
        }
        add(body,portions,5);
        EditText factor=new EditText(this);
        factor.setInputType(android.text.InputType.TYPE_CLASS_NUMBER|android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL);
        factor.setSingleLine(true);factor.setText(prefs.getString("factor:"+recipeId,"1"));
        factor.setContentDescription("Коэффициент пересчёта");factor.setTextColor(INK);factor.setTextSize(16);
        factor.setBackground(bg(PAPER,EDGE));factor.setPadding(dp(9),dp(7),dp(9),dp(7));
        LinearLayout controls=horizontal();controls.setPadding(dp(6),0,dp(2),0);
        controls.addView(subdued("Коэффициент",largeLayout()?13:11),new LinearLayout.LayoutParams(0,-2,1));
        factor.setTextSize(13);factor.setGravity(Gravity.CENTER);controls.addView(factor,new LinearLayout.LayoutParams(dp(66),dp(36)));
        View byWeight=shoppingButton("По весу","calculator",false,()->scaleByWeight(recipe,factor));LinearLayout.LayoutParams wp=new LinearLayout.LayoutParams(dp(largeLayout()?110:92),dp(36));wp.leftMargin=dp(5);controls.addView(byWeight,wp);add(body,controls,4);

        LinearLayout ingredients=calculatorPanel(7);
        LinearLayout ingredientHeader=horizontal();addIcon(ingredientHeader,"basket",DARK_ROSE,22);TextView ingredientTitle=homeText("Ингредиенты",largeLayout()?19:15,true);ingredientTitle.setPadding(dp(6),0,dp(2),0);ingredientHeader.addView(ingredientTitle,new LinearLayout.LayoutParams(0,-2,1));
        image(ingredientHeader,"decor/divider_rose",largeLayout()?160:85,largeLayout()?38:28);add(ingredients,ingredientHeader,0);
        LinearLayout calculation=column();add(ingredients,calculation,0);
        Runnable refresh=()->{
            calculation.removeAllViews();
            double multiplier;
            try {
                multiplier=Quantity.parse(factor.getText().toString());
                if (!Quantity.valid(multiplier)) throw new IllegalArgumentException();
            } catch(IllegalArgumentException error) {
                add(calculation,subdued("Введите коэффициент от 0,1 до 10.",15),4);return;
            }
            ingredientTitle.setText(calculatorPortionTitle(base,multiplier));
            if(base>0){double n=base*multiplier;boolean whole=Math.abs(n-Math.round(n))<.01;portionNumber.setText(whole?String.valueOf(Math.round(n)):"—");portionSummary.setText(whole?"↗ Пересчитано\nс "+base+" на "+Math.round(n):"↗ Пересчёт\n× "+Quantity.format(multiplier));}
            JSONArray items=ingredientV1Pantry(recipe,false);
            String group="";
            for (int i=0;i<items.length();i++) {
                JSONObject item=items.optJSONObject(i);
                String title=item.optString("group");
                if (!group.equals(title)&&!title.equalsIgnoreCase("Ингредиенты")) add(calculation,text(title,15,true),6);
                group=title;
                String product=item.optString("name"), original=item.optString("quantity");
                String scaled=item.has("choiceGroup")?IngredientChoices.amount(item,multiplier):
                    item.has("baseSource")?MealPlanData.amount(original,multiplier,item.optBoolean("scalable",true)):Quantity.scale(original,multiplier);
                if(original.equals(scaled))scaled=null;
                if(calculation.getChildCount()>0){View rule=new View(this);rule.setBackgroundColor(0xffe4d3bd);calculation.addView(rule,new LinearLayout.LayoutParams(-1,dp(1)));}
                LinearLayout line=horizontal();line.setPadding(dp(2),dp(2),dp(2),dp(2));line.setMinimumHeight(dp(largeLayout()?43:37));
                image(line,Art.ingredient(product),largeLayout()?53:39,largeLayout()?41:35);
                TextView productLabel=homeText(product,largeLayout()?15:12,false);productLabel.setTypeface(Typeface.create("serif",Typeface.NORMAL));productLabel.setPadding(dp(5),0,dp(4),0);
                line.addView(productLabel,new LinearLayout.LayoutParams(0,-2,1));
                if(scaled!=null){TextView from=homeText(original,largeLayout()?13:11,false);from.setGravity(Gravity.END|Gravity.CENTER_VERTICAL);from.setTextColor(MUTED);from.setMaxLines(2);line.addView(from,new LinearLayout.LayoutParams(dp(largeLayout()?84:57),-2));addIcon(line,"arrowRight",OLIVE,largeLayout()?21:16);}
                TextView amount=homeText(scaled==null?original:scaled,largeLayout()?14:12,true);amount.setGravity(Gravity.CENTER);amount.setPadding(dp(4),dp(4),dp(4),dp(4));amount.setBackground(bg(scaled==null?SAND:SAGE,0));amount.setMaxLines(3);
                line.addView(amount,new LinearLayout.LayoutParams(dp(largeLayout()?105:70),-2));add(calculation,line,0);
            }
        };
        factor.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int c,int f){}
            public void onTextChanged(CharSequence s,int a,int b,int c){
                try {
                    double value=Quantity.parse(s.toString());
                    if (Quantity.valid(value)) {
                        SharedPreferences.Editor edit=prefs.edit().putString("factor:"+recipeId,Quantity.format(value));
                        if (base>0) {
                            int revised=(int)Math.round(base*value);
                            if (revised>=1 && revised<=60 && Math.abs(revised-base*value)<.01)
                                edit.putInt("portions:target:"+recipeId,revised);
                        }
                        edit.apply();
                    }
                } catch(NumberFormatException ignored){}
                refresh.run();
            }
            public void afterTextChanged(Editable e){}
        });
        refresh.run();
        LinearLayout actions=horizontal();
        weight(actions,shoppingButton("Сохранить","bookmark",false,()->saveCalculator(factor,false)));
        weight(actions,shoppingButton("Применить","check",true,()->saveCalculator(factor,true)));
        add(body,actions,7);
        catalogDivider(body,"decor/divider_heart",largeLayout()?300:235,65,28,5);
        substitutions();
    }

    private void chooseBasePortions(int current) {
        if(hasActiveCookingForRecipe(recipeId)){Toast.makeText(this,"Порции сохранены в текущем приготовлении",Toast.LENGTH_SHORT).show();return;}
        EditText input=new EditText(this);input.setSingleLine(true);input.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);
        if (current>0) input.setText(String.valueOf(current));
        AlertDialog dialog=chefAlert().setTitle("Порций в исходном рецепте")
                .setView(input).setNegativeButton("Отмена",null).setPositiveButton("Установить",null).create();
        dialog.setOnShowListener(v->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(clicked->{
            try {
                int value=Integer.parseInt(input.getText().toString());
                if (value<1||value>60) throw new NumberFormatException();
                prefs.edit().putInt("portions:base:"+recipeId,value).putInt("portions:target:"+recipeId,value)
                        .putString("factor:"+recipeId,"1").apply();
                dialog.dismiss();render();
            } catch(NumberFormatException e) {input.setError("Укажите число от 1 до 60");}
        }));
        dialog.show();
    }

    private void adjustPortions(int base,int target) {
        if(hasActiveCookingForRecipe(recipeId)){Toast.makeText(this,"Порции сохранены в текущем приготовлении",Toast.LENGTH_SHORT).show();return;}
        double factor=(double)target/base;
        if (target<1||target>60||!Quantity.valid(factor)) return;
        prefs.edit().putInt("portions:target:"+recipeId,target).putString("factor:"+recipeId,Quantity.format(factor)).apply();
        render();
    }

    private void saveCalculator(EditText factor,boolean apply) {
        if(hasActiveCookingForRecipe(recipeId)){Toast.makeText(this,"Порции сохранены в текущем приготовлении",Toast.LENGTH_SHORT).show();return;}
        try {
            double value=Quantity.parse(factor.getText().toString());
            if (!Quantity.valid(value)) throw new IllegalArgumentException();
            SharedPreferences.Editor edit=prefs.edit().putString("factor:"+recipeId,Quantity.format(value));
            if (apply) edit.putString("appliedFactor:"+recipeId,Quantity.format(value));
            edit.apply();
            if (apply) navigate("recipe");
            else Toast.makeText(this,"Пересчёт сохранён",Toast.LENGTH_SHORT).show();
        } catch(IllegalArgumentException ex) {factor.setError("Введите коэффициент от 0,1 до 10");}
    }

    private void scaleByWeight(JSONObject recipe,EditText factor) {
        JSONArray items=recipe.optJSONArray("ingredients");
        List<JSONObject> eligible=new ArrayList<>();
        for(int i=0;i<items.length();i++){
            JSONObject item=items.optJSONObject(i);
            if(Quantity.single(item.optString("quantity"))!=null) eligible.add(item);
        }
        if (eligible.isEmpty()) {
            Toast.makeText(this,"В рецепте нет исходного количества для пересчёта по весу",Toast.LENGTH_SHORT).show();return;
        }
        String[] labels=new String[eligible.size()];
        for(int i=0;i<labels.length;i++) labels[i]=eligible.get(i).optString("name")+" — "+eligible.get(i).optString("quantity");
        chefAlert().setTitle("Выберите ингредиент").setItems(labels,(d,pos)->{
            JSONObject item=eligible.get(pos);Quantity.Value original=Quantity.single(item.optString("quantity"));
            EditText amount=new EditText(this);
            amount.setInputType(android.text.InputType.TYPE_CLASS_NUMBER|android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL);
            amount.setHint("Фактическое количество ("+original.unit+")");
            AlertDialog dialog=chefAlert().setTitle(item.optString("name")).setView(amount)
                    .setNegativeButton("Отмена",null).setPositiveButton("Рассчитать",null).create();
            dialog.setOnShowListener(v->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(w->{
                try {
                    double value=Quantity.parse(amount.getText().toString())/original.low;
                    if(!Quantity.valid(value)) throw new IllegalArgumentException();
                    factor.setText(Quantity.format(value));dialog.dismiss();
                } catch(IllegalArgumentException ex){amount.setError("Проверьте количество");}
            }));
            dialog.show();
        }).setNegativeButton("Отмена",null).show();
    }

    private void substitutions() {
        LinearLayout c=calculatorPanel(7);LinearLayout heading=horizontal();addIcon(heading,"swap",DARK_ROSE,23);
        TextView title=homeText("Полезные замены",largeLayout()?20:16,true);title.setPadding(dp(6),0,dp(4),0);heading.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        if(!substitutionTab){TextView more=homeText("Ещё замены ›",largeLayout()?12:11,false);more.setTextColor(OLIVE);more.setMinHeight(dp(35));more.setGravity(Gravity.CENTER_VERTICAL);click(more,"Все замены",()->{substitutionTab=true;render();});heading.addView(more);}add(c,heading,0);
        substitution(c,"substitutions/yogurt","ingredients/sour_cream","Сметану можно заменить йогуртом","В холодных соусах и заправках","1:1");
        substitution(c,"substitutions/soy_honey","ingredients/honey","Терияки → соевый соус + мёд","На 1 ст. л. терияки — по ½ ст. л. соевого соуса и мёда.","");
        if(substitutionTab){
            substitution(c,"ingredients/greens","ingredients/spices","Свежие травы → сушёные","Для горячих блюд начните с ⅓ объёма свежих трав, затем добавляйте по вкусу.","3:1");
            substitution(c,"ingredients/garlic","ingredients/spices","Чеснок → чесночный порошок","В маринаде и сухой приправе начните с малого количества порошка и подберите по вкусу.","");
        }
    }

    private void substitution(LinearLayout target,String scene,String fallback,String label,String detail,String ratio) {
        LinearLayout row=horizontal();row.setPadding(dp(4),dp(3),dp(4),dp(3));
        row.setBackground(shoppingSurface(0xfff7ebdc,0xffefdfce,0xfff5e8d9,13));
        image(row,art.exists(scene)?scene:fallback,largeLayout()?105:72,largeLayout()?66:55);
        LinearLayout product=column();product.setPadding(dp(6),dp(3),dp(3),dp(3));TextView name=homeText(label,largeLayout()?16:13,true);add(product,name,0);
        TextView desc=homeText(detail,largeLayout()?12:11,false);desc.setTextColor(MUTED);add(product,desc,3);row.addView(product,new LinearLayout.LayoutParams(0,-2,1));
        if(!ratio.isEmpty()){TextView amount=homeText(ratio,12,true);amount.setGravity(Gravity.CENTER);amount.setPadding(dp(7),dp(4),dp(7),dp(4));amount.setBackground(bg(0xffead5b6,0));row.addView(amount);}
        row.addView(iconButton("info","Подробнее о замене",OLIVE,()->chefAlert().setTitle(label).setMessage(detail+(ratio.isEmpty()?"":"\nПропорция: "+ratio)+"\n\nУчитывайте вкус, консистенцию и назначение ингредиента в конкретном рецепте.").setPositiveButton("Закрыть",null).show()),new LinearLayout.LayoutParams(dp(32),dp(40)));add(target,row,4);
    }

    private static String pantryKey(String value){return value.toLowerCase(Locale.ROOT).replace('ё','е').trim().replaceAll("\\s+"," ");}
    private void showPantry(){
        LinearLayout heading=horizontal();image(heading,"functions/pantry",37,35);
        TextView headingText=homeText("Продукты дома",largeLayout()?22:20,true);headingText.setPadding(dp(5),0,0,0);heading.addView(headingText,new LinearLayout.LayoutParams(0,-2,1));image(heading,"decor/olive",27,32);add(body,heading,3);
        add(body,text("Отметьте продукты. Подбор учитывает совпадение названий, но не проверяет количество, срок годности и взаимозаменяемость.",largeLayout()?12:11,false),4);
        TreeMap<String,String> known=new TreeMap<>();
        for(int i=0;i<recipes.length();i++){
            JSONArray ingredients=ingredientV1Pantry(recipes.optJSONObject(i),true);
            for(int j=0;j<ingredients.length();j++){
                String name=ingredients.optJSONObject(j).optString("name");
                known.put(pantryKey(name),name);
            }
        }
        Set<String> selected=new HashSet<>(prefs.getStringSet("pantry",Collections.emptySet()));
        LinearLayout pantry=card(body);
        TextView count=homeText("Выбрано продуктов: "+selected.size(),largeLayout()?16:14,true);add(pantry,count,0);
        EditText search=new EditText(this);search.setSingleLine(true);search.setHint("Найти продукт");search.setTextColor(INK);search.setTextSize(13);search.setBackground(bg(PAPER,EDGE));search.setPadding(dp(9),0,dp(9),0);LinearLayout.LayoutParams searchSlot=new LinearLayout.LayoutParams(-1,dp(38));searchSlot.topMargin=dp(5);pantry.addView(search,searchSlot);
        LinearLayout grid=column();add(pantry,grid,4);
        Runnable populate=()->{
            grid.removeAllViews();String q=pantryKey(search.getText().toString());
            int cols=getResources().getConfiguration().screenWidthDp>=600?2:1;
            LinearLayout row=null;int n=0;
            for(Map.Entry<String,String> entry:known.entrySet()){
                final String key=entry.getKey(),name=entry.getValue();if(!key.contains(q))continue;
                if(n++%cols==0){row=horizontal();row.setGravity(Gravity.TOP);add(grid,row,3);}
                CheckBox box=styledCheck(name);box.setTextSize(largeLayout()?13:12);box.setIncludeFontPadding(false);box.setLineSpacing(0,1);box.setMinHeight(dp(42));box.setMinimumHeight(dp(42));box.setPadding(dp(1),dp(2),dp(2),dp(2));box.setCompoundDrawablePadding(dp(3));box.setChecked(selected.contains(key));
                box.setOnCheckedChangeListener((v,checked)->{if(checked)selected.add(key);else selected.remove(key);prefs.edit().putStringSet("pantry",new HashSet<>(selected)).apply();count.setText("Выбрано продуктов: "+selected.size());});
                LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-2,1);lp.setMargins(dp(2),0,dp(2),0);row.addView(ingredientRow(name,box),lp);
            }
            if(row!=null&&n%cols!=0){for(int i=n%cols;i<cols;i++){View spacer=new View(this);LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,1,1);lp.setMargins(dp(2),0,dp(2),0);row.addView(spacer,lp);}}
        };
        search.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence v,int a,int c,int f){}public void onTextChanged(CharSequence v,int a,int b,int c){populate.run();}public void afterTextChanged(Editable e){}});
        populate.run();
        add(pantry,shoppingButton("Подобрать рецепты","search",true,()->{render();ScrollView sc=scroll;sc.post(()->{View v=body.findViewWithTag("pantryResults");if(v!=null){android.graphics.Rect rect=new android.graphics.Rect();v.getDrawingRect(rect);sc.offsetDescendantRectToMyCoords(v,rect);sc.smoothScrollTo(0,rect.top);}});}),10);
        if(selected.isEmpty()){add(body,homeText("Пока ничего не отмечено.",13,false),8);return;}
        add(body,shoppingButton("Очистить список","check",false,()->{prefs.edit().remove("pantry").apply();render();}),8);
        ArrayList<JSONObject> sorted=new ArrayList<>();
        HashMap<Integer,Double> scores=new HashMap<>();
        for(int i=0;i<recipes.length();i++){
            JSONObject r=recipes.optJSONObject(i);JSONArray ingredients=ingredientV1Pantry(r,false);int matches=0,required=0;
            for(int j=0;j<ingredients.length();j++){
                String name=ingredients.optJSONObject(j).optString("name");if(name.toLowerCase(Locale.ROOT).contains("по желанию"))continue;
                required++;if(selected.contains(pantryKey(name)))matches++;
            }
            if(matches>0){sorted.add(r);scores.put(r.optInt("id"),(double)matches/Math.max(1,required));}
        }
        sorted.sort((a,b)->Double.compare(scores.get(b.optInt("id")),scores.get(a.optInt("id"))));
        TextView resultTitle=homeText("Подходящие идеи",largeLayout()?20:17,true);resultTitle.setTag("pantryResults");add(body,resultTitle,10);ornament(body,"decor/divider_heart");
        for(JSONObject r:sorted){
            LinearLayout c=card(body);dishPhoto(c,r,largeLayout()?125:108);add(c,homeText(r.optString("title"),largeLayout()?17:15,true),4);
            JSONArray ingredients=ingredientV1Pantry(r,false);ArrayList<String> missing=new ArrayList<>();
            for(int i=0;i<ingredients.length();i++){
                String name=ingredients.optJSONObject(i).optString("name");
                if(!selected.contains(pantryKey(name))&&!name.toLowerCase(Locale.ROOT).contains("по желанию"))missing.add(name);
            }
            add(c,text("Совпадение: "+Math.round(scores.get(r.optInt("id"))*100)+"%",13,false),3);
            add(c,text(missing.isEmpty()?"Все обязательные названия отмечены. Проверьте количество.":"Не отмечены: "+android.text.TextUtils.join(", ",missing),largeLayout()?13:12,false),4);
            add(c,shoppingButton("Открыть рецепт","arrowRight",false,()->selectRecipe(r)),8);
        }
    }

    private String cookingMethodArt(String option){
        String name=option.toLowerCase(Locale.ROOT);
        if(name.contains("аэрогрил"))return "categories/air_fryer";
        if(name.contains("духов"))return "categories/oven";
        if(name.contains("хлебопеч"))return "categories/bread_maker";
        if(name.contains("тестомес")||name.contains("миксер"))return "categories/mixer";
        if(name.contains("паровар"))return "categories/steamer";
        if(name.contains("сковород"))return "categories/frying_pan";
        return "";
    }

    private View cookingMethodCard(String option,Runnable action){
        LinearLayout tile=column();tile.setGravity(Gravity.CENTER_HORIZONTAL);
        tile.setPadding(dp(8),dp(10),dp(8),dp(8));
        GradientDrawable surface=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0xfffffaf1,0xfff5ead9});
        surface.setCornerRadius(dp(15));surface.setStroke(Math.max(1,dp(1)),EDGE);
        tile.setBackground(new android.graphics.drawable.RippleDrawable(
                android.content.res.ColorStateList.valueOf(0x2077804c),surface,null));
        int available=Math.min(840,getResources().getConfiguration().screenWidthDp)-66;
        int artSize=Math.max(80,Math.min(largeLayout()?170:124,available/2-12));
        String path=cookingMethodArt(option);
        View picture;
        if(!path.isEmpty()&&art.exists(path)){
            ImageView illustration=art.view(path,dp(artSize));
            illustration.setScaleType(ImageView.ScaleType.FIT_CENTER);picture=illustration;
        }else{
            FrameLayout fallback=new FrameLayout(this);
            fallback.addView(new LineIcon(this,"oven",OLIVE),new FrameLayout.LayoutParams(dp(54),dp(54),Gravity.CENTER));
            picture=fallback;
        }
        tile.addView(picture,new LinearLayout.LayoutParams(dp(artSize),dp(artSize)));
        TextView caption=homeText(option,largeLayout()?19:16,true);
        caption.setGravity(Gravity.CENTER);caption.setMaxLines(2);
        caption.setEllipsize(TextUtils.TruncateAt.END);
        if(Build.VERSION.SDK_INT>=26)caption.setAutoSizeTextTypeUniformWithConfiguration(11,largeLayout()?19:16,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        LinearLayout.LayoutParams labelSlot=new LinearLayout.LayoutParams(-1,dp(largeLayout()?48:42));
        labelSlot.topMargin=dp(5);tile.addView(caption,labelSlot);
        click(tile,"Выбрать: "+option,action);
        return tile;
    }

    private void showCook(JSONObject recipe) {
        int owner=recipe.optInt("id");
        if(IngredientChoices.present(recipe)&&hasActiveCookingForRecipe(owner)&&!savedCookingAvailable(recipe)){body.post(()->navigate("timers"));return;}
        if(hasActiveCookingForRecipe(owner)&&prefs.getInt("cooking:recipe",-1)!=owner){
            if(!savedCookingAvailable(recipe)||!activateCooking(owner)){body.post(()->navigate("timers"));return;}
            focusStep=sessionString(owner,"cooking:focus","");
        }
        if(prefs.getInt("cooking:recipe",-1)!=recipe.optInt("id")&&MethodDialogRules.needsChoice(methodModel(recipe))){body.post(()->{navigate("recipe");recipePageStart(recipe);});return;}
        if(hasMethodGroups(recipe)&&!cookingRouteLocked(recipe)&&(!recipePageResolved(recipe)||!lockMethodSession(recipe))){body.post(()->navigate("recipe"));return;}
        if(prefs.getInt("cooking:recipe",-1)==recipe.optInt("id")&&!prefs.contains("cooking:recipeSnapshot"))prefs.edit().putString("cooking:recipeSnapshot",recipe.toString()).apply();
        TextView title=recipeHeading(recipe.optString("title"),largeLayout()?30:21,Typeface.BOLD);title.setGravity(Gravity.CENTER);add(body,title,5);
        String[] options=routeOptions(recipe);
        if(options.length>1){
            if(!cookingRouteLocked(recipe)){
                // Recover a pre-TZ9 session without resetting its position or active alarms.
                if(prefs.getInt("cooking:recipe",-1)==recipe.optInt("id"))prefs.edit().putInt("cooking:methodRecipe",recipe.optInt("id")).putString("cooking:recipeSnapshot",recipe.toString()).apply();
                else{body.post(()->{navigate("recipe");recipePageStart(recipe);});return;}
            }
        }
        showActiveStep(recipe);
        add(body,recipePageLink("Отменить приготовление","",()->cancelCooking(recipe)),5);
    }
    private ArrayList<JSONObject> activeSteps(JSONObject r){
        if(hasMethodGroups(r)){
            if(CombinedRecipeRules.mixed(r))try{return new ArrayList<>(CombinedRecipeRules.requireRoute(r,selectedMethods(r)));}catch(JSONException invalid){return new ArrayList<>();}
            return RecipeMethodGroups.activeSteps(r,selectedMethods(r));
        }
        return logicalSteps(r);
    }
    private ArrayList<JSONObject> logicalSteps(JSONObject r){
        if(hasMethodGroups(r))return RecipeMethodGroups.logicalSteps(r,selectedMethods(r));
        ArrayList<JSONObject> steps=new ArrayList<>();JSONArray groups=MethodDialogRules.stepGroups(r);
        if(groups==null)return steps;
        if(!methodSelectionReady(r))return steps;
        for(int i=0;i<groups.length();i++){JSONObject g=groups.optJSONObject(i);if(g==null||!visibleGroup(g,r.optInt("id")))continue;JSONArray ss=g.optJSONArray("steps");for(int j=0;ss!=null&&j<ss.length();j++){JSONObject step=ss.optJSONObject(j);if(step!=null&&methodStepVisible(r,step))steps.add(step);}}return steps;
    }


    private TextView cookText(String text,int sp,int style,int color){
        TextView t=homeText(text,sp,false);t.setTypeface(Typeface.create("serif",style));t.setTextColor(color);t.setHorizontallyScrolling(false);
        t.setTextScaleX(.93f);
        if(style==Typeface.NORMAL)t.getPaint().setFakeBoldText(true);
        return t;
    }
    private LinearLayout cookButton(String caption,String icon,boolean primary,Runnable action){
        LinearLayout button=horizontal();button.setGravity(Gravity.CENTER);button.setMinimumHeight(dp(44));button.setPadding(dp(6),dp(6),dp(6),dp(6));
        button.setBackground(primary?vintageAction(true):recipeGlaze(false,12));
        button.setPadding(dp(6),dp(6),dp(6),dp(6));button.setElevation(dp(1));int color=primary?Color.WHITE:RECIPE_GREEN;
        if(!icon.isEmpty()&&!icon.equals("arrowRight")){
            LineIcon image=new LineIcon(this,icon.equals("arrowLeft")?"arrowRight":icon.equals("note")?"recipePencil":icon,color);
            if(icon.equals("arrowLeft"))image.setRotation(180);
            button.addView(image,new LinearLayout.LayoutParams(dp(20),dp(20)));
        }
        TextView t=cookText(caption,largeLayout()?20:primary?17:15,Typeface.BOLD,color);t.setGravity(Gravity.CENTER);
        t.setPadding(dp(3),0,dp(3),0);button.addView(t,new LinearLayout.LayoutParams(0,-2,1));
        if(icon.equals("arrowRight"))addIcon(button,icon,color,18);
        click(button,caption,action);return button;
    }
    private boolean newLegacyCookingSession(JSONObject recipe){
        if(prefs.getInt("cooking:recipe",-1)==recipe.optInt("id"))return true;
        if(!canStartSession(recipe.optInt("id"))||!prepareCooking(recipe.optInt("id")))return false;
        SharedPreferences.Editor edit=prefs.edit().putInt("cooking:recipe",recipe.optInt("id")).putLong("cooking:startedAt",System.currentTimeMillis()).putString("cooking:recipeSnapshot",recipe.toString()).remove("cooking:focus").remove("cooking:methodRecipe").remove("cooking:selectedMethods");clearPlanCooking(edit);
        for(String step:CookingSessions.stepIds(recipe))edit.remove("step:"+step);
        edit.apply();focusStep="";return checkpointCooking(true,false);
    }
    private void showActiveStep(JSONObject recipe){
        if(!conditionalSelectionReady(recipe)){add(body,cookText("Выбор ингредиента не подтверждён. Таймеры сохранены.",16,Typeface.NORMAL,RECIPE_INK),8);return;}
        ArrayList<JSONObject> steps=activeSteps(recipe);
        if(steps.isEmpty()){add(body,cookText("Нет доступных шагов приготовления",16,Typeface.NORMAL,RECIPE_INK),8);return;}
        if(!screen.equals("cookTimer")&&!newLegacyCookingSession(recipe)){cookingStorageError();body.post(()->navigate("recipe"));return;}
        ArrayList<String> ids=new ArrayList<>();HashSet<String> completed=new HashSet<>();
        for(JSONObject s:steps){String id=s.optString("id");ids.add(id);if(prefs.getBoolean("step:"+id,false))completed.add(id);}
        String requested=focusStep.isEmpty()?prefs.getString("cooking:focus",""):focusStep;
        if(!CookingSessions.focusAvailable(requested,steps)){
            add(body,cookText("Сохранённый шаг больше недоступен. Прогресс и таймеры сохранены; другой шаг не выбран.",16,Typeface.NORMAL,RECIPE_INK),8);return;
        }
        final int index=CookingState.position(ids,requested,completed);JSONObject step=steps.get(index);String id=step.optString("id");
        focusStep=id;
        // A return always restores the saved focus; explicit next/back persist the new position.
        if(!screen.equals("cookTimer")){
            if(!id.equals(prefs.getString("cooking:focus",""))||prefs.getInt("cooking:position",-1)!=index)
                prefs.edit().putString("cooking:focus",id).putInt("cooking:position",index).apply();
            if(!checkpointCooking(false,false)){cookingStorageError();body.post(()->navigate("recipe"));return;}
        }
        if(!conditionalSelectionReady(recipe)){add(body,cookText("Выбор ингредиента не подтверждён. Таймеры сохранены.",16,Typeface.NORMAL,RECIPE_INK),8);return;}
        JSONObject projected=conditionalStep(recipe,step);
        String instruction=clean(projected.optString("text")),title=stepTitle(projected);
        JSONObject selected=hasMethodGroups(recipe)?selectedMethods(recipe):new JSONObject();
        JSONArray durations=step.optJSONArray("timers");ArrayList<String> keys=new ArrayList<>();
        LinkedHashMap<String,JSONObject> definitions=new LinkedHashMap<>();
        for(int i:CookingState.timerIndices(step,selected)){
            String key=id+":"+i;keys.add(key);definitions.put(key,durations.optJSONObject(i));
        }
        final int panelHeight=CookingPanelRules.height(homeWidth(),getResources().getConfiguration().fontScale);
        LinearLayout panel=horizontal();panel.setGravity(Gravity.CENTER_VERTICAL);panel.setClipChildren(false);
        GradientDrawable outer=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0x94fff9e9,0xbcfff0cc,0xdbeac589});
        outer.setCornerRadius(dp(13));outer.setStroke(dp(1),0xffbd913f);
        GradientDrawable inner=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0x58fffdf4,0x68fff3d6,0x70ffebc1});
        inner.setCornerRadius(dp(12));inner.setStroke(dp(1),0xcffffdf0);
        android.graphics.drawable.LayerDrawable glaze=new android.graphics.drawable.LayerDrawable(new android.graphics.drawable.Drawable[]{outer,inner});
        glaze.setLayerInset(1,dp(1),dp(1),dp(1),dp(1));panel.setBackground(glaze);
        ChefRelief.lift(panel,2);panel.setPadding(dp(6),dp(2),dp(5),dp(2));
        FrameLayout content=new FrameLayout(this);content.setClipChildren(false);
        View progress=cookStepProgress(steps.size(),index);
        content.addView(progress,new FrameLayout.LayoutParams(-1,-1));
        if(!definitions.isEmpty()){
            FrameLayout timer=photoStepTimer(recipe,definitions,progress);
            content.addView(timer,new FrameLayout.LayoutParams(-1,-1));
        }
        panel.addView(content,new LinearLayout.LayoutParams(0,-1,1));
        if(step.optBoolean("voice",true)&&!instruction.isEmpty()){
            View separator=new View(this);separator.setBackgroundColor(RECIPE_EDGE);
            LinearLayout.LayoutParams line=new LinearLayout.LayoutParams(dp(1),dp(45));line.leftMargin=dp(3);line.rightMargin=dp(1);panel.addView(separator,line);
            LinearLayout speak=horizontal();speak.setGravity(Gravity.CENTER);addIcon(speak,"volume",RECIPE_GREEN,25);
            click(speak,"Озвучить шаг",()->readStep(instruction));panel.addView(speak,new LinearLayout.LayoutParams(dp(48),-1));
        }
        FrameLayout fallback=new FrameLayout(this);fallback.addView(panel,new FrameLayout.LayoutParams(-1,dp(panelHeight)));
        View stepVisual=fallback;
        android.graphics.Bitmap own=recipeBitmap(step.optString("userPhoto"));
        if(own!=null||art.exists(stepArt(step))){
            ImageView image=own==null?art.view(stepArt(step),dp(homeWidth())):new ImageView(this);
            if(own!=null)image.setImageBitmap(own);
            if(image.getDrawable()!=null){
                image.setScaleType(ImageView.ScaleType.FIT_CENTER);image.setAdjustViewBounds(true);image.setContentDescription(title);
                image.setMaxHeight(dp(largeLayout()?420:Math.max(170,homeWidth())));
                GradientDrawable outline=new GradientDrawable();outline.setCornerRadius(dp(18));outline.setStroke(dp(.85f),0xffcf913b);
                FrameLayout photo=new FrameLayout(this);GradientDrawable paper=new GradientDrawable();
                paper.setColor(0xfffff2d5);paper.setCornerRadius(dp(18));
                photo.setBackground(paper);photo.setClipToOutline(true);photo.setForeground(outline);
                photo.setMinimumHeight(dp(panelHeight+36));
                photo.addView(image,new FrameLayout.LayoutParams(-1,-2,Gravity.CENTER));
                fallback.removeView(panel);photo.addView(panel,new FrameLayout.LayoutParams(-1,dp(panelHeight),Gravity.BOTTOM));
                stepVisual=photo;
            }
        }
        FrameLayout quick=quickIngredientButton(recipe);
        if(stepVisual==fallback){
            // No photo: use a narrow header above the existing panel, never cover its controls.
            LinearLayout emptyPhoto=column();FrameLayout strip=new FrameLayout(this);
            FrameLayout.LayoutParams qp=new FrameLayout.LayoutParams(dp(48),dp(48),Gravity.RIGHT|Gravity.TOP);
            qp.rightMargin=dp(8);strip.addView(quick,qp);emptyPhoto.addView(strip,new LinearLayout.LayoutParams(-1,dp(50)));
            emptyPhoto.addView(stepVisual,new LinearLayout.LayoutParams(-1,-2));stepVisual=emptyPhoto;
        }else{
            FrameLayout.LayoutParams qp=new FrameLayout.LayoutParams(dp(48),dp(48),Gravity.TOP|Gravity.RIGHT);
            qp.topMargin=dp(8);qp.rightMargin=dp(8);((FrameLayout)stepVisual).addView(quick,qp);
        }
        add(body,stepVisual,0);
        TextView heading=recipeHeading(title,largeLayout()?32:26,Typeface.BOLD);heading.setGravity(Gravity.CENTER);add(body,heading,6);
        if(!instruction.isEmpty()&&!title.equals(instruction)){
            TextView detail=cookText(instruction,largeLayout()?22:18,Typeface.NORMAL,RECIPE_INK);detail.setGravity(Gravity.CENTER);add(body,detail,3);
        }
        cookingStepDetails(recipe,step,instruction);
        if(hasMethodGroups(recipe))for(JSONObject included:CookingState.included(logicalSteps(recipe),id)){
            String text=clean(included.optString("text"));
            if(!text.trim().isEmpty())add(body,cookText("В этот этап входит: "+text,largeLayout()?17:14,Typeface.ITALIC,RECIPE_INK),4);
        }
        int beforeAdvice=body.getChildCount();
        JSONObject adviceStep=step;
        if(ConditionalInstructions.present(recipe))try{adviceStep=ConditionalInstructions.adviceStep(recipe,step,selected,g->ingredientV1Selection(recipe,g));}catch(JSONException invalid){/* unchanged mandatory advice */}
        cookingAdvice(recipe,adviceStep,selected,keys);
        if(body.getChildCount()==beforeAdvice||body.getChildAt(beforeAdvice).getVisibility()==View.GONE)recipePageDivider(body,8);
        cookingFooter=horizontal();cookingFooter.setPadding(dp(9),dp(5),dp(9),dp(5));
        LinearLayout previous=cookButton("Назад","arrowLeft",false,()->{
            if(index>0){int target=CookingState.target(index,steps.size(),-1);saveCookingPosition(steps,target);openStep(steps.get(target));}
        });
        previous.setEnabled(index>0);previous.setAlpha(index>0?1f:.45f);
        cookingFooter.addView(previous,new LinearLayout.LayoutParams(0,-2,.75f));
        final boolean last=CookingState.last(index,steps.size());
        LinearLayout next=cookButton(last?"Завершить":"Следующий шаг","arrowRight",true,()->{
            int owner=recipe.optInt("id");
            String session=sessionString(owner,CookingSessions.ID,"");
            if(last){confirmCookingComplete(recipe,steps);return;}
            List<String> pending=CookingSessions.pendingKeys(cookingSessions.state(),owner,id);
            Map<String,List<Object>> confirmedTimers=CookingSessions.pendingTimerRevisions(cookingSessions.state(),owner,id);
            Runnable advance=()->{
                if(!screen.equals("cook")&&!screen.equals("cookTimer")||recipeId!=owner||!id.equals(focusStep)||session.isEmpty()||!session.equals(sessionString(owner,CookingSessions.ID,"")))return;
                if(!confirmedTimers.equals(CookingSessions.pendingTimerRevisions(cookingSessions.state(),owner,id))){
                    familyMessage("Таймеры изменились. Проверьте их и подтвердите переход ещё раз.");return;
                }
                for(String key:CookingSessions.pendingKeys(cookingSessions.state(),owner,id)){
                    if(cookingTimerPhase(key)==CookingState.TimerPhase.EXPIRED)timers.acknowledge(key);
                    else timers.remove(key);
                }
                int target=CookingState.target(index,steps.size(),1);saveCookingPosition(steps,target);openStep(steps.get(target));
            };
            for(String key:pending)if(CookingState.active(cookingTimerPhase(key))){
                chefAlert().setTitle("Перейти к следующему шагу?")
                    .setMessage(pending.size()==1?"Таймер этого шага будет остановлен.":"Таймеры этого шага будут остановлены.")
                    .setNegativeButton("Остаться",null).setPositiveButton("Остановить и перейти",(dialog,which)->advance.run()).show();
                return;
            }
            advance.run();
        });
        LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(0,-2,1.65f);slot.leftMargin=dp(7);cookingFooter.addView(next,slot);
        // The footer label and geometry are stable even when a timer expires.
    }
    private void attachStepControls(FrameLayout page,ScrollView reader,LinearLayout controls){
        // Keep navigation outside the reader. Reserve a full button height at
        // the end so the last line can always scroll clear of both controls.
        page.addView(controls,new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM));
        reader.setClipToPadding(false);
        Runnable opacity=()->{
            if(reader.getChildCount()==0||reader.getHeight()==0)return;
            int remaining=reader.getChildAt(0).getHeight()+reader.getPaddingBottom()-reader.getHeight()-reader.getScrollY();
            float overlap=Math.min(1f,Math.max(0,remaining)/(float)Math.max(1,dp(22)));
            controls.setAlpha(1f-.58f*overlap);
        };
        controls.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            if(reader.getPaddingBottom()!=v.getHeight())reader.setPadding(0,0,0,v.getHeight());
            opacity.run();
        });
        reader.getChildAt(0).addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->opacity.run());
        reader.setOnScrollChangeListener((v,x,y,oldX,oldY)->opacity.run());
    }
    private View cookStepProgress(int n,int index){
        LinearLayout stack=column();stack.setGravity(Gravity.CENTER_VERTICAL);stack.setPadding(dp(6),0,dp(5),0);
        TextView count=cookText("Шаг "+(index+1)+" из "+n,largeLayout()?21:17,Typeface.BOLD,RECIPE_INK);
        count.setGravity(Gravity.LEFT|Gravity.CENTER_VERTICAL);count.setIncludeFontPadding(true);
        stack.addView(count,new LinearLayout.LayoutParams(-1,-2));
        View segments=new View(this){
            final android.graphics.Paint p=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(android.graphics.Canvas c){
                if(n<=0)return;float gap=Math.min(dp(5),getWidth()/(float)(n*3)),w=Math.max(0,(getWidth()-gap*(n-1))/n),h=Math.min(dp(14),getHeight()),y=(getHeight()-h)/2;
                for(int i=0;i<n;i++){
                    float x=i*(w+gap);android.graphics.RectF cell=new android.graphics.RectF(x,y,x+w,y+h);
                    p.setShader(new android.graphics.LinearGradient(0,y,0,y+h,i<=index?0xffaebf4a:0xfffff3ba,i<=index?0xff536c13:0xffe6c45f,android.graphics.Shader.TileMode.CLAMP));
                    c.drawRoundRect(cell,h/2,h/2,p);p.setShader(null);
                }
            }
        };
        segments.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        stack.addView(segments,new LinearLayout.LayoutParams(-1,dp(20)));
        stack.setContentDescription("Шаг "+(index+1)+" из "+n);
        return stack;
    }
    private void fadeCookingPanel(View target){
        target.animate().cancel();
        boolean enabled=Build.VERSION.SDK_INT<26||android.animation.ValueAnimator.areAnimatorsEnabled();
        if(enabled&&target.isLaidOut()){target.setAlpha(.60f);target.animate().alpha(1f).setDuration(175).start();}
        else target.setAlpha(1f);
    }
    private void repeatStepTimer(int owner,String key,JSONObject definition){
        if(photoTimerOwned(owner,key)&&cookingTimerPhase(key)==CookingState.TimerPhase.ACKNOWLEDGED){
            if(CookingSessions.canStartTimer(cookingSessions.state(),key,owner))timerDialog(key,definition,true);
            else Toast.makeText(this,"Этот таймер ещё не подтверждён. Откройте страницу таймеров.",Toast.LENGTH_LONG).show();
        }
    }
    private void cookingStepDetails(JSONObject recipe,JSONObject step,String instruction){
        // Keep the full original text. Show structured fields when supplied, without guessing values.
        ArrayList<String> facts=new ArrayList<>();
        if(!step.isNull("temperatureC")){String temp=step.optString("temperatureC")+" °C";if(!instruction.contains(temp))facts.add(temp);}
        if(!step.isNull("mode")&&!step.optString("mode").trim().isEmpty()&&!instruction.contains(step.optString("mode")))facts.add(step.optString("mode"));
        JSONArray eq=step.optJSONArray("equipment");
        ArrayList<String> equipment=new ArrayList<>();
        for(int i=0;eq!=null&&i<eq.length();i++){String v=eq.optString(i);if(!v.isEmpty()&&!equipment.contains(v))equipment.add(v);}
        if(!equipment.isEmpty())facts.add(TextUtils.join(", ",equipment));
        JSONObject duration=step.optJSONObject("durationSeconds");
        if(duration!=null){int min=duration.optInt("min"),max=duration.optInt("max",min);if(min>0&&max>=min)facts.add(min==max?human(min):human(min)+" – "+human(max));}
        if(!facts.isEmpty())add(body,cookText(TextUtils.join(" · ",facts),largeLayout()?17:14,Typeface.NORMAL,RECIPE_GREEN),4);
        String readiness=step.isNull("readiness")?"":step.optString("readiness").trim();
        if(!readiness.isEmpty()&&!instruction.contains(readiness))add(body,cookText("Признак готовности: "+readiness,largeLayout()?17:14,Typeface.NORMAL,RECIPE_INK),4);
        JSONArray refs=step.optJSONArray("ingredientIds"),ingredients=recipe.optJSONArray("ingredients");
        if(refs==null||refs.length()==0||ingredients==null)return;
        HashSet<String> wanted=new HashSet<>();for(int i=0;i<refs.length();i++)wanted.add(refs.optString(i));
        ArrayList<String> amounts=new ArrayList<>();
        for(int i=0;i<ingredients.length();i++){
            JSONObject item=ingredients.optJSONObject(i),detail=recipePageDetail(recipe,i);
            if(item==null||detail==null||!wanted.contains(detail.optString("id"))||!recipeIngredientVisible(recipe,i,item))continue;
            ArrayList<JSONObject> options=recipePageChoices(recipe,item,detail);JSONObject choice=recipePageSelected(recipe,i,item,detail,options);
            if(!options.isEmpty()&&choice==null)continue;
            String name=choice==null?item.optString("name"):choice.optString("name");
            String amount=recipePageAmount(recipe,item,detail,choice);if(!name.isEmpty())amounts.add(name+(amount.isEmpty()?"":" — "+amount));
        }
        if(!amounts.isEmpty())add(body,cookText(TextUtils.join("\n",amounts),largeLayout()?17:14,Typeface.NORMAL,RECIPE_INK),4);
    }
    private void confirmCookingComplete(JSONObject recipe,List<JSONObject> steps){
        int rid=recipe.optInt("id");String session=sessionString(rid,CookingSessions.ID,"");
        Map<String,List<Object>> confirmedTimers=CookingSessions.pendingTimerRevisions(cookingSessions.state(),rid,null);
        if(!confirmedTimers.isEmpty())
            chefAlert().setTitle("Завершить приготовление?").setMessage("Все таймеры этого блюда будут остановлены.")
                .setNegativeButton("Остаться",null).setPositiveButton("Завершить",(d,w)->{
                    if(!session.isEmpty()&&session.equals(sessionString(rid,CookingSessions.ID,""))){
                        if(!confirmedTimers.equals(CookingSessions.pendingTimerRevisions(cookingSessions.state(),rid,null))){
                            familyMessage("Таймеры изменились. Подтвердите завершение ещё раз.");return;
                        }
                        completeCooking(recipe,steps);
                    }
                }).show();
        else completeCooking(recipe,steps);
    }
    private void completeCooking(JSONObject recipe,List<JSONObject> steps){
        if(prefs.getInt("cooking:recipe",-1)!=recipe.optInt("id"))return;
        int rid=recipe.optInt("id");String token=sessionString(rid,CookingSessions.ID,"");
        List<String> pending=CookingSessions.pendingKeys(cookingSessions.state(),rid,null);
        String plan=cookingSessions.finish(rid,token,currentCookingRecipe(),true);
        if(plan==null){cookingStorageError();return;}
        for(String key:pending){
            if(!token.equals(prefs.getString("timer:session:"+key,"")))continue;
            if(!timers.paused(key)&&timers.remaining(key)<=0)timers.acknowledge(key);
            else timers.remove(key);
        }
        if(!plan.isEmpty())PlanAlarm.cancel(this,plan);
        focusStep="";timerKey="";navigate("cookComplete");
    }
    private void showCookingComplete(JSONObject recipe){
        TextView title=cookText("Готово!",largeLayout()?40:32,Typeface.BOLD,RECIPE_GREEN);title.setGravity(Gravity.CENTER);LinearLayout crown=horizontal();crown.setGravity(Gravity.CENTER);
        crown.addView(recipePageSprig(false,52),new LinearLayout.LayoutParams(dp(52),dp(32)));
        title.setPadding(dp(12),0,dp(12),0);crown.addView(title,new LinearLayout.LayoutParams(-2,-2));
        crown.addView(recipePageSprig(true,52),new LinearLayout.LayoutParams(dp(52),dp(32)));
        add(body,crown,9);
        ImageView gnome=cookCharacter("success");if(gnome.getDrawable()!=null){
            LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(-1,dp(largeLayout()?340:250));slot.topMargin=dp(5);body.addView(gnome,slot);
        }
        TextView dish=recipeHeading(recipe.optString("title"),largeLayout()?28:22,Typeface.BOLD);dish.setGravity(Gravity.CENTER);add(body,dish,7);
        TextView congratulations=cookText("Поздравляю! Приготовление завершено.",largeLayout()?22:18,Typeface.NORMAL,RECIPE_INK);congratulations.setGravity(Gravity.CENTER);add(body,congratulations,6);
        for(CookingState.Advice a:CookingState.success(recipe,hasMethodGroups(recipe)?selectedMethods(recipe):new JSONObject())){
            TextView text=cookText(a.text,largeLayout()?20:17,Typeface.ITALIC,RECIPE_INK);text.setGravity(Gravity.CENTER);add(body,text,5);
        }
        recipePageDivider(body,10);
        if(!isReviewDemo(recipe))add(body,cookButton("Добавить заметку","note",false,()->noteDialog(recipe)),12);
        add(body,cookButton("Вернуться к рецепту","arrowRight",true,()->navigate("recipe")),7);
        add(body,cookButton("На главную","home",false,()->navigate("home")),7);
    }

    private void readStep(String instruction) {
        if (speech!=null) {
            if (speechReady) speech.speak(instruction,android.speech.tts.TextToSpeech.QUEUE_FLUSH,null,"chef-step");
            return;
        }
        speech=new android.speech.tts.TextToSpeech(this,status->{
            android.speech.tts.TextToSpeech engine=speech;
            if (engine==null || isDestroyed()) return;
            if (status==android.speech.tts.TextToSpeech.SUCCESS && engine.setLanguage(new Locale("ru"))>=0) {
                speechReady=true;
                engine.speak(instruction,android.speech.tts.TextToSpeech.QUEUE_FLUSH,null,"chef-step");
            } else {
                engine.shutdown();
                speech=null;
                Toast.makeText(this,"Русский голос недоступен в настройках Android",Toast.LENGTH_LONG).show();
            }
        });
    }

    private void drawCookingMarker(android.graphics.Canvas canvas,android.graphics.Paint paint,float x,float y,float radius,boolean done,boolean active) {
        paint.setStyle(android.graphics.Paint.Style.FILL);paint.setColor(done?OLIVE:CREAM);
        canvas.drawCircle(x,y,radius,paint);
        paint.setStyle(android.graphics.Paint.Style.STROKE);paint.setStrokeWidth(dp(1.5f));paint.setColor(done||active?OLIVE:EDGE);
        canvas.drawCircle(x,y,radius,paint);
        if(done){
            paint.setColor(Color.WHITE);paint.setStrokeWidth(dp(1.5f));paint.setStrokeCap(android.graphics.Paint.Cap.ROUND);
            android.graphics.Path tick=new android.graphics.Path();tick.moveTo(x-radius*.48f,y);tick.lineTo(x-radius*.12f,y+radius*.36f);tick.lineTo(x+radius*.52f,y-radius*.42f);canvas.drawPath(tick,paint);
        }else if(active){paint.setStyle(android.graphics.Paint.Style.FILL);paint.setColor(OLIVE);canvas.drawCircle(x,y,radius*.48f,paint);}
        paint.setStyle(android.graphics.Paint.Style.FILL);
    }

    private View stepProgress(List<JSONObject> steps,int active) {
        LinearLayout row=horizontal();
        TextView count=homeText("Шаг "+(active+1)+" из "+steps.size(),largeLayout()?16:13,false);
        count.setPadding(0,0,dp(9),0);row.addView(count,new LinearLayout.LayoutParams(-2,-2));
        View dots=new View(this){
            final android.graphics.Paint p=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(android.graphics.Canvas canvas){
                int n=steps.size();if(n==0)return;
                float r=Math.min(dp(n>8?7:9),getWidth()/(float)(Math.max(1,n)*2+3));
                float span=Math.max(0,getWidth()-2*r-dp(4)),x=r+dp(2),y=getHeight()/2f;
                float interval=n<=1?0:span/(n-1);
                p.setStrokeWidth(dp(2));
                for(int i=0;i<n-1;i++){
                    boolean done=prefs.getBoolean("step:"+steps.get(i).optString("id"),false);
                    p.setColor(done?OLIVE:EDGE);canvas.drawLine(x+i*interval,y,x+(i+1)*interval,y,p);
                }
                for(int i=0;i<n;i++)drawCookingMarker(canvas,p,x+i*interval,y,r,i!=active&&prefs.getBoolean("step:"+steps.get(i).optString("id"),false),i==active);
            }
        };
        dots.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        row.addView(dots,new LinearLayout.LayoutParams(0,dp(28),1));
        return row;
    }

    private int cookingBlend(int color,int other,float fraction){
        return Color.rgb(Math.round(Color.red(color)*(1-fraction)+Color.red(other)*fraction),
                Math.round(Color.green(color)*(1-fraction)+Color.green(other)*fraction),
                Math.round(Color.blue(color)*(1-fraction)+Color.blue(other)*fraction));
    }
    private GradientDrawable cookingRelief(int fill,int border){
        int base=fill==Color.TRANSPARENT?0xfff5e6d3:fill;
        boolean light=fill==Color.TRANSPARENT||fill==SAGE;
        int top=cookingBlend(base,Color.WHITE,light?.57f:.23f);
        int middle=cookingBlend(base,Color.WHITE,light?.21f:.04f);
        int bottom=cookingBlend(base,0xff8a6040,light?.12f:.18f);
        GradientDrawable relief=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{top,middle,bottom});
        relief.setCornerRadius(dp(24));relief.setStroke(dp(1),border==0?cookingBlend(base,0xff77543c,.18f):border);
        return relief;
    }

    private LinearLayout cookControl(String caption,String icon,int fill,int foreground,int border,Runnable action){
        LinearLayout button=horizontal();button.setGravity(Gravity.CENTER);button.setPadding(dp(5),dp(4),dp(5),dp(4));
        button.setClipChildren(false);button.setClipToPadding(false);
        if(uiV11()){reviewFrame(button,5,4);if(foreground==Color.WHITE)foreground=INK;}else{button.setBackground(cookingRelief(fill,border));button.setElevation(dp(2));}
        boolean trailing="arrowRight".equals(icon);
        if(caption.isEmpty()){
            addIcon(button,icon,foreground,23);click(button,"Предыдущий шаг",action);return button;
        }
        boolean navigation=trailing||"arrowLeft".equals(icon);
        if("arrowLeft".equals(icon)){
            LineIcon arrow=new LineIcon(this,"arrowRight",foreground);arrow.setRotation(180);
            button.addView(arrow,new LinearLayout.LayoutParams(dp(19),dp(19)));
        }else if(!icon.isEmpty()&&!trailing)addIcon(button,icon,"volume".equals(icon)?OLIVE:foreground,"volume".equals(icon)?24:19);
        TextView label=homeText(caption,largeLayout()?15:13,false);label.setTextColor(foreground);
        label.setTypeface(Typeface.create("serif",Typeface.NORMAL));
        label.setGravity(Gravity.CENTER);label.setPadding(dp(icon.isEmpty()||trailing?0:4),0,dp(trailing?4:0),0);
        label.setMaxLines(2);
        if(navigation||"volume".equals(icon)){
            label.setIncludeFontPadding(true);
            if(Build.VERSION.SDK_INT>=26)label.setAutoSizeTextTypeUniformWithConfiguration(9,largeLayout()?15:13,1,android.util.TypedValue.COMPLEX_UNIT_SP);
            button.addView(label,new LinearLayout.LayoutParams(0,dp(42),1));
        }else button.addView(label,new LinearLayout.LayoutParams(0,-2,1));
        if(trailing)addIcon(button,icon,foreground,19);
        click(button,caption,action);return button;
    }


    private ImageView cookCharacter(String type){
        ImageView view=new ImageView(this);view.setScaleType(ImageView.ScaleType.FIT_CENTER);view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        // Exact owner originals, no crop, tint or redraw. Keep original PNG/WebP format.
        String asset="art/cooking_characters/"+CookingState.character(type);
        try{
            android.graphics.BitmapFactory.Options options=new android.graphics.BitmapFactory.Options();options.inSampleSize=2;
            try(java.io.InputStream in=getAssets().open(asset)){view.setImageBitmap(android.graphics.BitmapFactory.decodeStream(in,null,options));}
        }catch(java.io.IOException ignored){}
        return view;
    }
    private String launchedWatchKey="";
    private void cookingAdvice(JSONObject recipe,JSONObject step,JSONObject selected,List<String> keys){
        List<CookingState.Advice> tips=CookingState.advice(recipe,step,selected);
        boolean watchBound=false;
        for(CookingState.Advice advice:tips){
            LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);
            row.setBackground(new android.graphics.drawable.Drawable(){
                final android.graphics.Paint ink=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
                public void draw(android.graphics.Canvas c){
                    ink.setColor(0xffdba854);ink.setStrokeWidth(dp(.85f));
                    for(int y:new int[]{dp(10),getBounds().height()-dp(9)})
                        c.drawLine(0,y,getBounds().width(),y,ink);
                }
                public void setAlpha(int alpha){ink.setAlpha(alpha);}
                public void setColorFilter(android.graphics.ColorFilter f){ink.setColorFilter(f);}
                public int getOpacity(){return android.graphics.PixelFormat.TRANSLUCENT;}
            });
            ImageView gnome=cookCharacter(advice.type);
            int width=largeLayout()?135:Math.min(110,Math.max(80,Math.round(homeWidth()*.30f)));
            if(gnome.getDrawable()!=null){
                View illustration=gnome;
                if(!watchBound&&!keys.isEmpty()){
                    watchBound=true;
                    illustration=stepWatch(gnome,keys,null);
                }
                row.addView(illustration,new LinearLayout.LayoutParams(dp(width),dp(width*1.5f)));
            }
            LinearLayout copy=column();copy.setPadding(dp(9),dp(18),dp(4),dp(18));
            TextView title=recipeHeading(CookingState.heading(advice.type),largeLayout()?26:22,Typeface.BOLD_ITALIC);
            LinearLayout heading=horizontal();heading.setGravity(Gravity.CENTER_VERTICAL);
            heading.addView(title,new LinearLayout.LayoutParams(0,-2,1));
            heading.addView(recipePageSprig(true,38),new LinearLayout.LayoutParams(dp(38),dp(24)));
            add(copy,heading,0);
            TextView text=cookText(clean(advice.text),largeLayout()?20:16,Typeface.NORMAL,RECIPE_INK);text.setLineSpacing(dp(1),1);add(copy,text,5);
            row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));add(body,row,3);
        }
        if(tips.isEmpty()&&!keys.isEmpty()){
            // A timer status is not a fabricated cooking tip.
            LinearLayout status=horizontal();status.setGravity(Gravity.CENTER);
            status.addView(stepWatch(cookCharacter("tip"),keys,status),new LinearLayout.LayoutParams(dp(75),dp(113)));
            status.addView(recipeHeading("Следим за временем",17,Typeface.BOLD_ITALIC));
            add(body,status,0);
        }
    }
    private PocketWatchView stepWatch(ImageView original,List<String> keys,View status){
        PocketWatchView watch=new PocketWatchView(this,original.getDrawable(),cookCharacter("waiting").getDrawable());
        Runnable sync=()->{
            boolean active=false;
            for(String key:keys)if(CookingState.active(cookingTimerPhase(key))){active=true;break;}
            boolean launch=keys.contains(launchedWatchKey);
            if(launch)launchedWatchKey="";
            watch.update(active,launch);
            if(status!=null)status.setVisibility(active?View.VISIBLE:View.GONE);
        };
        clocks.add(sync);sync.run();return watch;
    }

    private void saveCookingPosition(List<JSONObject> steps,int position) {
        SharedPreferences.Editor editor=prefs.edit();
        for(int i=0;i<steps.size();i++)editor.putBoolean("step:"+steps.get(i).optString("id"),i<position);
        editor.putInt("cooking:recipe",recipeId).putString("cooking:focus",steps.get(position).optString("id")).putInt("cooking:position",position).apply();
        if(!checkpointCooking(true,false))cookingStorageError();
    }

    private void openStep(JSONObject step) {
        focusStep=step.optString("id");timerKey="";navigate("cook");
    }

    private View cookingTimerDecor(boolean left){
        FrameLayout frame=new FrameLayout(this);
        if(!art.ready())return frame;
        int w=largeLayout()?(left?116:104):(left?78:68);
        int h=largeLayout()?88:72;
        ImageView leaves=art.view("decor/olive",dp(110));leaves.setRotation(left?-42:22);
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(dp(w*.76f),dp(h*.78f),Gravity.BOTTOM|(left?Gravity.LEFT:Gravity.RIGHT));
        frame.addView(leaves,lp);
        ImageView flowers=art.view("decor/lavender",dp(100));flowers.setRotation(left?-30:18);
        FrameLayout.LayoutParams fp=new FrameLayout.LayoutParams(dp(w*.60f),dp(h*.84f),Gravity.BOTTOM|(left?Gravity.LEFT:Gravity.RIGHT));
        fp.leftMargin=left?dp(1):0;fp.rightMargin=left?0:dp(w*.23f);frame.addView(flowers,fp);
        if(left){
            ImageView alarm=art.view("kitchen/alarm_clock",dp(140));
            FrameLayout.LayoutParams ap=new FrameLayout.LayoutParams(dp(w*.82f),dp(h*.94f),Gravity.BOTTOM|Gravity.RIGHT);
            frame.addView(alarm,ap);
            if(art.exists("ingredients/garlic")){
                ImageView garlic=art.view("ingredients/garlic",dp(70));
                FrameLayout.LayoutParams gp=new FrameLayout.LayoutParams(dp(w*.38f),dp(h*.40f),Gravity.BOTTOM|Gravity.LEFT);frame.addView(garlic,gp);
            }
        }
        return frame;
    }


    private CookingState.TimerPhase cookingTimerPhase(String key){
        boolean exists=timers.exists(key);long left=timers.remaining(key);
        if(exists&&(prefs.getInt("timer:recipe:"+key,-1)!=recipeId||
                !prefs.getString(CookingSessions.ID,"").equals(prefs.getString("timer:session:"+key,""))||
                prefs.getString(CookingSessions.ID,"").isEmpty()))return timers.acknowledged(key)?CookingState.TimerPhase.IDLE:CookingState.TimerPhase.ACKNOWLEDGED;
        long started=prefs.getLong("cooking:startedAt",0);
        return CookingState.phase(exists,timers.paused(key),left,timers.acknowledged(key),CookingState.stale(timers.end(key),left,started));
    }

    private boolean photoTimerOwned(int owner,String key){
        return (screen.equals("cook")||screen.equals("cookTimer"))&&recipeId==owner
                &&prefs.getInt("cooking:recipe",-1)==owner&&stepOf(key).equals(focusStep);
    }
    private void photoTimerReset(int owner,String key,Runnable refresh){
        reviewMenu("Сбросить таймер?","Текущий отсчёт будет остановлен.",new String[]{"Сбросить"},
            new Runnable[]{()->{if(photoTimerOwned(owner,key)){timers.remove(key);refresh.run();}}},"Отмена");
    }
    private void photoTimerSettings(int owner,String key,LinkedHashMap<String,JSONObject> definitions,
                                    java.util.function.Consumer<String> select,Runnable refresh){
        if(!photoTimerOwned(owner,key)||!definitions.containsKey(key))return;
        JSONObject definition=definitions.get(key);CookingState.TimerPhase phase=cookingTimerPhase(key);
        ArrayList<String> labels=new ArrayList<>();ArrayList<Runnable> actions=new ArrayList<>();
        if(definitions.size()>1){
            for(Map.Entry<String,JSONObject> entry:definitions.entrySet()){
                String other=entry.getKey();CookingState.TimerPhase state=cookingTimerPhase(other);
                if(other.equals(key))continue;
                if(state==CookingState.TimerPhase.ACKNOWLEDGED){labels.add("Повторить: "+entry.getValue().optString("label"));actions.add(()->repeatStepTimer(owner,other,entry.getValue()));continue;}
                long left=state==CookingState.TimerPhase.IDLE?entry.getValue().optInt("minSeconds")*1000L:timers.remaining(other);
                String status=state==CookingState.TimerPhase.EXPIRED?" · время вышло":state==CookingState.TimerPhase.PAUSED?" · пауза":"";
                labels.add(entry.getValue().optString("label")+" · "+PhotoTimerState.time(left)+status);
                actions.add(()->{if(photoTimerOwned(owner,other))select.accept(other);});
            }
        }
        if(phase==CookingState.TimerPhase.IDLE){
            labels.add("Изменить длительность и запустить");
            actions.add(()->{if(photoTimerOwned(owner,key)&&CookingState.canStart(cookingTimerPhase(key)))timerDialog(key,definition);});
        }else if(PhotoTimerState.visible(phase)){
            for(int minutes:new int[]{1,5}){
                labels.add("Продлить на "+minutes+" мин");
                actions.add(()->{if(photoTimerOwned(owner,key)){CookingState.TimerPhase current=cookingTimerPhase(key);
                    if(CookingState.active(current)||current==CookingState.TimerPhase.EXPIRED){timers.extend(key,minutes*60000L);refresh.run();}}});
            }
            labels.add("Сбросить таймер");actions.add(()->photoTimerReset(owner,key,refresh));
        }
        reviewMenu(definition.optString("label"),"Действия таймера",labels.toArray(new String[0]),actions.toArray(new Runnable[0]),"Закрыть");
    }
    private FrameLayout photoStepTimer(JSONObject recipe,LinkedHashMap<String,JSONObject> definitions,View progress){
        int owner=recipe.optInt("id");
        FrameLayout holder=new FrameLayout(this);holder.setClipChildren(false);holder.setClipToPadding(false);
        String[] preferred={definitions.containsKey(timerKey)?timerKey:""};
        String[] visibleRun={""};
        final Set<String> observedExpired=new LinkedHashSet<>();
        final boolean[] initialized={false};final long[] lastPress={-1000};
        final CookingState.TimerPhase[] displayed={CookingState.TimerPhase.IDLE};
        final Runnable[] refresh=new Runnable[1];
        java.util.function.Consumer<String> select=key->{
            if(!definitions.containsKey(key))return;preferred[0]=key;timerKey=key;refresh[0].run();
        };
        PhotoTimerView view=new PhotoTimerView(this,()->{
            String key=preferred[0];
            if(definitions.containsKey(key))photoTimerSettings(owner,key,definitions,select,refresh[0]);
        },()->{
            String key=preferred[0];JSONObject definition=definitions.get(key);
            if(definition==null||!photoTimerOwned(owner,key))return;
            long now=SystemClock.uptimeMillis();if(now-lastPress[0]<300)return;
            CookingState.TimerPhase phase=cookingTimerPhase(key);
            if(!visibleRun[0].equals(TimerAlarm.token(prefs,key))||phase!=displayed[0]){refresh[0].run();return;}
            lastPress[0]=now;
            switch(PhotoTimerState.action(phase)){
                case START:
                    int minimum=definition.optInt("minSeconds"),maximum=definition.optInt("maxSeconds",minimum);
                    timerKey=key;
                    if(minimum!=maximum||definition.optString("label").startsWith("ИЛИ "))timerDialog(key,definition);
                    else{timers.start(key,definition.optString("label"),owner,minimum*1000L);launchedWatchKey=key;}
                    break;
                case PAUSE:case RESUME:timers.togglePause(key);break;
                case ACKNOWLEDGE:timers.acknowledge(key);preferred[0]="";break;
                default:break;
            }
            refresh[0].run();
        },true);
        holder.addView(view,new FrameLayout.LayoutParams(-1,-1));
        // Accessible, explicit repeat action after the last timer has been acknowledged.
        progress.setContentDescription(progress.getContentDescription()+". Таймеры шага: повторный запуск");
        progress.setFocusable(true);
        progress.setOnClickListener(v->{
            ArrayList<String> labels=new ArrayList<>();ArrayList<Runnable> actions=new ArrayList<>();
            for(Map.Entry<String,JSONObject> e:definitions.entrySet())if(cookingTimerPhase(e.getKey())==CookingState.TimerPhase.ACKNOWLEDGED){
                labels.add("Повторить: "+e.getValue().optString("label"));actions.add(()->repeatStepTimer(owner,e.getKey(),e.getValue()));
            }
            if(!labels.isEmpty())reviewMenu("Таймеры шага","Повторный запуск",labels.toArray(new String[0]),actions.toArray(new Runnable[0]),"Закрыть");
        });
        refresh[0]=()->{
            Map<String,CookingState.TimerPhase> states=new LinkedHashMap<>();
            for(String key:definitions.keySet())states.put(key,cookingTimerPhase(key));
            String key=PhotoTimerState.select(states,preferred[0],initialized[0]?observedExpired:null);
            observedExpired.clear();observedExpired.addAll(PhotoTimerState.expired(states));initialized[0]=true;
            preferred[0]=key;
            if(key.isEmpty()){
                boolean changed=progress.getVisibility()!=View.VISIBLE;
                holder.setVisibility(View.GONE);progress.setVisibility(View.VISIBLE);
                if(definitions.containsKey(timerKey))timerKey="";
                if(changed)fadeCookingPanel(progress);return;
            }
            boolean changed=holder.getVisibility()!=View.VISIBLE||progress.getVisibility()==View.VISIBLE||displayed[0]!=states.get(key);
            progress.setVisibility(View.GONE);holder.setVisibility(View.VISIBLE);JSONObject definition=definitions.get(key);CookingState.TimerPhase phase=states.get(key);
            visibleRun[0]=TimerAlarm.token(prefs,key);displayed[0]=phase;timerKey=key;
            if(changed)fadeCookingPanel(holder);
            long configured=definition.optInt("minSeconds")*1000L;
            long left=phase==CookingState.TimerPhase.IDLE?configured:timers.remaining(key);
            long total=prefs.getLong("timer:duration:"+key,0);
            boolean longer=PhotoTimerState.longBody(phase,configured,total,left);
            view.update(definition.optString("label"),PhotoTimerState.time(left),phase,longer,PhotoTimerState.pending(states),observedExpired.size());
        };
        clocks.add(refresh[0]);refresh[0].run();return holder;
    }

    private String clean(String value){return value.replace("**","").replace("__","").replaceAll("(?m)^#{1,6}\\s*","").replaceAll("(?m)^- ","• ").replaceAll("(?m)^\\*([^*]+)\\*$","$1");}

    private boolean[] routeFlags(JSONObject recipe){
        JSONArray groups=recipe==null?null:MethodDialogRules.stepGroups(recipe);
        boolean[] flags=new boolean[groups==null?0:groups.length()];
        for(int i=0;i<flags.length;i++){JSONObject g=groups.optJSONObject(i);flags[i]=g!=null&&g.optBoolean("alternative");}
        return flags;
    }
    private String[] routeOptions(JSONObject recipe){
        if(hasMethodGroups(recipe))return new String[0];
        int id=recipe.optInt("id");
        boolean[] flags=routeFlags(recipe);
        int[] options=CookingRoute.options(id,flags);
        if(options.length<2)return new String[0];
        if(id==2)return new String[]{"Хлебопечка","Тестомес"};
        String[] labels=new String[options.length];JSONArray groups=MethodDialogRules.stepGroups(recipe);
        for(int i=0;i<options.length;i++){
            String label=groups.optJSONObject(options[i]).optString("title").replace(" (вариант)","").trim();
            if(label.startsWith("В "))label=label.substring(2);
            labels[i]=label.isEmpty()?"Вариант "+(i+1):label.substring(0,1).toUpperCase(Locale.ROOT)+label.substring(1);
        }
        // Keep natural Russian equipment names for canonical baking groups.
        for(int i=0;i<labels.length;i++){
            if(labels[i].equals("Духовке"))labels[i]="Духовка";
            if(labels[i].equals("Аэрогриле"))labels[i]="Аэрогриль";
        }
        return labels;
    }
    private int selectedRoute(JSONObject recipe){
        int id=recipe.optInt("id");int stored=CookingSessions.integer(sessionSetting(id,"variant",prefs.getInt("variant:"+id,0)),0);
        if(planCookingSession(recipe)&&sessionField(id,"cooking:planRoute")!=null)stored=sessionInt(id,"cooking:planRoute",stored);
        else if(!hasMethodGroups(recipe)&&!cookingRouteLocked(recipe))stored=MethodDialogRules.route(methodModel(recipe),methodInitial(recipe),methodAccount().isEmpty()?stored:0);
        return CookingRoute.selected(recipe.optInt("id"),routeFlags(recipe),stored);
    }
    private boolean cookingRouteLocked(JSONObject recipe){
        int id=recipe.optInt("id");
        return hasActiveCookingForRecipe(id)&&sessionInt(id,"cooking:methodRecipe",-1)==id;
    }
    private void chooseCookingRoute(JSONObject recipe,int selected){
        int id=recipe.optInt("id");if(!canStartSession(id))return;
        if(hasActiveCookingForRecipe(id)&&prefs.getInt("cooking:recipe",-1)!=id){resumeCooking(recipe);return;}
        if(cookingRouteLocked(recipe)&&selected!=selectedRoute(recipe))return;
        if(planCookingSession(recipe)){recipeId=id;startCooking();return;}
        boolean resume=prefs.getInt("cooking:recipe",-1)==id;
        if(!resume&&!prepareCooking(id)){cookingStorageError();return;}
        SharedPreferences.Editor edit=prefs.edit().putInt("variant:"+id,selected)
                .putInt("cooking:recipe",id).putInt("cooking:methodRecipe",id);clearPlanCooking(edit);
        if(!resume){
            edit.putString("cooking:recipeSnapshot",recipe.toString());
            edit.putLong("cooking:startedAt",System.currentTimeMillis());
            for(String step:CookingSessions.stepIds(recipe))edit.remove("step:"+step);
            edit.remove("cooking:focus");focusStep="";
        }else if(focusStep.isEmpty())focusStep=prefs.getString("cooking:focus","");
        edit.apply();if(!checkpointCooking(true,false)){cookingStorageError();return;}
        // Keep a common step on resume; never display the unselected branch.
        if(!isStepVisible(recipe,focusStep))focusStep="";
        timerKey="";navigate("cook");
    }
    private boolean isStepVisible(JSONObject recipe,String stepId){
        if(stepId==null||stepId.isEmpty())return false;
        for(JSONObject step:activeSteps(recipe))if(stepId.equals(step.optString("id")))return true;
        return false;
    }
    private boolean visibleGroup(JSONObject group) {
        return visibleGroup(group,recipeId);
    }
    private boolean visibleGroup(JSONObject group,int id) {
        JSONObject recipe=findRecipe(id);
        if(recipe==null||group==null)return false;
        if(hasMethodGroups(recipe))return methodAllows(recipe,group)&&(group.isNull("methodId")||group.optString("methodId").equals(selectedMethods(recipe).optString("legacy-method")));
        JSONArray groups=MethodDialogRules.stepGroups(recipe);
        boolean[] flags=routeFlags(recipe);
        for(int i=0;i<flags.length;i++)if(MethodDialogRules.sameGroup(groups.optJSONObject(i),group))
            return CookingRoute.visible(id,flags,selectedRoute(recipe),i);
        return false;
    }

    private void updateLabel(TextView view,String value) {
        if (!android.text.TextUtils.equals(view.getText(),value)) view.setText(value);
    }

    private String fmt(long seconds){return seconds>=3600?String.format(Locale.ROOT,"%02d:%02d:%02d",seconds/3600,(seconds/60)%60,seconds%60):String.format(Locale.ROOT,"%02d:%02d",seconds/60,seconds%60);}
    private String human(long seconds){
        String value="";if(seconds>=3600)value+=(seconds/3600)+" ч ";
        if((seconds/60)%60>0)value+=((seconds/60)%60)+" мин ";
        if(seconds%60>0||seconds==0)value+=(seconds%60)+" сек";
        return value.trim();
    }
    private void timerDialog(String key,JSONObject t){timerDialog(key,t,false);}
    private void timerDialog(String key,JSONObject t,boolean repeat){
        final int owner=recipeId;final String run=TimerAlarm.token(prefs,key);final String process=sessionString(owner,CookingSessions.ID,"");
        int initial=t.optInt("minSeconds",300);
        LinearLayout form=column();form.setPadding(dp(20),dp(12),dp(20),dp(12));form.setBackgroundColor(PAPER);
        picture(form,"characters/chef_timer",106);
        add(form,text("Длительность: "+human(initial),20,true),0);
        LinearLayout fields=new LinearLayout(this);EditText[] values=new EditText[3];String[] units={"Часы","Минуты","Секунды"};int[] defaults={initial/3600,(initial/60)%60,initial%60};
        for(int i=0;i<3;i++){LinearLayout col=column();col.setPadding(dp(4),0,dp(4),0);add(col,text(units[i],15,false),0);EditText value=new EditText(this);value.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);value.setSingleLine(true);value.setText(String.valueOf(defaults[i]));value.setTextColor(INK);values[i]=value;add(col,value,4);fields.addView(col,new LinearLayout.LayoutParams(0,-2,1));}add(form,fields,8);
        TextView error=text("",15,false);error.setTextColor(ROSE);add(form,error,4);
        AlertDialog dialog=chefAlert().setTitle(t.optString("label")).setView(form).setNegativeButton("Отмена",null).setPositiveButton("Запустить",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            try{long hours=Long.parseLong(values[0].getText().toString()),minutes=Long.parseLong(values[1].getText().toString()),sec=Long.parseLong(values[2].getText().toString());if(hours<0||hours>168||minutes<0||minutes>59||sec<0||sec>59)throw new NumberFormatException();long seconds=hours*3600+minutes*60+sec;if(seconds<1||seconds>604800)throw new NumberFormatException();
                boolean cooking=screen.equals("cook")||screen.equals("cookTimer");
                if(!cooking||!photoTimerOwned(owner,key)||!process.equals(sessionString(owner,CookingSessions.ID,""))||!run.equals(TimerAlarm.token(prefs,key))||!CookingSessions.canStartTimer(cookingSessions.state(),key,owner)||
                        !(CookingState.canStart(cookingTimerPhase(key))||CookingPanelRules.repeatAllowed(cookingTimerPhase(key),repeat,true,true))){dialog.dismiss();return;}
                timers.start(key,t.optString("label"),owner,seconds*1000);
                dialog.dismiss();if(cooking){launchedWatchKey=key;renderAtSameScroll();}else{timerKey=key;render();}
            }catch(NumberFormatException e){error.setText("Укажите часы, минуты и секунды. Минуты и секунды — от 0 до 59.");}
        }));dialog.show();
    }
    private String stepOf(String key){int index=key.lastIndexOf(':');return index<0?"":key.substring(0,index);}


    private void returnToCooking() {
        JSONObject returning=findRecipe(recipeId);
        if(returning==null||IngredientChoices.present(returning)&&!savedCookingAvailable(returning)){timerKey="";navigate("timers");return;}
        timerKey="";focusStep=prefs.getInt("cooking:recipe",-1)==recipeId?prefs.getString("cooking:focus",""):"";
        navigate("cook");
    }

    String timerDish(int id,String fallback){
        JSONObject r=id>0?findRecipe(id):null;
        return r==null?fallback:r.optString("title",fallback);
    }
    private List<String> timerKeys() {
        List<String> result=new ArrayList<>();
        for (String key:prefs.getAll().keySet()) if (key.startsWith("timer:end:")) result.add(key.substring(10));
        result.sort((a,b)->Long.compare(timers.end(b),timers.end(a)));
        return result;
    }

    private TimersPageRules.Entry timerPageEntry(String key){
        return new TimersPageRules.Entry(key,timers.end(key),timers.remaining(key),
                prefs.getLong("timer:duration:"+key,0),timers.paused(key),timers.acknowledged(key));
    }

    private TextView timerPageText(String value,int size,int style,int color){
        return recipePageText(value,size,style,color);
    }

    private View timerPageAction(String label,boolean green,Runnable action){
        TextView t=timerPageText(label,largeLayout()?25:21,Typeface.BOLD,green?0xfffff8e6:RECIPE_GREEN);
        t.setGravity(Gravity.CENTER);t.setPadding(dp(10),dp(10),dp(10),dp(10));
        t.setMinimumHeight(dp(52));t.setBackground(green?vintageAction(true):recipeGlaze(false,15));
        t.setElevation(dp(2));click(t,label,action);return t;
    }

    private android.graphics.drawable.Drawable timerPageFrame(boolean expired){
        int edge=expired?0xffa64c27:0xffb68628;
        GradientDrawable outer=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            expired?new int[]{0xffffd6a0,0xffac4829,0xfff9c383}:new int[]{0xfffff0aa,0xffb87d22,0xffffda7a});
        outer.setCornerRadius(dp(17));outer.setStroke(dp(1),edge);
        GradientDrawable middle=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{0xfffff8dc,0xffd69a45,0xfffff4d4});
        middle.setCornerRadius(dp(15));middle.setStroke(dp(1),expired?0xffbc5b37:0xffc39330);
        GradientDrawable face=new GradientDrawable();face.setColor(expired?0xffffe2b9:0xfffff3d9);
        face.setCornerRadius(dp(13));face.setStroke(dp(1),0xfffff9e4);
        android.graphics.drawable.LayerDrawable frame=new android.graphics.drawable.LayerDrawable(
            new android.graphics.drawable.Drawable[]{outer,middle,face});
        frame.setLayerInset(1,dp(2),dp(2),dp(2),dp(2));
        frame.setLayerInset(2,dp(4),dp(4),dp(4),dp(4));return frame;
    }

    private android.graphics.drawable.Drawable timerPagePaper(boolean expired){
        android.graphics.drawable.Drawable paper=paperBackground();
        if(paperBitmap!=null){
            android.graphics.drawable.BitmapDrawable light=new android.graphics.drawable.BitmapDrawable(getResources(),paperBitmap){
                @Override public int getMinimumHeight(){return 0;}
                @Override public int getMinimumWidth(){return 0;}
            };
            light.setTileModeXY(android.graphics.Shader.TileMode.MIRROR,android.graphics.Shader.TileMode.MIRROR);
            light.setFilterBitmap(true);paper=light;
        }else paper=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0xfffff8e7,0xffffe8be});
        if(expired)paper.setColorFilter(new android.graphics.PorterDuffColorFilter(0x35eda645,android.graphics.PorterDuff.Mode.SRC_ATOP));
        return paper;
    }

    private ImageView timerPageImage(JSONObject recipe,int size){
        ImageView v=recipe==null?art.view("kitchen/alarm_clock",dp(size*2)):photo(recipe,size*2);
        v.setScaleType(recipe==null?ImageView.ScaleType.FIT_CENTER:ImageView.ScaleType.CENTER_CROP);
        v.setBackground(bg(0xfff6e2b8,0xffdfbd80));v.setClipToOutline(true);return v;
    }

    private void openPageTimerRecipe(String key,String run){openTimerDestination(key,run);}
    private void openHistoryTimerRecipe(JSONObject recipe){if(savedCookingAvailable(recipe))resumeCooking(recipe);}

    private final class PageTimerCard {
        final String key;
        final FrameLayout frame=new FrameLayout(MainActivity.this);
        final LinearLayout face=column();
        final TextView state;
        final ProgressBar track;
        final PhotoTimerView watch;
        final boolean longer,resumable;
        CookingState.TimerPhase phase;
        String visibleRun;
        PageTimerCard(TimersPageRules.Entry entry,Runnable refresh){
            key=entry.key;longer=entry.longer();resumable=timerRoute(key)==CookingPanelRules.Destination.COOK;
            TimersPageRules.Layout fit=new TimersPageRules.Layout(homeWidth(),getResources().getConfiguration().fontScale,longer);
            frame.setElevation(dp(2));frame.setPadding(dp(5),dp(5),dp(5),dp(5));
            face.setPadding(dp(6),dp(6),dp(6),dp(6));
            face.setOutlineProvider(new ViewOutlineProvider(){
                @Override public void getOutline(View view,android.graphics.Outline outline){
                    outline.setRoundRect(0,0,view.getWidth(),view.getHeight(),dp(12));
                }
            });face.setClipToOutline(true);
            frame.addView(face,new FrameLayout.LayoutParams(-1,-2));
            LinearLayout row=horizontal();
            JSONObject recipe=findRecipe(prefs.getInt("timer:recipe:"+key,-1));
            String label=prefs.getString("timer:label:"+key,"Кухонный таймер");
            ImageView image=timerPageImage(recipe,fit.image);
            row.addView(image,new LinearLayout.LayoutParams(dp(fit.image),dp(fit.image)));
            LinearLayout copy=column();copy.setPadding(dp(7),0,dp(5),0);
            TextView title=timerPageText(label,largeLayout()?20:16,Typeface.BOLD,0xff553019);
            add(copy,title,0);
            if(recipe!=null){
                TextView dish=timerPageText(recipe.optString("title",shortTitle(recipe)),largeLayout()?16:13,Typeface.NORMAL,0xff604020);
                add(copy,dish,1);
                if(resumable){
                TextView resume=timerPageText("Продолжить приготовление →",largeLayout()?15:12,Typeface.ITALIC,RECIPE_GREEN);
                resume.setPaintFlags(resume.getPaintFlags()|android.graphics.Paint.UNDERLINE_TEXT_FLAG);
                // The entire copy column (including the compact link) is a 48dp+ target.
                copy.setMinimumHeight(dp(48));resume.setGravity(Gravity.CENTER_VERTICAL);add(copy,resume,0);
                Runnable open=()->openPageTimerRecipe(key,visibleRun);
                click(image,"Продолжить приготовление",open);click(title,"Продолжить приготовление",open);
                click(dish,"Продолжить приготовление",open);click(copy,"Продолжить приготовление",open);
                click(frame,"Продолжить приготовление",open);
                }
            }
            state=timerPageText("",largeLayout()?16:14,Typeface.BOLD_ITALIC,0xff553019);
            track=homeTimerTrack();track.setMax(10000);
            row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
            FrameLayout close=new FrameLayout(MainActivity.this);
            TextView cross=timerPageText("×",23,Typeface.BOLD,0xff863e29);
            cross.setGravity(Gravity.CENTER);cross.setIncludeFontPadding(false);ChefRelief.disc(cross,false);
            close.addView(cross,new FrameLayout.LayoutParams(dp(33),dp(33),Gravity.CENTER));
            click(close,"Остановить и закрыть таймер "+label,()->{
                String run=visibleRun;
                if(!TimerAlarm.valid(prefs,key,run))return;
                chefAlert().setTitle("Остановить и закрыть таймер?")
                    .setMessage(label+(recipe==null?"":" · "+recipe.optString("title"))+"\nОстальные таймеры продолжат работу.")
                    .setNegativeButton("Отмена",null).setPositiveButton("Остановить",(dialog,which)->{
                        if(!TimerAlarm.valid(prefs,key,run))return;
                        if(!timers.paused(key)&&timers.remaining(key)<=0)timers.acknowledge(key);
                        else timers.remove(key);
                        refresh.run();
                    }).show();
            });
            LinearLayout.LayoutParams closeSlot=new LinearLayout.LayoutParams(dp(48),dp(48));
            closeSlot.gravity=Gravity.TOP;
            watch=new PhotoTimerView(MainActivity.this,()->{
                if(resumable)openPageTimerRecipe(key,visibleRun);else timerPageSettings(key,refresh);
            },()->{
                TimersPageRules.Entry current=timerPageEntry(key);
                if(!TimerAlarm.valid(prefs,key,visibleRun)||current.phase!=phase)return;
                switch(PhotoTimerState.action(current.phase)){
                    case PAUSE:case RESUME:timers.togglePause(key);break;
                    case ACKNOWLEDGE:timers.acknowledge(key);break;
                    default:return;
                }
                refresh.run();
            });
            if(resumable)watch.setDisplaySettings(()->timerPageSettings(key,refresh));
            LinearLayout.LayoutParams watchLayout=new LinearLayout.LayoutParams(dp(fit.clockWidth),dp(fit.clockHeight));
            if(fit.stacked||homeWidth()-fit.clockWidth-fit.image<205){
                row.addView(close,closeSlot);
                add(face,row,0);
                LinearLayout controls=horizontal();
                LinearLayout summary=column();summary.setGravity(Gravity.CENTER_VERTICAL);
                add(summary,state,0);
                summary.addView(track,new LinearLayout.LayoutParams(-1,dp(7)));
                summary.setPadding(dp(4),0,dp(10),0);
                boolean narrow=homeWidth()-22-fit.clockWidth<105;
                if(narrow){
                    add(face,summary,2);watchLayout.gravity=Gravity.END;face.addView(watch,watchLayout);
                }else{
                    controls.addView(summary,new LinearLayout.LayoutParams(0,-2,1));
                    controls.addView(watch,watchLayout);add(face,controls,2);
                }
            }else{
                add(copy,state,1);copy.addView(track,new LinearLayout.LayoutParams(-1,dp(7)));
                row.addView(watch,watchLayout);row.addView(close,closeSlot);add(face,row,0);
            }
            update(entry);
        }
        void update(TimersPageRules.Entry entry){
            visibleRun=TimerAlarm.token(prefs,key);
            if(phase!=entry.phase){
                phase=entry.phase;boolean expired=phase==CookingState.TimerPhase.EXPIRED;
                frame.setBackground(timerPageFrame(expired));frame.setPadding(dp(5),dp(5),dp(5),dp(5));
                face.setBackground(timerPagePaper(expired));face.setPadding(dp(6),dp(6),dp(6),dp(6));
                updateLabel(state,expired?"Время вышло!":phase==CookingState.TimerPhase.PAUSED?"На паузе":"");
                state.setTextColor(expired?0xffa84422:0xff657019);
                state.setVisibility(phase==CookingState.TimerPhase.RUNNING?View.GONE:View.VISIBLE);
                track.setVisibility(expired?View.GONE:View.VISIBLE);
                if(expired){
                    state.setMinimumHeight(dp(48));
                    click(state,"Подтвердить завершение",()->{if(TimerAlarm.valid(prefs,key,visibleRun))timers.acknowledge(key);});
                }else{state.setMinimumHeight(0);state.setContentDescription(null);state.setOnClickListener(null);state.setClickable(false);}
            }
            String label=prefs.getString("timer:label:"+key,"Кухонный таймер");
            watch.setResumeDisplay(resumable);
            watch.update(label,PhotoTimerState.time(entry.left),entry.phase,longer,1,entry.phase==CookingState.TimerPhase.EXPIRED?1:0);
            int progress=timers.progress(key,entry.left);
            if(track.getProgress()!=progress)track.setProgress(progress);
        }
    }

    private View timerPageEmpty(){
        LinearLayout empty=column();empty.setGravity(Gravity.CENTER_HORIZONTAL);
        ImageView gnome=art.view("cooking_characters/waiting",dp(280));
        gnome.setScaleType(ImageView.ScaleType.FIT_CENTER);
        empty.addView(gnome,new LinearLayout.LayoutParams(-1,dp(largeLayout()?200:145)));
        TextView title=timerPageText("Пока всё спокойно!",24,Typeface.BOLD_ITALIC,0xff553019);
        title.setGravity(Gravity.CENTER);add(empty,title,2);
        TextView message=timerPageText("У вас нет запущенных таймеров.",16,Typeface.ITALIC,0xff654321);
        message.setGravity(Gravity.CENTER);add(empty,message,3);return empty;
    }

    private String timerPageEndTime(long ended){
        Calendar current=Calendar.getInstance(),old=Calendar.getInstance();old.setTimeInMillis(ended);
        boolean today=current.get(Calendar.YEAR)==old.get(Calendar.YEAR)&&current.get(Calendar.DAY_OF_YEAR)==old.get(Calendar.DAY_OF_YEAR);
        return new java.text.SimpleDateFormat(today?"HH:mm":"dd.MM.yy HH:mm",Locale.getDefault()).format(new Date(ended));
    }

    private void timerPageHistory(LinearLayout target,List<TimerHistory.Record> records,Runnable refresh){
        target.removeAllViews();
        LinearLayout heading=horizontal();
        heading.addView(recipePageSprig(false,30),new LinearLayout.LayoutParams(dp(30),dp(28)));
        TextView title=timerPageText("Завершённые · "+records.size(),largeLayout()?29:22,Typeface.BOLD,0xff553019);
        heading.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        if(!records.isEmpty()){
            TextView clear=timerPageText("Очистить",15,Typeface.BOLD,RECIPE_GREEN);
            clear.setPaintFlags(clear.getPaintFlags()|android.graphics.Paint.UNDERLINE_TEXT_FLAG);
            clear.setPadding(dp(6),dp(10),dp(4),dp(10));click(clear,"Очистить историю",()->reviewMenu(
                "Очистить историю завершённых таймеров?","",new String[]{"Очистить"},
                new Runnable[]{()->{TimerHistory.clear(prefs);timerHistoryExpanded=false;refresh.run();}},"Отмена"));
            heading.addView(clear,new LinearLayout.LayoutParams(-2,-2));
        }
        add(target,heading,6);
        if(records.isEmpty())return;
        recipePageDivider(target,4);
        for(int i=0;i<TimersPageRules.visibleHistory(records.size(),timerHistoryExpanded);i++){
            TimerHistory.Record record=records.get(i);
            JSONObject recipe=findRecipe(record.recipe);
            LinearLayout row=horizontal();row.setPadding(dp(4),dp(4),dp(4),dp(4));
            ImageView picture=timerPageImage(recipe,58);
            row.addView(picture,new LinearLayout.LayoutParams(dp(58),dp(48)));
            LinearLayout copy=column();copy.setPadding(dp(7),0,dp(5),0);
            add(copy,timerPageText(record.label,largeLayout()?21:17,Typeface.BOLD,0xff553019),0);
            if(recipe!=null){
                TextView dish=timerPageText(recipe.optString("title",shortTitle(recipe)),14,Typeface.NORMAL,0xff654321);
                add(copy,dish,0);
                if(savedCookingAvailable(recipe)){click(dish,"Продолжить приготовление",()->openHistoryTimerRecipe(recipe));
                    click(picture,"Продолжить приготовление",()->openHistoryTimerRecipe(recipe));}
            }
            row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
            TextView time=timerPageText(timerPageEndTime(record.end),largeLayout()?20:16,Typeface.BOLD,0xff553019);
            time.setGravity(Gravity.END|Gravity.CENTER_VERTICAL);
            time.setMaxWidth(dp(homeWidth()<350?74:112));row.addView(time,new LinearLayout.LayoutParams(-2,-2));
            add(target,row,1);recipePageDivider(target,1);
        }
        if(records.size()>TimersPageRules.HISTORY_PREVIEW){
            TextView more=timerPageText(timerHistoryExpanded?"Свернуть историю ⌃":"Показать ещё "+(records.size()-TimersPageRules.HISTORY_PREVIEW)+" ⌄",18,Typeface.BOLD,RECIPE_GREEN);
            more.setGravity(Gravity.CENTER);more.setPadding(0,dp(8),0,dp(6));
            more.setPaintFlags(more.getPaintFlags()|android.graphics.Paint.UNDERLINE_TEXT_FLAG);
            click(more,""+more.getText(),()->{timerHistoryExpanded=!timerHistoryExpanded;refresh.run();});add(target,more,2);
        }
    }

    private void showTimers(){
        if(!planNotificationsAllowed()){
            TextView help=homeText("Уведомления отключены. Разрешить управление таймером в фоне",15,true);
            click(help,help.getText().toString(),()->startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,android.net.Uri.parse("package:"+getPackageName()))));
            add(body,help,4);
        }
        LinearLayout heading=horizontal();heading.setGravity(Gravity.CENTER_VERTICAL);
        int leaf=Math.min(largeLayout()?100:76,Math.max(22,(homeWidth()-Math.round((largeLayout()?205:157)*getResources().getConfiguration().fontScale))/2));
        heading.addView(CategoriesPage.olive(art,dp(leaf),false),new LinearLayout.LayoutParams(dp(leaf),dp(leaf*.65f)));
        TextView title=recipeHeading("Таймеры",largeLayout()?36:28,Typeface.BOLD_ITALIC);
        title.setGravity(Gravity.CENTER);title.setMaxWidth(dp(homeWidth()-2*leaf));title.setPadding(dp(6),0,dp(6),0);heading.setGravity(Gravity.CENTER);heading.addView(title,new LinearLayout.LayoutParams(-2,-2));
        heading.addView(CategoriesPage.olive(art,dp(leaf),true),new LinearLayout.LayoutParams(dp(leaf),dp(leaf*.65f)));add(body,heading,4);

        int dishCount=cookingList().size();
        if(dishCount>0)add(body,recipePageLink("Сейчас готовим · "+dishCount+" →","",this::showCookingChooser),0);
        LinearLayout active=column();active.setClipChildren(false);active.setClipToPadding(false);add(body,active,4);
        View empty=timerPageEmpty();add(body,empty,3);
        final Runnable[] refresh=new Runnable[1];
        add(body,timerPageAction("＋ Новый таймер",true,()->timerPageDuration("",false,refresh[0])),12);
        LinearLayout history=column();add(body,history,12);
        Map<String,PageTimerCard> cards=new LinkedHashMap<>();
        List<String> lastHistory=new ArrayList<>();
        final boolean[] lastExpanded={false},initialized={false};
        refresh[0]=()->{
            if(!screen.equals("timers"))return;
            int y=scroll.getScrollY();boolean changed=false;
            List<TimersPageRules.Entry> entries=new ArrayList<>();
            for(String key:timerKeys())entries.add(timerPageEntry(key));
            List<TimersPageRules.Entry> ordered=TimersPageRules.pending(entries);
            Set<String> wanted=new HashSet<>();for(TimersPageRules.Entry entry:ordered)wanted.add(entry.key);
            Iterator<Map.Entry<String,PageTimerCard>> old=cards.entrySet().iterator();
            while(old.hasNext()){
                Map.Entry<String,PageTimerCard> e=old.next();
                if(!wanted.contains(e.getKey())){active.removeView(e.getValue().frame);old.remove();changed=true;}
            }
            for(int i=0;i<ordered.size();i++){
                TimersPageRules.Entry entry=ordered.get(i);PageTimerCard card=cards.get(entry.key);
                if(card==null||card.longer!=entry.longer()){
                    if(card!=null)active.removeView(card.frame);
                    card=new PageTimerCard(entry,refresh[0]);cards.put(entry.key,card);changed=true;
                }else card.update(entry);
                if(active.indexOfChild(card.frame)!=i){
                    if(card.frame.getParent()==active)active.removeView(card.frame);
                    LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(8);
                    active.addView(card.frame,i,lp);changed=true;
                }
                if(entry.key.equals(homeTimerFocus))focusedTimer=card.frame;
            }
            int visibility=ordered.isEmpty()?View.VISIBLE:View.GONE;
            if(empty.getVisibility()!=visibility){empty.setVisibility(visibility);changed=true;}
            List<TimerHistory.Record> records=TimerHistory.read(prefs);List<String> ids=new ArrayList<>();
            for(TimerHistory.Record record:records)ids.add(record.id);
            if(!initialized[0]||!lastHistory.equals(ids)||lastExpanded[0]!=timerHistoryExpanded){
                timerPageHistory(history,records,refresh[0]);lastHistory.clear();lastHistory.addAll(ids);
                lastExpanded[0]=timerHistoryExpanded;initialized[0]=true;changed=true;
            }
            if(changed&&y>0){ScrollView target=scroll;target.post(()->{if(scroll==target)target.scrollTo(0,y);});}
        };
        refresh[0].run();clocks.add(refresh[0]);
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
            add(body,outline("Разрешить уведомления",()->requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},42)),8);
        if(Build.VERSION.SDK_INT>=31&&!getSystemService(AlarmManager.class).canScheduleExactAlarms()){
            add(body,outline("Разрешить точные таймеры",()->{
                try{startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                            android.net.Uri.parse("package:"+getPackageName())));}
                catch(ActivityNotFoundException e){Toast.makeText(this,"Откройте настройки приложения вручную",Toast.LENGTH_LONG).show();}
            }),8);
        }
    }

    private boolean timerPageEditable(String key){
        return timers.exists(key)&&!timers.acknowledged(key);
    }

    private void timerPageSettings(String key,Runnable refresh){
        if(!timerPageEditable(key))return;
        String label=prefs.getString("timer:label:"+key,"Кухонный таймер");
        reviewMenu(label,"Настройки таймера",new String[]{"Изменить оставшееся время","Продлить","Сбросить","Удалить"},
            new Runnable[]{()->timerPageDuration(key,false,refresh),()->timerPageDuration(key,true,refresh),
                ()->reviewMenu("Сбросить таймер?","Отсчёт вернётся к исходной длительности и будет на паузе.",
                    new String[]{"Сбросить"},new Runnable[]{()->{
                        if(timerPageEditable(key)){
                            long initial=prefs.getLong("timer:duration:"+key,0);
                            if(initial<=0)initial=Math.max(1000,timers.remaining(key));
                            timers.changeRemaining(key,Math.min(initial,TimersPageRules.MAX_MILLIS),true);refresh.run();
                        }
                    }},"Отмена"),
                ()->reviewMenu("Удалить таймер?","",new String[]{"Удалить"},new Runnable[]{()->{
                    if(timerPageEditable(key)){timers.remove(key);refresh.run();}
                }},"Отмена")},"Закрыть");
    }

    private void timerPageDuration(String key,boolean extend,Runnable refresh){
        boolean create=key.isEmpty();
        if(!create&&!timerPageEditable(key))return;
        LinearLayout form=column();Dialog dialog=reviewDialog(form,true);
        form.setPadding(dp(14),dp(12),dp(14),dp(12));
        LinearLayout head=horizontal();
        TextView title=masterTitle(create?"Новый таймер":extend?"Продлить таймер":"Оставшееся время",22);
        head.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        head.addView(recipePageRound("planClose","Закрыть",false,dialog::dismiss),new LinearLayout.LayoutParams(dp(44),dp(44)));
        add(form,head,0);
        EditText name=new EditText(this);
        if(create){name.setHint("Название таймера");name.setSingleLine(true);name.setTextColor(0xff553019);add(form,name,8);}
        long initial=create?300:extend?60:Math.max(1,PhotoTimerState.seconds(timers.remaining(key)));
        LinearLayout fields=horizontal();EditText[] values=new EditText[3];
        String[] units={"Часы","Минуты","Секунды"};long[] defaults={initial/3600,initial/60%60,initial%60};
        for(int i=0;i<3;i++){
            LinearLayout item=column();item.setPadding(dp(3),0,dp(3),0);
            TextView label=timerPageText(units[i],15,Typeface.NORMAL,0xff553019);add(item,label,0);
            EditText field=new EditText(this);field.setSingleLine(true);field.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);
            field.setTextColor(0xff553019);field.setText(String.valueOf(defaults[i]));field.setContentDescription(units[i]);
            values[i]=field;add(item,field,2);fields.addView(item,new LinearLayout.LayoutParams(0,-2,1));
        }
        add(form,fields,8);TextView error=timerPageText("",14,Typeface.NORMAL,0xffa34425);add(form,error,4);
        add(form,timerPageAction(create?"Запустить":extend?"Продлить":"Сохранить",true,()->{
            try{
                long millis=TimersPageRules.duration(Long.parseLong(values[0].getText().toString()),
                    Long.parseLong(values[1].getText().toString()),Long.parseLong(values[2].getText().toString()));
                if(create){
                    String label=name.getText().toString().trim();timers.start("manual-"+UUID.randomUUID(),
                        label.isEmpty()?"Кухонный таймер":label,-1,millis);
                }else{
                    if(!timerPageEditable(key)){dialog.dismiss();refresh.run();return;}
                    if(extend){
                        if(timers.remaining(key)>TimersPageRules.MAX_MILLIS-millis)throw new IllegalArgumentException();
                        timers.extend(key,millis);
                    }else timers.changeRemaining(key,millis,false);
                }
                dialog.dismiss();refresh.run();
            }catch(IllegalArgumentException ex){error.setText("Укажите время от 1 секунды до 168 часов. Минуты и секунды — от 0 до 59.");}
        }),10);showReviewDialog(dialog);
    }
}
