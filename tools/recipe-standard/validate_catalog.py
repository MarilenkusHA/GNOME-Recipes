#!/usr/bin/env python3
"""Legacy audit and V1.0 readiness; never rewrite recipes."""
import argparse
from pathlib import Path
from common import *
from validate_recipe import routes,validate
from validate_ingredients import positions
from validate_artwork import inventory

def audit(canonical_root=ROOT,feature_root=ROOT,registry_root=REGISTRY,artwork_dir=None,only_id=None):
    out=Report("legacy");main,feature,android,uses=positions(canonical_root,feature_root)
    products=load(Path(registry_root)/"ingredients.json");aliases=load(Path(registry_root)/"ingredient-aliases.json")
    by={p["id"]:p for p in products}; known=set(); global_steps=set();rows=[]
    art=None;art_products={}
    if artwork_dir:
        art={r["id"]:r for r in load(Path(artwork_dir)/"recipe-artwork.json")}
        art_products={p["productId"]:p for p in load(Path(artwork_dir)/"artwork-registry.json")["products"]}
    for r in main:
        rid=r["id"]
        if rid in known:out.add("ERROR","CAT_ID",rid,"/id","Повторный ID","Сохранить уникальность")
        known.add(rid)
        if only_id is not None and rid!=only_id:continue
        gs=r["stepGroups"];ss=[s for g in gs for s in g["steps"]];tt=[t for s in ss for t in s["timers"]]
        for s in ss:
            if s["id"] in global_steps:out.add("ERROR","CAT_STEP",rid,"/stepGroups","Повторный ID шага","Не перенумеровывать без миграции",s["id"])
            global_steps.add(s["id"])
            if not s["id"].startswith(str(rid)+"-") or not s["text"].strip() or not s["title"].strip():out.add("ERROR","LEGACY_STEP",rid,"/stepGroups","Некорректный старый шаг","Проверить вручную",s["id"])
            for t in s["timers"]:
                if not (0<t["minSeconds"]<=t["maxSeconds"]):out.add("ERROR","LEGACY_TIMER",rid,"/stepGroups","Некорректный старый таймер","Проверить источник",s["id"])
        ing=[i for i in uses if i["recipeId"]==rid];mapped=[aliases.get(norm(i["name"])) for i in ing]
        img=art.get(rid) if art else None
        art_count=sum(bool(x["metadata"] and x["metadata"]["decodable"]) for x in img["steps"]) if img else sum(bool(s["image"] and (Path(canonical_root)/s["image"]).is_file()) for s in ss)
        missing=[]
        for field in ("shortTitle","description","schemaVersion","overview","ingredientDetails","methods","provenance","time","yield","advice"):
            if field not in r and not(field=="methods" and len(routes(rid,gs))==1):missing.append(field)
        if not r.get("ingredients"):missing.append("ingredients (legacy)")
        if not r.get("dishImage"):missing.append("dishImage (legacy cover)")
        if art_count!=len(ss):missing.append("step images")
        if img and (img["coverProblems"] or img["stillProblems"] or any(s["problems"] for s in img["steps"])):missing.append("artwork standard review")
        if any(not x or by[x]["verification"]=="manual-review" for x in mapped):missing.append("ingredient manual review")
        if any(not x or art_products.get(x,{}).get("status") not in ("verified","shared") for x in mapped):missing.append("icon approval")
        for field in missing:out.add("MISSING","V1_GAP",rid,field,"Не готово к V1.0","Заполнить/проверить на этапе миграции")
        rows.append({"id":rid,"title":r["title"],"mainInfo":all(r.get(k) for k in ("title","category","difficulty","cookingTime","yieldLabel")),"ingredients":len(ing),"structuredIngredients":bool(r.get("ingredients")),"mapped":sum(bool(x) for x in mapped),"iconStatuses":[art_products.get(x,{}).get("status","not-scanned") for x in mapped],"cover":img["coverSource"] if img else "not-scanned","coverTechnical":bool(img and img["cover"] and img["cover"]["decodable"]),"stillTechnical":bool(img and img["still"] and img["still"]["decodable"]),"steps":len(ss),"illustrations":art_count,"overview":bool(r.get("overview")),"timers":len(tt),"routes":[[s["id"] for j in route for s in gs[j]["steps"]] for route in routes(rid,gs)],"advice":bool(r.get("recipeTip")),"stepAdvice":sum(bool(s.get("tip")) for s in ss),"missing":missing,"ready":not missing})
    if only_id is not None and only_id not in known:out.add("ERROR","UNKNOWN_ID",only_id,"/id","Рецепт не найден","Проверить ID")
    out.details={"mainCount":len(main),"featureCount":len(feature),"androidCount":len(android),"recipes":rows,"steps":sum(x["steps"] for x in rows),"illustrations":sum(x["illustrations"] for x in rows),"timers":sum(x["timers"] for x in rows)}
    return out

def markdown(report,path):
    d=report.details;lines=["# Готовность каталога V1.0","",f"main {d['mainCount']}; feature {d['featureCount']}; Android {d['androidCount']}; шаги {d['steps']}; иллюстрации {d['illustrations']}; таймеры {d['timers']}.","","| ID | Название | Основное | Ингр./сопоставлено | Иконки | Обложка | Натюрморт | Шаги/иллюстр. | Обзор | Таймеры | Маршруты | Совет | Готовность |","|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in d["recipes"]:
        lines.append(f"| {r['id']} | {r['title']} | {'да' if r['mainInfo'] else 'нет'} | {r['ingredients']}/{r['mapped']} | {', '.join(sorted(set(r['iconStatuses'])))} | {r['cover']} | {r['stillTechnical']} | {r['steps']}/{r['illustrations']} | {r['overview']} | {r['timers']} | {len(r['routes'])} | {r['advice']} | {'ready' if r['ready'] else '; '.join(r['missing'])} |")
    lines+=["","Автоматически: сохранить ID, исходные тексты, группы, таймеры, пути, проверенные количества. Вручную: неоднозначные продукты/иконки, технология, права, неизвестные даты/время/выход, новые обзоры и советы. Не восстанавливать отсутствующие сведения догадками. Сохранить особый маршрут №002 и альтернативы №003/004/012."]
    Path(path).write_text("\n".join(lines)+"\n",encoding="utf-8")

def main():
    p=argparse.ArgumentParser(description=__doc__);add_roots(p);p.add_argument("--mode",choices=["legacy","catalog"],default="legacy");p.add_argument("--id",type=int);p.add_argument("--artwork-dir",type=Path);p.add_argument("--markdown-report",type=Path);p.add_argument("--catalog",type=Path,help="V1.0 массив для режима catalog");a=p.parse_args()
    if a.mode=="catalog":
        out=Report("catalog");seen=set();step_ids=set()
        records=load(a.catalog or a.canonical_root/"data.json")
        for r in records:
            rid=r.get("id")
            if rid in seen:out.add("ERROR","CAT_ID",rid,"/id","Повторный ID","Исправить каталог")
            seen.add(rid)
            sub=validate(r,canonical_root=a.canonical_root,registry_root=a.registry,feature_root=a.feature_root);out.extend(sub)
            for g in r.get("stepGroups",[]):
                for s in g.get("steps",[]):
                    if s.get("id") in step_ids:out.add("ERROR","CAT_STEP",rid,"/stepGroups","Повторный ID шага в каталоге","Исправить без потери прогресса",s.get("id"))
                    step_ids.add(s.get("id"))
        out.details={"count":len(records)}
    else:
        out=audit(a.canonical_root,a.feature_root,a.registry,a.artwork_dir,a.id)
        if a.markdown_report:markdown(out,a.markdown_report)
    return out.finish(a.json_report)
if __name__=="__main__":raise SystemExit(main())
