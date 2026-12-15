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
    for row in result["ingredients"]:
        if row.get("image") in missing:
            row.pop("image")
    result["artworkException"]={"version":1,"reason":record["reason"],"scope":record["scope"],
                                "observedAt":record["observedAt"],"missingPaths":sorted(missing)}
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
