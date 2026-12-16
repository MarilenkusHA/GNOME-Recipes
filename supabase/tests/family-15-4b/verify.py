import json
import os
from pathlib import Path
p=Path(os.environ["AUDIT_REPORTS"])
required=["pre","migration","live","restore","android-pre","android-post","pwa-pre","pwa-post"]
fixed=os.environ["FAMILY15B_MODE"]=="fixed"
expected={"PWA pinned candidate cannot connect to non-loopback server"}
if not fixed:
    expected.update({"alias absent-state ABA","device token ownership transfer requires old deregistration",
                     "stale successful finish marks rotated token attempt complete",
                     "stale invalid finish deletes newly reassigned device"})
counts={}
for n in required:
    a=json.loads((p/(n+".json")).read_text())
    assert a and all(x["result"] in ("PASS","BLOCKER") for x in a),n
    blockers={x["case"] for x in a if x["result"]=="BLOCKER"}
    assert blockers==(expected if n=="live" else set()),(n,blockers)
    counts[n]=dict(checks=len(a),findings=len(blockers))
for n in ["pre-migration","post-migration","before-restore","after-restore","rpc-contract","rpc-inventory"]:
    assert json.loads((p/(n+".json")).read_text()),n
if fixed:
    for n in ("transition","worker-integration"):
        rows=json.loads((p/(n+".json")).read_text())
        assert rows and all(row["result"]=="PASS" for row in rows),n
        counts[n]=dict(checks=len(rows),findings=0)
assert (p/"checked-sha.txt").read_text().strip()==os.environ["GITHUB_SHA"]
(p/"evidence-summary.json").write_text(json.dumps(counts,indent=2))
for n,v in counts.items():
    print(n,v)
