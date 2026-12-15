"""Prepare a quota-exception handoff. Never generate, publish, or verify provider evidence.
Only a real provider response may authorize this flow; caller must inspect it.
The active client compatibility gate must be explicitly released before publication.
"""
import copy
from datetime import datetime
from pathlib import Path
from import_mobile import expected_art, validate_art
from agent_recipe_check import verify_recipe

def require(ok, message):
    if not ok:
        raise ValueError(message)

def quota_record(evidence):
    require(isinstance(evidence,dict), "Missing quota evidence")
    require(evidence.get("reason")=="image_generation_quota_exhausted"
            and evidence.get("scope")=="account_global"
            and evidence.get("confirmed") is True,
            "Only confirmed account-wide generation exhaustion qualifies")
    message=evidence.get("providerMessage")
    require(isinstance(message,str) and 0<len(message.strip())<=2000,
            "Record the actual sanitized provider response")
    timestamp=evidence.get("observedAt")
    require(isinstance(timestamp,str), "Missing quota observation timestamp")
    parsed=datetime.fromisoformat(timestamp.replace("Z","+00:00"))
    require(parsed.tzinfo is not None, "Quota timestamp must include timezone")
    record={"reason":"image_generation_quota_exhausted","scope":"account_global",
            "observedAt":timestamp,"providerMessage":message}
    if evidence.get("resetAt") is not None:
        reset=evidence["resetAt"]
        require(isinstance(reset,str),"Invalid reset timestamp")
        r=datetime.fromisoformat(reset.replace("Z","+00:00"))
        require(r.tzinfo is not None and r>=parsed,"Invalid reset timestamp")
        record["resetAt"]=reset
    return record

def prepare(recipe, root, evidence, settings):
    """Keep canonical working recipe intact; return a separate partial candidate and checklist."""
    require(settings.get("onConfirmedGlobalImageQuotaExhaustion")=="publish-partial",
            "Quota publication policy is not enabled")
    record=quota_record(evidence)
    root=Path(root)
    present, missing=verify_recipe(recipe,root,assembly=True)
    require(bool(missing),"Complete recipe must follow normal publication flow")
    result=copy.deepcopy(recipe)
    for key in ("dishImage","ingredientImage"):
        if result.get(key) in missing:
            result[key]=None
    for group in result["stepGroups"]:
        for step in group["steps"]:
            if step.get("image") in missing:
                step["image"]=None
    missing_icons=[]
    for i,row in enumerate(result["ingredients"]):
        if row.get("image") in missing:
            missing_icons.append({"row":i,"path":row.pop("image")})
    result["artworkException"]={"version":1,"reason":record["reason"],"scope":record["scope"],
                                "observedAt":record["observedAt"],"missingPaths":sorted(set(missing)-{x["path"] for x in missing_icons})}
    if missing_icons:
        result["artworkException"]["missingIngredientIcons"]=missing_icons
    if "resetAt" in record:
        result["artworkException"]["resetAt"]=record["resetAt"]
    return {"candidate":result,"present":sorted(present),"missing":sorted(missing),
            "providerEvidence":record,
            "state":"COMPATIBILITY_RELEASE_REQUIRED" if settings.get("partialArtworkClientCompatibility") is not True else "COMPATIBILITY_FLAG_SET_REQUIRES_PREFLIGHT",
            "publicationApproved":False}

def require_client_release(settings, contract):
    """Fail closed; a settings flag alone is insufficient."""
    require(settings.get("onConfirmedGlobalImageQuotaExhaustion")=="publish-partial"
            and settings.get("partialArtworkClientCompatibility") is True
            and contract.get("partialArtworkVersion")==1
            and contract.get("partialArtworkPublicationEnabled") is True,
            "Partial artwork publication blocked pending compatible client release")

def validate_partial_addition(base, head, root, changed, settings, contract):
    """Separate strict preflight for quota exception. Gate closed on production."""
    from validate import quota_missing
    from agent_recipe_check import validate_addition
    require_client_release(settings,contract)
    require(isinstance(base,list) and isinstance(head,list) and len(head)==len(base)+1 and head[:-1]==base,
            "Exactly one append-only quota recipe required")
    r=head[-1]
    require(type(r.get("id")) is int and r["id"]==max((x["id"] for x in base),default=0)+1,"Use next recipe ID")
    waived=quota_missing(r,Path(root))
    require(bool(waived),"No quota exception")
    working=copy.deepcopy(r)
    e=working.pop("artworkException")
    n=f"{r['id']:03d}"
    working["dishImage"]=f"recipes/photos/{n}.webp"
    working["ingredientImage"]=f"recipes/ingredients/{n}.webp"
    for g in working["stepGroups"]:
        for s in g["steps"]: s["image"]=f"recipes/images/{n}/{s['id']}.webp"
    for icon in e.get("missingIngredientIcons",[]):
        working["ingredients"][icon["row"]]["image"]=icon["path"]
    _,present,missing=validate_addition(base,base+[working],root,changed,assembly=True)
    require(set(missing)==waived,"Quota exception does not match actual missing artwork")
    return r,present

def validate_repair_transition(old, new, root, changed):
    """The normal edit route may repair but never introduce or expand a waiver."""
    from validate import quota_missing
    require("artworkException" in old, "Cannot introduce quota exception through edit")
    e=old["artworkException"]
    current=quota_missing(new,Path(root))
    n=f"{old['id']:03d}"
    old_steps=[s for g in old["stepGroups"] for s in g["steps"]]
    new_steps=[s for g in new["stepGroups"] for s in g["steps"]]
    require([s["id"] for s in old_steps]==[s["id"] for s in new_steps],"Repair must retain step IDs")
    pairs=[(old.get("dishImage"),new.get("dishImage"),f"recipes/photos/{n}.webp"),
           (old.get("ingredientImage"),new.get("ingredientImage"),f"recipes/ingredients/{n}.webp")]
    pairs += [(a.get("image"),b.get("image"),f"recipes/images/{n}/{a['id']}.webp") for a,b in zip(old_steps,new_steps)]
    for before,after,path in pairs:
        if before is not None:
            require(after==before,"Cannot remove existing artwork: "+path)
        elif after is None:
            require(path in current,"Unresolved required artwork: "+path)
        else:
            require(after==path and path in changed and (Path(root)/path).is_file(),"Repair must supply actual artwork: "+path)
    old_icons=e.get("missingIngredientIcons",[])
    if old_icons:
        names=lambda rows:[(r["name"],r["quantity"],r["group"]) for r in rows]
        require(names(old["ingredients"])==names(new["ingredients"]),"Repair must retain ingredient rows")
    for item in old_icons:
        after=new["ingredients"][item["row"]].get("image")
        if after is None:
            require(item["path"] in current,"Unresolved ingredient icon")
        else:
            require(after in changed and (Path(root)/after).is_file(),"Repair must supply ingredient icon")
    previous=set(e["missingPaths"])|{i["path"] for i in old_icons}
    require(current<=previous,"Cannot expand quota exception")
    if current:
        require(all(new["artworkException"].get(k)==e.get(k) for k in ("version","reason","scope","observedAt","resetAt")),"Cannot change quota evidence")
