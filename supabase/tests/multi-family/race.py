"""Run against ephemeral PostgreSQL only. Separate connections prove real concurrency."""
import subprocess, concurrent.futures, threading
def sql(q, check=True):
    return subprocess.run(['psql','-X','-At','-v','ON_ERROR_STOP=1','-c',q],text=True,capture_output=True,check=check)
def race(actor, queries):
    gate=threading.Barrier(len(queries))
    def run(q):
        gate.wait()
        return sql("set role authenticated; select test.actor('%s'); %s" % (actor,q),False)
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(queries)) as pool:
        return list(pool.map(run,queries))
def result(r): return r.stdout.strip().splitlines()[-1]
r=race('race',["select public.chef_create_family_v2('one',test.uid('race-1'))","select public.chef_create_family_v2('two',test.uid('race-2'))"])
assert sum(x.returncode==0 for x in r)==1,[(x.returncode,x.stderr) for x in r]
assert 'У вас уже есть своя семья' in next(x.stderr for x in r if x.returncode),r
assert result(sql("select count(*) from public.chef_families where owner_id=test.uid('race')"))=='1'
assert result(sql("select count(*) from public.chef_members where user_id=test.uid('race')"))=='1'
print('PASS simultaneous different create requests')
q="select public.chef_create_family_v2('same retry',test.uid('same-retry'))"
r=race('retry',[q,q]);assert all(x.returncode==0 for x in r) and result(r[0])==result(r[1]),r
print('PASS simultaneous identical create requests')
q="select public.chef_join_v2(test.id('B-race'))"
r=race('invite-race',[q,q]);assert all(x.returncode==0 for x in r) and result(r[0])==result(r[1]),r
assert result(sql("select count(*) from public.chef_members where user_id=test.uid('invite-race')"))=='1'
print('PASS simultaneous accept')
r=race('a',["select public.chef_rename_family_v2(test.id('A'),'rename one',3)->>'result'","select public.chef_rename_family_v2(test.id('A'),'rename two',3)->>'result'"])
assert sorted(result(x) for x in r)==['conflict','ok'],r
print('PASS simultaneous global name CAS')
r=race('a',["select public.chef_rename_family_v2(test.id('A'),'final name',4)->>'result'","select public.chef_set_family_alias_v2(test.id('B'),'parallel alias',null)->>'result'"])
assert all(x.returncode==0 and result(x)=='ok' for x in r),r
print('PASS independent name and alias changes')
