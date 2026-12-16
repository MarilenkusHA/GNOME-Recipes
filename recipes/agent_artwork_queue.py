"""Deterministic, resumable artwork job list. Does not generate or publish images."""
import hashlib
import json
import re
from pathlib import Path
from import_mobile import expected_art, validate_art

STYLE = ("Original hand-painted GNOME CHEF cottagecore watercolor, warm natural light, "
         "cream parchment, muted sage, olive and terracotta, detailed food and utensils. "
         "ONE independent illustration. No words, letters, labels, numbers, UI, panels, "
         "collage, spritesheet, border or watermark.")
def jobs(recipe):
    paths = expected_art(recipe)
    ingredients = recipe.get("ingredients", [])
    products = list(dict.fromkeys(row["name"] for row in ingredients))
    # Mandatory one-of choices are part of the canonical still life; show their
    # selected default so a recipe whose protein/cheese lives in choices does
    # not receive an ingredient still life with those products missing.
    for group in recipe.get("ingredientChoices", {}).get("groups", []):
        if group.get("mode") != "one":
            continue
        default = next((option for option in group.get("options", [])
                        if option.get("id") == group.get("default")), None)
        if default and default.get("name") not in products:
            products.append(default["name"])
    product_list = "; ".join(products)
    result = [
        {"path": recipe["dishImage"], "kind": "dish", "aspectRatio": "16:9",
         "subject": recipe["title"],
         "brief": f"Appetizing finished dish: {recipe['title']}. {STYLE} Show the finished food, not a recipe card."},
        {"path": recipe["ingredientImage"], "kind": "still", "aspectRatio": "1:1",
         "subject": product_list,
         "brief": f"Still life of ONLY these raw ingredients: {product_list}. {STYLE} True transparent background; no finished dish."}
    ]
    for group in recipe["stepGroups"]:
        for step in group["steps"]:
            result.append({"path": step["image"], "kind": "step", "aspectRatio": "2:1",
                           "stepId": step["id"], "group": group["title"],
                           "alternative": group["alternative"],
                           "subject": step["title"], "action": step["text"],
                           "brief": f"Depict ONE cooking action, not the whole recipe. Dish: {recipe['title']}. "
                                    f"Stage/equipment: {group['title']}. Action: {step['title']}. "
                                    f"Visual context: {step['text']}. {STYLE} Wide native 2:1, target at least 1600x800."})
    assert {item["path"] for item in result} == set(paths)
    for row in ingredients:
        path = row.get("image")
        if not path or any(item["path"] == path for item in result):
            continue
        if not re.fullmatch(rf"recipes/images/{recipe['id']:03d}/ingredient-[a-f0-9]{{64}}\.webp",path):
            raise ValueError("Invalid ingredient artwork path: "+path)
        result.append({"path":path,"kind":"icon","aspectRatio":"1:1","subject":row["name"],
                       "brief":f"One isolated recognizable product: {row['name']}. {STYLE} True transparent background."})
    return result

def add_product_icon_jobs(result, recipe, requests):
    """Add explicitly audited missing shared icons; never infer missing from a name."""
    if not isinstance(requests, list):
        raise ValueError("Missing product icon requests must be a list")
    from agent_client_icons import products as recipe_products
    from agent_client_icons import canonical_request
    rows=recipe_products(recipe)
    products=set(rows)
    paths={j["path"] for j in result}
    grouped={}
    seen_products=set()
    for req in requests:
        if not isinstance(req, dict):
            raise ValueError("Invalid shared icon request")
        name, path=req.get("product"), req.get("path")
        if (name not in products or not isinstance(path,str)
                or not re.fullmatch(r"recipes/product-icons/[a-z][a-z0-9_]*\.webp",path)
                or path in paths or name in seen_products):
            raise ValueError("Invalid or duplicate shared icon request")
        path=canonical_request(name,path)
        seen_products.add(name)
        grouped.setdefault(path,[]).append(name)
    for path,names in grouped.items():
        key=Path(path).stem
        if any(rows[name].get("iconKey") not in (None,"",key) for name in names):
            raise ValueError("Choice icon mismatch")
        if len(names)>1 and any(rows[name].get("iconKey")!=key for name in names):
            raise ValueError("Invalid or duplicate shared icon request")
        subject=" / ".join(names)
        brief=(f"One isolated recognizable product: {names[0]}. {STYLE} True transparent background."
               if len(names)==1 else
               f"One isolated recognizable product icon shared by interchangeable variants: {'; '.join(names)}. "
               f"{STYLE} True transparent background.")
        result.append({"path":path,"kind":"product-icon","aspectRatio":"1:1",
                       "subject":subject,"brief":brief})
    return result

def output_name(job):
    if job["kind"]=="icon":
        return "ingredient-"+hashlib.sha256(job["path"].encode()).hexdigest()[:12]+".webp"
    return Path(job["path"]).name

def handoff_manifest(queue):
    targets=[]
    for j in queue["jobs"]:
        if j["status"]=="file_verified":
            continue
        key=hashlib.sha256(json.dumps({k:j.get(k) for k in ("path","kind","brief","aspectRatio")},
            sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()
        targets.append({"path":j["path"],"outputName":output_name(j),"targetKey":key,
                        "prompt":owner_brief(j)})
    return {"schema":1,"recipeId":queue["recipeId"],"count":len(targets),"targets":targets}

def manifest_path(recipe):
    return f".agent/recipe-work/{recipe['id']:03d}-artwork.json"

def verify_manifest(root, saved, recipe, queue=None):
    """Only a validated manifest committed at the verified checkpoint authorizes handoff."""
    from agent_artwork_manifest import committed_manifest
    try:
        return committed_manifest(root,saved,recipe) is not None
    except (ValueError, KeyError, TypeError, OSError):
        return False

def owner_brief(job):
    """Make each brief independently copyable, including delivery requirements."""
    kind=job["kind"]
    specs={"dish":("16:9","minimum width 1000 px; recommended 1600x900 px","opaque background"),
           "still":("1:1","minimum 600x600 px; recommended 1024x1024 px","true transparent background with alpha"),
           "step":("2:1","minimum 1200x600 px; recommended 1600x800 px","show the action and equipment clearly"),
           "icon":("1:1","minimum 600x600 px; recommended 1024x1024 px","true transparent background with alpha"),
           "product-icon":("1:1","minimum 600x600 px; recommended 1024x1024 px","true transparent background with alpha")}
    ratio,size,background=specs[kind]
    name=output_name(job)
    purpose={"dish":"finished dish cover","still":"ingredient still life","step":"instruction step",
             "icon":"individual ingredient icon","product-icon":"shared product icon"}[kind]
    key=hashlib.sha256(json.dumps({k:job.get(k) for k in ("path","kind","brief","aspectRatio")},
        sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()
    return (f"{job['brief']} Purpose: {purpose}. Subject: {job['subject']}. "
            f"Aspect ratio {ratio}; {size}; {background}. "
            "One standalone illustration, no text, collage, spritesheet or watermark. "
            f"Deliver a ready WebP file named exactly {name}, with no extra suffixes. "
            "If the generator outputs PNG, convert to WebP without upscaling. "
            f"Canonical path: {job['path']}. Target key: {key}. "
            "Do not draw the filename, path, key or any text on the image.")

def prompt_document(queue):
    """Export all outstanding owner prompts without generating artwork."""
    pending=[j for j in queue["jobs"] if j["status"]!="file_verified"]
    from agent_client_icons import SHARED_DRAFTS, norm
    reuse=[]
    for job in pending:
        if job["kind"]!="product-icon" or job["status"]!="missing":
            continue
        entry=SHARED_DRAFTS.get(norm(job["subject"]))
        if entry and entry[1]<queue["recipeId"] and Path(job["path"]).stem==entry[0]:
            reuse.append((job,entry[1]))
    lines = ["# GNOME CHEF — промпты для владельца", f"Количество изображений: {len(pending)}", "",
             "Создайте каждый оригинал отдельно и загрузите файлы с указанными путями.", ""]
    if reuse:
        lines.append(f"Новых изображений: {len(pending)-len(reuse)}. Повторно использовать: {len(reuse)}.")
    for number,j in enumerate(pending,1):
        minimum = {"dish": "не менее 1000 px по ширине", "still": "квадрат, прозрачный фон",
                   "step": "не менее 1200×600 px, целевой размер 1600×800",
                   "icon": "не менее 600×600 px, прозрачный фон",
                   "product-icon": "не менее 600×600 px, прозрачный фон"}[j["kind"]]
        key = hashlib.sha256(json.dumps({k:j.get(k) for k in ("path","kind","brief","aspectRatio")},
            sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()
        source=next((rid for job,rid in reuse if job is j),None)
        if source:
            lines.extend([f"## {number}. {output_name(j)} — общий оригинал",
                          f"Используйте файл рецепта №{source:03d}. Если он ещё не готов, дождитесь оригинала.",
                          f"Path: {j['path']} | Target key: {key}", ""])
            continue
        lines.extend([f"## {number}. {output_name(j)}", f"Пропорции {j['aspectRatio']}; {minimum}.",
                      f"Path: {j['path']} | Target key: {key}", "", owner_brief(j), ""])
    return "\n".join(lines)

MAX_BATCH = 10

def batches(pending, batch_size=MAX_BATCH):
    """Planning cap, not a promise about the image provider's quota."""
    if type(batch_size) is not int or not 1 <= batch_size <= MAX_BATCH:
        raise ValueError("Artwork batch size must be 1..10")
    return [pending[i:i+batch_size] for i in range(0,len(pending),batch_size)]

def inventory(recipe, root, batch_size=MAX_BATCH, icon_requests=None):
    root=Path(root)
    result=add_product_icon_jobs(jobs(recipe),recipe,icon_requests if icon_requests is not None else [])
    from agent_client_icons import products as recipe_products
    products=list(recipe_products(recipe))
    seen={}
    for job in result:
        p=root/job["path"]
        if not p.is_file():
            job["status"]="missing"
            continue
        try:
            data=p.read_bytes()
            job["dimensions"]=validate_art(job["path"],data,"icon" if job["kind"]=="product-icon" else job["kind"])
            digest=hashlib.sha256(data).hexdigest()
            if job["kind"]=="still" and min(map(int,job["dimensions"].split("x")))<600:
                raise ValueError("Still life must be at least 600 px on each side")
            if job["kind"]=="icon" and Path(job["path"]).stem[11:]!=digest:
                raise ValueError("Ingredient image hash mismatch")
            if job["kind"]=="step" and digest in seen:
                raise ValueError("Duplicate step illustration: "+seen[digest])
            if job["kind"]=="step":
                seen[digest]=job["path"]
            job["sha256"]=digest
            job["gitBlobSha"]=hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest()
            job["status"]="file_verified"
        except Exception as exc:
            job["status"]="invalid"
            job["error"]=str(exc)
    todo=[j for j in result if j["status"]!="file_verified"]
    planned = batches(todo, batch_size)
    return {"schema":1,"recipeId":recipe["id"],"title":recipe["title"],
            "batchSize":batch_size,"pendingBatches":len(planned),
            "nextBatch":[j["path"] for j in planned[0]] if planned else [],
            "batchPlan":[[j["path"] for j in batch] for batch in planned],
            "required":len(result),"verified":len(result)-len(todo),
            "remaining":len(todo),"next":todo[0]["path"] if todo else None,
            "state":"AWAITING_OWNER_ARTWORK" if todo else "FILES_COMPLETE_VISUAL_REVIEW_REQUIRED",
            "publicationApproved":False,
            "jobs":result,
            "productIconAudit":{"required":True,"products":products,
                                "status":"client_mapping_not_verified_by_this_tool"}}

if __name__=="__main__":
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,default=Path.cwd())
    parser.add_argument("--id",type=int,required=True)
    parser.add_argument("--out",type=Path)
    parser.add_argument("--prompts-out",type=Path,help="Write individual prompts for owner upload")
    parser.add_argument("--manifest-out",type=Path,help="Write resumable artwork handoff manifest")
    parser.add_argument("--work-branch",help="Remote recipe/work-* checkpoint branch")
    parser.add_argument("--icon-requests",type=Path,help="JSON list of audited missing shared icons: product and path")
    parser.add_argument("--batch-size",type=int,default=MAX_BATCH)
    args=parser.parse_args()
    catalog=json.loads((args.root/"data.json").read_text(encoding="utf-8"))
    recipe=next(r for r in catalog if r["id"]==args.id)
    from agent_recipe_text import validate_text, checkpoint, audit_icons, icon_requests
    from agent_artwork_manifest import build_manifest, committed_manifest
    requests=json.loads(args.icon_requests.read_text(encoding="utf-8")) if args.icon_requests else []
    validate_text(recipe)
    if args.prompts_out and not args.icon_requests:
        saved=checkpoint(args.root,recipe,args.work_branch)
        stored=committed_manifest(args.root,saved,recipe)
        if not stored: raise SystemExit("Commit and push the handoff manifest before exporting prompts")
        requests=stored["missingProductIcons"]
    audit_icons(args.root,recipe,requests)
    requests=icon_requests(args.root,recipe,requests)
    queue=inventory(recipe,args.root,args.batch_size,requests)
    if args.prompts_out or args.manifest_out:
        saved=checkpoint(args.root,recipe,args.work_branch)
        if args.prompts_out:
            stored=committed_manifest(args.root,saved,recipe)
            if not stored: raise SystemExit("Commit and push the handoff manifest before exporting prompts")
            if args.icon_requests and requests!=stored["missingProductIcons"]:
                raise SystemExit("Requested icons differ from committed manifest")
            queue=inventory(recipe,args.root,args.batch_size,stored["missingProductIcons"])
            args.prompts_out.write_text(prompt_document(queue),encoding="utf-8")
        if args.manifest_out:
            args.manifest_out.write_text(json.dumps(build_manifest(args.root,recipe,requests),
                ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    value=json.dumps(queue,ensure_ascii=False,indent=2)+"\n"
    if args.out:
        args.out.write_text(value,encoding="utf-8")
    print(value,end="")
