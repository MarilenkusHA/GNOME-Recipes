"""ART-05: deterministic next-action and final-answer gate, NOT an autonomous generator.

Recompute artwork from real files, never a remembered counter. External review,
GitHub and client observations are receipts supplied by the executing agent; this
module validates their consistency, not their authenticity. It never writes main,
calls a generator, claims to have inspected UI, or substitutes for strict CI.
"""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path

from agent_artwork_queue import inventory, handoff_manifest, manifest_path, verify_manifest, owner_brief
from agent_recipe_text import validate_text, checkpoint, audit_icons, icon_requests
from agent_artwork_manifest import committed_manifest, build_manifest

SHA = re.compile(r"[0-9a-f]{40}")
DIGEST = re.compile(r"[0-9a-f]{64}")
BLOCKERS = {
    "transport_unavailable", "ci_unavailable",
    "unresolvable_conflict", "missing_input", "platform_ended_turn",
    "client_verification_unavailable", "quota_compatibility_disabled",
}
PREFLIGHT = "GNOME CHEF agent recipe preflight"
NOTES = "External receipts must be independently observed; never fabricate them."

def fingerprint(obj):
    raw = json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
    return hashlib.sha256(raw).hexdigest()

def nonempty(x):
    return isinstance(x, str) and bool(x.strip())

def valid_sha(x):
    return isinstance(x, str) and SHA.fullmatch(x) is not None

def target_key(job):
    return fingerprint({k: job.get(k) for k in ("path", "kind", "brief", "aspectRatio")})

def target_view(job):
    return {**{k: job[k] for k in ("path", "kind", "subject", "aspectRatio")},
            "brief":owner_brief(job), "targetKey": target_key(job)}

def visual_ok(job, receipt):
    return (isinstance(receipt, dict) and receipt.get("decision") == "accepted"
            and receipt.get("blob") == job.get("gitBlobSha")
            and receipt.get("targetKey") == target_key(job)
            and nonempty(receipt.get("observation")))

def icon_ok(product, receipt, main_head):
    return (valid_sha(main_head) and isinstance(receipt, dict)
            and receipt.get("product") == product and receipt.get("mainHead") == main_head
            and receipt.get("decision") == "accepted"
            and all(nonempty(receipt.get(k)) for k in ("android", "pwa", "observation")))

def evaluate(recipe, root, settings, contract, facts=None, *, source_head=None):
    """Return one next action. Use canonical full working recipe, not partial JSON."""
    if facts is None:
        facts = {}
    if not isinstance(facts, dict):
        raise ValueError("ART-05 facts must be an object")
    if settings.get("newRecipeMode") not in ("draft", "publish"):
        raise ValueError("Unknown new recipe mode")
    digest = fingerprint(recipe)
    # Receipts are specific to this recipe revision. Unrelated or stale facts
    # cannot authorize work, quota, publication or completion.
    facts = facts if facts.get("recipeFingerprint") == digest else {}
    try:
        validate_text(recipe)
    except (ValueError, KeyError, TypeError) as exc:
        return {"state":"prepare-recipe-text","reason":str(exc),"recipeSuccess":False,"finalAllowed":False}
    try:
        saved=checkpoint(root,recipe)
    except (ValueError, KeyError, TypeError) as exc:
        return {"state":"save-recipe-checkpoint","reason":str(exc),"recipeSuccess":False,"finalAllowed":False}
    try:
        stored=committed_manifest(root,saved,recipe)
    except (ValueError, KeyError, TypeError, OSError) as exc:
        return {"state":"repair-artwork-manifest","reason":str(exc),"recipeSuccess":False,"finalAllowed":False,"nextTarget":None}
    supplied=facts.get("missingProductIcons", [])
    if stored:
        if supplied and supplied!=stored["missingProductIcons"]:
            return {"state":"complete-icon-inventory","reason":"Facts disagree with committed manifest",
                    "recipeSuccess":False,"finalAllowed":False,"nextTarget":None}
        supplied=stored["missingProductIcons"]
    try:
        icon_map=audit_icons(root,recipe,supplied)
        requests=icon_requests(root,recipe,supplied)
    except (ValueError, OSError, TypeError, subprocess.SubprocessError) as exc:
        return {"state":"complete-icon-inventory","reason":str(exc),"recipeSuccess":False,"finalAllowed":False,"nextTarget":None}
    q = inventory(recipe, root, icon_requests=requests)
    jobs = q["jobs"]
    if len({j["path"] for j in jobs}) != len(jobs):
        raise ValueError("Duplicate target path")
    main_head = facts.get("mainHead")
    visual = facts.get("visual", {})
    icons = facts.get("icons", {})
    pending = [j for j in jobs if j["status"] != "file_verified"]
    reviewed = [j for j in jobs if j["status"] == "file_verified"
                and visual_ok(j, visual.get(j["path"]))]
    unreviewed = [j for j in jobs if j["status"] == "file_verified" and j not in reviewed]
    missing_icons = [p for p in q["productIconAudit"]["products"]
                     if not icon_ok(p, icons.get(p), main_head)]
    report = {
        "schema": 1, "recipeId": recipe["id"], "recipeFingerprint": digest,
        "checkpoint":saved, "iconInventory":icon_map,
        "sourceHead": source_head, "mainHead": main_head,
        "required": q["required"], "fileVerified": q["verified"],
        "visuallyAccepted": len(reviewed), "remaining": q["remaining"],
        "pendingPaths": [j["path"] for j in pending],
        "unreviewedPaths": [j["path"] for j in unreviewed],
        "pendingProducts": missing_icons,
        "assemblyComplete": not pending, "artworkComplete": not pending and not unreviewed,
        "recipeSuccess": False, "finalAllowed": False, "partial": False,
        "receiptNotice": NOTES,
    }

    def next_action(state, target=None, **extra):
        result = {**report, "state": state, "nextTarget": target, **extra}
        blocker = facts.get("blocker", {})
        target_path = target.get("path") if target else None
        if (state != "done" and isinstance(blocker, dict)
                and blocker.get("kind") in BLOCKERS and blocker.get("state") == state
                and blocker.get("target") == target_path and nonempty(blocker.get("observation"))):
            result.update(state="blocked", resumeState=state, blocker=blocker, finalAllowed=True)
        return result

    # A rejected existing image must be replaced, not silently counted as artwork.
    for j in unreviewed:
        v = visual.get(j["path"], {})
        if (isinstance(v, dict) and v.get("decision") == "rejected"
                and v.get("blob") == j.get("gitBlobSha") and v.get("targetKey") == target_key(j)
                and nonempty(v.get("observation"))):
            return next_action("await-user-artwork", target_view(j), finalAllowed=True, rejection=v["observation"],
                               promptTargets=[target_view(j)])

    # New recipes always wait for owner-provided artwork. Legacy quota evidence
    # cannot authorize a partial candidate on this route.
    quota = None
    if pending:
        manifest=build_manifest(root,recipe,supplied)
        if not stored:
            return next_action("save-artwork-manifest", manifestPath=manifest_path(recipe), manifest=manifest)
        for j in pending:
            if j["status"] == "invalid":
                return next_action("repair-invalid-artwork", target_view(j))
            target = target_view(j)
            local = facts.get("localArtwork", {}).get(j["path"], {})
            if (isinstance(local, dict) and local.get("targetKey") == target["targetKey"]
                    and nonempty(local.get("artifactRef"))
                    and isinstance(local.get("sha256"), str) and DIGEST.fullmatch(local["sha256"])
                    and local.get("available") is True):
                if local.get("decision") == "accepted" and nonempty(local.get("observation")):
                    return next_action("transport-artwork", target, localArtwork=local)
                if local.get("decision") != "rejected":
                    return next_action("validate-artwork", target, localArtwork=local)
        target=target_view(pending[0])
        return next_action("await-user-artwork", target, finalAllowed=True,
                           promptTargets=[target_view(item) for item in pending],
                           handoff=handoff_manifest(q))

    if unreviewed:
        return next_action("review-artwork", target_view(unreviewed[0]))
    if missing_icons:
        return next_action("review-product-icons", product=missing_icons[0])

    if not valid_sha(main_head):
        return next_action("refresh-main")
    mode = settings["newRecipeMode"]
    candidate_recipe = recipe
    candidate_digest = fingerprint(candidate_recipe)
    # Only the actual verified files are allowed into a candidate. The executor
    # compares these fingerprints with a fresh remote tree before supplying receipt.
    assets = {j["path"]: j["gitBlobSha"] for j in reviewed}
    assets_digest = fingerprint(assets)
    report.update(mode=mode, candidateFingerprint=candidate_digest, assetsFingerprint=assets_digest)
    candidate = facts.get("candidate", {})
    prefix = "recipe/agent-"
    expected_prefix = prefix + f"{recipe['id']:03d}-"
    if not (isinstance(candidate, dict) and valid_sha(candidate.get("head"))
            and isinstance(candidate.get("branch"), str) and candidate["branch"].startswith(expected_prefix)
            and candidate.get("base") == main_head
            and candidate.get("recipeFingerprint") == candidate_digest
            and candidate.get("assetsFingerprint") == assets_digest):
        return next_action("prepare-candidate", branchPrefix=expected_prefix,
                           candidateRecipe=None)

    head = candidate["head"]
    ci = facts.get("preflight", {})
    if not (isinstance(ci, dict) and ci.get("head") == head and ci.get("branch") == candidate["branch"]
            and ci.get("workflow") == PREFLIGHT and ci.get("conclusion") == "success"
            and ci.get("status") == "completed" and nonempty(ci.get("url"))):
        return next_action("preflight", candidateHead=head)
    report["preflightHead"] = head
    if mode == "draft":
        draft = facts.get("draftDiscovery", {})
        if not (isinstance(draft, dict) and draft.get("head") == head
                and draft.get("branch") == candidate["branch"]
                and draft.get("visible") is True and nonempty(draft.get("observation"))):
            return next_action("verify-draft", candidateHead=head)
    else:
        p = facts.get("publication", {})
        if not (isinstance(p, dict) and p.get("candidateHead") == head
                and p.get("mainContainsCandidate") is True):
            return next_action("publish", candidateHead=head)
        if not (p.get("recipeFingerprint") == candidate_digest
                and p.get("assetsFingerprint") == assets_digest
                and valid_sha(p.get("observedMainHead")) and valid_sha(p.get("syncManifestRef"))
                and p.get("manifestVerified") is True and p.get("pagesVerified") is True
                and p.get("canonicalCI") == "success" and nonempty(p.get("observation"))):
            return next_action("final-verify", candidateHead=head)

    return {**report, "state": "done", "recipeSuccess": True, "finalAllowed": True,
            "nextTarget": None, "completionKind": mode}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--id", type=int, required=True)
    parser.add_argument("--facts", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--require-done", action="store_true")
    args = parser.parse_args()
    root = args.root.resolve()
    # Read actual checkout; never trust a remembered count. Receipts are separate
    # from recipe branches and must not be copied into a publication candidate.
    load = lambda path: json.loads(path.read_text(encoding="utf-8"))
    recipe = next(r for r in load(root/"data.json") if r["id"] == args.id)
    # Policy comes from controller's current checkout (main or tested revision),
    # NOT from a stale recipe work branch.
    policy = Path(__file__).resolve().parent
    head = subprocess.check_output(["git", "-C", str(root), "rev-parse", "HEAD"], text=True).strip()
    if subprocess.check_output(["git", "-C", str(root), "status", "--porcelain", "--untracked-files=all", "--", "data.json", "recipes/photos", "recipes/ingredients", "recipes/images", "recipes/product-icons"], text=True).strip():
        raise SystemExit("Uncommitted recipe files: checkpoint before evaluating GitHub state")
    result = evaluate(recipe, root, load(policy/"agent-settings.json"),
                      load(policy/"editor-contract.json"),
                      load(args.facts) if args.facts else None, source_head=head)
    output = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.out:
        args.out.write_text(output, encoding="utf-8")
    print(output, end="")
    if args.require_done and not result["recipeSuccess"]:
        raise SystemExit(2)

if __name__ == "__main__":
    main()
