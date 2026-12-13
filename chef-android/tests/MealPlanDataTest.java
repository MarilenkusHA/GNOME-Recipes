package home.gnome.chef;

import java.util.*;

public final class MealPlanDataTest {
    private static int assertions=0;
    private static void check(boolean value,String label){assertions++;if(!value)throw new AssertionError(label);}
    private static MealPlanData.Entry e(String uid,String source,String date,int recipe,int prepared,int consumed){
        return new MealPlanData.Entry(uid,source,date,recipe,prepared,consumed);
    }
    private static final class Row {
        final String source,week,date,name,amount;final boolean checked;
        Row(String source,String week,String date,String name,String amount,boolean checked){this.source=source;this.week=week;this.date=date;this.name=name;this.amount=amount;this.checked=checked;}
        MealPlanData.ShoppingKey key(){return new MealPlanData.ShoppingKey(source,week,date);}
    }
    public static void main(String[] args){
        MealPlanData.Entry root=e("root","","2026-12-14",1,8,4);
        MealPlanData.Entry other=e("other","","2026-12-14",2,4,4);
        MealPlanData.Entry leftover=e("left","root","2026-12-21",1,4,4);
        List<MealPlanData.Entry> old=Arrays.asList(root,other);
        check(MealPlanData.validate(old,leftover).isEmpty(),"cross-week allocation");
        List<MealPlanData.Entry> all=MealPlanData.replace(old,"",leftover,x->x.uid);
        check(all.size()==3&&all.contains(other)&&old.size()==2,"add multiple dishes without mutating storage");
        check(MealPlanData.allocated(all,"root","")==4,"linked allocation");
        check(MealPlanData.validate(all,e("copy","root","2026-12-22",1,1,1)).length()>0,"over-allocation rejected");
        check(MealPlanData.validate(all,e("left","root","2026-12-21",1,4,4)).isEmpty(),"edit excludes old allocation");
        check(!MealPlanData.validate(all,e("root","","2026-12-14",1,7,4)).isEmpty(),"source shrink rejected");
        check(!MealPlanData.validate(all,e("root","","2026-12-22",1,8,4)).isEmpty(),"source move after serving rejected");
        check(!MealPlanData.validate(all,e("left","root","2026-12-13",1,4,4)).isEmpty(),"serving before preparation rejected");
        check(!MealPlanData.validate(all,e("left","missing","2026-12-21",1,4,4)).isEmpty(),"orphan rejected");
        check(!MealPlanData.validate(all,e("left","root","2026-12-21",2,4,4)).isEmpty(),"recipe mismatch rejected");
        check(!MealPlanData.validate(all,e("root","","",1,8,4)).isEmpty(),"source cannot become undated with links");
        check(MealPlanData.validate(all,e("idea","","",3,2,2)).isEmpty(),"undated legacy idea");
        check(MealPlanData.validate(all,e("repeat","","2026-12-21",1,4,4)).isEmpty(),"independent repeat cooking");
        List<MealPlanData.Entry> moved=MealPlanData.replace(all,"left",e("left","root","2026-12-22",1,4,4),x->x.uid);
        check(moved.size()==3&&MealPlanData.find(moved,"left").date.equals("2026-12-22"),"move stable UID");
        List<MealPlanData.Entry> removed=MealPlanData.replace(moved,"left",null,x->x.uid);
        check(removed.size()==2&&MealPlanData.find(removed,"root")==root,"delete only selected entry");
        check(MealPlanData.allocated(removed,"root","")==0,"release allocation");
        check(MealPlanData.validate(removed,e("root","","2026-12-23",1,8,4)).isEmpty(),"source move after releasing links");
        List<String> unknown=Arrays.asList("legacy","unknown",null);
        check(MealPlanData.replace(unknown,"legacy","new",x->x==null?"":x).equals(Arrays.asList("unknown",null,"new")),"preserve unknown records");
        Row manual=new Row("","","","Молоко","1 л",true);
        Row independent=new Row("3:0","","","Мука","200 г",true);
        Row previous=new Row("1:plan:root:0","2026-12-14","2026-12-14","Мука","800 г",true);
        Row previousOther=new Row("2:plan:other:0","2026-12-14","2026-12-15","Масло","100 г",false);
        Row legacy=new Row("9:plan:legacy:0","2026-12-14","","Соль","по вкусу",true);
        Row generated=new Row("1:plan:root:0","2026-12-14","2026-12-14","Мука","800 г",true);
        List<Row> before=Arrays.asList(manual,independent,previous,previousOther,legacy);
        Set<String> uids=Collections.singleton("root");
        List<Row> first=MealPlanData.reconcile(before,Arrays.asList(generated,generated),uids,"2026-12-14","2026-12-14",Row::key);
        check(first.size()==5&&first.contains(manual)&&first.contains(independent)&&first.contains(previousOther)&&first.contains(legacy),"day scope, dedup and manual preservation");
        check(MealPlanData.reconcile(first,Collections.singletonList(generated),uids,"2026-12-14","2026-12-14",Row::key).equals(first),"idempotent repeat");
        List<Row> week=MealPlanData.reconcile(first,Collections.singletonList(generated),uids,"2026-12-14","",Row::key);
        check(week.size()==3&&week.contains(manual)&&week.contains(independent),"week scope removes stale generated only");
        Row movedRow=new Row("1:plan:root:0","2026-12-21","2026-12-21","Мука","800 г",true);
        List<Row> otherWeek=MealPlanData.reconcile(week,Collections.singletonList(movedRow),uids,"2026-12-21","",Row::key);
        check(otherWeek.size()==3&&otherWeek.contains(movedRow)&&!otherWeek.contains(generated),"stable source across weeks");
        check(MealPlanData.keepChecked(true,"Мука","800 г","Мука","800 г"),"unchanged check survives");
        check(!MealPlanData.keepChecked(true,"Мука","800 г","Мука","900 г"),"changed quantity requires confirmation");
        check(!MealPlanData.keepChecked(true,"Мука","800 г","Крахмал","800 г"),"changed product requires confirmation");
        check(MealPlanData.amount("100 г",8,true).equals("800 г"),"prepared amount not consumed");
        check(MealPlanData.amount("100 г",20,true).equals("2000 г"),"large portion scaling");
        check(MealPlanData.amount("по вкусу",8,true).equals("по вкусу"),"to taste retained");
        check(MealPlanData.amount("1 шт.",8,false).equals("1 шт."),"non-scalable retained");
        List<MealPlanData.Need> needs=Arrays.asList(new MealPlanData.Need("flour","Мука","1 кг"),new MealPlanData.Need("flour","Мука","200 г"),new MealPlanData.Need("flour","Мука","100 мл"),new MealPlanData.Need("","Мука","100 г"),new MealPlanData.Need("salt","Соль","по вкусу"));
        List<MealPlanData.Need> totals=MealPlanData.totals(needs);
        check(totals.size()==4&&totals.stream().anyMatch(n->n.product.equals("flour")&&n.amount.equals("1200 г")),"compatible units and explicit product identity");
        check(totals.stream().anyMatch(n->n.product.equals("flour")&&n.amount.equals("100 мл")),"incompatible units separate");
        check(totals.stream().anyMatch(n->n.product.isEmpty()&&n.amount.equals("100 г")),"unknown identity separate");
        MealPlanData.Entry timedRoot=new MealPlanData.Entry("timed","","2026-12-14",1,8,4,19*60);
        MealPlanData.Entry early=new MealPlanData.Entry("early","timed","2026-12-14",1,4,4,18*60);
        check(!MealPlanData.validate(Collections.singletonList(timedRoot),early).isEmpty(),"same-day use before preparation rejected");
        MealPlanData.Entry later=new MealPlanData.Entry("later","timed","2026-12-14",1,4,4,20*60);
        check(MealPlanData.validate(Collections.singletonList(timedRoot),later).isEmpty(),"same-day use after preparation");
        check(!MealPlanData.validate(Arrays.asList(timedRoot,later),new MealPlanData.Entry("timed","","2026-12-14",1,8,4,21*60)).isEmpty(),"source time change cannot invalidate serving");
        check(MealPlanData.canResume("planned-1","planned-1"),"resume same planned session");
        check(!MealPlanData.canResume("planned-2","planned-1"),"different preparation cannot resume old session");
        check(!MealPlanData.canResume("planned-2",""),"independent cooking session is not reused");
        check(MealPlanData.amount("≈ 100 г",2,true).equals("≈ 200 г"),"approximate quantity scaling");
        Row obsolete=new Row("1:plan:root:8","2026-12-14","2026-12-14","Старая начинка","100 г",true);
        List<Row> movedChanged=MealPlanData.reconcile(Arrays.asList(manual,previous,obsolete),Collections.singletonList(movedRow),uids,"2026-12-21","2026-12-21",Row::key);
        check(movedChanged.size()==2&&movedChanged.contains(manual)&&movedChanged.contains(movedRow),"moved UID removes stale ingredient indices across weeks");
        check(MealPlanData.validate(removed,e("root","","",1,8,4)).isEmpty(),"return unlinked preparation to ideas");
        System.out.println("PASS MealPlanData ("+assertions+" assertions)");
    }
}
