import os,sys,json,time,hashlib,urllib.request,urllib.error,urllib.parse,concurrent.futures
from pathlib import Path
root=Path(".chef-preview-dist")
out=Path(os.environ["RUNNER_TEMP"])/"evidence061"
origin=os.environ["TEST_ORIGIN"]
sha=os.environ["CANDIDATE"]
prefix="GNOME-Recipes/chef/"
meta=json.loads((root/"build.json").read_text())
assert meta["sha"]==sha and meta["test"] is True and meta["production_api_enabled"] is False and meta["branch"]=="feature/chef-pwa-parity"
assert meta["public_recipe_count"]==12 and meta["images"]==111
manifest=json.loads((root/prefix/"manifest.webmanifest").read_text())
assert manifest["scope"]==manifest["start_url"]==manifest["id"]=="./"
assert manifest["short_name"]=="CHEF TEST"
js=(root/prefix/"chef.js").read_text()
assert "const BASE='', KEY='';" in js and "Семейный сервер отключён на TEST." in js
assert "supabase.co" not in js and "sb_publishable_" not in js and "sb_secret_" not in js
assert "connect-src 'self'" in (root/"_headers").read_text()
paths=[p for p in root.rglob("*") if p.is_file() and p.name!="_headers"]
assert not any("tests" in p.parts or "supabase" in p.parts or "ops" in p.parts or p.name==".env" for p in paths)
def digest(b):return hashlib.sha256(b).hexdigest()
expected={p.relative_to(root).as_posix():digest(p.read_bytes()) for p in paths}
(out/"candidate-hashes.json").write_text(json.dumps(expected,indent=2))
if sys.argv[1]=="package":
    print("PACKAGE PASS",len(expected),"files",meta)
    sys.exit(0)
def get(path,query=True):
    url=origin+"/"+urllib.parse.quote(path,safe="/")+("?qa061="+str(time.time_ns()) if query else "")
    req=urllib.request.Request(url,headers={"Cache-Control":"no-cache","Accept-Encoding":"identity","User-Agent":"GNOME-CHEF-TEST-QA/06.1"})
    with urllib.request.urlopen(req,timeout=25) as r:
        assert urllib.parse.urlsplit(r.geturl()).netloc==urllib.parse.urlsplit(origin).netloc, r.geturl()
        return r.read(),dict(r.headers.items())
deadline=time.monotonic()+420
while True:
    try:
        raw,headers=get("build.json")
        current=json.loads(raw)
        if current.get("sha")==sha:
            assert current==meta,(current,meta)
            (out/"live-build.json").write_bytes(raw)
            break
        print("Awaiting candidate; current SHA",current.get("sha"),flush=True)
    except Exception as e:
        print("Awaiting HTTPS",type(e).__name__,str(e)[:200],flush=True)
    if time.monotonic()>deadline:raise RuntimeError("Expected SHA did not reach permanent URL")
    time.sleep(8)
def compare(item):
    path,wanted=item
    body,h=get(path)
    assert digest(body)==wanted,(path,wanted,digest(body))
    normalized={k.lower():v for k,v in h.items()}
    ct=normalized.get("content-type","").lower()
    if path.endswith(".js"):assert "javascript" in ct,(path,ct)
    if path.endswith(".css"):assert "text/css" in ct,(path,ct)
    if path.endswith(".ttf"):assert "html" not in ct,(path,ct)
    if path.endswith(".png"):assert "image/png" in ct,(path,ct)
    if path.endswith(".webp"):assert "image/webp" in ct,(path,ct)
    if path.endswith(".json"):assert "json" in ct,(path,ct)
    return path,{"sha256":wanted,"bytes":len(body),"content_type":ct}
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    actual=dict(pool.map(compare,expected.items()))
html,headers=get(prefix)
assert digest(html)==expected[prefix+"index.html"]
headers={k.lower():v for k,v in headers.items()}
assert "connect-src 'self'" in headers.get("content-security-policy","")
assert "noindex" in headers.get("x-robots-tag","")
assert "nosniff" in headers.get("x-content-type-options","")
_,swheaders=get(prefix+"sw.js")
assert "no-store" in {k.lower():v for k,v in swheaders.items()}.get("cache-control","")
try:
    get(prefix+"qa061-missing-do-not-create.js")
    raise AssertionError("Missing JS returned success")
except urllib.error.HTTPError as e:
    assert e.code==404,e.code
(out/"live-hashes.json").write_text(json.dumps(actual,indent=2))
(out/"live-headers.json").write_text(json.dumps(headers,indent=2))
print("HTTPS PASS",len(actual),"exact SHA256 file matches; CSP; missing JS 404; SW no-store",flush=True)
