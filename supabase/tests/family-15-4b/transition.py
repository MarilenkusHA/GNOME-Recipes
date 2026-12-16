import os
import subprocess
import sys
import uuid
from db_fixture import Fixture, check, connect, save

report=[]
ok=lambda n,v:check(report,n,v)
cmd=["psql","-X","-v","ON_ERROR_STOP=1","-f",sys.argv[1]]
tables=("public.chef_families","public.chef_members","chef_private.family_aliases",
        "chef_private.family_codes_v3","chef_private.deliveries","chef_private.devices","chef_private.push_attempts")
projection="to_jsonb(t)-'registration'-'claim_id'"


def snapshot(db):
    return {t:db.execute(f"select count(*),md5(coalesce(string_agg(v::text, E'\\n' order by v::text),'')) "
                         f"from (select {projection} v from {t} t) q").fetchone() for t in tables}


with connect() as db,connect(worker=True) as old:
    f=Fixture(db)
    f.actor(f.owner)
    assert db.execute("select length(public.chef_family_code_v3(%s))",(f.family,)).fetchone()==(14,)
    prior=db.execute("select public.chef_set_family_alias_v2(%s,'Synthetic existing',null)",(f.family,)).fetchone()[0]
    assert prior["result"]=="ok"
    d=f.delivery()
    ok("old worker had one outstanding attempt at cutover",
       old.execute("select delivery_id from chef_private.claim_push()").fetchone()==(d,))
    before=snapshot(db)
    old.execute("select pg_advisory_lock(871209001)")
    denied=subprocess.run(cmd,capture_output=True,text=True)
    ok("upgrade aborts with old worker active, no schema/data change",
       denied.returncode!=0 and "push worker active" in denied.stderr and snapshot(db)==before)
    old.execute("select pg_advisory_unlock(871209001)")
    subprocess.run(cmd,check=True)
    ok("forward migration preserves all prior row counts and projected hashes",snapshot(db)==before)
    ok("previous outstanding retry not pulled forward",old.execute("select count(*) from chef_private.claim_push_v2()").fetchone()==(0,))
    ok("no unstamped prior claim can be confirmed",
       old.execute("select chef_private.confirm_push_v2(%s,%s,%s,%s,%s)",
                   (d,f.device,f.token,uuid.uuid4(),uuid.uuid4())).fetchone()==(False,))
    db.execute("update chef_private.push_attempts set retry_at=now()-interval '1 second' where delivery=%s",(d,))
    fresh=old.execute("select * from chef_private.claim_push_v2()").fetchone()
    ok("prior pending row retries under new generation",fresh is not None and fresh[0]==d and all(fresh[3:]))
    f.clean()
    report[-1]["tables"]={t:before[t][0] for t in before}
save("transition",report)
