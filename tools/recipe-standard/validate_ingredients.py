#!/usr/bin/env python3
"""Check exact alias coverage, product identities, source position inventory and units."""
import argparse
from common import *
from quantities import parse

def positions(canonical_root, feature_root):
    main=load(Path(canonical_root)/"data.json")
    feature=load(Path(feature_root)/"data.json")
    android=load(Path(feature_root)/"chef-android/app/src/main/assets/recipes.json")["recipes"]
    by={r["id"]:r for r in android}
    result=[]
    for r in main:
        rid=r["id"]; ing=r.get("ingredients")
        if ing is None:
            a=by.get(rid)
            if not a or a.get("sourceMarkdown")!=r.get("markdown"):
                raise ValueError(f"{rid}: Нет совпадающего структурированного источника")
            ing=a["ingredients"]
        for i in ing:result.append({"recipeId":rid,**i})
    return main,feature,android,result

def validate_registry(canonical_root=ROOT,feature_root=ROOT,registry_root=REGISTRY):
    out=Report("ingredients")
    products=load(Path(registry_root)/"ingredients.json")
    units=load(Path(registry_root)/"units.json")
    aliases=load(Path(registry_root)/"ingredient-aliases.json")
    unit_ids={u["id"] for u in units}
    def err(code,p,msg,rid=None,oid=None):out.add("ERROR",code,rid,p,msg,"Исправить справочник, не исходную рецептуру",oid)
    seen=set();expected={};unit_aliases={}
    for u in units:
        for a in u["aliases"]:
            key=norm(a)
            if key in unit_aliases and unit_aliases[key]!=u["id"]:err("UNIT_ALIAS",u["id"],"Конфликт алиасов единиц")
            unit_aliases[key]=u["id"]
    if len(unit_ids)!=len(units):err("UNIT_DUP","units","Повторный ID единицы")
    for p in products:
        pid=p["id"]
        if pid in seen or not re.fullmatch(r"[a-z][a-z0-9_]*",pid):err("REG_ID",pid,"Повторный/некорректный productId")
        seen.add(pid)
        if not p["name"].strip() or not p["category"].strip():err("REG_NAME",pid,"Пустое название/категория")
        if set(p["units"])-unit_ids:err("REG_UNIT",pid,"Неизвестная единица")
        if p["icon"] is not None and not safe_path(p["icon"]):err("REG_PATH",pid,"Небезопасный путь иконки")
        for a in [p["name"],*p["aliases"]]:
            key=norm(a)
            if not key or key in expected and expected[key]!=pid:err("REG_ALIAS",pid,"Пустой или неоднозначный алиас")
            expected[key]=pid
    if expected!=aliases:err("REG_ALIAS_INDEX","ingredient-aliases.json","Индекс не совпадает с основным справочником")
    main,feature,android,uses=positions(canonical_root,feature_root)
    by={p["id"]:p for p in products}; actual=[];ambiguities=[]
    for i in uses:
        pid=aliases.get(norm(i["name"]));rid=i["recipeId"]
        if pid not in by:err("REG_COVERAGE",i["name"],"Нет точного соответствия",rid);continue
        actual.append({**i,"productId":pid})
        prod=by[pid]
        if rid not in prod["recipeIds"]:err("REG_USAGE",i["name"],"Нет ссылки на рецепт",rid,pid)
        q=parse(i["quantity"],units)
        if q["unit"] and q["unit"] not in prod["units"]:err("REG_UNIT_USED",i["name"],"Фактическая единица отсутствует в справочнике",rid,pid)
        if q["kind"]=="unknown":out.add("WARNING","RAW_REVIEW",rid,i["name"],i["quantity"],"Не нормализовать без проверки",pid)
        if prod["verification"]=="manual-review":ambiguities.append({"recipeId":rid,"name":i["name"],"productId":pid})
    if actual!=load(Path(registry_root)/"source-positions.json"):err("REG_SNAPSHOT","source-positions.json","Исходные позиции изменились; обновить аудит")
    # Compare every snapshot, not only main. The 1..10 legacy feature and Android
    # may have other names; flag but never normalize by substring.
    for source,records in [("feature",feature),("android",android)]:
        for r in records:
            for i in r.get("ingredients",[]):
                if norm(i["name"]) not in aliases:err("REG_OTHER",source,i["name"],r["id"])
    out.details={"products":len(products),"usedProducts":sum(bool(p["recipeIds"]) for p in products),"uniqueSourcePositions":len(uses),"mapped":len(actual),"ambiguities":ambiguities,"units":len(units)}
    return out

def main():
    p=argparse.ArgumentParser(description=__doc__);add_roots(p);a=p.parse_args()
    return validate_registry(a.canonical_root,a.feature_root,a.registry).finish(a.json_report)
if __name__=="__main__":raise SystemExit(main())
