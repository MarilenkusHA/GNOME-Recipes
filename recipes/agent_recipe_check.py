"""Strict preflight for an agent-authored NEW recipe; no writes to the catalog."""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from import_mobile import validate_art, expected_art
from ingredient_choices import validate_ingredient_choices

ROOT = Path(__file__).resolve().parents[1]
def need(ok, message):
    if not ok:
        raise ValueError(message)
def filled(value):
    return isinstance(value, str) and bool(value.strip())
def load(path):
    return json.loads(path.read_text(encoding="utf-8"))
def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True)
def verify_recipe(recipe, root, *, assembly=False):
    rid = recipe["id"]
    need("artworkException" not in recipe, "Quota exception requires separate preflight")
    for field in ("title", "category", "markdown", "cookingTime", "catalogLabel", "catalogIcon", "yieldLabel", "difficulty", "recipeTip"):
        need(filled(recipe.get(field)), "Missing field: " + field)
    need(type(recipe.get("basePortions")) is int and 0 <= recipe["basePortions"] <= 60, "Invalid basePortions")
    validate_ingredient_choices(recipe, root=root, require_icons=not assembly)
    ingredients = recipe.get("ingredients")
    need(isinstance(ingredients, list) and ingredients, "Structured ingredients required")
    need(isinstance(recipe.get("notes"), list), "Explicit notes array required")
    for n in recipe["notes"]:
        need(isinstance(n, dict) and filled(n.get("title")) and filled(n.get("text")), "Invalid note")
    assets = expected_art(recipe)
    for row in ingredients:
        need(isinstance(row, dict) and all(filled(row.get(k)) for k in ("name", "group", "quantity")), "Incomplete ingredient")
        if "image" in row:
            path = row["image"]
            need(isinstance(path, str) and re.fullmatch(rf"recipes/images/{rid:03d}/ingredient-[a-f0-9]{{64}}\.webp", path), "Invalid ingredient image path")
            assets[path] = "icon"
    for group in recipe["stepGroups"]:
        need(type(group.get("alternative")) is bool and filled(group.get("title")) and group.get("steps"), "Incomplete step group")
        for step in group["steps"]:
            need(filled(step.get("title")) and filled(step.get("text")), "Incomplete step")
            advice = step.get("advice")
            need(isinstance(advice, list) and advice and all(isinstance(a, dict) and a.get("type") in ("tip", "warning") and filled(a.get("text")) for a in advice) and any(a["type"] == "tip" for a in advice), "Missing or invalid step tip: " + step["id"])
            need(isinstance(step.get("timers"), list), "Explicit timers required")
    missing = [path for path in assets if not (root / path).is_file()]
    if not assembly:
        need(not missing, "Missing recipe artwork ("+str(len(missing))+"): "+", ".join(missing))
    present = set()
    seen_steps = {}
    for path, kind in assets.items():
        if path in missing:
            continue
        data = (root / path).read_bytes()
        present.add(path)
        validate_art(path, data, kind)
        if kind == "step":
            digest = hashlib.sha256(data).hexdigest()
            need(digest not in seen_steps, "Duplicate step artwork: " + path + " / " + seen_steps.get(digest, ""))
            seen_steps[digest] = path
        if "/ingredient-" in path:
            need(hashlib.sha256(data).hexdigest() == Path(path).stem[11:], "Invalid ingredient image hash")
    return (present, missing) if assembly else present
def validate_addition(base, head, root, changed, *, assembly=False, work_branch=""):
    need(isinstance(base, list) and isinstance(head, list), "Invalid catalog")
    need(len(head) == len(base) + 1 and head[:-1] == base, "Exactly one append-only recipe required")
    recipe = head[-1]
    rid = recipe["id"]
    next_id = max((r["id"] for r in base), default=0)+1
    need(type(rid) is int and (rid == next_id or (
        assembly and next_id < rid <= 999 and
        re.fullmatch(rf"recipe/work-{rid:03d}-[a-z0-9-]+", work_branch)
    )), "Use next recipe ID")
    result = verify_recipe(recipe, root, assembly=assembly)
    assets, missing = result if assembly else (result, [])
    allowed = assets | {"data.json", "recipes/product-icons/index.json"}
    for path in changed:
        if assembly and path == f".agent/recipe-work/{recipe['id']:03d}-artwork.json":
            from agent_artwork_manifest import validate_manifest
            manifest_path=root/path
            need(manifest_path.is_file() and not manifest_path.is_symlink(),"Invalid assembly manifest file")
            validate_manifest(root,recipe,load(manifest_path))
            continue
        need(path in allowed or re.fullmatch(r"recipes/product-icons/[a-z][a-z0-9_]{0,63}\.webp", path), "Unexpected changed path: " + path)
    need(assets <= set(changed), "All new recipe artwork must be introduced by this commit")
    if not assembly:
        from agent_client_icons import verify_materialized
        verify_materialized(root,recipe)
    return (recipe, assets, missing) if assembly else (recipe, assets)
def validate_edit(base, head, root, changed, rid):
    need(isinstance(base, list) and isinstance(head, list) and len(base) == len(head), "Edit must retain recipe count")
    need([r["id"] for r in base] == [r["id"] for r in head], "Edit must retain all recipe IDs and ordering")
    pairs = [(old, new) for old, new in zip(base, head) if old != new]
    need(len(pairs) == 1 and pairs[0][0]["id"] == rid, "Edit must change exactly the requested recipe")
    original, recipe = pairs[0]
    validate_ingredient_choices(recipe, root=root)
    if "artworkException" in original or "artworkException" in recipe:
        from agent_quota_policy import validate_repair_transition
        validate_repair_transition(original,recipe,root,changed)
    referenced = {recipe.get("dishImage"), recipe.get("ingredientImage")}
    referenced |= {r.get("image") for r in recipe.get("ingredients", [])}
    referenced |= {s.get("image") for g in recipe["stepGroups"] for s in g["steps"]}
    assets = set()
    for path in changed:
        if path in ("data.json", "recipes/product-icons/index.json") or re.fullmatch(r"recipes/product-icons/[a-z][a-z0-9_]{0,63}\.webp", path):
            continue
        need(path in referenced and re.fullmatch(rf"recipes/(?:photos/{rid:03d}|ingredients/{rid:03d}|images/{rid:03d}/[A-Za-z0-9_-]+)\.webp", path), "Unexpected changed path: "+path)
        kind = "dish" if path.startswith("recipes/photos/") else "still" if path.startswith("recipes/ingredients/") else "icon" if "/ingredient-" in path else "step"
        validate_art(path, (root/path).read_bytes(), kind)
        assets.add(path)
    for group in recipe["stepGroups"]:
        for step in group["steps"]:
            if "advice" in step:
                need(isinstance(step["advice"], list) and all(isinstance(a, dict) and a.get("type") in ("tip", "warning") and filled(a.get("text")) for a in step["advice"]), "Invalid step advice")
    return recipe, assets
def main():
    base_ref = sys.argv[1]
    base = json.loads(git("show", base_ref+":data.json"))
    head = load(ROOT/"data.json")
    changed = set(git("diff", "--name-only", base_ref, "HEAD").splitlines())
    if len(sys.argv)>2 and sys.argv[2]=="--quota":
        from agent_quota_policy import validate_partial_addition
        recipe, assets = validate_partial_addition(base, head, ROOT, changed, load(ROOT/"recipes/agent-settings.json"), load(ROOT/"recipes/editor-contract.json"))
    else:
        recipe, assets = validate_edit(base, head, ROOT, changed, int(sys.argv[2])) if len(sys.argv)>2 else validate_addition(base, head, ROOT, changed)
    previous = json.loads(git("show", base_ref+":recipes/product-icons/index.json"))
    current = load(ROOT/"recipes/product-icons/index.json")
    need(all(name in current and all(alias in current[name] for alias in aliases) for name, aliases in previous.items()), "Existing icon mappings must be retained")
    for name, aliases in current.items():
        need(re.fullmatch(r"[a-z][a-z0-9_]{0,63}", name) and isinstance(aliases, list) and aliases and all(filled(a) for a in aliases), "Invalid icon registry")
        path = "recipes/product-icons/"+name+".webp"
        need((ROOT/path).is_file(), "Missing registered icon: "+name)
        if path in changed:
            need(name not in previous, "Do not replace an existing product icon")
            from agent_client_icons import validate_shared
            validate_shared(ROOT,name,(ROOT/path).read_bytes())
    for path in changed:
        if path.startswith("recipes/product-icons/") and path.endswith(".webp"):
            need(Path(path).stem in current, "Unregistered new icon: "+path)
    subprocess.run([sys.executable, str(ROOT/"recipes/validate.py")], cwd=ROOT, check=True)
    print(f"Agent recipe {recipe['id']}: {len(assets)} artwork files validated. Visual and client verification remain required.")
if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        sys.exit(f"Agent recipe rejected: {exc}")
