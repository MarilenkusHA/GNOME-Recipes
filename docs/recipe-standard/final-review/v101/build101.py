#!/usr/bin/env python3
"""Upgrade a freshly built TZ10 review without altering the source recipes."""
import argparse, base64, json, re, shutil
from pathlib import Path
from PIL import Image
HERE=Path(__file__).resolve().parent
def load(p): return json.loads(p.read_text(encoding="utf-8"))
def dump(v):return json.dumps(v,ensure_ascii=False).replace("<","\\u003c")
def rep(s,a,b,n=1):
    if s.count(a)!=n:raise RuntimeError(f"Expected {n} matches for {a[:110]!r}, got {s.count(a)}")
    return s.replace(a,b)
def main():
    p=argparse.ArgumentParser();p.add_argument("--review",type=Path,required=True);p.add_argument("--validator",type=Path,required=True);a=p.parse_args()
    root=a.review
    htmlpath=root/"GNOME-CHEF-EDITOR.html"
    html=htmlpath.read_text(encoding="utf-8")
    (root/"GNOME-CHEF-EDITOR-TZ10.html").write_text(html,encoding="utf-8")
    m=re.search(r'<script id="data" type="application/json">(.*?)</script><script>(.*?)</script><script>(.*?)</script>',html,re.S)
    assert m, "TZ10 source layout changed"
    D=json.loads(m[1]);core=m[2];ui=m[3]
    assert D["baseRef"]=="tz10-66c58fa-main-5ba51a6-candidate-v1"
    D["baseRef"]="tz10.1-667524f-application-1.0.1"
    D["canonicalRef101"]="5ba51a6a2fefc7072ac063ef32a089cb81bc48db"
    D["appSchema101"]=load(HERE/"APP-SCHEMA-1.0.1.json")
    D["assetMeta101"]={};payload=root/"publication-assets";payload.mkdir(exist_ok=True)
    import hashlib
    for name in D["assets"]:
        file=root/name
        raw=file.read_bytes();sha=hashlib.sha256(raw).hexdigest()
        try:
            with Image.open(file) as im:
                im.load()
                transparency=("A" in im.getbands() or "transparency" in im.info) and im.convert("RGBA").getchannel("A").getextrema()[0]<255
                D["assetMeta101"][name]={"format":im.format,"width":im.width,"height":im.height,"transparent":transparency,"decodable":True,"sha256":sha,"bytes":len(raw)}
        except Exception:
            D["assetMeta101"][name]={"decodable":False,"sha256":sha,"bytes":len(raw)}
        # Existing canonical files are referenced by SHA; all other source assets may be copied exactly.
        if not name.startswith("assets/recipes/"):
            (payload/(sha+".js")).write_text("globalThis.assets101["+json.dumps(sha)+"]="+json.dumps(base64.b64encode(raw).decode("ascii"))+";\n",encoding="ascii")
    D["prompts101"]={}
    art=(HERE.parent/"ARTWORK-TO-CREATE-V1-FINAL.md").read_text(encoding="utf-8")
    for section in re.split(r"(?m)^### ",art)[1:]:
        step=re.search(r"; ([0-9][A-Za-z0-9-]+)\s*\n",section)
        product=re.match(r".* — ([A-Za-z0-9_]+)\s*\n",section)
        prompt=re.search(r"(?m)^- Промпт: «(.*?)»\.",section)
        if prompt and (step or product):D["prompts101"][(step or product)[1]]=prompt[1]
    core=rep(core,'["recipes","products","media","decisions","choices","selectedMethods","retired"].includes(p.key)&&(p.key==="retired"?p.id===null','["recipes","products","media","decisions","choices","selectedMethods","retired","migration101"].includes(p.key)&&(["retired","migration101"].includes(p.key)?p.id===null')
    core+="\n"+(HERE/"core101.js").read_text(encoding="utf-8")+"\n"+(HERE/"publication101.js").read_text(encoding="utf-8")+"\n"+a.validator.read_text(encoding="utf-8")
    # Keep baseline editing forms; new projection is read-only and the old comparison uses stable IDs.
    ui=rep(ui,'finalSourcePanel(r);methodControls(r);','comparison101(main,r);methodControls(r);')
    ui=rep(ui,'function renderRecipe(r){let top=tools(main);','function renderRecipe(r){if(reviewTab101){let b=tools(main);btn(b,"← Редактор рецепта",()=>{reviewTab101=false;render()});btn(b,"← Все рецепты",()=>{reviewTab101=false;go("Все рецепты")});workspace101(r);return}let top=tools(main);btn(top,"Согласование и итоговый рецепт",()=>{reviewTab101=true;render()},"primary","review101");')
    ui=rep(ui,'function go(p){page=p;selected=null;render()}','function go(p){reviewTab101=false;page=p;selected=null;render()}')
    ui=rep(ui,'function renderList(){heading("Все рецепты","Принятая редакция 3.1 · изменения остаются в локальном проекте");','function renderList(){heading("Все рецепты","Редактор 10.1 · локальная работа владельца");dashboard101();')
    ui=rep(ui,'if(!r.title.toLowerCase().includes(query.toLowerCase())','if(!matchDashboard101(r)||!r.title.toLowerCase().includes(query.toLowerCase())')
    ui=rep(ui,'for(let i of Object.keys(state.decisions))if(touched.has(i.split(":")[0])&&state.decisions[i].status==="resolved")','for(let i of Object.keys(state.decisions))if(!i.includes(":v101:")&&touched.has(i.split(":")[0])&&state.decisions[i].status==="resolved")')
    ui=rep(ui,'await importProject(e.target.files[0])','await import101(e.target.files[0])')
    ui=rep(ui,'GNOME-CHEF-PROJECT-3.2.zip','GNOME-CHEF-PROJECT-10.1.zip')
    ui=rep(ui,'GNOME-CHEF-CHANGES-3.2.zip','GNOME-CHEF-CHANGES-10.1.zip')
    ui=rep(ui,'function renderExport(){heading("Сохранение и экспорт","Переносимая резервная копия и отдельный пакет исправлений.");','function renderExport(){heading("Сохранение и экспорт","Переносимая резервная копия и отдельный пакет исправлений.");exportPanel101();')
    ui=rep(ui,'function renderIssues(id=null){if(id==null)heading','function renderIssues(id=null){let n=panel(main,"Согласование 10.1");for(let r of state.recipes.filter(r=>id===null||String(r.id)===String(id)))btn(n,r.title,()=>{reviewTab101=true;openRecipe(r.id,false)});if(id==null)heading')
    ui=rep(ui,'["recipes","products","media","decisions","choices","selectedMethods","retired"]){','["recipes","products","media","decisions","choices","selectedMethods","retired","migration101"]){')
    ui=rep(ui,'else if(k==="retired"){if(!eq(before[k],after[k]))patches.push({key:k,id:null,before:before[k],after:after[k]})}','else if(k==="retired"||k==="migration101"){if(!eq(before[k]??null,after[k]??null))patches.push({key:k,id:null,before:before[k]??null,after:after[k]??null})}')
    ui=rep(ui,'else if(p.key==="retired")state.retired=copy(v);','else if(p.key==="retired"||p.key==="migration101"){if(v==null)delete state[p.key];else state[p.key]=copy(v)}')
    ui=rep(ui,'x.key==="retired"?state.retired:state[x.key][x.id]','["retired","migration101"].includes(x.key)?state[x.key]:state[x.key][x.id]')
    ui=rep(ui,'let fields=[field(g,"Общее время от, минут"','let parallel=field(box,"Группа параллельных операций (одинаковое имя для одновременно выполняемых этапов)",t.parallelGroup||""),automatic=field(box,"Автоматическая программа",t.automatic===true,"checkbox");let fields=[field(g,"Общее время от, минут"')
    ui=rep(ui,'activeSeconds:{min:v[2],max:v[3]}}}','activeSeconds:{min:v[2],max:v[3]},...(parallel.value.trim()?{parallelGroup:parallel.value.trim()}:{}),...(automatic.checked?{automatic:true}:{})}}')
    ui=rep(ui,'boot();',(HERE/"ui101.js").read_text(encoding="utf-8")+"\nboot();")
    html=html[:m.start()]+'<script id="data" type="application/json">'+dump(D)+'</script><script>'+core+'</script><script>'+ui+'</script>'+html[m.end():]
    htmlpath.write_text(html,encoding="utf-8")
    (root/"core101.cjs").write_text(core,encoding="utf-8")
    shutil.copy2(HERE/"APP-SCHEMA-1.0.1.json",root/"APP-SCHEMA-1.0.1.json")
    for f in HERE.glob("*.md"):shutil.copy2(f,root/f.name)
    print("TZ101_BUILD",len(D["recipes"]),len(D["assetMeta101"]),len(list(payload.glob("*.js"))))
if __name__=="__main__":main()
