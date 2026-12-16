import os
from unittest.mock import Mock, MagicMock, patch
from push import drain, run_batch, message, connection_options, WorkerError

row = ("delivery-id","device-id","target-token","attempt-id","registration-id")
assert message(row)["message"] == {
    "token":row[2], "android":{"priority":"high","ttl":"300s"},
    "data":{"type":"chef_inbox","delivery":row[0]}}

for status, receipt, invalid, expected in [
    (200, "projects/isolated/messages/one", False, True),
    (200, "projects/other/messages/one", False, False),
    (200, None, False, False), (404, None, True, True),
    (404, None, False, False), (301,None,False,False),
    (400,None,False,False), (401,None,False,False), (403,None,False,False),
    (429,None,False,False), (503,None,False,False), (0,None,False,False)
]:
    db,post=Mock(),Mock()
    db.execute.return_value.fetchone.side_effect=[row,(True,),None]
    post.return_value.status_code=status
    if not status:
        post.side_effect=TimeoutError()
    post.return_value.json.return_value={"name":receipt,"error":{"details":[{
        "@type":"type.googleapis.com/google.firebase.fcm.v1.FcmError" if invalid else "",
        "errorCode":"UNREGISTERED"}]}}
    try:
        drain(db,post,"isolated")
        assert expected
    except (WorkerError,TimeoutError):
        assert not expected
    assert post.call_count==1 and not post.call_args.kwargs["allow_redirects"]
    assert post.call_args.kwargs["json"]==message(row)
    finishes=[call.args[1] for call in db.execute.call_args_list if "finish_push" in call.args[0]]
    assert finishes==([(*row,invalid)] if expected else [])

db,post=Mock(),Mock()
db.execute.return_value.fetchone.return_value=(False,)
with patch("builtins.print"):
    run_batch(db,post,"isolated")
assert db.execute.call_count==1 and not post.called
db.execute.return_value.fetchone.side_effect=[(True,),row,(True,)]
post.side_effect=TimeoutError()
try:
    run_batch(db,post,"isolated")
except TimeoutError:
    assert "pg_advisory_unlock" in db.execute.call_args.args[0]
else:
    raise AssertionError()

os.environ["CHEF_CA_FILE"]="test.crt"
def parse(_):
    return dict(user="chef_push_worker.xekbzeeiohkuboxveezn",host="aws-0-eu-west-1.pooler.supabase.com",
                dbname="postgres",password="test",sslmode="disable")
uri="postgres://test%40@example.invalid"
assert connection_options(uri,parse)["sslmode"]=="verify-full"
for override in [dict(user="other"),dict(port="6543"),dict(hostaddr="127.0.0.1"),dict(host="example.invalid")]:
    try:
        connection_options(uri,lambda raw:dict(parse(raw),**override))
    except WorkerError:
        continue
    raise AssertionError()
from push import rehearse
db=MagicMock()
db.execute.return_value.fetchone.side_effect=[(True,), (1,), (False,), (False,)]
with patch("builtins.print"):
    rehearse(db)
db.transaction.assert_called_once_with(force_rollback=True)
assert len(db.execute.call_args_list)==4
print("PASS routing, receipts, transient errors, invalidation, batch exclusion and URI checks")

# Revoked/read/changed registration between claim and send: never contact provider.
db,post=Mock(),Mock()
db.execute.return_value.fetchone.side_effect=[row,(False,),None]
drain(db,post,"isolated")
post.assert_not_called()
assert all("finish_push" not in c.args[0] for c in db.execute.call_args_list)
print("PASS 12 provider response cases, worker exclusion, rehearsal and pre-send denial")
