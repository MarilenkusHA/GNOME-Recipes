"""15-4B positive invariants on disposable PostgreSQL + PostgREST."""
from audit import add_users, error, http, jsql, jwt, ok, quote, race, rid, rpc, sql, uid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import subprocess


def queue_and_membership(A, B, names, invite, join, send, member):
    a,b,c,x=map(jwt,names[:4])
    cname,xname=names[2:4]
    def bound(user, session, device, token):
        return rpc("chef_device",jwt(user,session),dict(p_device=device,p_token=token))
    def state(t, family=A):
        return next(v for v in rpc("chef_my_families_v2",t) if v["id"]==family)
    def args(*items):
        return ",".join(quote(x) for x in items)
    def active(device):
        return sql("select registration from chef_private.devices where device="+quote(device))
    def claim():
        value=sql("select row_to_json(t) from chef_private.claim_push_v2() t",worker=True)
        if value:
            import json
            return list(json.loads(value).values())
    def confirm(row):
        return sql("select chef_private.confirm_push_v2("+args(*row)+")",worker=True)=="t"
    def finish(row, invalid=False):
        return sql("select chef_private.finish_push_v2("+args(*row)+","+str(invalid).lower()+")",worker=True)=="t"
    def pending(row):
        return jsql("select to_jsonb(a) from chef_private.push_attempts a where (delivery,device)=("+args(*row[:2])+")")
    def next_delivery(f=A, owner=a):
        ok("enqueue isolated delivery",send(owner,f,"public","1")=="sent")
        return rpc("chef_inbox_v2",c)["delivery"]
    def remove():
        rpc("chef_remove_member",a,dict(p_family=A,p_user=uid(cname)))
    def ack(d):
        return rpc("chef_ack",c,dict(p_delivery=d))
    def old_acl(role):
        return sql("select count(*) from pg_proc where pronamespace='chef_private'::regnamespace and "
                   "proname in ('claim_push','finish_push','claim_push_v2','confirm_push_v2','finish_push_v2') "
                   "and has_function_privilege("+quote(role)+",oid,'execute')")
    for role in ("audit_public","anon","authenticated"):
        ok(role+" has no old or new push execution",old_acl(role)=="0")
    ok("worker has exactly three guarded functions",old_acl("chef_push_worker")=="3")
    for signature in ("claim_push()", "finish_push(gen_random_uuid(),gen_random_uuid(),'synthetic',false)"):
        result=subprocess.run(["psql","-XAt","-v","ON_ERROR_STOP=1","-c","select chef_private."+signature],
                              text=True,capture_output=True)
        ok("legacy owner path fails closed: "+signature.split("(")[0],
           result.returncode!=0 and "upgrade required" in result.stderr)

    ver=state(c)["alias_revision"]
    reset=rpc("chef_reset_family_alias_v2",c,dict(p_family=A,p_version=ver))
    ok("no-op reset returns unchanged tombstone",reset==dict(result="ok",alias=None,alias_version=None,alias_revision=ver))
    ok("legacy NULL reset conflicts",rpc("chef_reset_family_alias_v2",c,dict(p_family=A,p_version=None))["result"]=="conflict")
    label=rpc("chef_set_family_alias_v2",c,dict(p_family=A,p_alias="SYNTHETIC private alias",p_version=ver))
    ok("author reads new version; owner sees own distinct alias",state(c)["alias_revision"]==label["alias_revision"] and state(a)["alias"]!=label["alias"])
    ok("member cannot rename shared family",error("chef_rename_family_v2",c,dict(p_family=A,p_name="Denied",p_version=1),"42501"))
    rpc("chef_leave_family_v2",c,dict(p_family=A))
    ok("alias no longer readable after leave",not member(c,A))
    join(c,invite(a,A,cname))
    after=state(c)
    ok("rejoin preserves only newer tombstone",after["alias"] is None and after["alias_revision"]>label["alias_revision"])
    ok("old saved alias rejected after rejoin",rpc("chef_set_family_alias_v2",c,dict(p_family=A,p_alias="old",p_version=label["alias_revision"]))["result"]=="conflict")
    before=state(c)["alias_revision"]
    out=race([("chef_set_family_alias_v2",c,dict(p_family=A,p_alias="New "+str(k),p_version=before)) for k in range(2)])
    ok("post-rejoin CAS still serializes",sorted(v["result"] for _,v in out)==["conflict","ok"])

    sc,sx,sc2=rid(),rid(),rid()
    sql("insert into auth.sessions values("+args(sc,uid(cname))+"),("+args(sx,uid(xname))+"),("+args(sc2,uid(cname))+")")
    dev,other=rid(),rid()
    t1,t2="SYNTHETIC-token-"+rid(),"SYNTHETIC-token-"+rid()
    ok("authorized original registration",bound(cname,sc,dev,t1))
    first=active(dev)
    ok("retry on lost registration response keeps generation",bound(cname,sc,dev,t1) and active(dev)==first)
    ok("different live session cannot remove original",not bound(cname,sc2,dev,None))
    ok("different live account cannot acquire by device ID",not bound(xname,sx,dev,t2))
    ok("different live account cannot acquire by token",not bound(xname,sx,other,t1))
    ok("same live account cannot silently move token to a new device",not bound(cname,sc,other,t1))
    D=next_delivery()
    remove()
    ok("exclusion before claim",claim() is None and not ack(D))
    join(c,invite(a,A,cname))
    D=next_delivery()
    barrier=Barrier(2)
    def same(_):
        barrier.wait()
        return claim()
    with ThreadPoolExecutor(max_workers=2) as pool:
        rows=[r for r in pool.map(same,range(2)) if r]
    ok("two concurrent workers: exactly one live claim",len(rows)==1 and rows[0][0]==D)
    old=rows[0]
    ok("original claim still authorized",confirm(old))
    ok("rotation creates fresh registration",bound(cname,sc,dev,t2) and active(dev)!=first)
    new=claim()
    ok("fresh claim after token rotation",new is not None and new[0]==D and new[3]!=old[3] and new[4]!=old[4])
    snapshot=pending(new)
    ok("old successful and invalid receipts do not modify new attempt/retry/device",
       not finish(old) and not finish(old,True) and pending(new)==snapshot and active(dev)==new[4] and not confirm(old))
    sql("update chef_private.push_attempts set retry_at=now()-interval '1 second' where delivery="+quote(D))
    newer=claim()
    ok("retry uses new claim in same registration",newer is not None and newer[3]!=new[3] and newer[4]==new[4])
    snapshot=pending(newer)
    ok("late receipt on previous retry does not modify current retry",not finish(new) and not finish(new,True) and pending(newer)==snapshot)
    ok("current success accepted once",confirm(newer) and finish(newer) and not finish(newer) and claim() is None)
    ok("first acknowledged",ack(D))
    D=next_delivery()
    reading=claim()
    ok("read after claim cancels authorization",reading is not None and confirm(reading) and ack(D) and not confirm(reading) and not finish(reading,True))
    D=next_delivery()
    revoked=claim()
    ok("claim before exclusion",revoked is not None and confirm(revoked))
    remove()
    ok("exclusion after claim cancels send/finish and access",
       not confirm(revoked) and not finish(revoked,True) and rpc("chef_inbox_v2",c,dict(p_delivery=D)) is None and active(dev)==revoked[4])
    D=next_delivery(B,b)
    switch=claim()
    ok("claim original account before handoff",switch is not None and switch[0]==D)
    sql("delete from auth.sessions where id="+quote(sc))
    ok("revoked old session blocked even before next owner",not bound(cname,sc,dev,t2))
    ok("authorized new account may reuse same token after verified revocation",bound(xname,sx,dev,t2))
    switched=active(dev)
    ok("same token handoff still assigns new generation",switched!=switch[4] and not confirm(switch) and not finish(switch,True) and active(dev)==switched)
    ok("old account cannot deregister new owner",not bound(cname,sc2,dev,None) and active(dev)==switched)
    ok("original session deregisters idempotently",bound(xname,sx,dev,None) and bound(xname,sx,dev,None))
    competing=race([("chef_device",jwt(n,s),dict(p_device=dev,p_token=t2)) for n,s in [(cname,sc2),(xname,sx)]])
    ok("parallel rebind after explicit release has one owner",competing.count((200,True))==1 and competing.count((200,False))==1)
    if competing[1][1]:
        ok("explicit logout releases registration",bound(xname,sx,dev,None) and bound(cname,sc2,dev,t2))
    ok("ack existing delivery on new session",ack(D))
    D=next_delivery(B,b)
    invalid=claim()
    ok("current FCM invalid receipt deletes only matching registration",invalid is not None and finish(invalid,True) and not active(dev))
    ok("invalid response cannot delete later same-session re-registration",
       bound(cname,sc2,dev,t2) and not finish(invalid,True) and bool(active(dev)))
    ack(D)
    bound(cname,sc2,dev,None)
    join(c,invite(a,A,cname))
    ok("other family preserved throughout",member(c,B) and member(c,A))
