#!/usr/bin/env python3
"""Read-only migration candidate validation, exact legacy comparison, offline review ZIP."""
import argparse, json, zipfile, shutil, tempfile, hashlib, re
from pathlib import Path
from common import ROOT, STANDARD, REGISTRY, load, digest
from validate_recipe import validate, routes
from validate_catalog import validate_catalog
from validate_ingredients import positions
from validate_artwork import legacy_photos, read_icon
from PIL import Image
from io import BytesIO

MIGRATION=STANDARD/"migration"
BASELINE="5ba51a6a2fefc7072ac063ef32a089cb81bc48db"

def assert_legacy(old, new, ingredients):
    for k,v in old.items():
        if k not in ("stepGroups","ingredients","notes"):
            assert new[k]==v, (old["id"],k)
    assert new["ingredients"]==ingredients, (old["id"],"ingredients")
    if "notes" in old: assert new["notes"]==old["notes"]
    assert len(old["stepGroups"])==len(new["stepGroups"])
    for a,b in zip(old["stepGroups"],new["stepGroups"]):
        for k,v in a.items():
            if k!="steps": assert b[k]==v, (old["id"],k)
        assert len(a["steps"])==len(b["steps"])
        for x,y in zip(a["steps"],b["steps"]):
            for k,v in x.items():
                if k!="timers": assert y[k]==v,(x["id"],k)
            assert len(x["timers"])==len(y["timers"])
            for p,q in zip(x["timers"],y["timers"]):
                for k,v in p.items(): assert q[k]==v,(x["id"],k)
                assert {k:v for k,v in q.items() if k!="id"}=={k:v for k,v in p.items() if k!="id"}
    expected=[[s["id"] for i in route for s in old["stepGroups"][i]["steps"]] for route in routes(old["id"],old["stepGroups"])]
    actual=[m["routeStepIds"] for m in new["methods"]] or [[s["id"] for g in new["stepGroups"] for s in g["steps"]]]
    assert expected==actual,(old["id"],"routes")
    for m in new["methods"] or [{"id":None,"routeStepIds":actual[0]}]:
        assert [s for o in new["overview"] if o["methodId"] in (None,m["id"]) for s in o["stepIds"]]==m["routeStepIds"]
    return {"id":old["id"],"legacy":"identical","routes":len(expected)}

def pack(canonical, records, output):
    products={p["id"]:p for p in load(REGISTRY/"ingredients.json")}
    legacy=dict(legacy_photos(canonical, records))
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp); shutil.copy2(MIGRATION/"RECIPE-REVIEW.html",root/"RECIPE-REVIEW.html")
        for p in MIGRATION.glob("*.md"): shutil.copy2(p,root/p.name)
        for p in MIGRATION.glob("*.json"): shutil.copy2(p,root/p.name)
        manifest={}
        def put(path,data):
            p=root/path;p.parent.mkdir(parents=True,exist_ok=True)
            with Image.open(BytesIO(data)) as im: im.verify()
            p.write_bytes(data);manifest[path]={"sha256":digest(data),"bytes":len(data)}
        for r in records:
            n=f'{r["id"]:03d}'
            cover=(canonical/r["dishImage"]).read_bytes() if r["dishImage"] else legacy[r["id"]]
            with Image.open(BytesIO(cover)) as im:
                ext={"WEBP":".webp","JPEG":".jpg"}[im.format]
            put(f"assets/covers/{n}{ext}",cover)
            for path in [r["ingredientImage"],*[s["image"] for g in r["stepGroups"] for s in g["steps"]]]:
                if path: put("assets/"+path,(canonical/path).read_bytes())
            ids={d["productId"] for d in r["ingredientDetails"]}|{a["productId"] for d in r["ingredientDetails"] for a in d["alternatives"]}
            for pid in ids:
                p=products[pid]
                if p["icon"] and p["artworkStatus"]!="missing":put(f"assets/icons/{pid}.webp",read_icon(p,canonical,ROOT))
        put("assets/review/chicken-serving.webp",(canonical/"recipes/images/003/chicken-serving.webp").read_bytes())
        for name in ("ingredient-icons-01.png","ingredient-icons-02.png","legacy-icons-01.png"):
            put("assets/review/"+name,(output.parent/"artwork/contact-sheets"/name).read_bytes())
        reports=root/"reports";reports.mkdir()
        for p in sorted(output.parent.glob("migration-*.json")):shutil.copy2(p,reports/p.name)
        for name in ("ingredients.json","artwork.json","catalog.json"):
            p=output.parent/name
            if p.exists():shutil.copy2(p,reports/name)
        (root/"assets-manifest.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf-8")
        with zipfile.ZipFile(output,"w",compression=zipfile.ZIP_DEFLATED) as z:
            for p in sorted(root.rglob("*")):
                if p.is_file(): z.write(p,p.relative_to(root).as_posix())
        with zipfile.ZipFile(output) as z: assert z.testzip() is None
    return manifest

def main():
    p=argparse.ArgumentParser();p.add_argument("--canonical-root",type=Path,required=True);p.add_argument("--output",type=Path,required=True);a=p.parse_args()
    canonical=a.canonical_root.resolve();out=a.output.resolve();out.mkdir(parents=True,exist_ok=True)
    records=load(MIGRATION/"catalog.json")
    html=(MIGRATION/"RECIPE-REVIEW.html").read_text(encoding="utf-8")
    embedded=re.search(r'<script id="catalog-data" type="application/json">(.*?)</script>',html,re.S)
    assert embedded and json.loads(embedded.group(1))["recipes"]==records,"HTML data differs from candidate files"
    main,_,_,uses=positions(canonical,ROOT)
    assert len(records)==len(main)==12
    assert [r["id"] for r in records]==[r["id"] for r in main]
    report=[];ok=True
    for old,new in zip(main,records):
        n=f'{old["id"]:03d}';assert new==load(MIGRATION/f"recipe-{n}.json");assert new["status"]=="draft"
        ing=[{k:v for k,v in x.items() if k!="recipeId"} for x in uses if x["recipeId"]==old["id"]]
        report.append(assert_legacy(old,new,ing))
        result=validate(new,mode="draft",canonical_root=canonical,source=old,feature_root=ROOT)
        if result.finish(out/f"migration-{n}.json"):ok=False
    cat=validate_catalog(records,canonical_root=canonical,feature_root=ROOT)
    if cat.finish(out/"migration-catalog.json"):ok=False
    (out/"migration-compatibility.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    assert len({s["id"] for r in records for g in r["stepGroups"] for s in g["steps"]})==91
    assert sum(len(s["timers"]) for r in records for g in r["stepGroups"] for s in g["steps"])==45
    assert sum(len(r["ingredients"]) for r in records)==99
    assert sum(bool(s["image"]) for r in records for g in r["stepGroups"] for s in g["steps"])==90
    if not ok:return 1
    pack(canonical,records,out/"GNOME-CHEF-V1-REVIEW.zip")
    return 0
if __name__=="__main__": raise SystemExit(main())
