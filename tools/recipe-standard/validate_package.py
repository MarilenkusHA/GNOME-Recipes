#!/usr/bin/env python3
"""Read-only V1.0 ZIP validator. No extraction, no publishing."""
from __future__ import annotations
import argparse, re, stat, uuid, zipfile, subprocess
from pathlib import Path
from common import *
from artwork import inspect, problems
from validate_recipe import validate
from validate_artwork import read_icon, image_entries

MAX_FILE=16*1024*1024
MAX_TOTAL=96*1024*1024
MAX_ENTRIES=128
SHA=re.compile(r"^[0-9a-f]{64}$")
REF=re.compile(r"^[0-9a-f]{40}$")
def zip_bytes(path):
    files={}
    with zipfile.ZipFile(path) as z:
        infos=z.infolist()
        if len(infos)>MAX_ENTRIES or sum(i.file_size for i in infos)>MAX_TOTAL:raise ValueError("Превышен лимит записей/распакованного размера")
        seen=set();total=0
        for info in infos:
            name=info.filename
            if info.is_dir():raise ValueError("Явные каталоги не входят в V1.0 ZIP")
            if info.orig_filename!=name or not safe_path(name) or name.casefold() in seen or stat.S_ISLNK(info.external_attr>>16):raise ValueError("Небезопасный или повторный путь: "+name)
            if info.flag_bits&1 or info.file_size>MAX_FILE:raise ValueError("Зашифрованный или слишком большой файл")
            if Path(name).suffix.lower() not in (".json",".md",".webp"):raise ValueError("Запрещённое расширение: "+name)
            seen.add(name.casefold())
            with z.open(info) as f:data=f.read(MAX_FILE+1)
            total+=len(data)
            if len(data)!=info.file_size or len(data)>MAX_FILE or total>MAX_TOTAL:raise ValueError("Размер не соответствует ZIP или превышен лимит")
            files[name]=data
    return files

def verify_package(path, canonical_root=ROOT, feature_root=ROOT, registry_root=REGISTRY, allow_draft=False, base_ref=None, products=None, units=None, history=None):
    out=Report("package");rid=None
    def err(code,p,msg):out.add("ERROR",code,rid,p,msg,"Исправить пакет; не импортировать и не публиковать")
    def get_json(data,name):
        try:return loads(data[name])
        except KeyError:raise ValueError("Нет обязательного файла "+name)
    try:
        files=zip_bytes(path)
        manifest=get_json(files,"manifest.json")
        required={"formatVersion","packageId","recipeId","mode","visibility","contentVersion","baseRef","recipePath","markdownPath","complete","missing","dependencies","files"}
        if not isinstance(manifest,dict) or set(manifest)!=required:raise ValueError("Некорректные поля manifest")
        rid=manifest["recipeId"]
        if type(rid) is not int or not 1<=rid<=999:raise ValueError("Некорректный ID")
        if manifest["formatVersion"]!="1.0" or manifest["mode"] not in ("new","replace-artwork"):raise ValueError("Неизвестная версия или режим")
        if str(uuid.UUID(manifest["packageId"]))!=manifest["packageId"]:raise ValueError("packageId должен быть каноническим UUID")
        if history is not None and manifest["packageId"] in history:
            if history[manifest["packageId"]]!=digest(Path(path).read_bytes()):err("PKG_REPLAY_CONFLICT","/packageId","Этот packageId уже связан с другим содержимым")
            else:out.add("INFO","PKG_REPLAY",rid,"/packageId","Пакет ранее проверен с тем же SHA-256","Не повторять импорт без проверки состояния")
        if type(manifest["contentVersion"]) is not int or manifest["contentVersion"]<1:raise ValueError("Некорректная версия содержимого")
        if manifest["visibility"]!="public":raise ValueError("Семейный/личный импорт использует отдельный закрытый формат")
        if type(manifest["complete"]) is not bool or not isinstance(manifest["missing"],list) or any(not isinstance(x,str) or not x.strip() for x in manifest["missing"]):raise ValueError("Некорректная полнота пакета")
        if manifest["complete"]==bool(manifest["missing"]):raise ValueError("complete не соответствует missing")
        if not manifest["complete"] and not allow_draft:err("PKG_INCOMPLETE","/complete","Неполный пакет не готов к импорту")
        if not REF.fullmatch(manifest["baseRef"]):raise ValueError("baseRef должен быть Git commit SHA")
        if base_ref is None:
            base_ref=subprocess.run(["git","-C",str(canonical_root),"rev-parse","HEAD"],check=True,capture_output=True,text=True).stdout.strip()
        if base_ref!=manifest["baseRef"]:err("PKG_BASE","/baseRef","Пакет подготовлен не для текущего канонического снимка")
        n=f"{rid:03d}";rp=f"recipe-{n}.json";mp=f"recipe-{n}.md"
        if manifest["recipePath"]!=rp or manifest["markdownPath"]!=mp:raise ValueError("Пути JSON/Markdown не соответствуют ID")
        imp=get_json(files,"import.json")
        if imp!={"recipeId":rid,"mode":manifest["mode"]}:err("PKG_IMPORT","import.json","Не совпадает с manifest")
        r=get_json(files,rp)
        if not isinstance(r,dict) or r.get("id")!=rid:raise ValueError("ID рецепта не совпадает с manifest")
        if r.get("provenance",{}).get("contentVersion")!=manifest["contentVersion"] or r.get("provenance",{}).get("visibility")!=manifest["visibility"]:err("PKG_VERSION",rp,"Версия/видимость рецепта не совпадает с manifest")
        if manifest["complete"] and (r.get("status") not in ("ready","published") or r["provenance"].get("missing")):err("PKG_STATUS",rp,"Полный пакет должен содержать готовую запись")
        if not manifest["complete"] and r.get("status")!="draft":err("PKG_STATUS",rp,"Неполный пакет должен быть черновиком")
        if mp not in files:err("PKG_MD",mp,"Нет Markdown")
        elif files[mp].decode("utf-8-sig").strip()!=r.get("markdown","").strip():err("PKG_MD",mp,"Markdown отличается от JSON")
        records=manifest["files"];declared={}
        if not isinstance(records,list):raise ValueError("files должен быть массивом")
        for record in records:
            if not isinstance(record,dict) or set(record)!={"path","bytes","sha256"}:raise ValueError("Некорректная запись files")
            p=record["path"]
            if not safe_path(p) or p in declared or p=="manifest.json":raise ValueError("Повторный или некорректный путь manifest")
            declared[p]=record
            if type(record["bytes"]) is not int or record["bytes"]<1 or not SHA.fullmatch(record["sha256"]):raise ValueError("Некорректный размер или SHA-256")
            if p not in files or len(files[p])!=record["bytes"] or digest(files[p])!=record["sha256"]:err("PKG_HASH",p,"Размер/SHA-256 не совпадает")
        if set(declared)!=set(files)-{"manifest.json"}:err("PKG_FILE_SET","/files","Перечень файлов не совпадает с ZIP")
        expected={p for p in (r.get("dishImage"),r.get("ingredientImage")) if p}
        for g in r.get("stepGroups",[]):
            for s in g.get("steps",[]):
                if s.get("image"):expected.add(s["image"])
        known_files={"manifest.json","import.json",rp,mp}|expected
        icon_paths={p for p in files if re.fullmatch(r"product-icons/[a-z][a-z0-9_]{0,63}\.webp",p)}
        if set(files)-known_files-icon_paths:err("PKG_EXTRA","/files","Лишние файлы: "+str(sorted(set(files)-known_files-icon_paths)))
        if manifest["complete"] and not expected<=set(files):err("PKG_ART","/files","Не все изображения рецепта упакованы")
        if products is None:products=load(Path(registry_root)/"ingredients.json")
        if units is None:units=load(Path(registry_root)/"units.json")
        by={p["id"]:p for p in products}
        product_ids={d.get("productId") for d in r.get("ingredientDetails",[])}
        product_ids.update(a.get("productId") for d in r.get("ingredientDetails",[]) for a in d.get("alternatives",[]))
        current_hashes={};current_names=set()
        for prod in products:
            if prod.get("icon"):
                try:
                    data=read_icon(prod,canonical_root,feature_root)
                    current_hashes[digest(data)]=prod["icon"]
                    current_names.add(Path(prod["icon"]).name.casefold())
                except (OSError,ValueError):pass
        for origin,p,archive,data in image_entries(canonical_root,feature_root):
            if p.startswith(("art/ingredients/","recipes/product-icons/")) or archive and re.search(r"(^|/)(ingredients|product.icons)(/|_)",p,re.I) and "recipe_ingredients" not in p:
                current_hashes[digest(data)]=p;current_names.add(Path(p).name.casefold())
        for p in icon_paths:
            name=Path(p).name.casefold();sha=digest(files[p])
            if name in current_names or sha in current_hashes:err("PKG_ICON_DUP",p,"Существующая иконка повторно упакована или конфликтует")
            for msg in problems(inspect(files[p]),"icon"):err("PKG_ICON",p,msg)
            matching=[prod for prod in products if prod.get("icon")==("recipes/"+p) and prod["id"] in product_ids]
            if not matching:err("PKG_ICON_UNUSED",p,"Нет связи с продуктом рецепта в справочнике")
        seen=set();dependency_products=set()
        if not isinstance(manifest["dependencies"],list):raise ValueError("dependencies должен быть массивом")
        for dep in manifest["dependencies"]:
            if not isinstance(dep,dict) or set(dep)!={"productId","path","sha256","sourceRef"}:raise ValueError("Некорректная зависимость")
            pid=dep["productId"];p=dep["path"]
            if pid in seen or pid not in product_ids or pid not in by:err("PKG_DEP",p,"Повторная или неизвестная зависимость");continue
            seen.add(pid);dependency_products.add(pid)
            prod=by[pid]
            if prod["icon"]!=p or not SHA.fullmatch(dep["sha256"]) or not REF.fullmatch(dep["sourceRef"]):err("PKG_DEP",p,"Неверный путь/хеш/ref зависимости");continue
            if prod["artworkSource"]=="main" and dep["sourceRef"]!=base_ref:err("PKG_DEP_REF",p,"Неверный ref канонической зависимости")
            if prod["artworkSource"]!="main":
                try:
                    ref=subprocess.run(["git","-C",str(feature_root),"rev-parse","HEAD"],check=True,capture_output=True,text=True).stdout.strip()
                    if ref!=dep["sourceRef"]:err("PKG_DEP_REF",p,"Неверный ref архивной зависимости")
                except subprocess.CalledProcessError:err("PKG_DEP_REF",p,"Не удалось проверить ref архивной зависимости")
            try:
                data=read_icon(prod,canonical_root,feature_root)
                if digest(data)!=dep["sha256"]:err("PKG_DEP_HASH",p,"Хеш внешней зависимости не совпадает")
                for msg in problems(inspect(data),"icon",False):err("PKG_DEP_ART",p,msg)
            except (OSError,ValueError) as e:err("PKG_DEP_MISSING",p,str(e))
        packed_products={p["id"] for p in products if p.get("icon") and p["icon"].startswith("recipes/") and p["icon"][8:] in icon_paths}
        if manifest["complete"] and product_ids-(dependency_products|packed_products):err("PKG_DEP_COVERAGE","/dependencies","Не описаны все иконки ингредиентов")
        catalog=load(Path(canonical_root)/"data.json");old=next((x for x in catalog if x["id"]==rid),None)
        if manifest["mode"]=="new" and old:err("PKG_ID_CONFLICT","/recipeId","ID уже занят")
        if manifest["mode"]=="new":
            same=[x for x in catalog if norm(x["title"])==norm(r.get("title",""))]
            if same:err("PKG_DUP_RECIPE","/title","Название уже есть в каталоге")
        if manifest["mode"]=="replace-artwork":
            if not old:err("PKG_ID_CONFLICT","/recipeId","Нет исходного рецепта для замены")
            else:
                for key in ("title","category","markdown","cookingTime","catalogLabel","catalogIcon","yieldLabel","basePortions","difficulty","recipeTip"):
                    if old.get(key)!=r.get(key):err("PKG_REPLACE_TEXT",rp,"Замена графики не должна менять "+key)
                old_steps=[(s["id"],s["title"],s["text"],s["timers"]) for g in old["stepGroups"] for s in g["steps"]]
                new_steps=[(s["id"],s["title"],s["text"],[{k:v for k,v in t.items() if k!="id"} for t in s["timers"]]) for g in r["stepGroups"] for s in g["steps"]]
                if old_steps!=new_steps:err("PKG_REPLACE_TEXT",rp,"Замена графики изменила шаги или таймеры")
                if old.get("ingredients") is not None and old["ingredients"]!=r["ingredients"]:err("PKG_REPLACE_TEXT",rp,"Замена графики изменила ингредиенты")
        def reader(p,kind):
            if p not in files:raise FileNotFoundError(p)
            return problems(inspect(files[p]),kind)
        def icon_reader(prod):
            p=prod["icon"]
            return files[p[8:]] if p.startswith("recipes/") and p[8:] in icon_paths else read_icon(prod,canonical_root,feature_root)
        result=validate(r,canonical_root=canonical_root,registry_root=registry_root,resource_reader=reader,products=products,units=units,feature_root=feature_root,icon_reader=icon_reader)
        out.extend(result)
        out.details={"recipeId":rid,"packageId":manifest["packageId"],"packageSha256":digest(Path(path).read_bytes()),"files":len(files),"complete":manifest["complete"],"dependencies":len(dependency_products),"publishable":False,"note":"Проверка не публикует пакет и не резервирует ID"}
    except (OSError,ValueError,TypeError,KeyError,AttributeError,IndexError,zipfile.BadZipFile,RuntimeError,subprocess.CalledProcessError) as e:err("PKG_INPUT","/",str(e))
    return out

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("zip",type=Path);add_roots(p);p.add_argument("--allow-draft",action="store_true");p.add_argument("--base-ref");p.add_argument("--history",type=Path);a=p.parse_args()
    return verify_package(a.zip,a.canonical_root,a.feature_root,a.registry,a.allow_draft,a.base_ref,history=load(a.history) if a.history else None).finish(a.json_report)
if __name__=="__main__":raise SystemExit(main())
