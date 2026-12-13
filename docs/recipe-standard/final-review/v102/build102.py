#!/usr/bin/env python3
"""Build a separate offline 10.2 UI from the verified 10.1 package."""
import argparse, base64, hashlib, json, re, shutil
from pathlib import Path
from PIL import Image, ImageChops
HERE=Path(__file__).resolve().parent
def dump(v):return json.dumps(v,ensure_ascii=False).replace("<","\\u003c")
def rep(s,a,b,n=1):
    if s.count(a)!=n:raise RuntimeError(f"Expected {n} matches for {a[:110]!r}, got {s.count(a)}")
    return s.replace(a,b)
def replace_function(s,name,body):
    p=re.compile(r"(?m)^function "+name+r"\(.*?(?=\n(?:async )?function |\nconst |\nlet |\Z)",re.S)
    # The legacy definitions are single-line or end before the next top-level function.
    m=p.search(s)
    if not m:raise RuntimeError("Missing function "+name)
    return s[:m.start()]+body+s[m.end():]
def normalize(root,D):
    manifest_path=root/"assets-manifest.json"
    manifest=json.loads(manifest_path.read_text(encoding="utf-8"))
    D["normalizedIcons102"]={}
    for product in D["products"]:
        pid=product["id"];source="assets/icons/"+pid+".webp"
        meta=D["assetMeta101"].get(source)
        if not meta or not meta.get("transparent") or meta.get("format")!="WEBP":continue
        w,h=meta.get("width",0),meta.get("height",0)
        if w==h or min(w,h)<600:continue
        with Image.open(root/source) as im:
            src=im.convert("RGBA");n=max(w,h);x=(n-w)//2;y=(n-h)//2
            out=Image.new("RGBA",(n,n),(0,0,0,0));out.paste(src,(x,y))
            name="assets/normalized-icons/"+pid+".webp";dest=root/name;dest.parent.mkdir(exist_ok=True,parents=True)
            out.save(dest,"WEBP",lossless=True,exact=True)
            with Image.open(dest) as check:
                check=check.convert("RGBA")
                original=check.crop((x,y,x+w,y+h))
                if original.tobytes()!=src.tobytes() or check.getchannel("A").getextrema()[0]!=0:
                    dest.unlink();continue
            raw=dest.read_bytes();sha=hashlib.sha256(raw).hexdigest()
            D["assetMeta101"][name]={"format":"WEBP","width":n,"height":n,"transparent":True,"decodable":True,"sha256":sha,"bytes":len(raw)}
            D["normalizedIcons102"][pid]={"source":source,"path":name,"sourceSha256":meta["sha256"],"sha256":sha,"originalSize":[w,h],"normalizedSize":[n,n],"offset":[x,y],"pixelIdentical":True}
            D["assets"].append(name);manifest[name]={"sha256":sha,"bytes":len(raw)}
            (root/"publication-assets"/(sha+".js")).write_text("globalThis.assets101["+json.dumps(sha)+"]="+json.dumps(base64.b64encode(raw).decode("ascii"))+";\n",encoding="ascii")
    manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    (root/"reports"/"TZ102-NORMALIZATION.json").write_text(json.dumps(D["normalizedIcons102"],ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
def main():
    p=argparse.ArgumentParser();p.add_argument("--review",type=Path,required=True);a=p.parse_args()
    root=a.review;htmlpath=root/"GNOME-CHEF-EDITOR.html";html=htmlpath.read_text(encoding="utf-8")
    (root/"GNOME-CHEF-EDITOR-TZ101.html").write_text(html,encoding="utf-8")
    m=re.search(r'<script id="data" type="application/json">(.*?)</script><script>(.*?)</script><script>(.*?)</script>',html,re.S)
    assert m,"10.1 source layout changed"
    D=json.loads(m[1]);core=m[2];ui=m[3]
    assert D["baseRef"]=="tz10.1-667524f-application-1.0.1"
    D["baseRef"]="tz10.2-5f44a41-unified-review"
    normalize(root,D)
    D["reportDetails102"]={}
    for f in (root/"reports").glob("editorial-*.json"):
        for issue in json.loads(f.read_text(encoding="utf-8")).get("issues",[]):
            if issue.get("recipeId") is None or issue.get("code") in ("DRAFT_GAP","ARTWORK_MISSING","ARTWORK_INVALID","TIMER_TEXT"):continue
            entries=D["reportDetails102"].setdefault(str(issue["recipeId"]),[])
            if issue not in entries:entries.append(issue)
    core=rep(core,'f["unresolved.json"]=JSON.stringify(s.recipes.flatMap(r=>issuesFor(r,s.products)).filter(i=>s.decisions[i.id]?.status!=="resolved"),null,2)','f["unresolved.json"]=JSON.stringify(G.G102?.exportIssues?G.G102.exportIssues(state):s.recipes.flatMap(r=>issuesFor(r,s.products)).filter(i=>s.decisions[i.id]?.status!=="resolved"),null,2)')
    core+="\n"+(HERE/"core102.js").read_text(encoding="utf-8")
    ui,count=re.subn(r"allIssues=\(\)=>\{[^\n]*?isClosed=i=>issueStatus\(i\)===\"resolved\";",'allIssues=()=>queue102(),issueStatus=i=>decision102(i).status,isClosed=i=>U102.isClosed(decision102(i));',ui)
    assert count==1,count
    # Keep the existing native editing dialogs, remove both legacy review surfaces.
    ui=replace_function(ui,"issueCard",'function issueCard(p,i){issueCard102(p,i)}')
    ui=replace_function(ui,"renderIssues",'function renderIssues(id=null){renderIssues102(id)}')
    ui=rep(ui,'workspace101(r);return','previewWorkspace102(r);return')
    ui=rep(ui,'btn(top,"Согласование и итоговый рецепт"','btn(top,"Предпросмотр рецепта"')
    ui=rep(ui,'function renderRecipe(r){if(reviewTab101)','function renderRecipe(r){if(reviewTab101)')
    ui=rep(ui,'()=>shoppingDialog(r),"","shoppingButton"','()=>shoppingDialog(displayRecipe102(r)),"","shoppingButton"')
    ui=rep(ui,'allIssues().filter(i=>i.recipeId===r.id&&!isClosed(i)).length','forRecipe102(r.id).filter(ownerOpen102).length')
    ui=rep(ui,'comparison101(main,r);methodControls(r);','comparison101(main,r);methodControls(editing?r:displayRecipe102(r));')
    ui=rep(ui,'["Основное","Ингредиенты","Как будем готовить","Шаги приготовления","Замечания"]','["Основное","Ингредиенты","Как будем готовить","Шаги приготовления","Согласование"]')
    ui=rep(ui,'if(tab==="Основное")renderMain(r);else if(tab==="Ингредиенты")renderIngredients(r);else if(tab==="Как будем готовить")renderOverview(r);else if(tab==="Шаги приготовления")renderSteps(r);else renderIssues(r.id)','let visible=editing?r:displayRecipe102(r);if(tab==="Основное")renderMain(visible);else if(tab==="Ингредиенты")renderIngredients(visible);else if(tab==="Как будем готовить")renderOverview(visible);else if(tab==="Шаги приготовления")renderSteps(visible);else renderIssues(r.id)')
    ui=rep(ui,'function openRecipe(id,edit=false,t="Основное"){selected=id;','function openRecipe(id,edit=false,t="Основное"){reviewTab101=false;selected=id;')
    ui=rep(ui,'function render(){nav.replaceChildren();','function render(){queueCache102=null;nav.replaceChildren();')
    ui=rep(ui,'const pages=["Все рецепты","Требуют проверки","Ингредиенты","Графика","Мои изменения","Сохранение и экспорт"];','const pages=["Все рецепты","Требуют проверки","Ингредиенты","Графика","Мои изменения","Сохранение и экспорт","Настройки кулинарной книги","Помощь"];')
    ui=rep(ui,'else if(page==="Мои изменения")renderHistory();else renderExport()','else if(page==="Мои изменения")renderHistory();else if(page==="Настройки кулинарной книги")bookSettings102();else if(page==="Помощь")help102();else renderExport()')
    ui=rep(ui,'let iss=allIssues().filter(i=>i.recipeId===r.id),open=iss.filter(x=>!isClosed(x)).length','let iss=forRecipe102(r.id),open=iss.filter(ownerOpen102).length')
    ui=rep(ui,'open+" замечаний"','open+" вопросов владельцу"')
    ui=rep(ui,'(open?"Требует проверки":"Замечания согласованы")+" · черновик"','(open?"Требует решения":"Вопросы владельца согласованы")+" · технических: "+iss.filter(x=>x.category==="technical").length+" · черновик"')
    ui=rep(ui,'Редактор 10.1 · локальная работа владельца','Редактор · локальная работа владельца')
    ui=rep(ui,'function projection(r){return grouped(r)?C.compose(r,selectedFor(r)):null}','function projection(r){let raw=find(r.id)||r,x=selected===r.id&&editing?raw:displayRecipe102(raw);return grouped(x)?C.compose(x,selectedFor(x)):null}')
    ui=rep(ui,'function renderIngredients(r){let pr=projection(r),p=panel(main,"Ингредиенты");','function renderIngredients(r){let pr=projection(r),p=panel(main,"Ингредиенты");compositionControls102(p,find(r.id)||r);')
    ui=rep(ui,'modal("Предварительный список покупок",p=>{let port=','modal("Предварительный список покупок",p=>{compositionControls102(p,find(r.id)||r,()=>{dialog.close();shoppingDialog(displayRecipe102(find(r.id)||r))});let port=')
    ui=rep(ui,'await save();dialog.close();render()','await save();if(afterSave102){let f=afterSave102;afterSave102=null;await f()}dialog.close();render()')
    ui=rep(ui,'btn(foot,"Отменить",()=>dialog.close());','btn(foot,"Отменить",()=>{afterSave102=null;dialog.close()});')
    ui=rep(ui,'await import101(e.target.files[0])','await import102(e.target.files[0])')
    ui=rep(ui,'GNOME-CHEF-PROJECT-10.1.zip','GNOME-CHEF-PROJECT-10.2.zip')
    ui=rep(ui,'GNOME-CHEF-CHANGES-10.1.zip','GNOME-CHEF-CHANGES-10.2.zip')
    ui=rep(ui,'const res=mode==="После моих изменений"?result101(r):null,rr=mode==="Исходный рецепт"?original101(r):res?res.recipe:r;','const res=mode==="После моих изменений"?result101(r):null,rr=mode==="Исходный рецепт"?original101(r):U102.selectedComposition(res?res.recipe:r,state,D);')
    ui=rep(ui,'box.id="preview101";pic(box,cover(rr),"cover",rr.title);','box.id="preview101";if(mode!=="Исходный рецепт")compositionControls102(box,r);pic(box,cover(rr),"cover",rr.title);')
    ui=rep(ui,'if(res){add(box,"h3","Оставшиеся замечания");for(let x of [...res.blocks,...res.pending])add(box,"p",x,"note")}','if(res){let d=add(box,"details");add(d,"summary","Технические подробности");for(let x of [...res.blocks,...res.pending])add(d,"p",x,"note")}')
    ui=rep(ui,'reviewTab101=true;openRecipe(found.r.id,false);document.querySelector("#preview101")?.scrollIntoView()','openRecipe(found.r.id,false,"Согласование")')
    ui=rep(ui,'dialog.close();reviewTab101=true;openRecipe(r.id,false)','dialog.close();openRecipe(r.id,false,"Согласование")')
    ui=rep(ui,'if(!i.includes(":v101:")&&touched.has(i.split(":")[0])','if(!i.includes(":v101:")&&!i.includes(":v102:")&&touched.has(i.split(":")[0])')
    ui=rep(ui,'boot();',(HERE/"ui102.js").read_text(encoding="utf-8")+'\n'+r'''dialog.addEventListener("cancel",()=>afterSave102=null);
summary101=function(r){let issues=forRecipe102(r.id),res=result101(r),prep=prepare101(r),m=prep.blocks,counts=U102.counts(issues,state,D);return {r,issues,res,prep,ready:!m.length,approval:counts.owner>0||counts.deferred>0,time:issues.some(x=>x.kind==="time102"&&ownerOpen102(x)),photos:issues.some(x=>x.kind==="art"&&ownerOpen102(x)),icons:issues.some(x=>x.kind==="icon"&&ownerOpen102(x)),errors:counts.technical>0,changed:!eq(r,baseRecipe(r.id))||Object.values(state.decisions).some(d=>String(d.recipeId)===String(r.id)&&["resolved","modified","rejected","deferred"].includes(d.status))}};
boot();''')
    html=html[:m.start()]+'<script id="data" type="application/json">'+dump(D)+'</script><script>'+core+'</script><script>'+ui+'</script>'+html[m.end():]
    htmlpath.write_text(html,encoding="utf-8")
    (root/"core102.cjs").write_text(core,encoding="utf-8")
    for f in HERE.glob("*.md"):shutil.copy2(f,root/f.name)
    print("TZ102_BUILD",len(D["recipes"]),len(D["assets"]),"normalized",len(D["normalizedIcons102"]))
if __name__=="__main__":main()
