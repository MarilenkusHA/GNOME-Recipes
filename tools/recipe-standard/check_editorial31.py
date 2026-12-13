"""Run unchanged V1.0 validator on separate editorial projection."""
import argparse,json
from pathlib import Path
from common import ROOT,load
from validate_recipe import validate
from build_editorial31 import project
def main():
    p=argparse.ArgumentParser();p.add_argument("--canonical-root",type=Path,required=True);p.add_argument("--output",type=Path,required=True);a=p.parse_args()
    d=ROOT/"docs/recipe-standard/migration";base=load(d/"catalog.json");ed=load(d/"editorial31/editorial.json")
    new=project(base,ed);out=a.output;out.mkdir(parents=True,exist_ok=True)
    counts={"ERROR":0,"WARNING":0,"INFO":0,"MISSING":0};warnings=[]
    for old,r in zip(base,new):
        assert old["ingredients"]==r["ingredients"] and old["markdown"]==r["markdown"]
        for g,h in zip(old["stepGroups"],r["stepGroups"]):
            for x,y in zip(g["steps"],h["steps"]):
                assert x["id"]==y["id"] and x["timers"]==y["timers"] and x["image"]==y["image"]
        result=validate(r,mode="draft",canonical_root=a.canonical_root,source=old,feature_root=ROOT)
        result.finish(out/f"editorial-{r['id']:03d}.json")
        for k,v in result.data()["counts"].items():counts[k]+=v
        warnings.extend([x.code for x in result.issues if x.level=="WARNING"])
    (out/"editorial-summary.json").write_text(json.dumps({"counts":counts,"warnings":warnings},ensure_ascii=False,indent=2),encoding="utf-8")
    print("EDITORIAL_PROJECTION",counts,warnings)
    assert counts["ERROR"]==0 and "TIMER_TEXT" not in warnings
if __name__=="__main__": main()
