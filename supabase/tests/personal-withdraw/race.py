#!/usr/bin/env python3
"""Real concurrent transactions against a disposable PostgreSQL instance."""
import json, os, subprocess, time

def sql(q, name="chef-test"):
    env=dict(os.environ, PGAPPNAME=name)
    return subprocess.check_output(["psql","-XqAt","-v","ON_ERROR_STOP=1","-c",q],env=env,text=True).strip()

def actor(a,q):
    return "set role authenticated; select test.actor('%s'); %s" % (a,q)

def last(q):
    return sql(q).splitlines()[-1]

def prepare(n, visibility="family"):
    return last(actor("a", "insert into test.saved(name,id) values('%s',(public.chef_workshop_personal_submit(test.uid('%s'),test.uid('%s'),test.data('%s'))->>'id')::uuid); select test.sub('%s')" % (n,n,n,visibility,n)))

def preview(n):
    sql(actor("a","update test.saved set version=public.chef_workshop_personal_preview(test.uid('%s'))->'version' where name='%s'"%(n,n)))

def concurrent(holder, waiter):
    # Wait until holder has executed its writes and is sleeping with locks held.
    env=dict(os.environ, PGAPPNAME="chef-holder")
    a=subprocess.Popen(["psql","-XqAt","-v","ON_ERROR_STOP=1","-c","begin; "+holder+"; select pg_sleep(6); commit;"],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    b=None
    try:
        until=time.monotonic()+15
        while time.monotonic()<until:
            if a.poll() is not None: raise AssertionError("holder exited: "+str(a.communicate()))
            if sql("select count(*) from pg_stat_activity where application_name='chef-holder' and wait_event='PgSleep'")=="1": break
            time.sleep(.1)
        else: raise AssertionError("holder never reached lock barrier")
        b=subprocess.Popen(["psql","-XqAt","-v","ON_ERROR_STOP=1","-c",waiter],env=dict(os.environ,PGAPPNAME="chef-waiter"),stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        until=time.monotonic()+4
        while time.monotonic()<until:
            if sql("select count(*) from pg_stat_activity where application_name='chef-waiter' and wait_event_type='Lock'")=="1": break
            if b.poll() is not None: raise AssertionError("waiter did not block: "+str(b.communicate()))
            time.sleep(.1)
        else: raise AssertionError("no concurrent lock observed")
        out,err=b.communicate(timeout=20)
        assert b.returncode==0,(out,err)
        ao,ae=a.communicate(timeout=10)
        assert a.returncode==0,(ao,ae)
        return out.strip().splitlines()[-1]
    finally:
        for p in (a,b):
            if p is not None and p.poll() is None: p.kill();p.wait()

def confirm(n):
    return "select public.chef_workshop_personal_confirm(test.uid('%s'),test.version('%s'))"%(n,n)

def stamp(n):
    return "((public.chef_workshop_panel('all',0,test.sub('%s'))->'items'->0)->>'updated_at')::timestamptz"%n

# Publication wins: editor marks ready and publishes under its existing row
# lock while author has a preview of the earlier unready review.
n="race-publish"
prepare(n)
assert last(actor("editor","select public.chef_workshop_review(test.sub('%s'),'review')"%n))=="t"
preview(n)
holder=actor("editor","select test.ok(public.chef_workshop_panel_action(test.sub('%s'),%s,'mark_ready','','ready'),'race ready'); select test.ok(public.chef_workshop_publish_family(test.sub('%s'),%s,test.package()),'race publish')"%(n,stamp(n),n,stamp(n)))
result=json.loads(concurrent(holder,actor("a",confirm(n))))
assert result["result"]=="conflict" and result["items"][0]["status"]=="published",result
preview(n)
result=json.loads(last(actor("a",confirm(n))))
assert result["result"]=="confirmed" and result["withdrawn_ids"]==[],result
print("PASS concurrent publication wins; stale withdrawal conflicts and publication survives")

# Withdrawal wins: editor opens unready draft, then tries to change it while
# author holds the row lock. After commit the old operation must fail.
n="race-withdraw"
prepare(n)
assert last(actor("editor","select public.chef_workshop_review(test.sub('%s'),'review')"%n))=="t"
preview(n)
sql(actor("editor","update test.saved set stamp=%s where name='%s'"%(stamp(n),n)))
waiter=actor("editor","select public.chef_workshop_panel_action(test.sub('%s'),(select stamp from test.saved where name='%s'),'mark_ready','','late')"%(n,n))
assert concurrent(actor("a","select test.ok(("+confirm(n).removeprefix("select ")+")->>'result'='confirmed','race withdrawal')"),waiter)=="f"
assert last(actor("editor","select public.chef_workshop_publish_family(test.sub('%s'),(select stamp from test.saved where name='%s'),test.package())"%(n,n)))=="f"
print("PASS concurrent withdrawal wins; stale editor and publication denied")

# New submission wins source lock: old version must conflict, not omit it.
n="race-submit"
prepare(n,"public")
preview(n)
holder=actor("a","select public.chef_workshop_personal_submit(test.uid('%s'),test.uid('race-new-request'),test.data())"%n)
result=json.loads(concurrent(holder,actor("a",confirm(n))))
assert result["result"]=="conflict" and len(result["items"])==2,result
preview(n)
result=json.loads(last(actor("a",confirm(n))))
assert len(result["withdrawn_ids"])==2,result
print("PASS concurrent submission changes version; reconfirm withdraws both")
