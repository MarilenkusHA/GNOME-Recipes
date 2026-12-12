"""Generate SQL only. Never connects to a server."""
from pathlib import Path
import sys
rpc="""public.chef_people(), public.chef_write_note(uuid,text,text),
public.chef_book(uuid,text,text), public.chef_send(uuid,uuid,text,text,uuid),
public.chef_inbox(uuid), public.chef_ack(uuid), public.chef_device(uuid,text)"""
if sys.argv[1:]==['disable']:
    print("revoke execute on function "+rpc+" from public,anon,authenticated;")
elif not sys.argv[1:]:
    files=sorted(Path("supabase/migrations").glob("20261212*.sql"))
    assert [f.stem.split('_',1)[1] for f in files]==['inbox','push','catalog']
    print("""set local lock_timeout='3s';
set local statement_timeout='30s';
do $pre$
begin
 if to_regclass('chef_private.catalog') is not null or
    to_regprocedure('public.chef_people()') is not null then
    raise exception 'Already installed or partial schema. Stop and compare.';
 end if;
 if not exists(select from pg_class where oid='public.chef_shared_recipes'::regclass and relrowsecurity)
 or not exists(select from pg_class where oid='public.chef_members'::regclass and relrowsecurity)
 or to_regprocedure('chef_private.is_member(uuid)') is null then
    raise exception 'Base schema mismatch';
 end if;
end $pre$;""")
    for path in files:
        print('-- '+path.name)
        for line in path.read_text().splitlines():
            if line.strip().lower() not in ('begin;','commit;'):
                print(line)
    print("""do $check$
begin
 if (select count(*) from chef_private.catalog)<>12 or
 exists(select from pg_proc where pronamespace='public'::regnamespace
 and proname in ('chef_people','chef_write_note','chef_book','chef_send','chef_inbox','chef_ack','chef_device')
 and (has_function_privilege('anon',oid,'execute') or not has_function_privilege('authenticated',oid,'execute')))
 then raise exception 'Catalog or ACL mismatch'; end if;
end $check$;""")
else:
    raise SystemExit('usage: python ops/chef087.py [disable]')
print("notify pgrst, 'reload schema';")
