"""Real PostgREST, local JWT fixture only. No Supabase credentials or external endpoints."""
import base64, hashlib, hmac, json, os, time, urllib.error, urllib.request, uuid
BASE="http://127.0.0.1:54330"
SECRET=os.environ["CHEF_TEST_JWT_SECRET"].encode()
def enc(data): return base64.urlsafe_b64encode(data).rstrip(b"=").decode()
def uid(name): return str(uuid.UUID(hashlib.md5(name.encode()).hexdigest()))
def jwt(name, expired=False):
    a=enc(b'{"alg":"HS256","typ":"JWT"}')
    b=enc(json.dumps({"sub":uid(name),"role":"authenticated","exp":int(time.time())+(-3600 if expired else 300)},separators=(",",":")).encode())
    return a+"."+b+"."+enc(hmac.new(SECRET,(a+"."+b).encode(),hashlib.sha256).digest())
def req(path,token=None,body=None):
    headers={"Content-Type":"application/json"}
    if token: headers["Authorization"]="Bearer "+token
    q=urllib.request.Request(BASE+path,headers=headers,data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(q,timeout=5) as r: return r.status,json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e: return e.code,json.loads(e.read() or b"null")
def rpc(name,t,body=None):
    status,v=req("/rpc/"+name,t,{} if body is None else body)
    assert 200<=status<300,(name,status,v)
    return v
for _ in range(50):
    try:
        status,_=req("/")
        if status==200: break
    except (OSError,ValueError): pass
    time.sleep(.5)
else: raise RuntimeError("PostgREST not ready")
a,b,x,one=map(jwt,["a","b","outsider","onlya"])
rows=rpc("chef_my_families_v2",a)
A=next(r["id"] for r in rows if r["role"]=="owner")
B=next(r["id"] for r in rows if r["role"]=="member")
assert len(rows)==2
assert req("/chef_families?select=id,name,owner_id",a)[1]["code"]=="55000"
assert len(req("/chef_families?select=id,name,owner_id",one)[1])==1
assert req("/chef_families?select=id",x)==(200,[])
assert req("/rpc/chef_my_families_v2",None,{})[0] in (401,403,404)
assert req("/rpc/chef_my_families_v2",jwt("a",True),{})[0]==401
assert req("/family_aliases",a)[0] in (401,403,404)
assert req("/chef_members",x,{"family_id":A,"user_id":uid("outsider"),"role":"owner"})[0] in (401,403)
assert req("/rpc/chef_leave_family",a,{})[1]["code"]=="55000"
assert req("/rpc/chef_people",a,{})[1]["code"]=="55000"
assert req("/rpc/chef_people_v2",x,{"p_family":A})[1]["code"]=="42501"
assert rpc("chef_book",x,{"p_family":A})==[]
assert req("/rpc/chef_rename_family_v2",a,{"p_family":B,"p_name":"forbidden","p_version":2})[1]["code"]=="42501"
assert next(r for r in rpc("chef_my_families_v2",b) if r["id"]==B)["alias"] is None
rpc("chef_remove_member",b,{"p_family":B,"p_user":uid("a")})
# Same unexpired JWT is reused after revocation.
assert len(rpc("chef_my_families_v2",a))==1
assert rpc("chef_book",a,{"p_family":B})==[]
assert req("/rpc/chef_people_v2",a,{"p_family":B})[1]["code"]=="42501"
token=rpc("chef_invite",b,{"p_family":B,"p_email":"a@example.invalid"})
assert rpc("chef_preview_invite_v2",x,{"p_token":token}) is None
preview=rpc("chef_preview_invite_v2",a,{"p_token":token})
assert preview["name"]=="Renamed B" and preview["family_id"] is None
assert len(rpc("chef_my_families_v2",a))==1
assert rpc("chef_join_v2",a,{"p_token":token})==B
assert rpc("chef_preview_invite_v2",a,{"p_token":token})["family_id"]==B
assert next(r for r in rpc("chef_my_families_v2",a) if r["id"]==B)["alias"] is None
print("PASS real PostgREST legacy paths, JWT expiry, direct REST RLS, RPC privilege, stale membership and invite replay")
