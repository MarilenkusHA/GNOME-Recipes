from unittest.mock import Mock
from push import drain

db, post = Mock(), Mock()
row = ("delivery-id", "device-id", "target-token")
db.execute.return_value.fetchone.side_effect = [row, None]
post.return_value.status_code = 200
drain(db, post, "isolated")
payload = post.call_args.kwargs["json"]["message"]
assert payload["token"] == row[2] and "topic" not in payload
assert payload["data"] == {"type": "chef_inbox", "delivery": row[0]}
assert db.execute.call_args_list[1].args[1] == (*row, False)

for status, invalid in ((404, True), (503, False)):
    db, post = Mock(), Mock()
    db.execute.return_value.fetchone.side_effect = [row, None]
    post.return_value.status_code = status
    post.return_value.ok = False
    post.return_value.json.return_value = {"error":{"details":[{"errorCode":"UNREGISTERED"}]}}
    drain(db, post, "isolated")
    if invalid:
        assert db.execute.call_args_list[1].args[1] == (*row, True)
    else:
        assert all("finish_push" not in c.args[0] for c in db.execute.call_args_list)
