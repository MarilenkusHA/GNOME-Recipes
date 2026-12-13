#!/usr/bin/env python3
"""Build a separate owner-review edition, never publish canonical recipes."""
import argparse, copy, hashlib, json, re, shutil
from pathlib import Path
from PIL import Image

HERE=Path(__file__).resolve().parent
STANDARD=HERE.parent
def load(p): return json.loads(p.read_text(encoding="utf-8"))
def dump(p,v): p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
def replace(s,a,b,n=1):
    assert s.count(a)==n,(a,s.count(a))
    return s.replace(a,b)
def main():
    a=argparse.ArgumentParser()
    a.add_argument("--review",type=Path,required=True)
    a.add_argument("--canonical",type=Path,required=True)
    a.add_argument("--method",type=Path,required=True)
    args=a.parse_args();root=args.review
    src=STANDARD/"editor32"
    baseline=(root/"GNOME-CHEF-EDITOR.html").read_text(encoding="utf-8")
    D=json.loads(re.search(r'<script id="data" type="application/json">(.*?)</script>',baseline,re.S).group(1))
    records=load(HERE/"catalog.json")
    assert len(records)==12 and [r["id"] for r in records]==list(range(1,13))
    assert all(r["status"]=="draft" for r in records)
    dump(root/"original"/"catalog.json",D["original"])
    dump(root/"original"/"editorial-3.1.json",D["recipes"])
    shutil.copy2(args.canonical/"data.json",root/"original"/"main-data.json")
    dump(root/"candidate"/"catalog.json",records)
    for r in records: dump(root/"candidate"/"recipes"/f'recipe-{r["id"]:03}.json',r)
    D["recipes"]=records
    D["baseRef"]="tz10-66c58fa-main-5ba51a6-candidate-v1"
    chars=args.method/"chef-android/app/src/main/assets/art/cooking_characters"
    target=root/"assets/gnome";target.mkdir(parents=True,exist_ok=True)
    manifest=load(root/"assets-manifest.json")
    for kind in ("tip","waiting","success","warning"):
        ext="png" if kind=="warning" else "webp"
        f=chars/f"{kind}.{ext}"
        dest=target/f"gnome_{kind}.{ext}"
        shutil.copy2(f,dest)
        with Image.open(dest) as im: im.verify()
        b=dest.read_bytes()
        manifest[dest.relative_to(root).as_posix()]={"sha256":hashlib.sha256(b).hexdigest(),"bytes":len(b)}
    dump(root/"assets-manifest.json",manifest)
    D["assets"]=[p.relative_to(root).as_posix() for p in (root/"assets").rglob("*") if p.is_file()]
    core=(src/"core.js").read_text(encoding="utf-8")
    core=replace(core,'if(d.alternatives?.length){d.alternatives32=','if(d.alternatives?.length&&!d.alternatives32){d.alternatives32=')
    core=replace(core,'for(const t of r.estimates32||[])add(','''for(const p of r.review32?.proposals||[])add("tz10-"+p.key,"Технологическое предложение",p.text,p.sources||[],"tz10",p.key);
 for(const [index,p] of (r.review32?.exclusions||[]).entries())add("tz10-exclusion-"+index,"Обоснование исключения",p.text,true,"tz10","exclusion-"+index);
 for(const t of r.estimates32||[])add(''')
    core=replace(core,'if(!s.image)add("image-"+s.id','if(!s.image&&actionable(s))add("image-"+s.id')
    ui=(src/"ui.js").read_text(encoding="utf-8")
    ui=replace(ui,'methodControls(r);let ts=tools(main);','finalSourcePanel(r);methodControls(r);let ts=tools(main);')
    ui=replace(ui,'["time","advice","icon","choice","optional"].includes(i.kind)','["time","advice","icon","choice","optional","tz10"].includes(i.kind)')
    ui=replace(ui,'["advice","route"].includes(i.kind)','["advice","route","tz10"].includes(i.kind)')
    ui=replace(ui,'"assets/gnome/gnome_"+a.type+".webp"','gnomePath(a.type)')
    ui=replace(ui,'"assets/gnome/gnome_"+k+".webp"','gnomePath(k)',2)
    ui+=r'''
function gnomePath(k){return "assets/gnome/gnome_"+k+(k==="warning"?".png":".webp")}
function finalSourcePanel(r){
 let old=D.original.find(x=>x.id===r.id);if(!old)return;
 let d=add(main,"details",null,"panel");d.id="tz10-source";add(d,"summary","Исходная и предложенная редакция · сравнение");
 add(d,"p","Исходник сохранён. Новые технологии — черновые предложения, не разрешение на публикацию.");
 add(d,"h3","Исходный рецепт");let pre=add(d,"pre",old.markdown);pre.style.whiteSpace="pre-wrap";
 add(d,"h3","Количество ингредиентов: исходное / предлагаемое");
 for(let [i,x] of old.ingredients.entries()){let y=r.ingredientDetails[i];add(d,"p",x.name+" — "+x.quantity+" / "+(y?y.name+" — "+y.quantity.raw:"нет позиции"))}
 add(d,"h3","Исходные и предлагаемые действия");
 let prior=new Map(C.flat(old).map(s=>[s.id,s]));
 for(let s of C.flat(r)){let box=add(d,"section",null,"panel");add(box,"h4",s.id+" · "+s.title);add(box,"p","Исходное: "+(prior.get(s.id)?.text||"новый этап"));add(box,"p","Предлагаемое: "+s.text);add(box,"small","Температура: "+(s.temperatureC??"не задана")+"; таймеры: "+s.timers.map(t=>t.label+" "+t.minSeconds+"–"+t.maxSeconds+" с").join("; "))}
 for(let p of r.review32?.proposals||[]){add(d,"h4","На согласование: "+p.key);add(d,"p",p.text)}
}
'''
    (root/"final-core.cjs").write_text(core,encoding="utf-8")
    html=(src/"template.html").read_text(encoding="utf-8").replace("__DATA__",json.dumps(D,ensure_ascii=False).replace("<","\\u003c")).replace("__CORE__",core).replace("__UI__",ui+"\n"+(src/"groups-ui.js").read_text(encoding="utf-8"))
    (root/"GNOME-CHEF-EDITOR.html").write_text(html,encoding="utf-8")
    for f in HERE.glob("*.md"):shutil.copy2(f,root/f.name)
    print("TZ10_EDITOR_BUILD",len(records),len(D["assets"]))
if __name__=="__main__":main()
