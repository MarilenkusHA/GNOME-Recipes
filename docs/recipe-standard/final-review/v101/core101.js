/* GNOME CHEF 10.1 — lossless editorial projection, never writes production. */
(function(G){
"use strict";
const C=G.GC, cp=C.clone, eq=(a,b)=>a===undefined||b===undefined?a===b:C.eq(a,b), clone=v=>v===undefined?undefined:cp(v);
const OLD="tz10-66c58fa-main-5ba51a6-candidate-v1", VERSION="10.1";
const key=(r,k,id)=>String(r.id)+":v101:"+k+":"+id;
const own=(o,k)=>Object.hasOwn(o,k), object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const safe=k=>!["__proto__","prototype","constructor"].includes(String(k));
function indexed(a){let m=new Map();for(let x of a||[]){if(!x||x.id==null||m.has(String(x.id)))throw Error("Нет однозначного постоянного ID");m.set(String(x.id),x)}return m}
function ingredients(old,r){
 const a=indexed(old?.ingredientDetails),b=indexed(r.ingredientDetails),ai=[...a.keys()],bi=[...b.keys()];
 return [...new Set([...ai,...bi])].map(id=>{
 const x=a.get(id),y=b.get(id),changes=[];
 if(!x)changes.push("Добавлен");else if(!y)changes.push("Исключён");else{
 if(x.name!==y.name)changes.push("Название");if(x.productId!==y.productId)changes.push("Продукт");
 if(x.quantity?.unit!==y.quantity?.unit)changes.push("Единица");
 if(!eq(x.quantity,y.quantity))changes.push("Количество");
 if(!eq(x.alternatives32||x.alternatives,y.alternatives32||y.alternatives))changes.push("Альтернативы");
 if(!eq(x.conditions,y.conditions)||!eq(x.quantityVariants,y.quantityVariants))changes.push("Условия");
 if(!eq([x.required,x.shopping,x.group],[y.required,y.shopping,y.group]))changes.push("Свойства");
 if(!eq(x.icon32,y.icon32))changes.push("Иконка");
 if(ai.filter(i=>b.has(i)).indexOf(id)!==bi.filter(i=>a.has(i)).indexOf(id))changes.push("Перемещение");
 }return {id,original:clone(x)??null,proposed:clone(y)??null,oldIndex:ai.indexOf(id),newIndex:bi.indexOf(id),changes};
 });
}
const optionMap={2:{manual:["kneading/manual"]},3:{pan:["cooking/pan"]},4:{pan:["cooking/pan"]},5:{"oven-air":["cooking/oven","cooking/airfryer"]},6:{"manual-mixer":["kneading/manual","kneading/mixer"],air:["baking/airfryer"]},7:{"oven-pan":["cooking/oven","cooking/pan"]},10:{"air-pan":["cooking/airfryer","cooking/pan"]},11:{oven:["cooking/oven"]},12:{"mixer-bm":["kneading/mixer","kneading/breadmaker"]}};
const fields=["title","shortTitle","description","category","additionalCategories","tags","cookingTime","catalogLabel","catalogIcon","yieldLabel","basePortions","yield","difficulty","equipment","dishImage","ingredientImage","cover32","recipeTip","advice","successAdvice","storage"];
const stepFields=["title","text","image","timers","ingredientIds","equipment","temperatureC","mode","durationSeconds","readiness","voice","timing","stageAmounts"];
function selectFields(o,keys){return Object.fromEntries(keys.filter(k=>own(o||{},k)).map(k=>[k,cp(o[k])]))}
function items(old,r){
 let out=[],add=(kind,id,title,original,proposed,extra={})=>out.push({id:key(r,kind,id),recipeId:r.id,objectId:id,kind,title,original:clone(original)??null,proposed:clone(proposed)??null,...extra});
 for(let d of ingredients(old,r))if(d.changes.length){
   if(d.changes.some(x=>x!=="Альтернативы"))add("ingredient",d.id,(d.proposed||d.original).name,d.original,d.proposed,{oldIndex:d.oldIndex,newIndex:d.newIndex,changes:d.changes});
   if(d.original&&d.proposed&&d.changes.includes("Альтернативы")){
    let a=selectFields(d.original,["alternatives","alternatives32"]),b=selectFields(d.proposed,["alternatives","alternatives32"]);
    add("choice",d.id,"Варианты: "+d.proposed.name,a,b,{legacyCurrent:d.proposed.alternatives32?.map(a=>a.name+" "+a.quantity.raw).join(" / "),legacyProposal:true});
   }
 }
 for(let k of fields)if(!eq(old?.[k],r[k]))add("field",k,k,old?.[k],r[k]);
 const oldSteps=indexed(old?C.flat(old):[]),newSteps=indexed(C.flat(r));
 for(let id of new Set([...oldSteps.keys(),...newSteps.keys()])){
   let a=oldSteps.get(id),b=newSteps.get(id);
   if(a&&b){let x=selectFields(a,stepFields),y=selectFields(b,stepFields);if(!eq(x,y))add("step",id,b.title,x,y)}
   else if(a&&!b)add("step",id,a.title,a,null,{deleted:true,groupId:a.groupId});
   else if(!a&&b)add("step",id,b.title,null,b,{added:true});
   if(b){
    const tidy=v=>v?selectFields(v,["type","text","conditions","disabled"]):null,x=tidy(a?.advice),y=tidy(b.advice);
    if(!eq(x,y))add("step-advice",id,"Совет: "+b.title,x,y,{legacyCurrent:b.advice?.text,legacyProposal:b.advice?{type:b.advice.type,text:b.advice.text}:null});
   }
 }
 for(let g of r.methodGroups||[])for(let o of g.options){
   if(o.approval32!=="source"){
    let aggregate=Object.entries(optionMap[r.id]||{}).find(([,ids])=>ids.includes(g.id+"/"+o.id))?.[0];
    let legacy=r.review32?.proposals.find(p=>p.key===aggregate);add("option",g.id+"/"+o.id,o.title,null,o,{groupId:g.id,optionId:o.id,aggregate,legacyCurrent:legacy?.text,legacyProposal:legacy?.sources});
   }
 }
 for(let p of r.review32?.proposals||[])if(!optionMap[r.id]?.[p.key])add("proposal",p.key,p.text,null,p,{legacyCurrent:p.text,legacyProposal:p.sources});
 // Notes, provenance and structural edits not guessed into source fields: an explicit review of the entire structure.
 const structural=x=>({stepGroups:(x?.stepGroups||[]).map(g=>({id:g.id,title:g.title,conditions:g.conditions??null,steps:g.steps.map(s=>({id:s.id,conditions:s.conditions??null,operationKey:s.operationKey??null}))})),overview:x?.overview||[],methodGroups:x?.methodGroups||[],methods:x?.methods||[],requiredOperations:x?.requiredOperations||[],notes:x?.notes||[]});
 if(!eq(structural(old),structural(r)))add("structure","routes","Структура маршрутов и обзор",structural(old),structural(r));
 return out;
}
function decision(state,i,baseRef){
 let d=state.decisions[i.id];
 if(d&&eq(d.proposed,i.proposed)&&eq(d.original,i.original))return d;
 // Only exact old aggregate decisions are inherited, individual options can be overridden.
 let k=i.kind==="option"&&i.aggregate?i.recipeId+":tz10-"+i.aggregate:i.kind==="proposal"?i.recipeId+":tz10-"+i.objectId:i.kind==="step-advice"?i.recipeId+":advice-"+i.objectId:i.kind==="choice"?i.recipeId+":choice-"+i.objectId:null;
 let old=k&&state.decisions[k];
 if(old&&["resolved","rejected","deferred"].includes(old.status)&&["tz10","advice","choice"].includes(old.snapshot?.kind)&&old.fingerprint===JSON.stringify([i.legacyCurrent,i.legacyProposal])){
   return {status:old.status,recipeId:i.recipeId,objectId:i.objectId,original:cp(i.original),proposed:cp(i.proposed),finalValue:cp(old.status==="rejected"?i.original:i.proposed),comment:old.comment||"",date:old.date||null,baseRef:OLD,inheritedFrom:k};
 }
 return {status:"open",recipeId:i.recipeId,objectId:i.objectId,original:cp(i.original),proposed:cp(i.proposed),finalValue:null,comment:d?.comment||"",date:null,baseRef};
}
function record(state,i,status,comment,finalValue,date,baseRef){
 if(!["open","resolved","modified","rejected","deferred"].includes(status))throw Error("Неизвестное решение");
 let old=decision(state,i,baseRef),value=status==="rejected"?i.original:status==="modified"?finalValue:status==="resolved"?i.proposed:null;
 state.decisions[i.id]={recipeId:i.recipeId,objectId:i.objectId,original:cp(i.original),proposed:cp(i.proposed),finalValue:clone(value)??null,status,comment:String(comment||""),date,baseRef,previous:old.date?{status:old.status,date:old.date,comment:old.comment,finalValue:old.finalValue}:null};
}
function putIngredient(r,i,v,rejected){
 let index=r.ingredientDetails.findIndex(d=>d.id===i.objectId);
 if(index>=0)r.ingredientDetails.splice(index,1);
 if(v===null){for(let s of C.flat(r)){s.ingredientIds=s.ingredientIds.filter(id=>id!==i.objectId);if(s.stageAmounts)delete s.stageAmounts[i.objectId]}}else{if(v.id!==i.objectId)throw Error("Нельзя менять постоянный ID ингредиента");let at=rejected&&i.oldIndex>=0?i.oldIndex:i.newIndex;r.ingredientDetails.splice(Math.min(Math.max(0,at),r.ingredientDetails.length),0,cp(v))}
}
function applyStep(r,old,i,value){
 let group=r.stepGroups.find(g=>g.steps.some(s=>s.id===i.objectId)),s=group?.steps.find(s=>s.id===i.objectId);
 if(value===null){if(group)group.steps=group.steps.filter(s=>s.id!==i.objectId);return}
 if(!s){let og=old?.stepGroups.find(g=>g.id===i.groupId);if(!og)throw Error("Нет исходной группы для восстановления шага");let target=r.stepGroups.find(g=>g.id===og.id);if(!target)throw Error("Исходная группа отсутствует; восстанови её вручную");let n=og.steps.findIndex(s=>s.id===i.objectId);target.steps.splice(n,0,cp(value));return}
 for(let k of stepFields)if(own(value,k))s[k]=cp(value[k]);else delete s[k];
}
function prune(r,removed,blocks){
 const groups=r.methodGroups||[],removedIds=new Set(removed);
 for(let g of groups){g.options=g.options.filter(o=>!removedIds.has(g.id+"/"+o.id));if(!g.options.some(o=>o.id===g.defaultOptionId))g.defaultOptionId=g.options[0]?.id??null;if(!g.options.length)blocks.push("Нет допустимого варианта: "+g.title);for(let o of g.options)o.excludes=(o.excludes||[]).filter(x=>!removedIds.has(x.groupId+"/"+x.optionId))}
 // OR-of-AND clauses: discard a clause only when a required group has no permitted option left.
 function keep(x){if(!x.conditions?.length)return true;let clauses=x.conditions.map(c=>Object.fromEntries(Object.entries(c).map(([g,opts])=>[g,opts.filter(o=>!removedIds.has(g+"/"+o))]))).filter(c=>Object.values(c).every(opts=>opts.length));if(!clauses.length)return false;x.conditions=clauses;return true}
 const list=a=>(a||[]).filter(keep);
 r.stepGroups=list(r.stepGroups);
 for(let g of r.stepGroups){g.steps=list(g.steps);for(let s of g.steps){s.timers=list(s.timers);if(s.advice&&!keep(s.advice))s.advice=null}}
 r.stepGroups=r.stepGroups.filter(g=>g.steps.length);
 r.ingredientDetails=list(r.ingredientDetails);for(let d of r.ingredientDetails){if(d.quantityVariants)d.quantityVariants=list(d.quantityVariants);if(d.alternatives32){d.alternatives32=list(d.alternatives32);for(let a of d.alternatives32)if(a.quantityVariants)a.quantityVariants=list(a.quantityVariants);if(d.alternatives32.length<1)blocks.push("Нет варианта ингредиента: "+d.name)}}
 r.requiredOperations=list(r.requiredOperations);if(r.advice&&!keep(r.advice))r.advice=null;if(r.successAdvice&&!keep(r.successAdvice))r.successAdvice=null;
 r.routeEstimates32=(r.routeEstimates32||[]).filter(e=>!Object.entries(e.selectedMethods).some(([g,o])=>removedIds.has(g+"/"+o)));
 r.overview=list(r.overview);const ids=new Set(C.flat(r).map(s=>s.id)),ingredients=new Set(r.ingredientDetails.map(d=>d.id));
 r.overview=r.overview.map(o=>({...o,stepIds:o.stepIds.filter(id=>ids.has(id))})).filter(o=>o.stepIds.length);
 for(let d of r.ingredientDetails)for(let a of d.alternatives32||[])if(a.stepText)a.stepText=Object.fromEntries(Object.entries(a.stepText).filter(([id])=>ids.has(id)));
 for(let s of C.flat(r)){if(s.ingredientIds.some(i=>!ingredients.has(i)))blocks.push("Шаг «"+s.title+"» ссылается на исключённый ингредиент");if(s.timing?.mode==="included"&&!ids.has(s.timing.includedIn))blocks.push("Нет основной операции для «"+s.title+"»")}
 r.stepGroups.forEach((g,i)=>g.order=i+1);C.refresh(r);
}
function timeKey(r,selected){return key(r,"time",Object.keys(selected).sort().map(k=>k+"="+selected[k]).join(","))}
function validateTime(t){
 if(!t||typeof t.estimated!=="boolean")throw Error("Укажи приблизительность оценки");
 for(let k of ["activeMinutes","waitingMinutes","automaticMinutes","minMinutes","maxMinutes","totalMinutes"])if(t[k]!=null&&(!Number.isFinite(t[k])||t[k]<0))throw Error("Некорректное время: "+k);
 if(t.totalMinutes==null||t.totalMinutes<=0||t.activeMinutes==null||t.waitingMinutes==null||t.automaticMinutes==null||t.minMinutes==null||t.maxMinutes==null)throw Error("Заполни все интервалы времени (0, если операции нет)");
 if(t.minMinutes>t.totalMinutes||t.totalMinutes>t.maxMinutes||t.activeMinutes>t.totalMinutes||t.waitingMinutes>t.totalMinutes||t.automaticMinutes>t.totalMinutes)throw Error("Время выходит за общий диапазон");
 return t;
}
// Explicit parallel batches; included child has no independent duration. Unknown or partially grouped operations remain unresolved.
function calculate(steps){
 let batches=new Map(),seq=0,by=new Map(steps.map(s=>[s.id,s]));
 for(let s of steps){let t=s.timing;if(!t)return {time:null,reason:"Нет длительности этапа «"+s.title+"»"};if(t.mode==="included"){if(by.get(t.includedIn)?.timing?.mode!=="sequential")return {time:null,reason:"Не найдена основная операция"};continue}
 if(t.mode!=="sequential"||!t.elapsedSeconds||!t.activeSeconds)return {time:null,reason:"Не определены интервалы этапа «"+s.title+"»"};
 let group=t.parallelGroup?"parallel:"+t.parallelGroup:"seq:"+(seq++),a=batches.get(group)||{lo:0,hi:0,al:0,ah:0,automatic:0};
 a.lo=Math.max(a.lo,t.elapsedSeconds.min);a.hi=Math.max(a.hi,t.elapsedSeconds.max);a.al+=t.activeSeconds.min;a.ah+=t.activeSeconds.max;
 if(t.automatic===true)a.automatic=Math.max(a.automatic,t.elapsedSeconds.max);batches.set(group,a)}
 let lo=0,hi=0,al=0,ah=0,auto=0;for(let a of batches.values()){if(a.ah>a.hi||a.al>a.lo)return {time:null,reason:"Параллельные активные операции требуют уточнения"};lo+=a.lo;hi+=a.hi;al+=a.al;ah+=a.ah;auto+=a.automatic}
 if(lo!==hi||al!==ah)return {time:null,reason:"Есть диапазоны; выбери общее и активное время внутри них",range:{minMinutes:lo/60,maxMinutes:hi/60,activeMin:al/60,activeMax:ah/60}};
 return {time:{totalMinutes:hi/60,activeMinutes:ah/60,waitingMinutes:(hi-ah)/60,automaticMinutes:auto/60,minMinutes:lo/60,maxMinutes:hi/60,estimated:true},reason:null};
}
function effective(old,candidate,state,baseRef){
 let r=cp(candidate),blocks=[],pending=[],pendingItems=[],removed=[];
 for(let i of items(old,candidate)){
   let d=decision(state,i,baseRef);
   if(["open","deferred"].includes(d.status))pendingItems.push(i);
   if(!["rejected","modified"].includes(d.status))continue;
   let v=d.finalValue;
   try{
    if(i.kind==="option"){if(d.status==="rejected")removed.push(i.objectId);else {let g=r.methodGroups.find(g=>g.id===i.groupId),o=g.options.find(o=>o.id===i.optionId);if(!v||v.id!==o.id)throw Error("Нельзя менять ID варианта");Object.assign(o,cp(v))}}
    else if(i.kind==="ingredient"){putIngredient(r,i,v,d.status==="rejected");if(d.status==="rejected"&&v!==null&&old){for(let s of C.flat(r)){let os=C.flat(old).find(x=>x.id===s.id);if(os?.ingredientIds.includes(i.objectId)&&!s.ingredientIds.includes(i.objectId))s.ingredientIds.push(i.objectId)}}}
    else if(i.kind==="choice"){let x=r.ingredientDetails.find(x=>x.id===i.objectId);if(x){for(let k of ["alternatives","alternatives32"])if(own(v||{},k))x[k]=cp(v[k]);else delete x[k];if(x.alternatives?.length&&!x.alternatives32?.length)blocks.push("Уточни отдельные количества альтернатив: "+x.name)}}
    else if(i.kind==="step-advice"){let s=C.flat(r).find(s=>s.id===i.objectId);if(s)s.advice=clone(v)}
    else if(i.kind==="field")r[i.objectId]=clone(v);
    else if(i.kind==="step")applyStep(r,old,i,v);
    else if(i.kind==="proposal"&&i.objectId==="filling"&&d.status==="rejected"){let x=old?.ingredientDetails.find(x=>x.id==="11-i6");if(x)putIngredient(r,{objectId:x.id,oldIndex:old.ingredientDetails.indexOf(x)},x,true);blocks.push("Уточни альтернативы начинки: исходная общая позиция восстановлена, отдельные количества требуют решения.")}else if(i.kind==="proposal"&&i.objectId==="fish-safety"&&d.status==="rejected"){blocks.push("Уточни безопасный критерий температуры для нового способа ролл-торта либо исключи его. Исходный режим сохранён.")}else if((i.kind==="structure"||i.kind==="proposal")&&d.status==="rejected")blocks.push("Нужно явно исправить зависимые данные: "+i.title+" (автоматическая замена небезопасна)");
   }catch(e){blocks.push(i.title+": "+e.message)}
 }
 prune(r,removed,blocks);
 const liveSteps=new Set(C.flat(r).map(s=>s.id)),liveIngredients=new Set(r.ingredientDetails.map(d=>d.id));
 pending.push(...pendingItems.filter(i=>!(["step","step-advice"].includes(i.kind)&&i.original===null&&!liveSteps.has(i.objectId))&&!(["ingredient","choice"].includes(i.kind)&&i.original===null&&!liveIngredients.has(i.objectId))).map(i=>i.title));
 for(let g of r.methodGroups||[])for(let o of g.options)if(o.approval32==="proposed")o.title=o.title.replace(/ · на согласование$/,"");
 let audit=C.auditMethods(r);
 blocks.push(...audit.errors,...audit.rows.flatMap(x=>x.errors));
 for(let row of audit.rows){
   let id=timeKey(r,row.selected),d=state.decisions[id];
   let t=null;
   if(d?.status==="modified"||d?.status==="resolved"){if(!eq(d.routeSnapshot,row.steps.map(s=>({id:s.id,text:s.text,timing:s.timing??null,timers:s.timers}))))pending.push("Время: маршрут изменён");else try{t=validateTime(d.finalValue)}catch(e){blocks.push(e.message)}}
   if(t){let x={selectedMethods:cp(row.selected),time:cp(t),confirmed32:true};r.routeEstimates32=(r.routeEstimates32||[]).filter(e=>!eq(e.selectedMethods,row.selected));r.routeEstimates32.push(x)}
   else pending.push("Уточнить время: "+Object.values(row.selected).join(" / "));
 }
 if(audit.rows.length===1){let e=r.routeEstimates32?.find(e=>e.confirmed32&&eq(e.selectedMethods,audit.rows[0].selected));if(e)r.time={totalMinutes:e.time.totalMinutes,activeMinutes:e.time.activeMinutes,minMinutes:e.time.minMinutes,maxMinutes:e.time.maxMinutes,estimated:e.time.estimated}}
 return {recipe:r,removed,blocks:[...new Set(blocks)],pending:[...new Set(pending)],audit:C.auditMethods(r)};
}
function timeDecision(state,r,row,t,comment,date,baseRef){validateTime(t);let id=timeKey(r,row.selected);state.decisions[id]={recipeId:r.id,objectId:id,original:row.time??null,proposed:row.time??null,finalValue:cp(t),status:"modified",comment,date,baseRef,routeSnapshot:row.steps.map(s=>({id:s.id,text:s.text,timing:s.timing??null,timers:s.timers}))}}
/* Three-way merge: keyed arrays matched by stable ID; competing edits remain explicit conflicts.
   Never overwrite an owner's value; conflict choice applies only to its recorded path. */
const keyed=a=>Array.isArray(a)&&a.every(x=>object(x)&&x.id!=null)&&new Set(a.map(x=>String(x.id))).size===a.length;
const encoded=v=>({present:v!==undefined,value:clone(v)??null}),decode=x=>x.present?clone(x.value):undefined;
function merge3(base,owner,next,path=[],conflicts=[]){
 if(eq(owner,base))return clone(next);if(eq(next,base)||eq(owner,next))return clone(owner);
 const clash=(p=path,b=base,o=owner,n=next)=>{conflicts.push({path:cp(p),base:encoded(b),owner:encoded(o),developer:encoded(n)});return clone(o)};
 if(object(base)&&object(owner)&&object(next)){let out={};for(let k of new Set([...Object.keys(base),...Object.keys(owner),...Object.keys(next)])){if(!safe(k))throw Error("Недопустимый ключ проекта");let v=merge3(base[k],owner[k],next[k],[...path,k],conflicts);if(v!==undefined)out[k]=v}return out}
 if(keyed(base)&&keyed(owner)&&keyed(next)){
  let b=indexed(base),o=indexed(owner),n=indexed(next),out=new Map();
  for(let id of new Set([...b.keys(),...o.keys(),...n.keys()])){let v=merge3(b.get(id),o.get(id),n.get(id),[...path,{id}],conflicts);if(v!==undefined)out.set(id,v)}
  let bOrder=[...b.keys()].filter(id=>o.has(id)&&n.has(id)),oOrder=[...o.keys()].filter(id=>b.has(id)&&n.has(id)),nOrder=[...n.keys()].filter(id=>b.has(id)&&o.has(id));
  let chosen=eq(oOrder,bOrder)?[...n.keys()]:[...o.keys()];
  if(!eq(oOrder,bOrder)&&!eq(nOrder,bOrder)&&!eq(oOrder,nOrder)){conflicts.push({path:[...path,{order:true}],base:encoded([...b.keys()]),owner:encoded([...o.keys()]),developer:encoded([...n.keys()])})}
  return [...new Set([...chosen,...o.keys(),...n.keys()])].filter(id=>out.has(id)).map(id=>out.get(id));
 }
 return clash();
}
function setPath(root,path,value){
 let node=root;for(let k of path.slice(0,-1)){node=object(k)?node.find(x=>String(x.id)===k.id):node[k];if(node==null)throw Error("Объект конфликта перемещён или удалён")}
 let k=path.at(-1);if(object(k)&&k.order){let m=indexed(node);node.splice(0,node.length,...[...new Set([...value,...m.keys()])].filter(i=>m.has(i)).map(i=>m.get(i)))}
 else if(object(k)){let n=node.findIndex(x=>String(x.id)===k.id);if(n>=0){if(value===undefined)node.splice(n,1);else node[n]=value}else if(value!==undefined)node.push(value)}
 else if(value===undefined)delete node[k];else node[k]=value;
}
function migrate(oldBase,owner,nextBase){
 if(owner.baseRef!==oldBase.baseRef)throw Error("Нет точной исходной версии для миграции");if(owner.migration101?.conflicts?.some(c=>c.status==="open"))throw Error("Сначала разреши прежние конфликты переноса");
 let conflicts=[],merged=cp(owner);for(let k of ["recipes","products","media","decisions","choices","selectedMethods","retired"])merged[k]=merge3(oldBase[k],owner[k],nextBase[k],[k],conflicts);
 merged.baseRef=nextBase.baseRef;merged.version="3.2";merged.migration101={from:owner.baseRef,conflicts:conflicts.map((c,i)=>({...c,id:"migration-"+i,status:"open"}))};
 // Keep owner's complete history, including image bytes; no destructive migration.
 return merged;
}
function resolveConflict(state,id,choice){let c=state.migration101?.conflicts.find(x=>x.id===id);if(!c||!["owner","developer"].includes(choice))throw Error("Нет такого конфликта");setPath(state,c.path,decode(c[choice]));c.status=choice;}
function legacyTime(r,row){const maps={2:{"2-m1":{kneading:"breadmaker",cooking:"steam"},"2-m2":{kneading:"mixer",cooking:"steam"}},3:{"3-m2":{cooking:"airfryer"},"3-m3":{cooking:"oven"}},4:{"4-m2":{cooking:"airfryer"},"4-m3":{cooking:"oven"}},12:{"12-m2":{kneading:"manual",baking:"oven"},"12-m3":{kneading:"manual",baking:"airfryer"}}};return (r.estimates32||[]).find(e=>e.confirmed32===true&&eq(e.methodId==null?C.methodSelection(r,{}):maps[r.id]?.[e.methodId],row.selected))?.time||null}
G.G101={OLD,VERSION,legacyTime,ingredients,items,decision,record,effective,calculate,validateTime,timeKey,timeDecision,merge3,migrate,resolveConflict,selectFields};
})(globalThis);
if(typeof module!=="undefined")module.exports=globalThis.G101;
