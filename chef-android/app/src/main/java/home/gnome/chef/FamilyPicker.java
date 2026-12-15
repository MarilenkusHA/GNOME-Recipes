package home.gnome.chef;

import android.app.Dialog;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import org.json.*;

/** One reusable family list. Selection and management have separate touch targets. */
final class FamilyPicker {
    interface Pick {void run(JSONObject family);}
    static int dp(Context c,int n){return Math.round(n*c.getResources().getDisplayMetrics().density);}
    static int dialogHeight(Context c){return Math.max(dp(c,210),Math.min(dp(c,620),c.getResources().getDisplayMetrics().heightPixels-dp(c,80)));}
    static GradientDrawable bg(Context c,int color,int stroke){
        GradientDrawable g=new GradientDrawable();g.setColor(color);g.setCornerRadius(dp(c,12));g.setStroke(dp(c,2),stroke);return g;
    }
    static TextView action(Context c,String label,Runnable task){
        TextView t=new TextView(c);t.setText(label);t.setTextColor(0xff46331f);t.setTextSize(15);t.setGravity(Gravity.CENTER);
        t.setMinHeight(dp(c,48));t.setPadding(dp(c,8),dp(c,5),dp(c,8),dp(c,5));t.setBackground(bg(c,0xfff5e5c4,0xffc7a46c));
        t.setOnClickListener(v->task.run());return t;
    }
    static void gap(LinearLayout parent,View view,int n){LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(parent.getContext(),n);parent.addView(view,lp);}
    static Dialog show(Context c,JSONArray rows,JSONArray invites,String selected,boolean create,boolean join,Pick pick,Pick manage,Pick preview,Runnable onCreate,Runnable onJoin,Runnable backup,Runnable logout){
        Dialog d=new Dialog(c);d.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout root=new LinearLayout(c);root.setOrientation(1);root.setPadding(dp(c,12),dp(c,12),dp(c,12),dp(c,12));int card=c.getResources().getIdentifier("chef087_card","drawable",c.getPackageName());if(card!=0)root.setBackgroundResource(card);else root.setBackground(bg(c,0xfff7edd6,0xffbf984f));
        TextView title=new TextView(c);title.setText(rows.length()>1?"Мои семьи":rows.length()==1?"Моя семья":"Семья");title.setGravity(Gravity.CENTER);title.setTextSize(23);title.setTypeface(Typeface.SERIF,Typeface.BOLD);title.setTextColor(0xff594026);gap(root,title,0);
        ScrollView scroll=new ScrollView(c);LinearLayout list=new LinearLayout(c);list.setOrientation(1);scroll.addView(list);
        for(int i=0;i<rows.length();i++){
            JSONObject f=rows.optJSONObject(i);if(f==null)continue;String id=f.optString("id"),label=FamilyCloud.label(f),common=f.optString("name");
            boolean own="owner".equals(f.optString("role"));String role=own?"Моя семья":"Я участвую";
            int duplicate=0;for(int j=0;j<rows.length();j++)if(label.equals(FamilyCloud.label(rows.optJSONObject(j))))duplicate++;
            String detail=role+(f.has("member_count")?" · Участников: "+f.optInt("member_count"):"");
            if(!label.equals(common))detail+="\nОбщее название: "+common;
            if(duplicate>1)detail+="\nВладелец: "+f.optString("owner_name","Участник")+" · "+id.substring(0,6);
            LinearLayout row=new LinearLayout(c);row.setOrientation(0);row.setGravity(Gravity.CENTER_VERTICAL);row.setBackground(bg(c,id.equals(selected)?0xffe1e6c6:0xfffff6e5,0xffc7a46c));
            TextView select=new TextView(c);select.setText((id.equals(selected)?"✓ ":"")+label+"\n"+detail);select.setTextColor(0xff46331f);select.setTextSize(15);select.setMinHeight(dp(c,48));select.setPadding(dp(c,10),dp(c,8),dp(c,6),dp(c,8));select.setOnClickListener(v->{d.dismiss();pick.run(f);});
            row.addView(select,new LinearLayout.LayoutParams(0,-2,1));
            if(manage!=null){TextView gear=action(c,"⋯",()->{d.dismiss();manage.run(f);});gear.setContentDescription("Управление семьёй "+label);row.addView(gear,new LinearLayout.LayoutParams(dp(c,48),-2));}gap(list,row,6);
        }
        if(rows.length()==0){TextView empty=new TextView(c);empty.setText("Вы пока не состоите в семье");empty.setTextColor(0xff46331f);gap(list,empty,8);}
        if(invites.length()>0){TextView label=new TextView(c);label.setText("Приглашения");label.setTextColor(0xff626e39);label.setTypeface(Typeface.DEFAULT,Typeface.BOLD);gap(list,label,10);}
        for(int i=0;i<invites.length();i++){JSONObject invite=invites.optJSONObject(i);if(invite!=null)gap(list,action(c,invite.optString("name")+" · приглашение",()->{d.dismiss();preview.run(invite);}),6);}
        root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        if(create||join){LinearLayout commands=new LinearLayout(c);commands.setOrientation(0);
            if(create)commands.addView(action(c,"Создать семью",()->{d.dismiss();onCreate.run();}),new LinearLayout.LayoutParams(0,-2,1));
            if(join)commands.addView(action(c,"Присоединиться к семье",()->{d.dismiss();onJoin.run();}),new LinearLayout.LayoutParams(0,-2,1));
            gap(root,commands,6);
        }
        LinearLayout footer=new LinearLayout(c);footer.setOrientation(0);
        if(backup!=null){TextView b=action(c,"Копия",()->{d.dismiss();backup.run();});b.setContentDescription("Создать облачную копию");footer.addView(b,new LinearLayout.LayoutParams(0,-2,1));}
        if(logout!=null){TextView l=action(c,"Выйти",()->{d.dismiss();logout.run();});l.setContentDescription("Выйти из аккаунта");footer.addView(l,new LinearLayout.LayoutParams(0,-2,1));}
        footer.addView(action(c,"Закрыть",d::dismiss),new LinearLayout.LayoutParams(0,-2,1));gap(root,footer,6);
        d.setContentView(root);if(d.getWindow()!=null){d.getWindow().setBackgroundDrawableResource(android.R.color.transparent);d.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);}
        return d;
    }
}
