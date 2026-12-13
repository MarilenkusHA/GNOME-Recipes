#!/usr/bin/env python3
"""Run the unchanged V1.0 validator on the owner draft and per-route standard projections."""
import argparse, copy, json
from pathlib import Path
from common import load
from validate_recipe import validate
HERE=Path(__file__).resolve().parent
def project(r,row,schema):
    def fields(x,kind):return {k:copy.deepcopy(v) for k,v in x.items() if k in schema["$defs"][kind]["properties"]}
    p={k:copy.deepcopy(v) for k,v in r.items() if k in schema["properties"]}
    wanted=set(row["stepIds"])
    p["stepGroups"]=[]
    for g in r["stepGroups"]:
        steps=[]
        for s in g["steps"]:
            if s["id"] not in wanted:continue
            t=fields(s,"step")
            t["order"]=len(steps)+1;t["methodId"]=None
            t["advice"]=fields(t["advice"],"advice") if t["advice"] else None
            t["timers"]=[fields(x,"timer") for x in t["timers"]]
            steps.append(t)
        if steps:
            x=fields(g,"group");x.update(steps=steps,order=len(p["stepGroups"])+1,methodId=None,alternative=False)
            p["stepGroups"].append(x)
    p["methods"]=[]
    p["overview"]=[]
    for o in r["overview"]:
        ids=[i for i in o["stepIds"] if i in wanted]
        if ids:
            x=fields(o,"overview");x.update(stepIds=ids,methodId=None);p["overview"].append(x)
    p["ingredientDetails"]=[fields(d,"ingredientDetail") for d in r["ingredientDetails"]]
    for k in ("advice","successAdvice"):
        if p[k]:p[k]=fields(p[k],"advice")
    p["time"]=fields(row["time"],"time") if row["time"] else dict(totalMinutes=None,activeMinutes=None,minMinutes=None,maxMinutes=None,estimated=True)
    return p
def main():
    a=argparse.ArgumentParser();a.add_argument("--review",type=Path,required=True);a.add_argument("--canonical",type=Path,required=True);args=a.parse_args()
    root=args.review;rs=load(HERE/"catalog.json");rows=load(root/"reports/method-combinations.json");schema=load(HERE.parent/"RECIPE-SCHEMA.json")
    out=[];direct=[]
    for r in rs:
        d=validate(r,"ready",canonical_root=args.canonical)
        d.finish(root/"reports"/f'{r["id"]}-extended-direct-strict.json')
        direct.append(dict(id=r["id"],ok=d.ok,report=f'{r["id"]}-extended-direct-strict.json'))
    for row in rows:
        r=next(r for r in rs if r["id"]==row["id"]);p=project(r,row,schema)
        label=str(r["id"])+"-"+"-".join(row["selected"].values())
        draft=validate(p,"draft",canonical_root=args.canonical)
        draft.finish(root/"reports"/f"{label}-draft.json")
        p["status"]="ready"
        strict=validate(p,"ready",canonical_root=args.canonical)
        strict.finish(root/"reports"/f"{label}-strict.json")
        out.append(dict(id=r["id"],selection=row["selected"],draft=draft.ok,strict=strict.ok))
    (root/"reports/publication-gate.json").write_text(json.dumps({"actualExtendedDraftStrict":direct,"routeProjectionChecks":out},ensure_ascii=False,indent=2),encoding="utf-8")
    assert all(not x["strict"] for x in out),"No owner-approved publication expected"
    print("TZ10_GATE",sum(x["draft"] for x in out),"/",len(out),"draft projections; ready",sum(x["strict"] for x in out))
    assert all(x["draft"] for x in out),"Draft projection error (see individual reports)"
if __name__=="__main__": main()
