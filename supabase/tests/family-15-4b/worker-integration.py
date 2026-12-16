"""Real worker connections; provider is an in-process fake, never HTTP/FCM."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Event
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[3]/"server"))
import push
from db_fixture import Fixture, check, connect, save

report=[]
ok=lambda n,v:check(report,n,v)


class Response:
    def __init__(self,status,body):
        self.status_code=status
        self.body=body

    def json(self):
        return self.body


with connect() as db,connect(worker=True) as worker,connect(worker=True) as parallel:
    push.verify(worker)
    ok("Python preflight verifies actual restricted login",True)
    f=Fixture(db)
    d=f.delivery()
    def attempt():
        return db.execute("select attempts,retry_at is not null from chef_private.push_attempts where delivery=%s",(d,)).fetchone()
    def due():
        db.execute("update chef_private.push_attempts set retry_at=now()-interval '1 second' where delivery=%s",(d,))
    def fail(_url,**_):
        raise TimeoutError("synthetic transport")
    try:
        push.run_batch(worker,fail,"isolated")
    except TimeoutError:
        ok("network failure leaves retry scheduled",attempt()==(1,True))
    else:
        raise AssertionError("network failure not propagated")
    due()
    try:
        push.run_batch(worker,lambda *_a,**_k:Response(503,{}),"isolated")
    except push.WorkerError:
        ok("temporary FCM error preserves retry",attempt()==(2,True))
    else:
        raise AssertionError("temporary error not propagated")
    due()
    start,release=Event(),Event()
    def success(url,**kwargs):
        assert url.endswith("/isolated/messages:send") and kwargs["allow_redirects"] is False
        assert kwargs["json"]["message"]["data"]=={"type":"chef_inbox","delivery":str(d)}
        assert "notification" not in kwargs["json"]["message"]
        start.set()
        assert release.wait(10)
        return Response(200,{"name":"projects/isolated/messages/synthetic"})
    def no_post(*_a,**_k):
        raise AssertionError("provider called without live authorization")
    with ThreadPoolExecutor(max_workers=1) as pool:
        future=pool.submit(push.run_batch,worker,success,"isolated")
        try:
            assert start.wait(10)
            push.run_batch(parallel,no_post,"isolated")
            ok("second real worker excluded during active send",True)
        finally:
            release.set()
        future.result()
    ok("valid provider receipt completes exactly once",attempt()==(3,False))
    f.actor(f.recipient,f.session)
    assert db.execute("select public.chef_ack(%s)",(d,)).fetchone()==(True,)
    d=f.delivery()
    original=worker.execute("select * from chef_private.claim_push_v2()").fetchone()
    # Inject loss of authorization between claim and confirm in the actual worker.
    class ReadAfterClaim:
        def execute(self,stmt,params=None):
            if "claim_push_v2" in stmt and original is not None and not self.injected:
                self.injected=True
                f.actor(f.recipient,f.session)
                assert db.execute("select public.chef_ack(%s)",(d,)).fetchone()==(True,)
                class Row:
                    def fetchone(self):
                        return original
                return Row()
            return worker.execute(stmt,params)
        injected=False
    push.drain(ReadAfterClaim(),no_post,"isolated")
    ok("Python calls no provider after DB pre-send denial",attempt()==(1,True))
    d=f.delivery()
    push.run_batch(worker,lambda *_a,**_k:Response(404,{"error":{"details":[{
        "@type":"type.googleapis.com/google.firebase.fcm.v1.FcmError","errorCode":"UNREGISTERED"}]}}),"isolated")
    ok("real worker + simulated UNREGISTERED retires binding",
       db.execute("select count(*) from chef_private.devices where device=%s",(f.device,)).fetchone()==(0,))
    f.clean()
save("worker-integration",report)
