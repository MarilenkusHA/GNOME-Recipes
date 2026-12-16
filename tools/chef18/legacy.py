"""Old wire contract (nullable alias_version) tested independently on real PostgREST."""
import json
import os
import urllib.error
import urllib.request

with open(os.environ["CHEF18_FIXTURE"]) as f:
    fixture = json.load(f)
a, b, x = [fixture["users"][n] for n in ("a", "b", "outsider")]
fa, fb = [fixture["families"][n] for n in ("a", "b")]

def rpc(actor,key,payload,expected=200,second=False):
    uri = fixture["base"] + "/rpc/" + key
    q=urllib.request.Request(uri,json.dumps(payload).encode(),
        {"Content-Type":"application/json","Authorization":"Bearer "+actor["secondToken" if second else "token"]})
    try:
        with urllib.request.urlopen(q,timeout=5) as r:
            status,data=r.status,json.load(r)
    except urllib.error.HTTPError as e:
        status,data=e.code,json.load(e)
    assert status==expected,(key,status,data)
    return data

def row(actor,f):
    return next(x for x in rpc(actor,"chef_my_families_v2",{}) if x["id"]==f)

def write(actor,f,v,alias):
    data=dict(p_family=f,p_version=v)
    if alias is not None:
        data["p_alias"]=alias
    return rpc(actor,"chef_reset_family_alias_v2" if alias is None else "chef_set_family_alias_v2",data)

assert len(rpc(a,"chef_my_families_v2",{}))==2
assert row(a,fa)["name"]==row(a,fb)["name"]
s=row(b,fa); assert s["alias"] is None and s["alias_version"] is None
new=write(b,fa,s["alias_version"],"Old device alias")
assert new["result"]=="ok"
assert row(a,fa)["alias"] is None
assert write(b,fa,s["alias_version"],"Stale old edit")["result"]=="conflict"
fresh=row(b,fa)
assert fresh["alias"]=="Old device alias" and fresh["alias_version"]==new["alias_version"]
rep=write(b,fa,fresh["alias_version"],"Old device replacement")
assert rep["result"]=="ok"
assert write(b,fa,rep["alias_version"],None)["result"]=="ok"
fresh=row(b,fa)
assert fresh["alias"] is None and fresh["alias_version"] is None
reply=write(b,fa,fresh["alias_version"],"Old device after reset")
if fixture["mode"]=="fixed":
    assert isinstance(fresh["alias_revision"],int) and fresh["alias_revision"]>rep["alias_version"]
    assert reply["result"]=="conflict" and row(b,fa)["alias"] is None
else:
    assert "alias_revision" not in fresh
    assert reply["result"]=="ok"
assert rpc(x,"chef_my_families_v2",{}) == []
print("PASS: prior wire clients can read, rename, reset; fixed schema rejects stale alias_version after reset")
