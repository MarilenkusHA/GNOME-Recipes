"""Isolated test connections only; credentials are fixed synthetic strings."""
import json
import os
from pathlib import Path
import uuid
import psycopg

assert (os.environ["PGHOST"],os.environ["PGUSER"],os.environ["PGDATABASE"]) == ("127.0.0.1","postgres","postgres")
assert os.environ["CHEF_TEST_JWT_SECRET"]=="local-isolated-secret-not-production-20261214"


def connect(worker=False):
    return psycopg.connect(host="127.0.0.1",port=int(os.environ["PGPORT"]),
                           user="chef_push_worker" if worker else "postgres",
                           password="local-test-worker-only" if worker else "local-test-only",
                           dbname="postgres",autocommit=True)


def check(report,title,value):
    if not value:
        raise AssertionError(title)
    report.append({"case":title,"result":"PASS"})
    print("PASS",title,flush=True)


def save(name,report):
    (Path(os.environ["AUDIT_REPORTS"])/(name+".json")).write_text(json.dumps(report,indent=2))


class Fixture:
    def __init__(self,db):
        self.db=db
        self.owner,self.recipient,self.session,self.device=[uuid.uuid4() for _ in range(4)]
        self.token="SYNTHETIC-"+str(uuid.uuid4())
        for role,u in (("owner",self.owner),("member",self.recipient)):
            db.execute("insert into auth.users(id,email,email_confirmed_at) values(%s,%s,now())",(u,f"{role}.{u}@example.invalid"))
        db.execute("insert into auth.sessions values(%s,%s)",(self.session,self.recipient))
        self.actor(self.owner)
        self.family=db.execute("select public.chef_create_family_v2('Synthetic queue',%s)",(uuid.uuid4(),)).fetchone()[0]
        db.execute("insert into public.chef_members(family_id,user_id,role) values(%s,%s,'member')",(self.family,self.recipient))
        self.actor(self.recipient,self.session)
        assert db.execute("select public.chef_device(%s,%s)",(self.device,self.token)).fetchone()==(True,)

    def actor(self,who,session=None):
        self.db.execute("select set_config('request.jwt.claim.sub',%s,false)",(str(who),))
        self.db.execute("select set_config('request.jwt.claims',%s,false)",
                        (json.dumps({"sub":str(who),"session_id":str(session) if session else None}),))

    def delivery(self):
        self.actor(self.owner)
        assert self.db.execute("select public.chef_send(%s,%s,'public','1',%s)",
                               (self.family,self.recipient,uuid.uuid4())).fetchone()==("sent",)
        return self.db.execute("select id from chef_private.deliveries where family_id=%s and read_at is null",(self.family,)).fetchone()[0]

    def clean(self):
        self.db.execute("delete from public.chef_families where id=%s",(self.family,))
        self.db.execute("delete from auth.users where id in (%s,%s)",(self.owner,self.recipient))
