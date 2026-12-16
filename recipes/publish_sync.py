"""Publish an immutable-source manifest for GNOME CHEF Android sync."""
import json, re, subprocess
from pathlib import Path
from ingredient_choices import validate_catalog
def git(*args):
    return subprocess.check_output(["git",*args]).decode()
root=Path(__file__).resolve().parents[1]
validate_catalog(json.loads((root/"data.json").read_text(encoding="utf-8")), root=root)
ref=git("rev-parse","HEAD").strip()
files={}
for row in git("ls-tree","-rl",ref).splitlines():
    meta,path=row.split("\t",1)
    mode,kind,sha,size=meta.split()
    if kind=="blob" and re.fullmatch(r"data\.json|recipes/(images|photos|ingredients|product-icons)/[A-Za-z0-9_/-]+\.webp",path):
        files[path]={"sha":sha,"size":int(size)}
rules=json.loads((root/"recipes/product-icons/index.json").read_text())
for name,aliases in rules.items():
    assert re.fullmatch(r"[a-z][a-z0-9_]{0,63}",name) and isinstance(aliases,list) and aliases
    assert all(isinstance(a,str) and a.strip() for a in aliases)
    assert "recipes/product-icons/"+name+".webp" in files
assert {p.rsplit("/",1)[1][:-5] for p in files if p.startswith("recipes/product-icons/")}==set(rules)
assert "data.json" in files
dest=root/"recipes/sync-manifest.json"
old=json.loads(dest.read_text()) if dest.exists() else {}
if old.get("schema")==1 and old.get("files")==files and old.get("iconRules")==rules:
    print("Manifest unchanged")
else:
    dest.write_text(json.dumps({"schema":1,"ref":ref,"files":files,"iconRules":rules},ensure_ascii=False,indent=2)+"\n")
    print("Manifest prepared for "+ref)
