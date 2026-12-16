"""Install only synthetic nonempty examples ahead of the backup rehearsal."""
from db_fixture import Fixture, connect

with connect() as db,connect(worker=True) as worker:
    f=Fixture(db)
    f.actor(f.owner)
    assert db.execute("select length(public.chef_family_code_v3(%s))",(f.family,)).fetchone()==(14,)
    v=db.execute("select public.chef_set_family_alias_v2(%s,'Synthetic retained',null)",(f.family,)).fetchone()[0]
    assert v["result"]=="ok"
    delivery=f.delivery()
    row=worker.execute("select * from chef_private.claim_push_v2()").fetchone()
    assert row and row[0]==delivery
    assert worker.execute("select chef_private.confirm_push_v2(%s,%s,%s,%s,%s)",row).fetchone()==(True,)
