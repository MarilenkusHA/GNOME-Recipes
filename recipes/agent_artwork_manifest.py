"""Reproducible, recipe-bound ART-07 handoff. The manifest is assembly-only."""
import hashlib
import json
import re
import subprocess
from pathlib import Path
from agent_artwork_queue import inventory, handoff_manifest, manifest_path
from agent_recipe_text import audit_icons, icon_requests

def fingerprint(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()

def build_manifest(root, recipe, requests):
    resolved=audit_icons(root,recipe,requests)
    normalized=icon_requests(root,recipe,requests)
    queue=inventory(recipe,root,icon_requests=normalized)
    basic=handoff_manifest(queue)
    return {**basic,"schema":2,"recipeFingerprint":fingerprint(recipe),
            "missingProductIcons":normalized,"iconInventory":resolved}

def validate_manifest(root, recipe, doc):
    if not isinstance(doc,dict) or set(doc)!={"schema","recipeId","recipeFingerprint","missingProductIcons",
                                               "iconInventory","count","targets"}:
        raise ValueError("Invalid artwork manifest structure")
    if doc["schema"]!=2 or doc["recipeId"]!=recipe["id"] or doc["recipeFingerprint"]!=fingerprint(recipe):
        raise ValueError("Stale or foreign artwork manifest")
    requests=doc["missingProductIcons"]
    if not isinstance(requests,list) or not isinstance(doc["targets"],list) or type(doc["count"]) is not int:
        raise ValueError("Invalid artwork manifest fields")
    expected=build_manifest(root,recipe,requests)
    if expected["missingProductIcons"]!=requests or expected["iconInventory"]!=doc["iconInventory"]:
        raise ValueError("Artwork inventory mismatch")
    # Previously delivered files may now exist. Reconstruct their exact briefs
    # too, while requiring every currently missing target to be covered.
    queue=inventory(recipe,root,icon_requests=requests)
    from copy import deepcopy
    all_jobs=deepcopy(queue)
    for job in all_jobs["jobs"]: job["status"]="missing"
    possible=handoff_manifest(all_jobs)["targets"]
    supplied=doc["targets"]
    if any(not isinstance(t,dict) for t in supplied):
        raise ValueError("Invalid manifest target")
    keys=[t.get("targetKey") for t in supplied]
    if len(set(keys))!=len(keys): raise ValueError("Duplicate targetKey")
    selected=[t for t in possible if t["targetKey"] in set(keys)]
    if selected!=supplied or doc["count"]!=len(supplied):
        raise ValueError("Invalid targetKey or target content")
    if not {t["targetKey"] for t in expected["targets"]}.issubset(keys):
        raise ValueError("Manifest omits pending targets")
    return expected

def committed_manifest(root, saved, recipe):
    path=manifest_path(recipe)
    try:
        raw=subprocess.check_output(["git","-C",str(root),"show",saved["head"]+":"+path],
                                    stderr=subprocess.PIPE,timeout=20)
    except subprocess.SubprocessError:
        return None
    doc=json.loads(raw)
    validate_manifest(root,recipe,doc)
    return doc
