#!/usr/bin/env python3
"""Inventory originals and archive members, check actual pixel transparency, render contact sheets."""
from __future__ import annotations
import argparse, base64, json, re, zipfile, stat
from collections import defaultdict
from io import BytesIO
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from common import *
from artwork import inspect, problems
from validate_ingredients import positions

def read_icon(product,canonical_root,feature_root):
    path=product["icon"];source=product["artworkSource"]
    if not safe_path(path):raise ValueError("Небезопасный путь иконки")
    if source=="main":return read_relative(canonical_root,path)
    if not source or not safe_path(source) or not source.endswith(".zip"):raise ValueError("Неизвестный источник иконки")
    root=Path(feature_root).resolve()
    archive=root/source
    if not archive.resolve().is_relative_to(root) or archive.is_symlink():raise ValueError("Небезопасный архив")
    try:
        with zipfile.ZipFile(archive) as z:
            info=z.getinfo(path)
            if info.file_size>16*1024*1024 or stat.S_ISLNK(info.external_attr>>16):raise ValueError("Некорректная запись иконки")
            return z.read(info)
    except (KeyError,zipfile.BadZipFile) as e:raise ValueError("Иконка в архиве не найдена") from e

def image_entries(canonical_root,feature_root):
    """Read ordinary files and ZIPs, never extract ZIP members."""
    for origin,root in [("main",Path(canonical_root)),("feature",Path(feature_root))]:
        for parent in (root/"recipes",root/"chef-android/app/src/main/assets"):
            if parent.exists():
                for p in sorted(parent.rglob("*")):
                    if p.is_file() and p.suffix.lower() in (".webp",".png",".jpg",".jpeg"):
                        yield origin,p.relative_to(root).as_posix(),None,p.read_bytes()
        parent=root/"chef-android"
        if parent.exists():
            for zpath in sorted(parent.glob("*.zip")):
                archive=zpath.relative_to(root).as_posix()
                with zipfile.ZipFile(zpath) as z:
                    seen=set()
                    for info in z.infolist():
                        if info.is_dir():continue
                        name=info.filename
                        if not safe_path(name) or name.casefold() in seen or stat.S_ISLNK(info.external_attr>>16):
                            raise ValueError(f"Небезопасная запись утверждённого ZIP {archive}:{name}")
                        seen.add(name.casefold())
                        if Path(name).suffix.lower() not in (".webp",".png",".jpg",".jpeg"):continue
                        if info.file_size>32*1024*1024:raise ValueError(f"Слишком большой файл {archive}:{name}")
                        yield origin,name,archive,z.read(info)

def legacy_photos(root,recipes):
    html=(Path(root)/"index.html").read_text(encoding="utf-8")
    dm=re.search(r"\bDATA\s*=\s*(\[.*?\])\s*,META\s*=",html,re.S)
    pm=re.search(r"\bPHOTOS\s*=\s*(\{[^}]+\})\s*,ICONS\s*=",html)
    if not dm or not pm:raise ValueError("Legacy DATA/PHOTOS не найдены")
    book=loads(dm.group(1));photos=loads(pm.group(1))
    by=defaultdict(list)
    for i,r in enumerate(book):by[r["title"]].append(i)
    for r in recipes:
        indexes=by.get(r["title"],[])
        if len(indexes)!=1:continue
        value=photos.get(str(indexes[0]))
        if not value:continue
        match=re.fullmatch(r"data:image/(webp|jpeg);base64,([A-Za-z0-9+/=]+)",value)
        if not match:raise ValueError(f"Некорректная legacy обложка {r['id']}")
        yield r["id"],base64.b64decode(match.group(2),validate=True)

def legacy_icon_table(root, raw_entries=None):
    # Inspect the old index's separate ICONS table; only actual data URIs are images.
    html=(Path(root)/"index.html").read_text(encoding="utf-8")
    m=re.search(r"\bICONS\s*=\s*",html)
    if not m:return {"found":False,"keys":[],"embeddedImages":[]}
    try:
        table,end=json.JSONDecoder().raw_decode(html[m.end():].lstrip())
    except json.JSONDecodeError:
        # Never treat a non-JSON JavaScript table as an absent resource.
        return {"found":True,"parsed":False,"keys":[],"embeddedImages":[]}
    if not isinstance(table,dict):return {"found":True,"parsed":False,"keys":[],"embeddedImages":[]}
    images=[]
    for key,value in table.items():
        if isinstance(value,str):
            match=re.fullmatch(r"data:image/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)",value)
            if match:
                data=base64.b64decode(match.group(2),validate=True)
                images.append({"key":key,**inspect(data)})
                if raw_entries is not None:raw_entries.append((key,data))
    return {"found":True,"parsed":True,"keys":list(table),"embeddedImages":images}

def current_icon(name,rules,code):
    t=norm(name)
    for key,aliases in rules.items():
        if any(norm(a) in t for a in aliases):return "recipes/product-icons/"+key+".webp"
    # Preserve exact order of existing Java substring rules.
    body=code[code.index("static String ingredient("):code.index("static String category(")]
    for block,base in [("additions","recipes/product-icons/"),("rules","art/ingredients/")]:
        m=re.search(r'String\[\]\[\]\s+'+block+r'\s*=\s*\{(.*?)\};',body,re.S)
        if not m:raise ValueError("Не найдены правила Art.ingredient")
        for row in re.findall(r"\{([^{}]+)\}",m.group(1)):
            values=re.findall(r'"([^"]+)"',row)
            if values and any(norm(a) in t for a in values[1:]):return base+values[0]+".webp"
    if t=="масло":return "art/ingredients/butter.webp"
    return "art/kitchen/vegetable_basket.webp"

def classify(p,meta):
    if p["artworkStatus"]=="missing":return "missing"
    if not p["icon"]:return "ambiguous"
    if not meta:return "missing"
    if not meta["decodable"] or problems(meta,"icon",False):return "invalid"
    if not p["recipeIds"]:return "unused"
    # Semantics cannot be established by decoding; retain ambiguity until human approval.
    if p.get("verification") in ("pending-visual","manual-review"):return "ambiguous"
    return p["artworkStatus"]

def font(size):
    for p in ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf","C:/Windows/Fonts/arial.ttf"]:
        if Path(p).exists():return ImageFont.truetype(p,size)
    return ImageFont.load_default()

def contact_sheets(entries,output,prefix='ingredient-icons',label='Инвентаризация иконок'):
    output=Path(output);output.mkdir(parents=True,exist_ok=True)
    import textwrap
    # One representative per unique byte hash, with all source paths in JSON.
    unique={}
    for rec,data in entries:unique.setdefault(rec["sha256"],(rec,data))
    items=list(unique.values())
    for page in range(0,len(items),24):
        canvas=Image.new("RGB",(1200,1600),"#fffaf0");d=ImageDraw.Draw(canvas);f=font(16);title=font(23)
        d.text((24,16),f"GNOME CHEF · {label} · {page//24+1}",fill="#393b32",font=title)
        for k,(r,data) in enumerate(items[page:page+24]):
            x=20+(k%4)*295;y=62+(k//4)*252
            d.rounded_rectangle((x,y,x+275,y+238),radius=10,outline="#b6a681",width=2,fill="#f7f1e4")
            if r["decodable"]:
                with Image.open(BytesIO(data)) as im:
                    im=im.convert("RGBA");im.thumbnail((150,142))
                    canvas.paste(im,(x+(275-im.width)//2,y+5),im)
            name=", ".join(r.get("productNames",[])) or ("Универсальная корзинка" if "vegetable_basket" in r["path"] else Path(r["path"]).stem)
            ids=", ".join(r.get("products",[])) or Path(r["path"]).stem
            lines=textwrap.wrap(name,29)[:2]+textwrap.wrap(ids,31)[:2]+[r["status"]+" · "+r["origin"],Path(r["archive"]).stem if r["archive"] else r["path"]]
            for i,line in enumerate(lines[:6]):d.text((x+7,y+148+i*15),line[:37],font=f,fill="#393b32")
        canvas.save(output/f"{prefix}-{page//24+1:02d}.png")
    return len(items),(len(items)+23)//24

def inventory(canonical_root=ROOT,feature_root=ROOT,registry_root=REGISTRY,output=None):
    out=Report("artwork")
    products=load(Path(registry_root)/"ingredients.json")
    main,feature,android,uses=positions(canonical_root,feature_root)
    by_path=defaultdict(list)
    for p in products:
        if p["icon"]:by_path[p["icon"]].append(p["id"])
    rule_index=load(Path(canonical_root)/"recipes/product-icons/index.json")
    code=(Path(feature_root)/"chef-android/app/src/main/java/home/gnome/chef/Art.java").read_text()
    actual_paths=defaultdict(list)
    for i in uses:
        actual_paths[current_icon(i["name"],rule_index,code)].append({"recipeId":i["recipeId"],"name":i["name"]})
    all_images=[];icons=[];canonical={};archives=[];icon_data=[]
    icon_names={Path(p).name for p in by_path}|{Path(p).name for p in actual_paths}
    for origin,path,archive,data in image_entries(canonical_root,feature_root):
        meta=inspect(data);rec={"origin":origin,"path":path,"archive":archive,**meta}
        all_images.append(rec)
        if origin=="main" and archive is None:canonical[path]=rec
        if archive and archive not in archives:archives.append(archive)
        candidate=path.startswith(("art/ingredients/","recipes/product-icons/")) or path=="art/kitchen/vegetable_basket.webp" or (archive and Path(path).name in icon_names) or (archive and re.search(r"(^|/)(ingredients|product.icons)(/|_)",path,re.I) and not "recipe_ingredients" in path)
        if candidate:
            rec={**rec,"products":by_path.get(path,[]),"uses":actual_paths.get(path,[]),"status":"fallback" if "vegetable_basket" in path else "invalid" if problems(meta,"icon",False) else "ambiguous" if by_path.get(path) else "unused"}
            icons.append(rec);icon_data.append((rec,data))
    lookup={(r["origin"],r["archive"],r["path"]):r for r in icons}
    product_rows=[]
    for p in products:
        key=("main",None,p["icon"]) if p["artworkSource"]=="main" else ("feature",p["artworkSource"],p["icon"])
        meta=lookup.get(key);status=classify(p,meta)
        product_rows.append({"productId":p["id"],"name":p["name"],"path":p["icon"],"source":p["artworkSource"],"status":status,"recipeIds":p["recipeIds"],"sha256":meta["sha256"] if meta else None,"technical":meta if meta else None})
    by_product={p["id"]:p for p in products}
    status_by={p["productId"]:p["status"] for p in product_rows}
    for icon in icons:
        icon["productNames"]=[by_product[x]["name"] for x in icon["products"]]
        if icon["status"] not in ("invalid","fallback"):
            states={status_by[x] for x in icon["products"]}
            if states=={"verified"}:icon["status"]="verified"
            elif states=={"unused"}:icon["status"]="unused"
            elif states=={"shared"}:icon["status"]="shared"
    legacy={rid:inspect(data) for rid,data in legacy_photos(canonical_root,main)}
    # Feature legacy table can differ from main: check both independent sources.
    legacy_feature={rid:inspect(data) for rid,data in legacy_photos(feature_root,feature)}
    recipes=[];missing_steps=[];invalid=[]
    for r in main:
        rid=r["id"];n=f"{rid:03d}";cover=canonical.get(r.get("dishImage")) or legacy.get(rid)
        still=canonical.get(f"recipes/ingredients/{n}.webp")
        steps=[]
        for g in r["stepGroups"]:
            for s in g["steps"]:
                path=s.get("image");meta=canonical.get(path);expected=f"recipes/images/{n}/{s['id']}.webp"
                row={"id":s["id"],"title":s["title"],"path":path,"expected":expected,"metadata":meta,"problems":problems(meta,"step") if meta else ["Нет ссылки/файла"]}
                if not meta:
                    row["candidates"]=[{"path":x["path"],"origin":x["origin"],"archive":x["archive"]} for x in all_images if Path(x["path"]).stem==s["id"] or (f"/{n}/" in x["path"] and ("rest" in x["path"] or "serving" in x["path"]))]
                    missing_steps.append({"recipeId":rid,**row})
                if row["problems"]:invalid.append({"recipeId":rid,"id":s["id"],"problems":row["problems"]})
                steps.append(row)
        recipes.append({"id":rid,"coverSource":"canonical" if r.get("dishImage") and canonical.get(r["dishImage"]) else "legacy" if cover else "missing","cover":cover,"coverProblems":problems(cover,"cover" if r.get("dishImage") and canonical.get(r["dishImage"]) else "legacy-cover") if cover else ["Нет обложки"],"still":still,"stillProblems":problems(still,"still") if still else ["Нет натюрморта"],"steps":steps})
    # Audit is non-mutating; historical missing/invalid assets are migration findings, not tool failure.
    for row in product_rows:
        if row["status"] in ("missing","invalid","ambiguous") and row["recipeIds"]:out.add("MISSING" if row["status"]=="missing" else "WARNING","ICON_"+row["status"].upper(),None,row["path"] or row["productId"],row["name"],"Проверить контактный лист и соответствие; не генерировать дубликат",row["productId"])
    for row in missing_steps:out.add("MISSING","STEP_ART",row["recipeId"],row["expected"],row["title"],"Проверить кандидаты и согласовать иллюстрацию",row["id"])
    legacy_raw=[]
    legacy_tables={"main":legacy_icon_table(canonical_root,legacy_raw),"feature":legacy_icon_table(feature_root)}
    # Old HTML thumbnails are not reusable master artwork. Preserve keys and
    # deduplicate by bytes; label the misleading duplicate assignments.
    old_icon_data=[]
    legacy_by_hash={}
    legacy_alias_map={"Мука":["flour_unspecified"],"Молоко":["milk"],"Сливочное масло":["butter"],"Сахар":["sugar"],"Яйцо":["egg"],"Сухие дрожжи":["dry_yeast"],"Соль":["salt"],"Ванилин":["vanillin"],"Корица":["cinnamon"],"pork":["pork_neck_preferred"],"garlic":["garlic"],"oil":["oil_unspecified"],"paprika":["paprika_unspecified"],"pepper":["black_pepper"]}
    for key,data in legacy_raw:
        if key not in legacy_alias_map:continue
        sha=digest(data)
        if sha not in legacy_by_hash:
            entry={"origin":"main","path":"index.html#ICONS/"+key,"archive":None,"products":[],"productNames":[],"status":"invalid",**inspect(data)}
            legacy_by_hash[sha]=entry
            old_icon_data.append((entry,data))
        entry=legacy_by_hash[sha]
        entry["products"].extend(legacy_alias_map[key])
        entry["productNames"].append(key)
    summary={"legacyIngredientKeys":sum(key in legacy_alias_map for key,_ in legacy_raw),"legacyUniqueIngredientHashes":len(legacy_by_hash),"totalUniqueIngredientHashes":len({x["sha256"] for x in icons if x["status"]!="fallback"}|set(legacy_by_hash)),"allImageFiles":len(all_images),"archiveCount":len(archives),"archives":archives,"iconFiles":len(icons),"uniqueIconHashes":len({x["sha256"] for x in icons}),"runtimeIngredientIcons":sum(x["archive"]=="chef-android/chef-art-v1.zip" and x["path"].startswith("art/ingredients/") for x in icons),"canonicalProductIcons":sum(x["origin"]=="main" and x["path"].startswith("recipes/product-icons/") for x in icons),"legacyCovers":len(legacy),"featureLegacyCovers":len(legacy_feature),"legacyIconTables":legacy_tables,"productStatuses":{k:sum(x["status"]==k for x in product_rows) for k in ("verified","shared","missing","fallback","ambiguous","invalid","unused")},"missingSteps":missing_steps,"invalidSteps":invalid}
    out.details=summary
    if output:
        output=Path(output);output.mkdir(parents=True,exist_ok=True)
        dump(output/"artwork-registry.json",{"summary":summary,"icons":icons,"products":product_rows,"actualMappings":dict(actual_paths),"legacyIngredientIcons":list(legacy_by_hash.values()),"allImages":all_images})
        dump(output/"recipe-artwork.json",recipes)
        count,pages=contact_sheets(icon_data,output/"contact-sheets")
        out.details["contactSheets"]=pages
        _,old_pages=contact_sheets(old_icon_data,output/"contact-sheets",prefix="legacy-icons",label="Старые HTML-миниатюры")
        out.details["legacyContactSheets"]=old_pages
        md=["# Инвентаризация графики","",f"Файлов иконок-кандидатов: {len(icons)}, уникальных SHA-256: {count}; контактных листов: {pages}.","",f"Архивы: {', '.join(archives)}.","","| Продукт | ID | Статус | Путь | Рецепты |","|---|---|---|---|---|"]
        for p in product_rows:md.append(f"| {p['name']} | {p['productId']} | {p['status']} | {p['path'] or '—'} | {p['recipeIds']} |")
        md+=["","## Шаги без ссылки/файла",*["- "+str(x) for x in missing_steps],"","## Ограничения","Техническая проверка не доказывает художественное соответствие. Согласование контактных листов владельцем обязательно."]
        (output/"ARTWORK-AUDIT.md").write_text("\n".join(md)+"\n",encoding="utf-8")
    return out

def main():
    p=argparse.ArgumentParser(description=__doc__);add_roots(p);p.add_argument("--output",type=Path);a=p.parse_args()
    try:return inventory(a.canonical_root,a.feature_root,a.registry,a.output).finish(a.json_report)
    except (ValueError,OSError,zipfile.BadZipFile) as e:
        out=Report("artwork");out.add("ERROR","ART_INVENTORY",None,"/",str(e),"Проверить источники");return out.finish(a.json_report)
if __name__=="__main__":raise SystemExit(main())
