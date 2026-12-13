"""Build offline owner editor using the unchanged TZ3.1 review and original assets."""
import argparse,json,re,shutil,hashlib
from pathlib import Path
def main():
 p=argparse.ArgumentParser();p.add_argument("--review",type=Path,required=True);p.add_argument("--source",type=Path,required=True);p.add_argument("--registry",type=Path,required=True);a=p.parse_args()
 root=a.review;src=a.source
 old=json.loads(re.search(r'<script id="catalog-data" type="application/json">(.*?)</script>',(root/"RECIPE-REVIEW-TZ3.html" if (root/"RECIPE-REVIEW-TZ3.html").exists() else root/"RECIPE-REVIEW.html").read_text(encoding="utf-8"),re.S).group(1))
 load=lambda f:json.loads(f.read_text(encoding="utf-8"))
 recipes=load(root/"editorial-catalog.json");editorial=load(root/"editorial.json");products=load(a.registry/"ingredients.json");units=load(a.registry/"units.json")
 assert len(recipes)==12 and sum(len(g["steps"]) for r in recipes for g in r["stepGroups"])==91
 D={"baseRef":"2f3af88f2823771b86d3a3773e84c68b63a9e339","recipes":recipes,"original":old["recipes"],"editorial":editorial,"products":products,"units":units,"covers":old["coverFiles"],"assets":[p.relative_to(root).as_posix() for p in (root/"assets").rglob("*") if p.is_file()]}
 html=(src/"template.html").read_text(encoding="utf-8").replace("__DATA__",json.dumps(D,ensure_ascii=False).replace("<","\\u003c")).replace("__CORE__",(src/"core.js").read_text(encoding="utf-8")).replace("__UI__",(src/"ui.js").read_text(encoding="utf-8"))
 (root/"GNOME-CHEF-EDITOR.html").write_text(html,encoding="utf-8")
 for f in src.glob("*.md"):shutil.copy2(f,root/f.name)
 print("Editor built:",len(html),"characters; local assets:",len(D["assets"]))
if __name__=="__main__":main()
