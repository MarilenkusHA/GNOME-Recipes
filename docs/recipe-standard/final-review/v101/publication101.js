/* Publication candidate: explicit app fields, actual resource checks, no upload. */
(function(G){
"use strict";
const C=G.GC,V=G.G101,cp=C.clone;
const fields=(o,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(o||{},k)).map(k=>[k,cp(o[k])]));
const metadata={root:new Set(["review32","estimates32","validatorReview32","ownerClarifications32","cover32","file","demoOnly32"]),group:new Set([]),step:new Set(["approval32"]),ingredientDetail:new Set(["note32"]),alternative:new Set(["note"]),advice:new Set(["proposed","approvedProposal32","disabled"]),option:new Set(["approval32"]),routeEstimate:new Set(["basis32","confirmed32"]),time:new Set(["activeRange"]),note:new Set([])};
const sourceNotes=new Set(["Редакция V1.0 — не опубликовано","Расчёт времени","Тестомес с нижней лопаткой","Параллельное время","Безопасность"]);
const label={root:"рецепт",group:"группа",step:"шаг",ingredientDetail:"ингредиент",alternative:"альтернатива",advice:"совет",option:"вариант",routeEstimate:"время",time:"время"};
function clean(r,schema,blocks,original=null,baseline=null){
 function pick(o,kind){let props=kind==="root"?schema.properties:schema.$defs[kind].properties;for(let k of Object.keys(o||{}))if(!Object.hasOwn(props,k)&&!metadata[kind]?.has(k))blocks.push("Неизвестное поле ("+(label[kind]||kind)+"): "+k);return fields(o,Object.keys(props))}
 function advice(o){return o&&!o.disabled?pick(o,"advice"):null}
 let a=pick(r,"root");a.schemaVersion="1.0.1";a.status="ready";
 a.advice=advice(r.advice);a.successAdvice=advice(r.successAdvice);
 a.ingredientDetails=r.ingredientDetails.map(d=>{let v=pick(d,"ingredientDetail");if(d.alternatives32)v.alternatives32=d.alternatives32.map(a=>pick(a,"alternative"));return v});
 a.stepGroups=r.stepGroups.map(g=>({...pick(g,"group"),steps:g.steps.map(s=>({...pick(s,"step"),advice:advice(s.advice)}))}));
 a.methodGroups=(r.methodGroups||[]).map(g=>({...pick(g,"methodGroup"),options:g.options.map(o=>pick(o,"option"))}));
 a.commonEquipment32=cp(r.commonEquipment32||[]);a.requiredOperations=cp(r.requiredOperations||[]);
 a.routeEstimates32=(r.routeEstimates32||[]).map(t=>({...pick(t,"routeEstimate"),time:pick(t.time,"routeTime")}));
 a.time=pick(r.time,"time");
 // Generated review notes are not app content; preserve all other owner/author notes.
 a.notes=(r.notes||[]).filter(n=>!sourceNotes.has(n.title)||original?.notes?.some(x=>C.eq(x,n))||!baseline?.notes?.some(x=>C.eq(x,n))).map(n=>cp(n));
 a.ingredients=a.ingredientDetails.map(d=>({group:d.group,name:d.name,quantity:d.quantity.raw}));
 if(a.advice)a.recipeTip=a.advice.text;
 return a;
}
function artProblem(m,kind){
 if(!m||m.decodable===false)return "Файл отсутствует или не декодируется";
 const f=String(m.format||m.ext||"").toLowerCase(),w=m.width,h=m.height,transparent=m.transparent??m.alpha;
 if(f!=="webp")return "Требуется WebP";
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1)return "Нет размеров изображения";
 if(kind==="step"&&(w!==2*h||w<1200||h<600))return "Шаг: 2:1, минимум 1200×600";
 if(kind==="cover"&&Math.abs(w/h-16/9)>.15)return "Обложка: пропорции 16:9";
 if(kind==="still"&&(w/h<.8||w/h>1.25||!transparent))return "Натюрморт: приблизительно квадрат, прозрачный фон";
 if(kind==="icon"&&(w!==h||w<600||!transparent))return "Иконка: квадрат ≥600 px, прозрачный фон";
 if(kind==="method"&&(w!==h||!transparent))return "Способ: квадрат, прозрачный фон";
 return null;
}
function assetMeta(path,state,D){if(!path)return null;if(path.startsWith("local-media:"))return state.media[path.slice(12)]||null;return D.assetMeta101[path]||D.assetMeta101["assets/"+path]||null}
function prepare(old,r,state,D,validate){
 let res=V.effective(old,r,state,D.baseRef),blocks=res.blocks.map(message=>({kind:"dependency",message})),pending=res.pending.map(message=>({kind:/^Уточнить время|^Время:/.test(message)?"time":"approval",message}));
 let recipe=res.recipe,schema=D.appSchema101,unknown=[];let a=clean(recipe,schema,unknown,old,D.recipes.find(x=>x.id===r.id));
 blocks.push(...unknown.map(message=>({kind:"schema",message})),...pending);
 const err=(kind,message,target=null)=>blocks.push({kind,message,target});
 if(!Number.isInteger(a.id)||a.id<1||a.id>999)err("schema","Для нового рецепта требуется выделить постоянный числовой ID");
 if(state.migration101?.conflicts?.some(c=>c.status==="open"&&(!c.path[1]?.id||String(c.path[1].id)===String(r.id))))err("migration","Сначала реши конфликт переноса проекта");
 if(a.provenance?.missing?.length)for(let m of a.provenance.missing)err("provenance",m);
 if(!a.provenance?.author||!a.provenance?.source||!a.provenance?.createdAt||!a.provenance?.updatedAt||!a.provenance?.contentVersion)err("provenance","Заполни автора, источник, даты и версию");
 if(a.provenance?.createdAt&&a.provenance?.updatedAt&&Date.parse(a.provenance.createdAt)>Date.parse(a.provenance.updatedAt))err("provenance","Дата изменения раньше создания");
 const n=String(a.id).padStart(3,"0"),assets={},products={};
 function use(path,dest,kind,title,target){
  const m=assetMeta(path,state,D),problem=artProblem(m,kind);
  if(problem){err("art",title+": "+problem,target);return null}
  if(!m.sha256){err("art",title+": отсутствует контрольная сумма",target);return null}
  if(assets[dest]&&assets[dest].sha256!==m.sha256){err("art",title+": конфликт имён файлов",target);return null}
  assets[dest]={source:path,sha256:m.sha256,bytes:m.bytes,kind};
  return dest;
 }
 a.dishImage=use(recipe.cover32||recipe.dishImage,"recipes/photos/"+n+".webp","cover","Обложка","cover");
 a.ingredientImage=use(recipe.ingredientImage,"recipes/ingredients/"+n+".webp","still","Натюрморт","ingredientImage");
 for(let g of a.stepGroups)for(let s of g.steps){if(!C.actionable(s)){if(s.timers.length)err("dependency","Вложенный этап содержит самостоятельный таймер: "+s.title,s.id);s.image=null;continue}let dest="recipes/images/"+n+"/"+s.id+".webp";s.image=use(s.image,dest,"step",s.title,s.id)}
 function icon(d){
  let p=state.products[d.productId];if(!p){err("ingredient","Неизвестный продукт: "+d.name,d.id);return}
  if(!p.units?.includes(d.quantity.unit)&&d.quantity.unit!=null)err("ingredient","Единица не разрешена для продукта: "+d.name,d.id);
  if(d.quantity.kind==="range"&&d.quantity.min>d.quantity.max)err("ingredient","Обратный диапазон: "+d.name,d.id);
  if(d.quantity.kind==="fraction"&&(!d.quantity.fraction||Math.abs((d.quantity.fraction.whole+d.quantity.fraction.numerator/d.quantity.fraction.denominator)-d.quantity.value)>1e-8))err("ingredient","Некорректная дробь: "+d.name,d.id);
  const own=d.icon32,src=own||p.icon32||"assets/icons/"+p.id+".webp",dest=own?"recipes/icons/"+d.id+".webp":"recipes/icons/"+p.id+".webp";
  if(!own&&!p.icon32&&!["verified","shared"].includes(p.artworkStatus))err("icon","Иконка требует технической проверки: "+d.name,d.id);
  let img=use(src,dest,"icon","Иконка "+d.name,d.id);if(img)d.icon32=img;
  products[p.id]={...fields(p,["id","name","aliases","category","units","shoppingMerge"]),icon:own?(p.icon||null):img};
 }
 for(let d of a.ingredientDetails){if(d.alternatives32?.length){for(let z of d.alternatives32)icon(z)}else icon(d)}
 for(let g of a.methodGroups)for(let o of g.options)if(o.image)o.image=use(o.image,"recipes/methods/"+n+"/"+g.id+"-"+o.id+".webp","method",o.title,o.id);
 if(!a.stepGroups.length||!a.ingredientDetails.length)err("data","Нет состава или шагов");
 if(!a.advice||!a.successAdvice)err("data","Нужны общий совет и поздравление");
 let allIds=new Set();for(let x of [...a.ingredientDetails,...a.ingredientDetails.flatMap(d=>d.alternatives32||[]),...a.stepGroups,...C.flat(a),...C.flat(a).flatMap(s=>s.timers),...a.overview,...a.methods]){
  if(allIds.has(x.id))err("schema","Повторный постоянный ID: "+x.id);allIds.add(x.id);
 }
 for(let s of C.flat(a)){for(let t of s.timers)if(t.minSeconds>t.maxSeconds)err("time","Обратный диапазон таймера: "+t.label,s.id);if(s.durationSeconds&&s.durationSeconds.min>s.durationSeconds.max)err("time","Обратная длительность: "+s.title,s.id)}
 // Explicit route estimates only; no unconfirmed source estimate can pass.
 if(res.audit.rows.length!==a.routeEstimates32.length)err("time","Нужно согласовать длительность каждого допустимого сочетания");
 for(let row of res.audit.rows){let e=a.routeEstimates32.find(t=>C.eq(t.selectedMethods,row.selected));try{V.validateTime(e?.time)}catch(e){err("time",e.message+": "+Object.values(row.selected).join(" / "))}}
 const def=res.audit.rows.find(row=>C.eq(row.selected,C.methodSelection(recipe,{})))||res.audit.rows[0];
 if(def){let e=a.routeEstimates32.find(t=>C.eq(t.selectedMethods,def.selected));if(e){a.time=fields(e.time,["totalMinutes","activeMinutes","minMinutes","maxMinutes","estimated"]);a.cookingTime=e.time.totalMinutes+" мин"+(e.time.estimated?" (ориентировочно)":"")}}
 // Rebuild public Markdown from exactly the same projected routes, rather than keep stale rejected instructions.
 const lines=["# "+a.title,a.description||"","## Ингредиенты"];
 for(let d of a.ingredientDetails){lines.push("- "+d.name+" — "+d.quantity.raw+(d.alternatives32?.length?" ("+d.alternatives32.map(x=>x.name+" — "+x.quantity.raw).join(" / ")+")":""))}
 for(let row of res.audit.rows){lines.push("","## "+(Object.entries(row.selected).map(([g,o])=>C.methodGroups(recipe).find(x=>x.id===g)?.options.find(x=>x.id===o)?.title||o).join(" / ")||"Приготовление"));for(let s of row.actionableSteps)lines.push("- "+s.title+": "+s.text)}
 for(let n of a.notes)lines.push("","## "+n.title,n.text);a.markdown=lines.join("\n");
 if(typeof validate!=="function")err("schema","Строгий валидатор не загружен");else if(!validate(a))for(let e of validate.errors||[]){let p=e.instancePath||"/",k=e.keyword==="additionalProperties"?"schema":p.startsWith("/provenance")?"provenance":p.includes("time")||p.includes("routeEstimates")?"time":p.includes("Image")||p.endsWith("/image")?"art":e.keyword==="required"||e.keyword==="type"?"data":"schema";err(k,"Обязательное поле / формат: "+p+" — "+e.message)}
 // Native method algebra also rechecked after cleaning; no free form unknown properties are accepted.
 let audit=C.auditMethods(a);for(let m of [...audit.errors,...audit.rows.flatMap(x=>x.errors)])err("dependency",m);
 return {recipe:a,assets,products,blocks:[...new Map(blocks.map(x=>[x.kind+":"+x.message,x])).values()],preview:res};
}
async function pack(results,state,D,readAsset){
 if(!results.length||results.some(x=>x.blocks.length))throw Error("Публикационный пакет заблокирован");
 let files={},refs={},registry={};for(let result of results){let a=result.recipe;files["recipes/"+String(a.id).padStart(3,"0")+".json"]=JSON.stringify(a,null,2);Object.assign(registry,result.products);
 for(let [dest,m] of Object.entries(result.assets)){if(refs[dest]&&refs[dest].sha256!==m.sha256)throw Error("Конфликт ресурса "+dest);
 let src=m.source,canonical=src.startsWith("assets/recipes/")?src.slice(7):src.startsWith("recipes/")?src:null;
 if(canonical===dest){refs[dest]={sha256:m.sha256,bytes:m.bytes,canonicalRef:D.canonicalRef101,path:canonical};continue}
 let b=src.startsWith("local-media:")?C.from64(state.media[src.slice(12)].data):await readAsset(src,m);
 if(await C.sha(b)!==m.sha256||b.length!==m.bytes)throw Error("Контрольная сумма ресурса не совпала: "+dest);files[dest]=b;refs[dest]={sha256:m.sha256,bytes:m.bytes,embedded:true};
 }}
 files["registry.json"]=JSON.stringify(Object.values(registry),null,2);files["asset-references.json"]=JSON.stringify(refs,null,2);
 files["manifest.json"]=JSON.stringify({format:"gnome-chef-publication-candidate",schemaVersion:"1.0.1",action:"upsert-only",completeCatalog:false,recipeIds:results.map(x=>x.recipe.id),canonicalRef:D.canonicalRef101,publication:false},null,2);
 files["APP-SCHEMA-1.0.1.json"]=JSON.stringify(D.appSchema101,null,2);
 return C.zip(files);
}
G.P101={clean,prepare,pack,artProblem};
})(globalThis);
if(typeof module!=="undefined")module.exports=globalThis.P101;
