"""Assemble the isolated review from a verified TZ3 review directory.
Character originals are mandatory for a complete package, not substituted.
"""
import argparse, copy, hashlib, json, re, shutil
from pathlib import Path
from PIL import Image
def load(p): return json.loads(p.read_text(encoding="utf-8"))
def dump(p,v): p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
def project(base,ed):
    assert [r["id"] for r in base]==[r["id"] for r in ed["recipes"]]
    result=copy.deepcopy(base)
    for r,e in zip(result,ed["recipes"]):
        r["description"]=e["description"]
        r["time"]=e["estimates"][0]["time"]
        r["overview"]=e["overview"]
        r["advice"]=e["advice"];r["successAdvice"]=e["successAdvice"]
        for d,j in zip(r["ingredientDetails"],e["ingredients"]):
            assert (d["id"],d["productId"],d["quantity"]["raw"])==(j["id"],j["productId"],j["raw"])
            d["required"]=j["required"];d["shopping"]=j["shopping"];d["quantity"]["scalable"]=j["scalable"]
        s=[s for g in r["stepGroups"] for s in g["steps"]]
        for x,y in zip(s,e["steps"]):
            assert x["id"]==y["id"] and x["text"]==y["originalText"]
            x.update(title=y["title"],text=y["text"],advice=y["advice"])
    return result

def shopping_plan(recipe, editorial, portions=None):
    """One line per compatible product position, not per step; unresolved choices stay pending."""
    if portions is not None and (not recipe["basePortions"] or portions<=0):
        raise ValueError("Portions cannot be scaled without a positive source base")
    scale=portions/recipe["basePortions"] if portions is not None else 1
    lines=[];pending=[];optional=[];merged={}
    for d,e in zip(recipe["ingredientDetails"],editorial["ingredients"]):
        assert d["id"]==e["id"]
        q=copy.deepcopy(d["quantity"]);q["scalable"]=e["scalable"]
        row={"productId":d["productId"],"name":d["name"],"sourceIds":[d["id"]],"raw":[q["raw"]],"quantity":q,"selection":e["selection"]}
        if not e["required"] or e["shopping"] is False:
            optional.append(row);continue
        if e["shopping"] is None:
            row["pendingKind"]="one-choice" if d["productId"]=="crab_or_red_fish" else "split" if d["productId"] in ("salt_black_pepper_combo","salt_pepper_combo") else "clarify"
            pending.append(row);continue
        if q["scalable"] and q["kind"] in ("exact","range","fraction"):
            if q["value"] is not None:q["value"]*=scale
            if q["min"] is not None:q["min"]*=scale
            if q["max"] is not None:q["max"]*=scale
            # Fraction source is retained in raw; scaled numbers are not a rewritten source fraction.
            q.pop("fraction",None)
            if q["kind"]=="fraction":q["kind"]="exact"
            if q["unit"]=="piece" and q["value"] is not None and q["value"]%1:
                row["manualNote"]="Дробное количество: согласовать, не округлять автоматически"
            key=(d["productId"],q["unit"],q["qualifier"],q["kind"],e["required"])
            if key in merged and not e["selection"]:
                prev=merged[key];prev["sourceIds"]+=row["sourceIds"];prev["raw"]+=row["raw"]
                for k in ("value","min","max"):
                    if q[k] is not None:prev["quantity"][k]+=q[k]
                continue
            if not e["selection"]:merged[key]=row
        lines.append(row)
    return {"lines":lines,"pending":pending,"excluded":optional}

def main():
    p=argparse.ArgumentParser();p.add_argument("--review",type=Path,required=True);p.add_argument("--editorial",type=Path,required=True);p.add_argument("--characters",type=Path);p.add_argument("--text-only",action="store_true");a=p.parse_args()
    root=a.review; ed=load(a.editorial/"editorial.json");base=load(root/"catalog.json")
    original=(root/"RECIPE-REVIEW.html").read_text(encoding="utf-8")
    match=re.search(r'<script id="catalog-data" type="application/json">(.*?)</script>',original,re.S)
    assert match, "Missing TZ3 original review metadata"
    old=json.loads(match.group(1));assert old["recipes"]==base
    dump(root/"editorial-catalog.json",project(base,ed))
    dump(root/"shopping-preview.json",[{"id":r["id"],**shopping_plan(r,e)} for r,e in zip(base,ed["recipes"])])
    for f in a.editorial.glob("*.md"):shutil.copy2(f,root/f.name)
    shutil.copy2(a.editorial/"editorial.json",root/"editorial.json")
    shutil.copy2(a.editorial/"characters-manifest.json",root/"characters-manifest.json")
    (root/"RECIPE-REVIEW-3.1.html").write_text((a.editorial/"template.html").read_text(encoding="utf-8").replace("__REVIEW_DATA__",json.dumps({"catalog":old,"editorial":ed},ensure_ascii=False).replace("<","\\u003c")),encoding="utf-8")
    if a.text_only:
        print("TEXT-ONLY assembly: originals not copied; not a complete review.")
        return
    assert a.characters is not None, "Original character directory required"
    dest=root/"assets/gnome";dest.mkdir(parents=True,exist_ok=True)
    for k,x in ed["characters"].items():
        src=a.characters/x["file"];b=src.read_bytes()
        assert len(b)==x["bytes"] and hashlib.sha256(b).hexdigest()==x["sha256"]
        with Image.open(src) as im:
            im.load();assert im.format=="WEBP" and im.mode=="RGBA" and im.size==(1024,1536)
            assert im.getchannel("A").getextrema()==(0,254)
        shutil.copy2(src,dest/src.name)
    shutil.copy2(root/"RECIPE-REVIEW.html",root/"RECIPE-REVIEW-TZ3.html")
    shutil.copy2(root/"RECIPE-REVIEW-3.1.html",root/"RECIPE-REVIEW.html")
    print("Complete isolated review: 4 exact originals")
if __name__=="__main__":main()
