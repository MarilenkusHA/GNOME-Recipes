"""Verified, explicit reuse of identical bundled Android/PWA product artwork.

New artwork still requires the normal >=600px validator. Only byte-identical,
pinned legacy originals can use the legacy exception. No fuzzy matching.
"""
import hashlib
import io
import json
import re
import subprocess
import zipfile
from functools import lru_cache
from pathlib import Path
from PIL import Image
from import_mobile import validate_art

KEY = re.compile(r"[a-z][a-z0-9_]{0,63}")
def norm(s):
    return " ".join(s.casefold().replace("ё","е").split())

# Shared requests in parallel drafts, before the first WebP reaches index.json.
# Normalized exact product -> (canonical key, recipe responsible for the original).
# This is a naming reservation only, never evidence of a verified file.
SHARED_DRAFTS = {
    "черный молотый перец": ("ground_black_pepper", 14),
    "укроп": ("dill", 14),
}

def canonical_request(name, path):
    reservation = SHARED_DRAFTS.get(norm(name))
    if reservation:
        return f"recipes/product-icons/{reservation[0]}.webp"
    return path

def products(recipe):
    rows = list(recipe["ingredients"])
    for group in recipe.get("ingredientChoices", {}).get("groups", []):
        rows.extend(group["options"])
    result = {}
    for row in rows:
        name = row["name"]
        if name in result and result[name].get("iconKey") != row.get("iconKey"):
            raise ValueError("Conflicting product icon keys: "+name)
        result[name] = row
    return result

@lru_cache(maxsize=8)
def git_bytes(root, spec):
    return subprocess.check_output(["git","-C",str(root),"show",spec],stderr=subprocess.PIPE,timeout=60)

def legacy_map(root):
    root=Path(root)
    file=root/"recipes/client-icon-map.json"
    if not file.exists():
        return {}
    doc=json.loads(file.read_text(encoding="utf-8"))
    if doc.get("schema")!=1: raise ValueError("Invalid client icon map")
    src=doc["androidSource"]
    commit=src["commit"]
    if not re.fullmatch(r"[a-f0-9]{40}",commit): raise ValueError("Invalid Android source commit")
    def checked_git(path, expected):
        if not re.fullmatch(r"[a-zA-Z0-9_./-]+",path) or ".." in path: raise ValueError("Invalid source path")
        actual=subprocess.check_output(["git","-C",str(root),"rev-parse",commit+":"+path],text=True).strip()
        if actual!=expected: raise ValueError("Android source blob mismatch: "+path)
        return git_bytes(str(root.resolve()),commit+":"+path)
    archive=zipfile.ZipFile(io.BytesIO(checked_git(src["archive"],src["archiveBlob"])))
    java=checked_git(src["artJava"],src["artJavaBlob"]).decode("utf-8")
    # Match the actual ordered static Android rules, excluding the dynamic registry.
    block=java.split("static String ingredient(",1)[1].split("static String category(",1)[0]
    arrays=re.findall(r'String\[\]\[\] (?:additions|rules)\s*=\s*\{(.*?)\n\s*\};',block,re.S)
    if len(arrays)!=2: raise ValueError("Unrecognized Android icon resolver")
    rules=[]
    for array in arrays:
        for row in re.findall(r'\{([^{}]+)\}',array):
            parts=re.findall(r'"([^"]+)"',row)
            if len(parts)>1: rules.append(parts)
    def android_path(name):
        text=norm(name)
        for key,*aliases in rules:
            if any(norm(a) in text for a in aliases): return key
        return None
    out={}
    for key,item in doc["icons"].items():
        if not KEY.fullmatch(key): raise ValueError("Invalid legacy icon key")
        path=item["source"]
        if not re.fullmatch(r"chef/art/recipe-product-ingredients-[a-z0-9_]+\.webp",path):
            raise ValueError("Invalid legacy source")
        data=(root/path).read_bytes()
        if hashlib.sha256(data).hexdigest()!=item["sha256"] or archive.read(item["androidEntry"])!=data:
            raise ValueError("Client icon bytes differ: "+key)
        if item["androidEntry"]!="art/"+item["androidPath"]+".webp":
            raise ValueError("Invalid Android asset: "+key)
        for alias in item["aliases"]:
            if android_path(alias)!=item["androidPath"].removeprefix("ingredients/"):
                raise ValueError("Android icon does not resolve: "+alias)
        with Image.open(io.BytesIO(data)) as im:
            if im.format!="WEBP" or getattr(im,"n_frames",1)!=1 or "A" not in im.getbands() or im.getchannel("A").getextrema()[0]!=0:
                raise ValueError("Invalid legacy artwork: "+key)
            im.load()
        out[key]=item
    return out

def validate_shared(root,key,data):
    if not KEY.fullmatch(key): raise ValueError("Invalid icon key")
    legacy=legacy_map(root)
    if key in legacy:
        if hashlib.sha256(data).hexdigest()!=legacy[key]["sha256"]:
            raise ValueError("Legacy icon must be byte-identical: "+key)
        return
    validate_art("recipes/product-icons/"+key+".webp",data,"icon")

def verify_materialized(root, recipe):
    """Check final shared files and the actual PWA exact / Android longest-alias rules."""
    from agent_recipe_text import audit_icons
    root=Path(root)
    resolved=audit_icons(root,recipe,[])
    registry=json.loads((root/"recipes/product-icons/index.json").read_text(encoding="utf-8"))
    for name,path in resolved.items():
        if not path.startswith("recipes/product-icons/"): continue
        key=Path(path).stem
        if key not in registry or not any(norm(a)==norm(name) for a in registry[key]):
            raise ValueError("Shared icon not materialized: "+name)
        validate_shared(root,key,(root/path).read_bytes())
        # RecipeSync.productIcon chooses the longest matching alias. Reject ties.
        hits=[(len(norm(a)),k) for k,aliases in registry.items() for a in aliases if norm(a) in norm(name)]
        longest=max((n for n,_ in hits),default=0)
        if {k for n,k in hits if n==longest}!={key}:
            raise ValueError("Android icon resolution mismatch: "+name)
        exact={k for k,aliases in registry.items() if any(norm(a)==norm(name) for a in aliases)}
        if exact!={key}: raise ValueError("PWA icon resolution mismatch: "+name)
    return resolved


def stage_reused_icons(root, recipe, requests=None):
    """For the clean candidate only: copy vetted bytes, register aliases, never overwrite."""
    from agent_recipe_text import audit_icons
    root=Path(root)
    resolved=audit_icons(root,recipe,requests or [])
    legacy=legacy_map(root)
    index=root/"recipes/product-icons/index.json"
    registry=json.loads(index.read_text(encoding="utf-8"))
    for name,path in resolved.items():
        key=Path(path).stem
        if key not in legacy: continue
        item=legacy[key]
        dest=root/path
        data=(root/item["source"]).read_bytes()
        if dest.exists() and dest.read_bytes()!=data: raise ValueError("Refusing to overwrite "+path)
        dest.parent.mkdir(parents=True,exist_ok=True)
        if not dest.exists(): dest.write_bytes(data)
        aliases=registry.setdefault(key,[])
        if name not in aliases: aliases.append(name)
    index.write_text(json.dumps(registry,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")

if __name__=="__main__":
    import argparse
    parser=argparse.ArgumentParser(description="Stage verified legacy icons in a clean recipe candidate")
    parser.add_argument("--root",type=Path,default=Path.cwd())
    parser.add_argument("--id",type=int,required=True)
    parser.add_argument("--stage-candidate",action="store_true",required=True)
    args=parser.parse_args()
    branch=subprocess.check_output(["git","-C",str(args.root),"symbolic-ref","--short","HEAD"],text=True).strip()
    if not re.fullmatch(rf"recipe/agent-{args.id:03d}-[a-z0-9-]+",branch):
        raise SystemExit("A recipe/agent-* candidate branch is required")
    rows=json.loads((args.root/"data.json").read_text(encoding="utf-8"))
    recipe=next(r for r in rows if r["id"]==args.id)
    stage_reused_icons(args.root,recipe)
