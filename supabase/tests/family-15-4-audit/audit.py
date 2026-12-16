"""TZ15-4A. All requests are restricted to the disposable loopback test service."""
import base64, concurrent.futures, hashlib, hmac, json, os, pathlib, subprocess, sys, threading, time, urllib.error, urllib.request, uuid
from http import server as http_server
FIXED=os.getenv("FAMILY15B_MODE")=="fixed"
ROOT=pathlib.Path(__file__).resolve().parent
OUT=pathlib.Path(os.environ["AUDIT_REPORTS"])
SRC=pathlib.Path(os.environ["AUDIT_SOURCES"])
SECRET=os.environ["CHEF_TEST_JWT_SECRET"].encode()
BASE="http://127.0.0.1:54330"
assert os.environ.get("PGHOST")=="127.0.0.1" and os.environ.get("PGDATABASE")=="postgres" and os.environ.get("PGUSER")=="postgres"
OUT.mkdir(parents=True,exist_ok=True)
report=[]
def ok(n,v=True,**proof):
    if not v: raise AssertionError(n)
    report.append(dict(case=n,result="PASS",**proof))
    print("PASS",n,flush=True)
def finding(n,**proof):
    report.append(dict(case=n,result="BLOCKER",**proof))
    print("BLOCKER",n,flush=True)
def uid(name):return str(uuid.UUID(hashlib.md5(name.encode()).hexdigest()))
def rid():return str(uuid.uuid4())
def enc(v):return base64.urlsafe_b64encode(v).rstrip(b"=").decode()
def jwt(name,session=None,expired=False):
    a=enc(b'{"alg":"HS256","typ":"JWT"}')
    claims=dict(sub=uid(name),role="authenticated",exp=int(time.time())+(-100 if expired else 900))
    if session:claims["session_id"]=session
    b=enc(json.dumps(claims,separators=(",",":")).encode())
    return a+"."+b+"."+enc(hmac.new(SECRET,(a+"."+b).encode(),hashlib.sha256).digest())
def http(path,token=None,body=None,method=None):
    assert path.startswith("/") and not path.startswith("//")
    headers={"Content-Type":"application/json"}
    if token:headers["Authorization"]="Bearer "+token
    q=urllib.request.Request(BASE+path,headers=headers,data=None if body is None else json.dumps(body).encode(),method=method)
    try:
        with urllib.request.urlopen(q,timeout=12) as r:return r.status,json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:return e.code,json.loads(e.read() or b"null")
def rpc(name,token,body=None):
    status,v=http("/rpc/"+name,token,{} if body is None else body)
    assert 200<=status<300,(name,status,v.get("code") if isinstance(v,dict) else type(v).__name__)
    return v
def error(name,token,args,code):
    st,v=http("/rpc/"+name,token,args)
    return st>=400 and isinstance(v,dict) and v.get("code")==code
def sql(q,db="postgres",worker=False):
    env=os.environ.copy()
    if worker:env.update(PGUSER="chef_push_worker",PGPASSWORD="local-test-worker-only")
    return subprocess.check_output(["psql","-XAt","-v","ON_ERROR_STOP=1","-d",db,"-c",q],env=env,text=True).strip()
def jsql(q,db="postgres"):return json.loads(sql(q,db))
def quote(x):return "'"+x.replace("'","''")+"'"
def add_users(names):
    for n in names:sql("insert into auth.users(id,email,email_confirmed_at) values("+quote(uid(n))+","+quote(n+"@example.invalid")+",now()) on conflict(id) do nothing")
def ready():
    for _ in range(60):
        try:
            if http("/")[0]==200:return
        except (OSError,ValueError):pass
        time.sleep(.5)
    raise RuntimeError("local PostgREST not ready")
class Proxy(http_server.BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def forward(self):
        if not self.path.startswith("/rest/v1/"):
            self.send_error(404);return
        path=self.path[len("/rest/v1"):]
        size=int(self.headers.get("Content-Length","0"))
        if size>1000000:self.send_error(413);return
        body=self.rfile.read(size) if size else None
        headers={"Content-Type":"application/json"}
        if self.headers.get("Authorization"):headers["Authorization"]=self.headers["Authorization"]
        q=urllib.request.Request(BASE+path,headers=headers,data=body,method=self.command)
        try:
            response=urllib.request.urlopen(q,timeout=12)
        except urllib.error.HTTPError as e:response=e
        with response:
            payload=response.read();self.send_response(response.status);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(payload)));self.end_headers();self.wfile.write(payload)
    do_GET=do_POST=forward
def clients(phase):
    env=os.environ.copy()
    for alias,name in {"a":"a","ja":"audit-ja","jb":"audit-jb","pa":"audit-pa","pb":"audit-pb"}.items():
        env["AUDIT_UID_"+alias]=uid(name);env["AUDIT_JWT_"+alias]=jwt(name)
    proxy=http_server.ThreadingHTTPServer(("127.0.0.1",54331),Proxy)
    thread=threading.Thread(target=proxy.serve_forever,daemon=True);thread.start()
    try:
        for name,cmd in [
            ("android",["java","-cp",str(SRC/"classes")+":"+str(SRC/"json.jar"),"home.gnome.chef.AndroidLive",phase]),
            ("pwa",["node",str(ROOT/"pwa-live.cjs"),phase])]:
            result=subprocess.run(cmd,env=env,text=True,capture_output=True,timeout=90)
            if result.returncode:raise RuntimeError(name+" "+phase+" "+result.stderr[-3000:])
            rows=json.loads(result.stdout.strip().splitlines()[-1])
            assert rows and all(r["result"]=="PASS" for r in rows)
            (OUT/(name+"-"+phase+".json")).write_text(json.dumps(rows,indent=2))
            ok(name+" actual adapter "+phase,checks=len(rows))
    finally:proxy.shutdown();proxy.server_close()
# Hash sorted row JSON, not raw content. Old schema projection removes only added name_version.
OLD_TABLES=["public.chef_families","public.chef_members","public.chef_shared_recipes","chef_private.invites","chef_private.notes","chef_private.deliveries","chef_private.workshop_submissions","auth.users"]
def fingerprint(db="postgres",old=False):
    tables=OLD_TABLES if old else jsql("""select json_agg(n.nspname||'.'||c.relname order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname in ('public','chef_private','auth','test')""",db)
    result={}
    for table in tables:
        expr="to_jsonb(t)-'name_version'" if old and table=="public.chef_families" else "to_jsonb(t)"
        result[table]=jsql("select json_build_object('count',count(*),'hash',md5(coalesce(string_agg(v::text,E'\\n' order by v::text),''))) from (select "+expr+" v from "+table+" t) s",db)
    return result
def dump_restore(label,old=False):
    before=fingerprint(old=old);db="audit_restore_"+label
    archive=pathlib.Path(os.environ["RUNNER_TEMP"])/(db+".dump")
    container=os.environ.get("AUDIT_PG_CONTAINER")
    tools=["docker","exec",container] if container else []
    assert not container or all(c in "0123456789abcdef" for c in container)
    with archive.open("wb") as stream:
        subprocess.run(tools+["pg_dump","-U","postgres","-d","postgres","-Fc"],stdout=stream,check=True)
    subprocess.run(["createdb",db],check=True)
    with archive.open("rb") as stream:
        subprocess.run((["docker","exec","-i",container] if container else [])+["pg_restore","-U","postgres","--exit-on-error","-d",db],stdin=stream,check=True)
    after=fingerprint(db,old=old)
    ok(label+" restore all selected counts and row hashes",before==after,tables=len(before))
    ok(label+" restore FK validated",sql("select count(*) from pg_constraint where contype='f' and not convalidated",db)=="0")
    (OUT/(label+"-restore.json")).write_text(json.dumps({"before":before,"restored":after},indent=2))
    archive.unlink()
def source_audit():
    contract=json.loads((ROOT/"contract.json").read_text())
    android=(SRC/"java/home/gnome/chef/FamilyProtocol.java").read_text()+(SRC/"java/home/gnome/chef/FamilyCloud.java").read_text()+(SRC/"AndroidActivity.java").read_text()
    pwa="".join((SRC/"pwa"/x).read_text() for x in ("family-v2.js","family-ui.js","app.js"))
    old=(SRC/"LegacyActivity.java").read_text()
    ok("old Android first family selection source", "families.optJSONObject(0)" in old)
    ok("PWA runtime loopback guard source", "Разрешён только изолированный локальный API" in pwa)
    finding("PWA pinned candidate cannot connect to non-loopback server",scope="source+transport guard",remedy="separate approved real deployment configuration and auth QA")
    inventory=jsql("""select json_agg(json_build_object('rpc',p.proname,'args',coalesce((select json_object_agg(p.proargnames[i+1],format_type(p.proargtypes[i],null)) from generate_series(0,p.pronargs-1) i),'{}'::json),'returns',pg_get_function_result(p.oid),'anon',has_function_privilege('anon',p.oid,'execute'),'authenticated',has_function_privilege('authenticated',p.oid,'execute'),'public',has_function_privilege('audit_public',p.oid,'execute')) order by p.proname) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'chef_%'""")
    by={r["rpc"]:r for r in inventory}
    for expected in contract["rpcs"]:
        n=expected["rpc"];actual=by[n]
        ok("signature "+n,actual["args"]==expected["args"] and actual["returns"]==expected["returns"] and actual["authenticated"] and not actual["anon"] and not actual["public"])
        # Some method names are assembled with a suffix; exact arguments tested in live adapters.
        if expected["android"]!="not applicable":
            stem=n.removesuffix("_v2")
            ok("Android source "+n,stem in android)
        if expected["pwa"] not in ("not implemented","not applicable","source only"):
            ok("PWA source "+n,n in pwa)
    (OUT/"rpc-inventory.json").write_text(json.dumps(inventory,indent=2))
    (OUT/"rpc-contract.json").write_text(json.dumps(contract,indent=2))
    ok("public workshop PWA not implemented at pinned source","chef_workshop_submit_v2" not in pwa)
def permissions():
    ok("all chef public/private tables RLS",sql("""select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and (n.nspname='chef_private' or n.nspname='public' and c.relname like 'chef_%') and not c.relrowsecurity""")=="0")
    ok("worker actual login no admin",sql("select current_user=session_user and current_user='chef_push_worker' and not (rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls) from pg_roles where rolname=current_user",worker=True)=="t")
    ok("worker only expected private RPCs",sql("""select count(*) from pg_proc where pronamespace in ('public'::regnamespace,'chef_private'::regnamespace) and has_function_privilege(current_user,oid,'EXECUTE')""",worker=True)==("3" if FIXED else "2"))
    ok("worker no table grants",sql("""select count(*) from pg_class where relnamespace in ('public'::regnamespace,'chef_private'::regnamespace,'auth'::regnamespace) and relkind in ('r','p','v','m') and (has_table_privilege(current_user,oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES') or has_any_column_privilege(current_user,oid,'SELECT,INSERT,UPDATE,REFERENCES'))""",worker=True)=="0")
    ok("PUBLIC and anon worker RPC denied",sql("""select not has_function_privilege('audit_public','chef_private.claim_push()','execute') and not has_function_privilege('anon','chef_private.claim_push()','execute') and not has_function_privilege('authenticated','chef_private.finish_push(uuid,uuid,text,boolean)','execute')""")=="t")
def race(calls):
    barrier=threading.Barrier(len(calls))
    def run(c):barrier.wait();return http("/rpc/"+c[0],c[1],c[2])
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(calls)) as pool:return list(pool.map(run,calls))
def scen():
    names=["audit-owner-a","audit-owner-b","audit-common","audit-outsider","audit-race","audit-ja","audit-jb","audit-pa","audit-pb"]
    add_users(names)
    a,b,c,x,r=map(jwt,names[:5])
    def create(t,n):return rpc("chef_create_family_v2",t,dict(p_name=n,p_request=rid()))
    A=create(a,"SYNTHETIC same");B=create(b,"SYNTHETIC same")
    ok("same names isolated by UUID",A!=B)
    def invite(t,f,n):return rpc("chef_invite",t,dict(p_family=f,p_email=n+"@example.invalid"))
    def join(t,i):return rpc("chef_join_v2",t,dict(p_token=i))
    def member(t,f):return any(v["id"]==f for v in rpc("chef_my_families_v2",t))
    i=invite(a,A,names[2]);i2=invite(a,A,names[2])
    ok("repeat invite replaces token",i!=i2 and rpc("chef_preview_invite_v2",c,dict(p_token=i)) is None)
    ok("pending does not confer membership",not member(c,A))
    ok("first join",join(c,i2)==A)
    ok("legacy direct list before second membership",http("/chef_families?select=id,name,owner_id",c)[1][0]["id"]==A)
    ok("legacy people before second membership",rpc("chef_people",c)["family"]==A)
    ok("second join requires accepted token",join(c,invite(b,B,names[2]))==B)
    ok("old REST rejects multi instead of first",http("/chef_families?select=id,name,owner_id",c)[1]["code"]=="55000")
    for n,args in [("chef_people",{}),("chef_inbox",{}),("chef_leave_family",{}),("chef_create_family",{"p_name":"legacy"}),("chef_join",{"p_token":rid()}),("chef_workshop_submit",{"p_request":rid(),"p_data":{"visibility":"family","editorial_consent":True,"public_consent":False,"title":"SYNTHETIC","ingredients":"x","preparation":"x"}}),("chef_workshop_personal_submit",{"p_source":rid(),"p_request":rid(),"p_data":{"visibility":"family","editorial_consent":True,"public_consent":False,"title":"SYNTHETIC","ingredients":"x","preparation":"x"}})]:
        ok("legacy ambiguous "+n,error(n,c,args,"55000"))
    ok("legacy direct filtered family also rejects",http("/chef_families?id=eq."+A,c)[1]["code"]=="55000")
    ok("outsider cannot enumerate families",http("/chef_families?select=id",x)==(200,[]))
    ok("outsider direct members empty",http("/chef_members?family_id=eq."+A,x)==(200,[]))
    ok("outsider direct recipe write denied",http("/chef_shared_recipes",x,{"family_id":A,"title":"SYNTHETIC","recipe":{}})[0]>=400)
    ok("outsider people denied",error("chef_people_v2",x,{"p_family":A},"42501"))
    ok("outsider book empty",rpc("chef_book",x,{"p_family":A})==[])
    ok("anon RPC denied",http("/rpc/chef_my_families_v2",None,{})[0]>=400)
    ok("expired JWT denied",http("/rpc/chef_my_families_v2",jwt(names[2],expired=True),{})[0]==401)
    out=race([("chef_create_family_v2",r,dict(p_name="SYNTHETIC race",p_request=rid())) for _ in range(2)])
    ok("two concurrent owner creations one succeeds",sum(200<=st<300 for st,v in out)==1 and any(isinstance(v,dict) and v.get("code")=="23505" for st,v in out))
    out=race([("chef_rename_family_v2",a,dict(p_family=A,p_name="SYNTHETIC rename "+str(k),p_version=1)) for k in range(2)])
    ok("concurrent common CAS",sorted(v["result"] for st,v in out)==["conflict","ok"])
    out=race([("chef_set_family_alias_v2",t,dict(p_family=A,p_alias="SYNTHETIC alias "+str(k),p_version=None)) for k,t in enumerate([a,c])])
    ok("two personal aliases parallel",all(v["result"]=="ok" for st,v in out))
    av=next(v for v in rpc("chef_my_families_v2",a) if v["id"]==A);cv=next(v for v in rpc("chef_my_families_v2",c) if v["id"]==A)
    ok("aliases independent",av["alias"]!=cv["alias"])
    out=race([("chef_set_family_alias_v2",c,dict(p_family=A,p_alias="SYNTHETIC alias update "+str(k),p_version=cv["alias_version"])) for k in range(2)])
    ok("concurrent same personal alias CAS",sorted(v["result"] for st,v in out)==["conflict","ok"])
    cv=next(v for v in rpc("chef_my_families_v2",c) if v["id"]==A)
    ok("reset alias",rpc("chef_reset_family_alias_v2",c,dict(p_family=A,p_version=cv["alias_version"]))["alias"] is None)
    current=next(v for v in rpc("chef_my_families_v2",c) if v["id"]==A)["alias_revision" if FIXED else "alias_version"]
    first=rpc("chef_set_family_alias_v2",c,dict(p_family=A,p_alias="SYNTHETIC temporary",p_version=current))
    rpc("chef_reset_family_alias_v2",c,dict(p_family=A,p_version=first["alias_version"]))
    stale=rpc("chef_set_family_alias_v2",c,dict(p_family=A,p_alias="SYNTHETIC stale absent editor",p_version=None))
    if FIXED:ok("alias absent-state ABA rejected",stale["result"]=="conflict" and stale["alias"] is None and stale["alias_version"] is None and stale["alias_revision"]>first["alias_revision"])
    elif stale["result"]=="ok":finding("alias absent-state ABA",expected="stale editor conflict",actual="accepted null version after create/reset",remedy="persist monotonic tombstone version")
    else:ok("alias absent-state ABA rejected")
    # Actual accept and revoke contend for same invitation row.
    token=invite(a,A,names[3]);preview=rpc("chef_preview_invite_v2",x,dict(p_token=token))
    out=race([("chef_join_v2",x,{"p_token":token}),("chef_revoke_invite",a,dict(p_family=A,p_email=names[3]+"@example.invalid",p_expires_at=preview["expires_at"]))])
    accepted=200<=out[0][0]<300
    ok("concurrent accept/revoke serial outcome",accepted==member(x,A) and (out[1][1] is False if accepted else out[1][1] is True))
    if accepted:rpc("chef_remove_member",a,{"p_family":A,"p_user":uid(names[3])})
    ok("revoked replay cannot restore membership",error("chef_join_v2",x,{"p_token":token},"42501"))
    note=rpc("chef_write_note",a,dict(p_family=A,p_title="SYNTHETIC private A",p_body="SYNTHETIC secret note"))
    def send(t,f,kind,obj,request=None):return rpc("chef_send",t,dict(p_family=f,p_to=uid(names[2]),p_kind=kind,p_id=obj,p_request=request or rid()))
    ok("cross-family object substitution denied",send(b,B,"note",note)=="missing")
    ok("send private note to common recipient",send(a,A,"note",note)=="sent")
    ok("global unread gate across owners",send(b,B,"public","1")=="busy")
    d=rpc("chef_inbox_v2",c);D=d["delivery"]
    ok("summary no private body",d["family"]==A and d["body"] is None)
    ok("exact delivery authorized body",rpc("chef_inbox_v2",c,{"p_delivery":D})["body"]=="SYNTHETIC secret note")
    ok("substituted recipient cannot see or ack",rpc("chef_inbox_v2",x,{"p_delivery":D}) is None and not rpc("chef_ack",x,{"p_delivery":D}))
    ok("ack recipient",rpc("chef_ack",c,{"p_delivery":D}))
    ok("next family allowed",send(b,B,"public","1")=="sent")
    ok("second family inbox",rpc("chef_inbox_v2",c)["family"]==B)
    rpc("chef_ack",c,{"p_delivery":rpc("chef_inbox_v2",c)["delivery"]})
    simultaneous=race([("chef_send",t,dict(p_family=f,p_to=uid(names[2]),p_kind="public",p_id="1",p_request=rid())) for t,f in [(a,A),(b,B)]])
    ok("concurrent sends across families global unread",sorted(v for st,v in simultaneous)==["busy","sent"])
    rpc("chef_ack",c,{"p_delivery":rpc("chef_inbox_v2",c)["delivery"]})
    if FIXED:
        from guarded import queue_and_membership
        queue_and_membership(A,B,names,invite,join,send,member)
        (OUT/"audit-fixture.json").write_text(json.dumps({"A":A,"B":B,"common":names[2]},indent=2))
        return
    # dedicated worker login and synthetic sessions
    sc,sx=rid(),rid();dev,dev2=rid(),rid()
    sql("insert into auth.sessions values("+quote(sc)+","+quote(uid(names[2]))+"),("+quote(sx)+","+quote(uid(names[3]))+")")
    tc,tx=jwt(names[2],sc),jwt(names[3],sx)
    token1="SYNTHETIC-token-"+rid();token2="SYNTHETIC-token-"+rid()
    ok("device bound to real synthetic session claim",rpc("chef_device",tc,{"p_device":dev,"p_token":token1}))
    st,v=http("/rpc/chef_device",tx,{"p_device":dev2,"p_token":token1})
    ok("same token cannot cross accounts",st>=400 or v is False)
    finding("device token ownership transfer requires old deregistration",actual="cross-account registration rejected",remedy="define explicit secure token reassignment and offline logout recovery; never overwrite another user's device silently")
    # Restrict worker queue to this synthetic delivery: other earlier fixtures have no active devices.
    ok("send before claim revoke",send(a,A,"public","1")=="sent")
    D=rpc("chef_inbox_v2",c)["delivery"]
    rpc("chef_remove_member",a,{"p_family":A,"p_user":uid(names[2])})
    ok("revocation before claim removes delivery",rpc("chef_inbox_v2",c,{"p_delivery":D}) is None and sql("select count(*) from chef_private.claim_push()",worker=True)=="0")
    join(c,invite(a,A,names[2]))
    ok("send after rejoin",send(a,A,"public","1")=="sent")
    D=rpc("chef_inbox_v2",c)["delivery"]
    barrier=threading.Barrier(2)
    def claim(_):barrier.wait();return sql("select delivery_id::text from chef_private.claim_push()",worker=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:claims=list(pool.map(claim,range(2)))
    ok("worker concurrent claims unique",sorted(claims)==["",D])
    ok("token rotate",rpc("chef_device",tc,{"p_device":dev,"p_token":token2}))
    sql("select chef_private.finish_push("+",".join(map(quote,[D,dev,token1]))+",true)",worker=True)
    ok("stale invalid finish cannot delete rotated token",sql("select count(*) from chef_private.devices where device="+quote(dev)+" and token="+quote(token2))=="1")
    sql("select chef_private.finish_push("+",".join(map(quote,[D,dev,token1]))+",false)",worker=True)
    retry_null=sql("select retry_at is null from chef_private.push_attempts where delivery="+quote(D)+" and device="+quote(dev))
    if retry_null=="t":finding("stale successful finish marks rotated token attempt complete",expected="generation-bound finish",actual="retry_at null after old token finish",remedy="claim generation/token condition on finish; no guarantee already dispatched push can be recalled")
    else:ok("stale successful finish ignored")
    rpc("chef_remove_member",a,{"p_family":A,"p_user":uid(names[2])})
    sql("select chef_private.finish_push("+",".join(map(quote,[D,dev,token1]))+",false)",worker=True)
    ok("late finish after revoke cannot resurrect delivery",rpc("chef_inbox_v2",c,{"p_delivery":D}) is None)
    ok("remaining family access",member(c,B) and not member(c,A))
    # A legitimate handoff after old session revocation may reuse the same physical device and FCM token.
    ok("send in remaining family for token handoff",send(b,B,"public","1")=="sent")
    handoff=rpc("chef_inbox_v2",c)["delivery"]
    ok("worker claimed old account token before handoff",sql("select delivery_id::text from chef_private.claim_push()",worker=True)==handoff)
    sql("delete from auth.sessions where id="+quote(sc))
    ok("revoked session cannot register device",not rpc("chef_device",tc,{"p_device":dev,"p_token":token2}))
    ok("token safely registered to new account after old session revoked",rpc("chef_device",tx,{"p_device":dev,"p_token":token2}))
    ok("new device belongs only to new account",sql("select user_id::text from chef_private.devices where device="+quote(dev))==uid(names[3]))
    sql("select chef_private.finish_push("+",".join(map(quote,[handoff,dev,token2]))+",true)",worker=True)
    still_owned=sql("select count(*) from chef_private.devices where device="+quote(dev)+" and user_id="+quote(uid(names[3])))
    if still_owned=="0":finding("stale invalid finish deletes newly reassigned device",expected="new owner device remains",actual="new owner's registration deleted",remedy="bind finish to unique claim generation, account and session, not device/token alone")
    else:ok("stale invalid finish preserves new owner device")
    rpc("chef_device",tx,{"p_device":dev,"p_token":None})
    rpc("chef_ack",c,{"p_delivery":handoff})
    # Clear gate and verify actual multi membership remains across disabled state later in dedicated stage.
    join(c,invite(a,A,names[2]))
    (OUT/"audit-fixture.json").write_text(json.dumps({"A":A,"B":B,"common":names[2]},indent=2))
def main(phase):
    if phase=="pre":
        # Old schema includes a real legacy application submission, not an empty table.
        ready()
        data={"visibility":"family","editorial_consent":True,"public_consent":False,"title":"SYNTHETIC legacy request","ingredients":"test","preparation":"test"}
        ok("legacy submission seeded",rpc("chef_workshop_submit",jwt("a"),{"p_request":rid(),"p_data":data})["status"]=="received")
        ok("legacy actual REST list",len(http("/chef_families?select=id,name,owner_id",jwt("a"))[1])==1)
        ok("actual missing v2 PGRST202",error("chef_my_families_v2",jwt("a"),{},"PGRST202"))
        clients("pre")
        (OUT/"pre-migration.json").write_text(json.dumps(fingerprint(old=True),indent=2))
        dump_restore("before",old=True)
    elif phase=="migration":
        pre=json.loads((OUT/"pre-migration.json").read_text());post=fingerprint(old=True)
        ok("migration preserved old row counts and links",pre==post,tables=len(pre))
        ok("gate initially false",sql("select enabled from chef_private.multi_family_gate")=="f")
        ok("no unique user_id constraint",sql("select count(*) from pg_constraint where conrelid='public.chef_members'::regclass and contype='u' and pg_get_constraintdef(oid)='UNIQUE (user_id)'")=="0")
        (OUT/"post-migration.json").write_text(json.dumps(post,indent=2))
    elif phase=="live":
        ready();source_audit();permissions();scen();clients("post")
    elif phase=="restore":
        ready()
        f=json.loads((OUT/"audit-fixture.json").read_text());t=jwt(f["common"])
        before=rpc("chef_my_families_v2",t)
        ok("disabled retains both audit memberships",len(before)==2 and sql("select enabled from chef_private.multi_family_gate")=="f")
        ok("disabled retains scoped people",rpc("chef_people_v2",t,{"p_family":f["A"]})["family"]==f["A"])
        dump_restore("after")
        if FIXED:
            after=json.loads((OUT/"after-restore.json").read_text())["restored"]
            covered=["family_aliases","family_codes_v3","devices","push_attempts","deliveries"]
            ok("restore covers nonempty alias, code and stamped queue state",
               all(after["chef_private."+t]["count"]>0 for t in covered))
            ok("restored claim registration and delivery reference agree",
               sql("""select count(*) from chef_private.push_attempts a
                 join chef_private.devices t on a.device=t.device and a.registration=t.registration
                 join chef_private.deliveries d on a.delivery=d.id and t.user_id=d.recipient_id
                 where a.claim_id is not null and a.retry_at is not null""","audit_restore_after")=="1")
        ok("restored gate disabled",sql("select enabled from chef_private.multi_family_gate","audit_restore_after")=="f")
        ok("restored owner constraints",sql("select count(*) from (select owner_id from public.chef_families group by owner_id having count(*)>1) s","audit_restore_after")=="0")
    else:raise ValueError(phase)
if __name__=="__main__":
    sys.modules["audit"]=sys.modules[__name__]
    phase=sys.argv[1]
    try:main(phase)
    finally:(OUT/(phase+".json")).write_text(json.dumps(report,indent=2,ensure_ascii=False))
