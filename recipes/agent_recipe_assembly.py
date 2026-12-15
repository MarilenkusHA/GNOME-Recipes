"""Assembly inventory. A successful inventory is NOT a publication approval."""
import json
import sys
from pathlib import Path
from agent_recipe_check import validate_addition, ROOT, git, load
from agent_artwork_queue import inventory

def main():
    base_ref = sys.argv[1]
    base = json.loads(git("show", base_ref+":data.json"))
    head = load(ROOT/"data.json")
    changed = set(git("diff", "--name-only", base_ref, "HEAD").splitlines())
    recipe, present, missing = validate_addition(base, head, ROOT, changed, assembly=True)
    report = {"recipeId": recipe["id"], "title": recipe["title"],
              "present": sorted(present), "missing": sorted(missing),
              "status": "ASSEMBLY_INCOMPLETE" if missing else "ASSEMBLY_COMPLETE",
              "publicationApproved": False}
    report["artworkQueue"] = inventory(recipe, ROOT)
    print(json.dumps({k:v for k,v in report.items() if k!="artworkQueue"},ensure_ascii=False,indent=2))
    Path(sys.argv[2]).write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        sys.exit(f"Assembly rejected: {exc}")
