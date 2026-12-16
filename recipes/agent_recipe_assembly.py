"""Assembly inventory. A successful inventory is NOT a publication approval."""
import json
import sys
import os
from pathlib import Path
from agent_recipe_check import validate_addition, ROOT, git, load
from agent_artwork_queue import inventory, manifest_path
from agent_artwork_manifest import validate_manifest
from agent_completion import evaluate

def main():
    base_ref = sys.argv[1]
    base = json.loads(git("show", base_ref+":data.json"))
    head = load(ROOT/"data.json")
    changed = set(git("diff", "--name-only", base_ref, "HEAD").splitlines())
    recipe, present, missing = validate_addition(base, head, ROOT, changed, assembly=True,
        work_branch=os.environ.get("GITHUB_REF_NAME") or git("branch","--show-current").strip())
    report = {"recipeId": recipe["id"], "title": recipe["title"],
              "present": sorted(present), "missing": sorted(missing),
              "status": "ASSEMBLY_INCOMPLETE" if missing else "ASSEMBLY_COMPLETE",
              "publicationApproved": False}
    manifest_file=ROOT/manifest_path(recipe)
    manifest=load(manifest_file) if manifest_file.is_file() else None
    if manifest: validate_manifest(ROOT,recipe,manifest)
    requests=manifest["missingProductIcons"] if manifest else []
    report["artworkQueue"] = inventory(recipe, ROOT, icon_requests=requests)
    settings = json.loads(git("show", "origin/main:recipes/agent-settings.json"))
    contract = json.loads(git("show", "origin/main:recipes/editor-contract.json"))
    from agent_completion import fingerprint
    facts={"recipeFingerprint":fingerprint(recipe),"missingProductIcons":requests} if manifest else None
    report["completion"] = evaluate(recipe, ROOT, settings, contract, facts,
                                    source_head=git("rev-parse", "HEAD").strip())
    print(json.dumps({k:v for k,v in report.items() if k!="artworkQueue"},ensure_ascii=False,indent=2))
    Path(sys.argv[2]).write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        sys.exit(f"Assembly rejected: {exc}")
