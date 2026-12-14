"""Validate canonical recipes (standard library only)."""
import hashlib
import json
import re
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
CATEGORIES = set("Блины и оладьи|Чай и напитки|Домашняя выпечка|Выпечка|Основные блюда|Супы|Салаты|Мясные блюда|Рыба и морепродукты|Паста и лапша|Десерты|Аэрогриль|Хлебопечка|Пароварка|Тестомес|Духовка|Сковорода".split("|"))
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
def main():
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
        if strict:
            artwork(r.get("dishImage"),f"recipes/photos/{rid:03d}.webp")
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
                    artwork(s.get("image"),f"recipes/images/{rid:03d}/{sid}.webp")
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
