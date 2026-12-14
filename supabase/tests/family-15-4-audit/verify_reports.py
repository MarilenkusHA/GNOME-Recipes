import json,os,pathlib
p=pathlib.Path(os.environ["AUDIT_REPORTS"])
required=["pre","migration","live","restore","android-pre","android-post","pwa-pre","pwa-post"]
for n in required:
    a=json.loads((p/(n+".json")).read_text());assert a and all(x["result"] in ("PASS","BLOCKER") for x in a),n
    print(n,len(a),"checks",sum(x["result"]=="BLOCKER" for x in a),"blockers")
for n in ["pre-migration","post-migration","before-restore","after-restore","rpc-contract","rpc-inventory"]:
    assert json.loads((p/(n+".json")).read_text()),n
assert (p/"checked-sha.txt").read_text().strip()==os.environ["GITHUB_SHA"]
print("PASS complete audit evidence; blockers are findings, not authorization")
