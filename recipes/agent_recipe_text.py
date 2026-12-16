"""Validate the text and remotely saved checkpoint before requesting artwork."""
import json
import re
import subprocess
from pathlib import Path
from import_mobile import expected_art, validate_art
from validate import CATEGORIES, ICONS
from ingredient_choices import validate_ingredient_choices

def require(condition, message):
    if not condition:
        raise ValueError(message)

def filled(value):
    return isinstance(value, str) and value.strip() not in ("", "—", "Скоро") if isinstance(value, str) else False

def validate_text(r):
    require(type(r.get("id")) is int and r["id"] > 0, "Invalid recipe ID")
    for field in ("title","category","markdown","cookingTime","catalogLabel","catalogIcon",
                  "yieldLabel","difficulty","recipeTip"):
        require(filled(r.get(field)), "Missing field: " + field)
    require(r["category"] in CATEGORIES and r["catalogIcon"] in ICONS, "Invalid category or icon")
    require(len(r["catalogLabel"]) <= 22 and re.search(r"[0-9].*(мин|ч)", r["cookingTime"]), "Invalid label or time")
    require(r["difficulty"] in ("Легко","Средне","Сложно"), "Invalid difficulty")
    require(type(r.get("basePortions")) is int and 0 <= r["basePortions"] <= 60, "Invalid portions")
    validate_ingredient_choices(r, require_icons=False)
    require("artworkException" not in r, "New recipes cannot use partial artwork")
    require(isinstance(r.get("notes"), list) and all(isinstance(n,dict) and
        filled(n.get("title")) and filled(n.get("text")) for n in r["notes"]), "Invalid notes")
    rows=r.get("ingredients")
    require(isinstance(rows,list) and rows, "Ingredients required")
    for row in rows:
        require(isinstance(row,dict) and all(filled(row.get(k)) for k in ("name","group","quantity")),
                "Incomplete ingredient")
        if "image" in row:
            require(isinstance(row["image"],str) and re.fullmatch(
                rf"recipes/images/{r['id']:03d}/ingredient-[a-f0-9]{{64}}\\.webp",row["image"]), "Invalid ingredient image")
    groups=r.get("stepGroups")
    require(isinstance(groups,list) and groups, "Step groups required")
    for g in groups:
        require(isinstance(g,dict) and filled(g.get("title")) and type(g.get("alternative")) is bool
                and isinstance(g.get("steps"),list) and g["steps"], "Incomplete step group")
        for s in g["steps"]:
            require(isinstance(s,dict) and filled(s.get("title")) and filled(s.get("text")), "Incomplete step")
            advice=s.get("advice")
            require(isinstance(advice,list) and all(isinstance(a,dict) and a.get("type") in ("tip","warning")
                    and filled(a.get("text")) for a in advice) and any(a["type"]=="tip" for a in advice),
                    "Step tip required")
            require(isinstance(s.get("timers"),list), "Explicit timers required")
            for t in s["timers"]:
                require(isinstance(t,dict) and filled(t.get("label")) and type(t.get("minSeconds")) is int
                        and type(t.get("maxSeconds")) is int and 0 < t["minSeconds"] <= t["maxSeconds"],
                        "Invalid timer")
    expected_art(r)
    return True

def checkpoint(root, recipe, branch=None):
    """Verify exact committed catalog against the live origin work branch."""
    root=Path(root)
    def git(*args):
        return subprocess.check_output(["git","-C",str(root),*args],text=True,
            stderr=subprocess.PIPE,timeout=20).strip()
    try:
        if branch is None:
            import os
            try:
                branch=git("symbolic-ref","--short","HEAD")
            except subprocess.CalledProcessError:
                branch=os.environ.get("GITHUB_REF_NAME") or ""
        require(re.fullmatch(rf"recipe/work-{recipe['id']:03d}-[a-z0-9-]+",branch), "Work branch required")
        head=git("rev-parse","HEAD")
        remote=git("ls-remote","--heads","origin","refs/heads/"+branch).split()
        require(remote and remote[0]==head, "Checkpoint is not the remote work branch HEAD")
        require(not git("diff","--name-only",head,"--","data.json","recipes/product-icons/index.json"),
                "Catalog or icon registry has uncommitted changes")
        saved=json.loads(git("show",head+":data.json"))
        require(isinstance(saved,list) and saved and saved[-1]==recipe and
                len({r["id"] for r in saved})==len(saved) and
                len({r["title"].strip().casefold() for r in saved})==len(saved),
                "Recipe must be the unique final catalog entry")
        require(next((r for r in saved if r.get("id")==recipe["id"]),None)==recipe,
                "Recipe differs from committed remote catalog")
        return {"head":head,"branch":branch,"recipeId":recipe["id"]}
    except (ValueError,subprocess.SubprocessError,OSError) as exc:
        raise ValueError("Remote checkpoint unavailable: "+str(exc)) from exc

def audit_icons(root, recipe, requests):
    """Resolve exact registered or pinned client artwork, then explicit missing requests."""
    from agent_client_icons import legacy_map, products, norm, KEY, validate_shared, canonical_request, SHARED_DRAFTS
    root=Path(root)
    registry=json.loads((root/"recipes/product-icons/index.json").read_text(encoding="utf-8"))
    require(isinstance(registry,dict) and isinstance(requests,list), "Invalid icon inventory")
    legacy=legacy_map(root)
    known={}
    for source in (registry, {k:v["aliases"] for k,v in legacy.items()}):
        for key,aliases in source.items():
            require(KEY.fullmatch(key) and isinstance(aliases,list) and aliases and all(filled(a) for a in aliases),
                    "Invalid icon registry")
            for alias in aliases: known.setdefault(norm(alias),set()).add(key)
    rows=products(recipe)
    requested={}
    for item in requests:
        require(isinstance(item,dict) and item.get("product") in rows and item["product"] not in requested,
                "Invalid icon request")
        path=item.get("path")
        require(isinstance(path,str) and re.fullmatch(r"recipes/product-icons/[a-z][a-z0-9_]{0,63}\.webp",path),
                "Invalid shared icon path")
        requested[item["product"]]=canonical_request(item["product"],path)
    result={}
    by_name={}
    for name,row in rows.items():
        normalized=norm(name)
        matches=known.get(normalized,set())
        require(len(matches)<=1,"Ambiguous icon alias: "+name)
        if row.get("image"):
            require(not matches and name not in requested and not row.get("iconKey"),"Conflicting individual icon")
            result[name]=row["image"]
            continue
        if matches:
            key=next(iter(matches))
            require(not row.get("iconKey") or row["iconKey"]==key,"Choice icon mismatch: "+name)
            require(name not in requested or (key in registry and requested[name]=="recipes/product-icons/"+key+".webp"),
                    "Existing icon must not be requested: "+name)
            path="recipes/product-icons/"+key+".webp"
            if key in registry:
                validate_shared(root,key,(root/path).read_bytes())
            elif key not in legacy:
                raise ValueError("Unverified icon: "+key)
        else:
            if name in requested: path=requested[name]
            elif normalized in SHARED_DRAFTS: path=canonical_request(name,None)
            elif row.get("iconKey"): path="recipes/product-icons/"+row["iconKey"]+".webp"
            else: raise ValueError("Icon inventory incomplete: "+name)
            key=Path(path).stem
            require(KEY.fullmatch(key) and (not row.get("iconKey") or row["iconKey"]==key),
                    "Choice icon mismatch: "+name)
            require(key not in registry and key not in legacy,"Conflicting icon: "+key)
            if (root/path).exists():
                require(name in requested,"Unregistered icon needs its recorded request: "+key)
                validate_shared(root,key,(root/path).read_bytes())
        require(by_name.setdefault(normalized,path)==path,"Conflicting normalized icon paths: "+name)
        result[name]=path
    # Multiple variants may explicitly share one new iconKey; in that case they
    # share one owner prompt and one file whose registry entry will carry both
    # aliases. Accidental duplicate paths without matching explicit iconKey stay
    # forbidden.
    new_paths={}
    for name,path in result.items():
        if not path.startswith("recipes/product-icons/"): continue
        key=Path(path).stem
        if key in registry or key in legacy: continue
        new_paths.setdefault(path,[]).append(name)
    for path,names in new_paths.items():
        key=Path(path).stem
        if len(names)>1 and any(rows[name].get("iconKey")!=key for name in names):
            raise ValueError("Duplicate missing icon path")
    return result

def icon_requests(root, recipe, requests):
    from agent_client_icons import legacy_map
    resolved=audit_icons(root,recipe,requests)
    registry=json.loads((Path(root)/"recipes/product-icons/index.json").read_text(encoding="utf-8"))
    existing=set(registry)|set(legacy_map(root))
    explicit={r["product"] for r in requests}
    return [{"product":name,"path":path} for name,path in resolved.items()
            if name in explicit or (path.startswith("recipes/product-icons/") and Path(path).stem not in existing)]
