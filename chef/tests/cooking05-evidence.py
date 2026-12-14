"""Verify required paired 05 screenshot sets without modifying evidence."""
import hashlib,json
from pathlib import Path
from PIL import Image
root=Path(".chef-visual/05")
sizes=["375x667","390x844","844x390","768x1024","820x1180","1180x820"]
manifest=[]
for engine in ["chromium","webkit"]:
    d=root/engine
    expected=[f"before-home-{s}.png" for s in sizes]+["after-empty.png","after-home-one.png"]
    for prefix in ["after-home-two","after-cook-two-timers","after-timers"]:
        expected.extend(f"{prefix}-{s}-{scale}.png" for s in sizes for scale in [100,150,200])
        p=d/f"{prefix}-geometry.json"
        assert p.is_file(),p
        assert len(json.loads(p.read_text()))==len(sizes)*3,p
    for name in expected:
        p=d/name
        assert p.is_file(),p
        with Image.open(p) as im:
            w,h=im.size
            im.verify()
        manifest.append({"engine":engine,"path":name,"width":w,"height":h,"bytes":p.stat().st_size,"sha256":hashlib.sha256(p.read_bytes()).hexdigest()})
(root/"inventory.json").write_text(json.dumps(manifest,indent=2))
print(f"PWA05 evidence: {len(manifest)} PNG screenshots, 6 geometry JSON reports, all verified")
