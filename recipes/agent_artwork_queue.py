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

MAX_BATCH = 10

def batches(pending, batch_size=MAX_BATCH):
    """Planning cap, not a promise about the image provider's quota."""
    if type(batch_size) is not int or not 1 <= batch_size <= MAX_BATCH:
        raise ValueError("Artwork batch size must be 1..10")
    return [pending[i:i+batch_size] for i in range(0,len(pending),batch_size)]

def inventory(recipe, root, batch_size=MAX_BATCH):
    root=Path(root)
    result=jobs(recipe)
    seen={}
    for job in result:
        p=root/job["path"]
        if not p.is_file():
            job["status"]="missing"
            continue
        try:
            data=p.read_bytes()
            job["dimensions"]=validate_art(job["path"],data,job["kind"])
            digest=hashlib.sha256(data).hexdigest()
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
            "state":"ARTWORK_PENDING" if todo else "FILES_COMPLETE_VISUAL_REVIEW_REQUIRED",
            "publicationApproved":False,
            "jobs":result,
            "productIconAudit":{"required":True,"products":list(dict.fromkeys(r["name"] for r in recipe.get("ingredients",[]))),
                                "status":"client_mapping_not_verified_by_this_tool"}}

if __name__=="__main__":
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,default=Path.cwd())
    parser.add_argument("--id",type=int,required=True)
    parser.add_argument("--out",type=Path)
    parser.add_argument("--batch-size",type=int,default=MAX_BATCH)
    args=parser.parse_args()
    catalog=json.loads((args.root/"data.json").read_text(encoding="utf-8"))
    recipe=next(r for r in catalog if r["id"]==args.id)
    value=json.dumps(inventory(recipe,args.root,args.batch_size),ensure_ascii=False,indent=2)+"\n"
    if args.out:
        args.out.write_text(value,encoding="utf-8")
    print(value,end="")
