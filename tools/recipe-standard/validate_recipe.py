#!/usr/bin/env python3
"""Schema + semantic validation. No writes except explicit report output."""
from __future__ import annotations
import argparse, re
from datetime import datetime
from pathlib import Path
from jsonschema import Draft202012Validator, FormatChecker
from common import *
from quantities import check_quantity
from artwork import check_file

def routes(recipe_id, groups):
    flags=[g["alternative"] for g in groups]
    if recipe_id==2 and flags==[False,True]:
        return [[0],[1]]
    alternatives=[i for i,f in enumerate(flags) if f]
    if len(alternatives)>1:
        return [[i for i,f in enumerate(flags) if not f or i==chosen] for chosen in alternatives]
    return [list(range(len(groups)))]

def select_advice(advice, timer_running=False, completed=False, success=None):
    if completed:return success or {"type":"success","text":None}
    if advice and advice.get("type") in ("warning","tip","waiting"):return advice
    if timer_running:return {"type":"waiting","text":None}
    return None

def validate(r, mode=None, canonical_root=ROOT, registry_root=REGISTRY, resource_reader=None, products=None, units=None, source=None, feature_root=ROOT, icon_reader=None):
    mode=mode or (r.get("status","draft") if isinstance(r,dict) else "draft")
    out=Report(mode); rid=r.get("id") if isinstance(r,dict) else None
    strict=mode in ("ready","published")
    def err(code,p,msg,oid=None,fix="Исправить поле по стандарту V1.0"):
        out.add("ERROR",code,rid,p,msg,fix,oid)
    def missing(code,p,msg,oid=None):
        out.add("ERROR" if strict else "MISSING",code,rid,p,msg,"Заполнить достоверными данными перед публикацией",oid)
    def warn(code,p,msg,oid=None):
        out.add("WARNING",code,rid,p,msg,"Проверить вручную; не менять технологию автоматически",oid)
    schema=load(STANDARD/"RECIPE-SCHEMA.json")
    Draft202012Validator.check_schema(schema)
    for e in sorted(Draft202012Validator(schema,format_checker=FormatChecker()).iter_errors(r),key=lambda e:str(list(e.absolute_path))):
        err("SCHEMA","/"+"/".join(map(str,e.absolute_path)),e.message)
    if not out.ok:return out
    if mode not in ("draft","ready","published"):err("MODE","/status","Неподдерживаемый режим")
    if r["status"]!=mode:err("STATUS","/status","Статус записи не соответствует режиму проверки")
    if not strict:
        for p in r["provenance"]["missing"]:missing("DRAFT_GAP","/provenance/missing",p)
    def strings(obj,p=""):
        if isinstance(obj,dict):
            for k,v in obj.items():strings(v,p+"/"+k)
        elif isinstance(obj,list):
            for i,v in enumerate(obj):strings(v,p+"/"+str(i))
        elif isinstance(obj,str) and not obj.strip() and not (not strict and p in ("/title","/markdown")):
            err("BLANK",p,"Пустая строка или только пробелы")
    strings(r)
    if rid is None and r["stepGroups"]:err("ID","/id","У содержательного рецепта должен быть ID")
    t=r["time"]
    for k in ("totalMinutes","activeMinutes","minMinutes","maxMinutes"):
        if t[k] is not None and t[k]<0:err("TIME","/time/"+k,"Отрицательное время")
    for k in ("totalMinutes","minMinutes","maxMinutes"):
        if t[k] is not None and t[k]<=0:err("TIME_ZERO","/time/"+k,"Время должно быть положительным")
    if t["totalMinutes"] is not None and t["activeMinutes"] is not None and t["activeMinutes"]>t["totalMinutes"]:err("TIME_ACTIVE","/time/activeMinutes","Активное время больше общего")
    if t["maxMinutes"] is not None and t["activeMinutes"] is not None and t["activeMinutes"]>t["maxMinutes"]:err("TIME_ACTIVE_MAX","/time/activeMinutes","Активное время больше максимального")
    if t["minMinutes"] is not None and t["maxMinutes"] is not None and t["minMinutes"]>t["maxMinutes"]:err("TIME_RANGE","/time","Обратный диапазон")
    if t["totalMinutes"] is not None and ((t["minMinutes"] is not None and t["totalMinutes"]<t["minMinutes"]) or (t["maxMinutes"] is not None and t["totalMinutes"]>t["maxMinutes"])):err("TIME_TOTAL_RANGE","/time","Общее время вне диапазона")
    y=r["yield"]
    if y["amount"] is not None and y["amount"]<=0:err("YIELD","/yield/amount","Выход должен быть положительным")
    if (y["amount"] is None)!=(y["unit"] is None):missing("YIELD_PAIR","/yield","Количество и единица выхода должны быть согласованы")
    if y["amount"] is not None and norm(y["unit"] or "") in ("порция","порции","порций") and r["basePortions"] not in (None,0) and y["amount"]!=r["basePortions"]:
        err("YIELD_PORTIONS","/yield","Количество порций не согласовано с базовым числом")
    dates={}
    for k in ("createdAt","updatedAt"):
        x=r["provenance"][k]
        if x:
            try:
                dt=datetime.fromisoformat(x.replace("Z","+00:00"))
                if dt.tzinfo is None or "T" not in x:raise ValueError("Нужны время и часовой пояс")
                dates[k]=dt
            except ValueError:err("DATE","/provenance/"+k,"Некорректная ISO 8601 дата")
    if len(dates)==2 and dates["createdAt"]>dates["updatedAt"]:err("DATE_ORDER","/provenance","Дата изменения раньше создания")
    if strict and r["provenance"]["visibility"]!="public":err("VISIBILITY","/provenance/visibility","Этот публичный стандарт не публикует семейные или личные данные")
    if products is None:products=load(Path(registry_root)/"ingredients.json")
    if units is None:units=load(Path(registry_root)/"units.json")
    by={p["id"]:p for p in products}; aliases={norm(a):p["id"] for p in products for a in [p["name"],*p["aliases"]]}
    seen={}
    def unique(oid,p):
        if oid in seen:err("DUP_ID",p,f"ID уже использован: {seen[oid]}",oid)
        seen[oid]=p
    if len(r["ingredients"])!=len(r["ingredientDetails"]):
        if not strict and not r["ingredientDetails"]:missing("ING_DETAILS","/ingredientDetails","Не заполнена структурированная копия")
        else:err("ING_COUNT","/ingredientDetails","Количество исходных и структурированных позиций отличается")
    ingids=set()
    for i,d in enumerate(r["ingredientDetails"]):
        p=f"/ingredientDetails/{i}"; iid=d["id"];unique(iid,p+"/id");ingids.add(iid)
        q=d["quantity"]
        if i<len(r["ingredients"]):
            old=r["ingredients"][i]
            if (old["name"],old["group"],old["quantity"])!=(d["name"],d["group"],q["raw"]):err("ING_SOURCE",p,"Исходное название, группа или количество изменены",iid)
        for code,msg in check_quantity(q,units):err(code,p+"/quantity",msg,iid)
        pid=d["productId"]; prod=by.get(pid)
        if not pid:missing("PRODUCT_ID",p+"/productId","Не выбран продукт",iid)
        elif not prod:err("PRODUCT_UNKNOWN",p+"/productId","Нет продукта в справочнике",iid)
        else:
            if aliases.get(norm(d["name"]))!=pid:err("PRODUCT_ALIAS",p+"/productId","Продукт не соответствует исходному названию",iid)
            if q["unit"] and q["unit"] not in prod["units"]:err("PRODUCT_UNIT",p+"/quantity/unit","Единица не разрешена для продукта",iid)
            if prod.get("verification")=="manual-review":missing("PRODUCT_REVIEW",p,"Неоднозначное соответствие продукта",iid)
            if prod.get("artworkStatus") not in ("verified","shared"):
                missing("PRODUCT_ART",p,"Иконка не утверждена или отсутствует",iid)
            if strict and prod.get("artworkStatus") in ("verified","shared"):
                if not prod.get("icon"):err("PRODUCT_ART_PATH",p,"У утверждённой иконки нет пути",iid)
                else:
                    try:
                        from validate_artwork import read_icon
                        from artwork import inspect, problems
                        data=icon_reader(prod) if icon_reader else read_icon(prod,canonical_root,feature_root)
                        for problem in problems(inspect(data),"icon",False):err("PRODUCT_ART_INVALID",p,problem,iid)
                    except (OSError,ValueError) as e:err("PRODUCT_ART_PATH",p,str(e),iid)
        if d["shopping"] is None or d["required"] is None:missing("ING_FLAGS",p,"Уточнить обязательность и покупки",iid)
        for alt in d["alternatives"]:
            if alt["productId"] not in by:err("PRODUCT_ALT",p+"/alternatives","Неизвестный альтернативный продукт",iid)
            elif aliases.get(norm(alt["name"]))!=alt["productId"]:err("PRODUCT_ALT",p+"/alternatives","Название альтернативы не соответствует продукту",iid)
            else:
                ap=by[alt["productId"]]
                if q["unit"] and q["unit"] not in ap["units"]:err("PRODUCT_ALT_UNIT",p+"/alternatives","Единица не допустима для альтернативы",iid)
                if ap.get("verification")=="manual-review":missing("PRODUCT_ALT_REVIEW",p+"/alternatives","Неоднозначная альтернатива",iid)
                if ap.get("artworkStatus") not in ("verified","shared"):missing("PRODUCT_ALT_ART",p+"/alternatives","Не утверждена иконка альтернативы",iid)
                elif strict:
                    try:
                        from validate_artwork import read_icon
                        from artwork import inspect, problems
                        data=icon_reader(ap) if icon_reader else read_icon(ap,canonical_root,feature_root)
                        for problem in problems(inspect(data),"icon",False):err("PRODUCT_ALT_ART_INVALID",p+"/alternatives",problem,iid)
                    except (OSError,ValueError) as e:err("PRODUCT_ALT_ART",p+"/alternatives",str(e),iid)
        if len({a["productId"] for a in d["alternatives"]})!=len(d["alternatives"]):err("PRODUCT_ALT_DUP",p+"/alternatives","Дублирующиеся альтернативы",iid)
    if mode=="published":
        supplied=source
        source=None
        try:
            source=next((x for x in load(Path(canonical_root)/"data.json") if x["id"]==rid),None)
            if supplied is not None and supplied!=source:err("PUBLISHED_SOURCE","/","Переданный исходник не совпадает с canonical data.json")
        except (OSError,ValueError,TypeError) as e:
            err("PUBLISHED_SOURCE","/id","Не удалось проверить каноническую запись: "+str(e))
        if source is None:err("PUBLISHED_ID","/id","Нет опубликованной канонической записи")
    if mode=="published" and source is not None:
        if source.get("schemaVersion")!="1.0" or source.get("status")!="published":
            err("PUBLISHED_STATUS","/status","Канонический объект ещё не опубликован по V1.0")
        elif source!=r:err("PUBLISHED_CONTENT","/","Объект не совпадает с опубликованной записью")
    if source is not None:
        if source.get("id")!=rid:err("SOURCE_ID","/id","ID не соответствует исходному рецепту")
        if source.get("markdown")!=r["markdown"]:warn("SOURCE_MARKDOWN","/markdown","Markdown отличается от исходника; требуется редакторская проверка")
        if source.get("ingredients") is not None and source["ingredients"]!=r["ingredients"]:err("SOURCE_ING","/ingredients","Исходные количества/позиции изменены")
        oldgroups=source.get("stepGroups",[])
        if oldgroups:
            oldids=[[s["id"] for s in g["steps"]] for g in oldgroups]
            newids=[[s["id"] for s in g["steps"]] for g in r["stepGroups"]]
            if oldids!=newids:err("SOURCE_STEPS","/stepGroups","Изменены постоянные ID или порядок legacy шагов")
            else:
                for og,ng in zip(oldgroups,r["stepGroups"]):
                    for os,ns in zip(og["steps"],ng["steps"]):
                        if [{k:v for k,v in t.items() if k!="id"} for t in os["timers"]]!=[{k:v for k,v in t.items() if k!="id"} for t in ns["timers"]]:warn("SOURCE_TIMERS","/stepGroups","Изменён legacy таймер; проверить совместимость ключей",ns["id"])
    def resource(path,expected,kind,p,oid=None):
        if not path:missing("ART_MISSING",p,"Не указан ресурс",oid);return
        if path!=expected or not safe_path(path):err("ART_PATH",p,"Путь не соответствует ID рецепта/шага",oid);return
        try:
            issues=resource_reader(path,kind) if resource_reader else check_file(canonical_root,path,kind)
        except (OSError,ValueError) as e:
            missing("ART_MISSING",p,str(e),oid);return
        for issue in issues:
            if strict or "не декодируется" in issue:err("ART_INVALID",p,issue,oid)
            else:missing("ART_STANDARD",p,issue,oid)
    if rid:
        n=f"{rid:03d}"
        resource(r["dishImage"],f"recipes/photos/{n}.webp","cover","/dishImage")
        resource(r["ingredientImage"],f"recipes/ingredients/{n}.webp","still","/ingredientImage")
    groups=r["stepGroups"]; steps={}; group_ids=set(); method_ids=set()
    for i,g in enumerate(groups):
        p=f"/stepGroups/{i}";gid=g["id"];unique(gid,p+"/id");group_ids.add(gid)
        if g["order"]!=i+1:err("GROUP_ORDER",p+"/order","Порядок группы не соответствует массиву",gid)
        for k,s in enumerate(g["steps"]):
            sp=p+f"/steps/{k}";sid=s["id"];unique(sid,sp+"/id");steps[sid]=s
            if rid and not sid.startswith(str(rid)+"-"):err("STEP_ID",sp+"/id","ID шага должен начинаться с ID рецепта",sid)
            if s["groupId"]!=gid or s["order"]!=k+1 or s["methodId"]!=g["methodId"]:err("STEP_GROUP",sp,"Неверная группа, метод или порядок",sid)
            for x in s["ingredientIds"]:
                if x not in ingids:err("STEP_ING",sp+"/ingredientIds","Ссылка на отсутствующий ингредиент",sid)
            if s["durationSeconds"] and s["durationSeconds"]["min"]>s["durationSeconds"]["max"]:err("STEP_DURATION",sp+"/durationSeconds","Обратный диапазон",sid)
            for ti,timer in enumerate(s["timers"]):
                tp=sp+f"/timers/{ti}";tid=timer["id"];unique(tid,tp+"/id")
                if not tid.startswith(sid+"-"):err("TIMER_ID",tp+"/id","Таймер должен принадлежать шагу",tid)
                if timer["maxSeconds"]<timer["minSeconds"]:err("TIMER_RANGE",tp,"Максимум меньше минимума",tid)
                if s["durationSeconds"] and timer["maxSeconds"]>s["durationSeconds"]["max"]:warn("TIMER_DURATION",tp,"Таймер длиннее указанной длительности шага",tid)
            if s["timers"] and not re.search(r"\d|час|минут|секунд",s["text"],re.I):warn("TIMER_TEXT",sp+"/text","Таймер есть, но длительность в инструкции неочевидна",sid)
            if s["advice"] and s["advice"]["type"]=="waiting" and not s["timers"]:warn("WAIT_NO_TIMER",sp+"/advice","Ожидание без таймера",sid)
            if rid:resource(s["image"],f"recipes/images/{n}/{sid}.webp","step",sp+"/image",sid)
    expected_routes=routes(rid,groups)
    methods=r["methods"]
    if len(expected_routes)>1:
        if len(methods)!=len(expected_routes):missing("METHOD_COUNT","/methods","Не описаны все маршруты")
        actual=[]
        for i,m in enumerate(methods):
            p=f"/methods/{i}";mid=m["id"];unique(mid,p+"/id");method_ids.add(mid)
            if any(x not in group_ids for x in m["groupIds"]) or any(x not in steps for x in m["routeStepIds"]):err("ROUTE_REF",p,"Маршрут ссылается на отсутствующий объект",mid)
            # groupIds are selected variant groups; routeStepIds include shared stages.
            variant=[j for j,g in enumerate(groups) if g["methodId"]==mid]
            if not variant or m["groupIds"]!=[groups[j]["id"] for j in variant]:err("METHOD_GROUP",p+"/groupIds","Группы метода не совпадают с назначением",mid)
            matches=[route for route in expected_routes if all(j in route for j in variant)]
            if len(matches)!=1:err("ROUTE_VARIANT",p,"Метод смешивает варианты или не выбирает один",mid)
            else:
                route=matches[0];ids=[s["id"] for j in route for s in groups[j]["steps"]]
                if ids!=m["routeStepIds"]:err("ROUTE_STEPS",p+"/routeStepIds","Порядок/состав маршрута отличается от CookingRoute",mid)
                actual.append(tuple(route))
        if len(actual)!=len(set(actual)):err("ROUTE_DUP","/methods","Дублирующиеся маршруты")
    elif methods:err("METHOD_UNEXPECTED","/methods","Нет взаимоисключающих методов в legacy маршруте")
    for i,g in enumerate(groups):
        special=rid==2 and len(groups)==2 and [x["alternative"] for x in groups]==[False,True]
        variant=special or (len(expected_routes)>1 and g["alternative"])
        if variant and g["methodId"] not in method_ids:missing("GROUP_METHOD",f"/stepGroups/{i}/methodId","Не задан метод",g["id"])
        if not variant and g["methodId"] is not None:err("COMMON_METHOD",f"/stepGroups/{i}/methodId","Общая группа не должна принадлежать методу",g["id"])
    for i,o in enumerate(r["overview"]):
        p=f"/overview/{i}";unique(o["id"],p+"/id")
        for sid in o["stepIds"]:
            if sid not in steps:err("OVERVIEW_REF",p+"/stepIds","Несуществующий шаг",o["id"])
            elif steps[sid]["methodId"]!=o["methodId"]:err("OVERVIEW_METHOD",p,"Краткий этап смешивает методы",o["id"])
        if o["methodId"] is not None and o["methodId"] not in method_ids:err("OVERVIEW_METHOD",p,"Несуществующий метод",o["id"])
    if groups:
        if not r["overview"]:missing("OVERVIEW_MISSING","/overview","Нет краткого обзора")
        else:
            checks=[(m["id"],m["routeStepIds"]) for m in methods] if methods else [(None,list(steps))]
            for mid,expected in checks:
                got=[sid for o in r["overview"] if o["methodId"] in (None,mid) for sid in o["stepIds"]]
                if got!=expected:err("OVERVIEW_COVERAGE","/overview","Обзор должен покрывать выбранный маршрут без повторов и пропусков",mid)
    tips=[s["advice"]["text"].strip() for s in steps.values() if s["advice"]]
    if len(tips)!=len(set(tips)):warn("ADVICE_REPEAT","/stepGroups","Повторяющиеся советы")
    if strict and r["advice"] and r["advice"]["text"]!=r["recipeTip"]:err("ADVICE_LEGACY","/recipeTip","Общий совет не совпадает с legacy текстом")
    out.details={"steps":len(steps),"timers":sum(len(s["timers"]) for s in steps.values()),"routes":len(expected_routes) if groups else 0}
    return out

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("recipe",type=Path);p.add_argument("--mode",choices=["draft","ready","published"]);add_roots(p);p.add_argument("--source",type=Path)
    a=p.parse_args()
    try:
        r=load(a.recipe);src=load(a.source) if a.source else None
        return validate(r,a.mode,a.canonical_root,a.registry,source=src,feature_root=a.feature_root).finish(a.json_report)
    except (ValueError,OSError) as exc:
        o=Report(a.mode or "draft");o.add("ERROR","INPUT",None,"/",str(exc),"Проверить файл и аргументы");return o.finish(a.json_report)
if __name__=="__main__":raise SystemExit(main())
