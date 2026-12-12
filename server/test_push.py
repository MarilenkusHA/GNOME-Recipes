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
