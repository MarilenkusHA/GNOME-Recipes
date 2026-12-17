"""Validate canonical recipes (standard library only)."""
import hashlib
import json
import re
import sys
from pathlib import Path
from datetime import datetime
from ingredient_choices import ChoiceValidationError, validate_ingredient_choices
ROOT = Path(__file__).resolve().parents[1]
CATEGORIES = set("Блины и оладьи|Чай и напитки|Выпечка|Основные блюда|Супы|Салаты|Мясные блюда|Рыба и морепродукты|Паста и лапша|Десерты|Аэрогриль|Хлебопечка|Пароварка|Тестомес|Духовка|Сковорода".split("|"))
ICONS = set("leaf heart bread bolt star pot pastry oven pasta catalog".split())
LEGACY = set(range(1,11))
errors = []
def require(ok, msg):
    if not ok: errors.append(msg)
def nonempty(v):
    return isinstance(v,str) and v.strip() not in ("","—","Скоро")
def integer(v):
    return type(v) is int
def artwork(v, expected):
    if v != expected:
        errors.append("Expected image path: " + expected)
        return
    p = ROOT / expected
    if not p.is_file():
        errors.append("Missing image: " + expected)
        return
    with p.open("rb") as f: h = f.read(12)
    require(h[:4] == b"RIFF" and h[8:12] == b"WEBP", "Invalid WebP: " + expected)
def quota_missing(r, root=ROOT):
    """Validate an explicit exception against exact absent slots. No implicit waivers."""
    if "artworkException" not in r:
        return set()
    e=r["artworkException"]
    if not isinstance(e,dict) or set(e)-{"version","reason","scope","observedAt","resetAt","missingPaths","missingIngredientIcons"}:
        raise ValueError("Invalid artwork exception")
    if type(e.get("version")) is not int or e["version"]!=1 or e.get("reason")!="image_generation_quota_exhausted" or e.get("scope")!="account_global":
        raise ValueError("Invalid artwork exception reason/scope")
    def time(s):
        if not isinstance(s,str): raise ValueError("Invalid quota timestamp")
        dt=datetime.fromisoformat(s.replace("Z","+00:00"))
        if dt.tzinfo is None: raise ValueError("Quota timestamp needs timezone")
        return dt
    observed=time(e.get("observedAt"))
    if "resetAt" in e and time(e["resetAt"])<observed:
        raise ValueError("Invalid quota reset timestamp")
    n=f"{r['id']:03d}"
    slots=[(r.get("dishImage"),f"recipes/photos/{n}.webp"),(r.get("ingredientImage"),f"recipes/ingredients/{n}.webp")]
    slots += [(s.get("image"),f"recipes/images/{n}/{s['id']}.webp") for g in r["stepGroups"] for s in g["steps"]]
    missing={p for value,p in slots if value is None}
    for value,p in slots:
        if value is not None and value!=p: raise ValueError("Noncanonical artwork slot: "+p)
    declared=e.get("missingPaths")
    if not isinstance(declared,list) or any(not isinstance(p,str) for p in declared) or len(set(declared))!=len(declared) or set(declared)!=missing:
        raise ValueError("Artwork exception missingPaths must equal absent required slots")
    icons=e.get("missingIngredientIcons",[])
    if not isinstance(icons,list): raise ValueError("Invalid missing ingredient icon list")
    seen=set()
    for icon in icons:
        if not isinstance(icon,dict) or set(icon)!={"row","path"} or type(icon["row"]) is not int or not 0<=icon["row"]<len(r.get("ingredients",[])) or icon["row"] in seen:
            raise ValueError("Invalid missing ingredient icon row")
        seen.add(icon["row"])
        path=icon["path"]
        if not isinstance(path,str) or not re.fullmatch(rf"recipes/images/{n}/ingredient-[a-f0-9]{{64}}\.webp",path) or r["ingredients"][icon["row"]].get("image"):
            raise ValueError("Invalid missing ingredient icon path")
        missing.add(path)
    if not missing: raise ValueError("Empty artwork exception; remove the marker")
    if any((root/p).exists() for p in missing): raise ValueError("Declared missing artwork already exists")
    return missing

def main():
    errors.clear()
    data = json.loads((ROOT / "data.json").read_text(encoding="utf-8"))
    if not isinstance(data,list) or not data or any(not isinstance(r,dict) for r in data):
        print("Invalid or empty catalog",file=sys.stderr)
        return 1
    seen, steps_seen = set(), set()
    for r in data:
        rid = r.get("id")
        if not integer(rid) or rid < 1:
            errors.append(f"Invalid ID: {rid}")
            continue
        label = f"Recipe {rid}"
        require(rid not in seen,label+": duplicate ID")
        seen.add(rid)
        strict = rid not in LEGACY
        try:
            waived = quota_missing(r, ROOT)
            if waived and not strict: raise ValueError("Legacy recipe cannot use quota exception")
        except (ValueError,TypeError,KeyError) as exc:
            errors.append(label+": "+str(exc)); waived=set()
        for k in ("title","category","markdown","cookingTime","catalogLabel","catalogIcon","yieldLabel","difficulty"):
            require(nonempty(r.get(k)),label+": missing "+k)
        require("recipeTip" not in r or isinstance(r["recipeTip"],str),label+": recipeTip type")
        for item in r.get("ingredients",[]) or []:
            if "image" in item:
                value=item["image"]
                if not isinstance(value,str) or not re.fullmatch(rf"recipes/images/{rid:03d}/ingredient-[a-f0-9]{{64}}\.webp",value):
                    errors.append(label+": invalid ingredient image")
                else:
                    artwork(value,value)
                    if (ROOT/value).is_file(): require(hashlib.sha256((ROOT/value).read_bytes()).hexdigest()==Path(value).stem.removeprefix("ingredient-"),label+": ingredient image hash")
        require(r.get("category") in CATEGORIES,label+": category")
        require(r.get("catalogIcon") in ICONS,label+": icon")
        require(len(r.get("catalogLabel") or "")<=22,label+": long label")
        require(bool(re.search(r"[0-9].*(мин|ч)",r.get("cookingTime") or "")),label+": time")
        require(r.get("difficulty") in ("Легко","Средне","Сложно"),label+": difficulty")
        require(integer(r.get("basePortions")) and 0<=r["basePortions"]<=60,label+": portions")
        try:
            validate_ingredient_choices(r, root=ROOT)
        except ChoiceValidationError as exc:
            errors.append(label+": "+str(exc))
        if strict:
            path=f"recipes/photos/{rid:03d}.webp"
            if path not in waived: artwork(r.get("dishImage"),path)
        if r.get("ingredientImage"):
            artwork(r.get("ingredientImage"),f"recipes/ingredients/{rid:03d}.webp")
        groups = r.get("stepGroups")
        require(isinstance(groups,list) and bool(groups),label+": groups")
        for g in groups or []:
            require(nonempty(g.get("title")) and type(g.get("alternative")) is bool,label+": group metadata")
            steps = g.get("steps")
            require(isinstance(steps,list) and bool(steps),label+": empty group")
            for s in steps or []:
                sid=s.get("id")
                if not isinstance(sid,str) or not re.fullmatch(r"[0-9A-Za-z-]+",sid) or not sid.startswith(f"{rid}-"):
                    errors.append(label+": invalid step ID")
                    continue
                require(sid not in steps_seen,sid+": duplicate")
                steps_seen.add(sid)
                require(nonempty(s.get("title")) and nonempty(s.get("text")),sid+": title/text")
                if strict or s.get("image") is not None:
                    path=f"recipes/images/{rid:03d}/{sid}.webp"
                    if path not in waived: artwork(s.get("image"),path)
                timers=s.get("timers")
                require(isinstance(timers,list),sid+": timers")
                for t in timers or []:
                    lo,hi=t.get("minSeconds"),t.get("maxSeconds")
                    require(integer(lo) and integer(hi) and 0<lo<=hi and nonempty(t.get("label")),sid+": timer")
    if errors:
        print("\n".join(errors),file=sys.stderr)
        return 1
    print(f"Validated {len(seen)} recipes, {len(steps_seen)} steps; legacy exceptions: {len(seen & LEGACY)}.")
    return 0
if __name__=="__main__":
    sys.exit(main())
