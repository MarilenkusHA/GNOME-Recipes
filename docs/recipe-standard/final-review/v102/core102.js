/* GNOME CHEF 10.2. One queue, explicit decisions, no production writes. */
(function(G){
"use strict";
const C=G.GC,V=G.G101,P=G.P101,cp=C.clone,eq=C.eq;
const OLD="tz10.1-667524f-application-1.0.1",REF="tz10.2-5f44a41-unified-review";
const originalEffective=V.effective,originalItems=V.items;
const own=(o,k)=>Object.hasOwn(o||{},k);
const oldFor=(D,r)=>D.original.find(x=>String(x.id)===String(r.id))||null;
const baselineFor=(D,r)=>D.recipes.find(x=>String(x.id)===String(r.id))||null;
const id=(r,k,x)=>String(r.id)+":v102:"+k+":"+x;
const meta=(D,s,p)=>!p?null:p.startsWith("local-media:")?s.media[p.slice(12)]||null:D.assetMeta101[p]||D.assetMeta101["assets/"+p]||null;
const cover=(D,r)=>r.cover32||r.dishImage||D.covers[r.id]||null;
const pathFor=(s,d)=>d.icon32||s.products[d.productId]?.icon32||"assets/icons/"+d.productId+".webp";
const isClosed=d=>["resolved","modified","rejected"].includes(d?.status);
const fieldNames={title:"Название",shortTitle:"Краткое название",description:"Описание",category:"Категория",additionalCategories:"Дополнительные категории",tags:"Метки",cookingTime:"Описание времени",catalogLabel:"Подпись каталога",catalogIcon:"Значок каталога",yieldLabel:"Выход блюда",basePortions:"Количество порций",yield:"Выход блюда",difficulty:"Сложность",equipment:"Оборудование",dishImage:"Обложка",cover32:"Обложка",ingredientImage:"Фотография ингредиентов",recipeTip:"Совет Гнома на странице рецепта",advice:"Совет Гнома на странице рецепта",successAdvice:"Поздравление после приготовления",storage:"Хранение"};
const compositionKey="1:v102:composition:liquid",selectionKey="1:composition:liquid";
const ownAgreement="Елена, 13.12.2026: согласие с отдельным вариантом на 300 мл молока; остальные ингредиенты и программа без изменений.";
function liquidProposal(r){
 const water=r.ingredientDetails.find(x=>x.id==="1-i1"),milk=r.ingredientDetails.find(x=>x.id==="1-i2"),step=C.flat(r).find(x=>x.id==="1-1-1");
 if(!water||!milk||!step||water.productId!=="water"||milk.productId!=="milk")return null;
 const q=C.quantity("300","ml","",milk.quantity.scalable);
 return {id:"liquid",title:"Основа теста",required:true,defaultOptionId:"water-milk",ingredientIds:[water.id,milk.id],options:[
 {id:"water-milk",title:"На воде и молоке",amounts:[{ingredientId:water.id,quantity:cp(water.quantity)},{ingredientId:milk.id,quantity:cp(milk.quantity)}],stepText:{"1-1-1":step.text},overviewText:{"1-o1":"Загрузим воду и молоко с остальными продуктами в ведёрко, дрожжи добавим в углубление в муке."}},
 {id:"milk-only",title:"Только на молоке",amounts:[{ingredientId:water.id,quantity:null},{ingredientId:milk.id,quantity:q}],stepText:{"1-1-1":step.text.replace(/200 мл воды и 100 мл молока/,"300 мл молока")},overviewText:{"1-o1":"Загрузим молоко с остальными продуктами в ведёрко, дрожжи добавим в углубление в муке."}}
 ]};
}
function liquidItem(r){
 let p=liquidProposal(r);
 return {id:compositionKey,recipeId:r.id,kind:"composition",objectId:"liquid",title:"Добавить вариант приготовления только на молоке?",where:"Ингредиенты, список покупок, первый шаг и краткий обзор",original:p?.options[0]||null,proposed:p,category:"owner",canAccept:!!p,detail:"Остальные продукты, программа №1, вес 750 г и средняя корочка остаются прежними."};
}
function extraDecision(s,i){
 const d=s.decisions[i.id];
 if(d&&eq(d.original,i.original)&&eq(d.proposed,i.proposed))return d;
 if(i.kind==="composition"&&i.proposed&&i.original?.amounts[0]?.quantity?.value===200&&i.original?.amounts[1]?.quantity?.value===100&&i.proposed.options[1].stepText["1-1-1"]!==i.original.stepText["1-1-1"]&&!d){
  return {status:"resolved",original:cp(i.original),proposed:cp(i.proposed),finalValue:cp(i.proposed),date:"2026-12-13T12:52:16Z",comment:ownAgreement,source:"owner-chat",recipeId:i.recipeId,objectId:i.objectId,baseRef:REF};
 }
 return {status:"open",original:cp(i.original),proposed:cp(i.proposed),finalValue:null,comment:d?.comment||"",recipeId:i.recipeId,objectId:i.objectId,baseRef:REF};
}
function legacyKeys(i){
 if(i.kind==="option"&&i.aggregate)return [i.recipeId+":tz10-"+i.aggregate];
 if(i.kind==="proposal")return [i.recipeId+":tz10-"+i.objectId];
 if(i.kind==="step-advice")return [i.recipeId+":advice-"+i.objectId];
 if(i.kind==="choice")return [i.recipeId+":choice-"+i.objectId];
 return [];
}
function decision(s,i,D){
 if(i.native){
  const d=V.decision(s,i.native,D.baseRef),raw=s.decisions[i.id],old=legacyKeys(i.native).map(k=>s.decisions[k]).find(x=>x&&x.fingerprint===JSON.stringify([i.native.legacyCurrent,i.native.legacyProposal]));
  if(raw&&old&&!raw.reviewedLegacy102&&isClosed(raw)&&isClosed(old)&&((raw.status==="rejected")!==(old.status==="rejected")))return {...d,status:"open",conflict:true,previousDecision:cp(raw),legacyDecision:cp(old)};
  return d;
 }
 if(i.kind==="time102"){let d=s.decisions[i.id];return d&&eq(d.routeSnapshot,i.routeSnapshot)&&isClosed(d)?d:{status:d?.status==="deferred"&&eq(d.routeSnapshot,i.routeSnapshot)?"deferred":"open",comment:d?.comment||""}}
 if(i.kind==="technical")return {status:"open",comment:""};
 let d=extraDecision(s,i);
 if(d.status==="open"&&!s.decisions[i.id]&&i.kind==="icon"){
  const p=s.products[i.productId],base=D.products.find(x=>x.id===p?.id);
  if(p?.artworkApproved32&&p.icon32==null&&i.proposed?.path==="assets/icons/"+p.id+".webp"&&base?.artworkStatus===p.artworkStatus){
   const prior=Object.values(s.decisions).find(x=>x.snapshot?.kind==="icon"&&x.snapshot.target===p.id&&["resolved","art"].includes(x.status));
   if(prior)return {...d,status:"resolved",finalValue:cp(i.proposed),comment:prior.comment||"",date:prior.date,inheritedFrom:prior.snapshot.id};
  }
 }
 if(d.status==="open"&&!s.decisions[i.id]&&i.legacyId){let prior=s.decisions[i.legacyId];if(prior&&prior.snapshot?.current===i.legacyText&&prior.fingerprint===JSON.stringify([prior.snapshot.current,prior.snapshot.proposal])&&["deferred","rejected"].includes(prior.status))return {...d,status:prior.status,finalValue:prior.status==="rejected"?cp(i.original):null,comment:prior.comment||"",date:prior.date,inheritedFrom:i.legacyId};}
 return d;
}
function record(s,i,status,comment,value,D,date=new Date().toISOString()){
 if(!["open","resolved","modified","rejected","deferred"].includes(status))throw Error("Неизвестное решение");
 if(i.kind==="technical")throw Error("Техническую ошибку нужно исправить, а не утверждать");
 if(status==="resolved"&&i.canAccept===false)throw Error("Сначала заполни или исправь указанное значение");
 if(i.native){V.record(s,i.native,status,comment,value,date,D.baseRef);s.decisions[i.id].reviewedLegacy102=true;return}
 const prior=decision(s,i,D);
 s.decisions[i.id]={recipeId:i.recipeId,objectId:i.objectId,status,original:cp(i.original??null),proposed:cp(i.proposed??null),finalValue:cp(status==="resolved"?i.proposed:status==="modified"?value:status==="rejected"?i.original:null),comment:String(comment||""),date,baseRef:D.baseRef,previous:prior.date?cp(prior):null,...(i.routeSnapshot?{routeSnapshot:cp(i.routeSnapshot)}:{})};
}
function nativeCard(r,i){
 let where="Страница рецепта",title=i.title,detail="";
 if(i.kind==="field"){title=fieldNames[i.objectId]||"Основные сведения";if(i.objectId==="successAdvice")where="После завершения приготовления";if(i.objectId==="advice"||i.objectId==="recipeTip")where="Совет Гнома на странице рецепта"}
 if(i.kind==="step"||i.kind==="step-advice"){let s=C.flat(r).find(x=>x.id===i.objectId)||i.original;let n=C.flat(r).filter(C.actionable).findIndex(x=>x.id===i.objectId)+1;title=(i.kind==="step-advice"?"Совет Гнома · ":"Инструкция · ")+(n?"Шаг "+n+". ":"")+(s?.title||i.title);where="Пошаговое приготовление";}
 if(["ingredient","choice"].includes(i.kind))where="Ингредиенты, пересчёт и покупки";
 if(i.kind==="option"){where="Выбор способа приготовления и соответствующие шаги";detail=r.review32?.proposals.find(x=>x.key===i.aggregate)?.text||"Дополнительный способ требует проверки владельца."}
 if(i.kind==="structure"){title="Проверка последовательности и краткого обзора";where="Краткий обзор и порядок шагов";}
 if(i.kind==="proposal"){title=i.objectId==="filling"?"Варианты начинки ролл-торта":i.objectId==="fish-safety"?"Температура готовности ролл-торта":"Изменение технологии приготовления";detail=i.proposed?.text||i.title;where="Ингредиенты или пошаговое приготовление";}
 return {...i,native:i,title,where,detail,category:"owner",canAccept:true};
}
function imageCard(D,s,r,key,path,label,kind,target){
 let m=meta(D,s,path),old=oldFor(D,r),original=kind==="cover"?(old?.dishImage||D.covers[r.id]||null):kind==="still"?old?.ingredientImage||null:old&&C.flat(old).find(x=>x.id===target)?.image||null;return {id:id(r,"photo",key),recipeId:r.id,kind:"art",objectId:key,target,category:"images",title:label,where:kind==="cover"?"Каталог и страница рецепта":kind==="still"?"Раздел ингредиентов":"Пошаговое приготовление",original:original||null,proposed:path||null,path,artKind:kind,canAccept:!!m&&m.decodable!==false,detail:!m?"Изображение отсутствует. Добавь файл.":"Выбери, подходит ли имеющееся изображение."};
}
function iconCard(D,s,r,d){
 let p=s.products[d.productId],actual=pathFor(s,d),normal=D.normalizedIcons102?.[d.productId],path=normal?.path===actual?normal.source:actual,m=meta(D,s,path);
 return {id:d.icon32?id(r,"icon",d.id):"product:v102:icon:"+d.productId,recipeId:r.id,kind:"icon",objectId:d.id,productId:d.productId,category:"images",title:"Подходит ли иконка «"+(p?.name||d.name)+"»?",where:"Ингредиенты и покупки во всех рецептах, использующих этот продукт",original:{path:"assets/icons/"+d.productId+".webp",sha256:meta(D,s,"assets/icons/"+d.productId+".webp")?.sha256||null},proposed:{path,sha256:m?.sha256||null},path,actualPath:actual,normalization:normal?.source===path?normal:null,canAccept:!!m&&m.decodable!==false,detail:!m?"Файл отсутствует. Добавь изображение.":"Художественная оценка не заменяет проверку формата и размера."};
}
function tech(r,key,title,detail,target=null,kind="technical"){return {id:id(r,"technical",key),recipeId:r.id,kind:"technical",category:"technical",title,where:"Проверка готовности к публикации",detail,objectId:target||key,original:null,proposed:null,canAccept:false,technicalKind:kind}}
function specific(r,t,n){
 let d=r.ingredientDetails.find(x=>/соль.*перец/i.test(x.name)&&/соль|соли/i.test(t))||r.ingredientDetails.find(x=>/масло/i.test(x.name)&&/вид масла/i.test(t))||r.ingredientDetails.find(x=>/кефир/i.test(x.name)&&/кефир/i.test(t))||r.ingredientDetails.find(x=>/паприк/i.test(x.name)&&/паприк/i.test(t))||r.ingredientDetails.find(x=>/сыр/i.test(x.name)&&/вид сыра/i.test(t));
 let isYield=/выход указан|выход 10|выход 3|800 г|примерно 4 порции/i.test(t);
 let target=isYield?"yield":d?.id||(/таймеры креветок/i.test(t)?"9-1-4":/температура режима аэрогриля/i.test(t)?"12-3-1":/вид паприки/i.test(t)?"7-i6":null);
 let title=isYield?"Какой выход готового блюда указать?":d?"Уточнить продукт «"+d.name+"»":/таймеры креветок/i.test(t)?"Таймеры приготовления креветок":/температура режима аэрогриля/i.test(t)?"Температура приготовления в аэрогриле":/стакан/i.test(t)?"Уточнить меру ингредиентов":/формы пасты/i.test(t)?"Какая форма пасты используется?":"Уточнить содержание: "+t;
 return {id:id(r,"source",t),recipeId:r.id,kind:"source102",objectId:target||t,title,where:isYield?"Выход блюда на странице рецепта":d?"Ингредиенты и покупки":"Инструкция и описание рецепта",detail:t,original:isYield?cp(r.yield):d?cp(d):t,proposed:null,category:"owner",canAccept:false,sourceText:t,legacyId:r.id+":source-"+n,legacyText:t};
}
function coveredSource(r,t){
 if(/Подтвердить автора|Активное время|Редакторская проверка|Утвердить перенос существующей|Иконки или семантика|Утвердить редакционную формулировку|Согласовать редакционный проект/i.test(t))return true;
 if((r.review32?.proposals||[]).some(x=>x.text===t)||(r.review32?.exclusions||[]).some(x=>x.text===t))return true;
 if(/отдельн.*иконк|3-rest:|Общее время зависит|Крабовые палочки или красная рыба/i.test(t))return true;
 if(r.id===1&&/750 г|альтернативу с 300 мл/i.test(t))return true;
 if(r.id===8&&/750 г/.test(t)||r.id===9&&/Варианты формы пасты|Вода от варки/.test(t)||r.id===10&&/Стаканы и приблизительная/.test(t)||r.id===11&&/Примерно 4 порции/.test(t))return true;
 return false;
}
function tasks(D,s,r,withTechnical=true){
 const old=oldFor(D,r),out=[],native=originalItems(old,r);
 for(let i of native){
  // Photos have their own actionable cards. General advice and recipeTip are one question.
  if(i.kind==="field"&&(["dishImage","cover32","ingredientImage"].includes(i.objectId)||i.objectId==="recipeTip"&&native.some(x=>x.kind==="field"&&x.objectId==="advice")))continue;
  out.push(nativeCard(r,i));
 }
 if(!native.some(i=>i.kind==="field"&&i.objectId==="advice")&&r.advice?.proposed){let i={id:r.id+":v101:field:advice",recipeId:r.id,kind:"field",objectId:"advice",title:"advice",original:old?.advice||null,proposed:cp(r.advice)};if(!eq(i.original,i.proposed))out.push(nativeCard(r,i))}
 if(r.id===1)out.push(liquidItem(r));
 const cpPath=cover(D,r);out.push(imageCard(D,s,r,"cover",cpPath,"Оставить эту фотографию главным изображением?", "cover","cover"));
 if(!r.ingredientImage||!meta(D,s,r.ingredientImage)||old?.ingredientImage!==r.ingredientImage)out.push(imageCard(D,s,r,"still",r.ingredientImage,"Добавить фотографию ингредиентов","still","ingredientImage"));
 for(let step of C.flat(r).filter(C.actionable)){let oldStep=old&&C.flat(old).find(x=>x.id===step.id);
  if(!step.image||!meta(D,s,step.image)||oldStep?.image!==step.image)out.push(imageCard(D,s,r,step.id,step.image,"Фотография шага «"+step.title+"»","step",step.id));
 }
 const icons=new Set();
 for(let d of r.ingredientDetails.flatMap(x=>x.alternatives32?.length?x.alternatives32:[x])){
  let p=s.products[d.productId],i=iconCard(D,s,r,d);
  if(!icons.has(i.id)&&(!p||!["verified","shared","unused"].includes(p.artworkStatus)||d.icon32||p.icon32)){icons.add(i.id);out.push(i)}
 }
 const res=effective(old,r,s,D.baseRef,D);
 for(let row of res.audit.rows){
  const names=Object.entries(row.selected).map(([g,o])=>C.methodGroups(res.recipe).find(x=>x.id===g)?.options.find(x=>x.id===o)?.title||o).join(" / ")||"Основной способ";
  out.push({id:V.timeKey(r,row.selected),recipeId:r.id,kind:"time102",objectId:names,title:"Сколько времени занимает: "+names+"?",where:"Время рецепта и планирование",original:row.time||null,proposed:row.time||null,category:"owner",canAccept:false,row,routeSnapshot:row.steps.map(x=>({id:x.id,text:x.text,timing:x.timing??null,timers:x.timers}))});
 }
 for(let [n,t] of (r.provenance?.missing||[]).entries())if(!coveredSource(r,t))out.push(specific(r,t,n));
 for(let d of r.ingredientDetails)if(d.shopping===null&&!out.some(i=>i.objectId===d.id&&i.kind==="source102"))out.push({id:id(r,"shopping",d.id),recipeId:r.id,kind:"source102",objectId:d.id,title:"Добавлять «"+d.name+"» в покупки?",where:"Список покупок",original:cp(d),proposed:null,category:"owner",canAccept:false,detail:"Нужно выбрать продукт, количество и правило покупки."});
 if(r.yield?.amount==null&&!out.some(i=>i.objectId==="yield"&&i.kind==="source102"))out.push({id:id(r,"yield","yield"),recipeId:r.id,kind:"source102",objectId:"yield",title:"Какой выход готового блюда указать?",where:"Страница рецепта",original:r.yield||null,proposed:null,category:"owner",canAccept:false,detail:r.yieldLabel||"Выход неизвестен"});
 for(let [n,x] of (r.review32?.exclusions||[]).entries())if(![1,8].includes(r.id))out.push({id:id(r,"exclusion",n),recipeId:r.id,kind:"exclusion",objectId:String(n),title:"Почему не добавлены другие способы приготовления?",where:"Доступные способы приготовления",original:"Исходные способы сохранены",proposed:x.text,category:"owner",canAccept:true,detail:x.text});
 if(withTechnical){
  const p=P.prepare(old,r,s,D,G.validateApp101);
  const seen=new Set();
  for(let b of p.blocks){
   // The owner question is already represented by its stable object or route.
   if(b.kind==="approval"||b.kind==="time"&&/^Уточнить время:|^Время:/.test(b.message))continue;
   if(b.kind==="provenance"&&(r.provenance?.missing||[]).includes(b.message)&&!/^Подтвердить автора/.test(b.message)){
    let t=b.message,related=out.filter(i=>i.kind==="source102"&&i.sourceText===t||/Активное время|Общее время зависит/.test(t)&&i.kind==="time102"||/Утвердить перенос/.test(t)&&i.artKind==="cover"||/иконк/i.test(t)&&i.kind==="icon"||/3-rest:/.test(t)&&i.target==="3-rest"||/Утвердить редакционную формулировку/.test(t)&&i.objectId==="advice"||/Редакторская проверка|Согласовать редакционный проект/.test(t)&&i.native||(r.review32?.proposals||[]).some(x=>x.text===t&&(i.aggregate===x.key||i.objectId===x.key))||(r.review32?.exclusions||[]).some(x=>x.text===t&&i.kind==="exclusion")||r.id===1&&/300 мл/.test(t)&&i.kind==="composition");
    if(related.some(i=>!isClosed(decision(s,i,D))))continue;
   }
   if(b.kind==="provenance"&&/^Обязательное поле/.test(b.message)&&/provenance/.test(b.message))continue;
   let key=b.kind+":"+(b.target||b.message),label=b.message;
   if(b.kind==="art"&&b.target){let s1=C.flat(res.recipe).find(x=>x.id===b.target),d1=res.recipe.ingredientDetails.flatMap(d=>[d,...(d.alternatives32||[])]).find(x=>x.id===b.target);label=b.target==="cover"?"Техническая проверка обложки":b.target==="ingredientImage"?"Техническая проверка фотографии ингредиентов":s1?"Файл шага «"+s1.title+"»":d1?"Файл иконки «"+d1.name+"»":b.message;
    if(d1)key="icon-file:"+d1.productId+":"+pathFor(s,d1);
   }
   if(b.kind==="icon"){let d1=res.recipe.ingredientDetails.flatMap(d=>[d,...(d.alternatives32||[])]).find(x=>x.id===b.target);if(d1)key="icon-file:"+d1.productId+":"+pathFor(s,d1)}
   if(b.kind==="provenance"&&/автор|происхожд/i.test(b.message))key="book-metadata";
   if(seen.has(key)){let prev=out.find(x=>x.id===id(r,"technical",key));if(prev&&!prev.detail.includes(b.message))prev.detail+="\n"+b.message;continue}
   seen.add(key);let card=tech(r,key,label,b.message,b.target,b.kind);if(key.startsWith("icon-file:"))card.id="product:v102:technical:"+key;out.push(card);
  }
  for(let w of D.reportDetails102?.[r.id]||r.validatorReview32||[]){
   // Preserve otherwise unaddressed validator evidence, with original object address.
   let t=w.message||w.current||w.title,objectId=w.objectId||null;
   if(/иконк|ресурс/i.test(t)&&objectId&&p.blocks.some(x=>x.target===objectId&&(x.kind==="art"||x.kind==="icon")))continue;
   if(/соответствие продукта/i.test(t)&&objectId&&out.some(x=>x.objectId===objectId&&["ingredient","source102"].includes(x.kind)))continue;
   const targets=objectId?r.ingredientDetails.filter(d=>d.id===objectId):r.ingredientDetails.filter(d=>s.products[d.productId]?.verification==="manual-review"||!s.products[d.productId]);
   const step=objectId&&C.flat(r).find(x=>x.id===objectId);
   if(w.code==="PRODUCT_REVIEW"&&targets.length===1){const d=targets[0],item={id:id(r,"product",d.id),recipeId:r.id,kind:"source102",objectId:d.id,title:"Какой продукт используется: "+d.name+"?",where:"Ингредиенты и покупки",detail:t,original:cp(d),proposed:null,category:"owner",canAccept:false};if(!out.some(x=>x.objectId===d.id&&x.kind==="source102"))out.push(item);continue}
   let detail=t+(targets.length?"\nПозиции для проверки: "+targets.map(d=>d.name).join(", "):"\nПроверить исходный отчёт и конкретную позицию; данных для автоматического решения недостаточно.");
   out.push(tech(r,"validator:"+(w.code||w.key)+":"+(objectId||w.path||t),step?"Проверка шага «"+step.title+"»":targets.length?"Проверка продукта: "+targets.map(d=>d.name).join(", "):"Проверка исходных данных: "+t,detail+(w.recommendation?"\n"+w.recommendation:""),objectId||(targets.length===1?targets[0].id:null),"validator"));
  }
 }
 return [...new Map(out.map(x=>[x.id,x])).values()];
}
function queue(D,s,withTechnical=true){
 let a=new Map();
 for(let r of s.recipes)for(let i of tasks(D,s,r,withTechnical)){let p=a.get(i.id);if(p){p.recipeIds.push(r.id)}else a.set(i.id,{...i,recipeIds:[r.id]})}
 return [...a.values()];
}
function recipeTasks(D,s,r,withTechnical=true){return queue(D,s,withTechnical).filter(i=>i.recipeIds.some(x=>String(x)===String(r.id)))}
function counts(list,s,D){
 const a={owner:0,images:0,technical:0,deferred:0,closed:0};for(let i of list){let d=decision(s,i,D);if(i.category==="technical")a.technical++;else if(isClosed(d))a.closed++;else if(d.status==="deferred")a.deferred++;else a[i.category]++}return a;
}
function applyLiquid(r,group,choice){
 if(!group)return r;
 let option=group.options.find(x=>x.id===choice)||group.options.find(x=>x.id===group.defaultOptionId);
 if(!option)throw Error("Нет допустимого варианта состава");
 let x=cp(r);for(let a of option.amounts){let d=x.ingredientDetails.find(d=>d.id===a.ingredientId);if(!d)throw Error("Не найден ингредиент варианта состава");if(a.quantity===null)C.removeIngredient(x,d.id);else d.quantity=cp(a.quantity)}
 for(let s of C.flat(x))if(own(option.stepText,s.id))s.text=option.stepText[s.id];
 for(let o of x.overview)if(own(option.overviewText,o.id))o.text=option.overviewText[o.id];
 C.refresh(x);delete x.compositionGroups;return x;
}
function composition(r,s,D){
 if(r.id!==1)return null;let i=liquidItem(r),d=decision(s,i,D);return ["resolved","modified"].includes(d.status)?d.finalValue:null;
}
function selectedComposition(r,s,D){let g=r.compositionGroups?.[0]||composition(r,s,D);return g?applyLiquid(r,g,s.choices[selectionKey]||g.defaultOptionId):r}
function settings(s){return s.decisions["book:v102:settings"]?.finalValue||{author:"",title:"GNOME CHEF",source:"",textRights:"",imageRights:"",recipeIds:[]}}
function effective(old,r,s,ref,D){
 // Existing projection remains the single executor for standard field/step/option decisions.
 const working={...s,decisions:{...s.decisions}};
 const native=originalItems(old,r);
 for(let i of native){let d=decision(s,nativeCard(r,i),D);if(d.conflict)V.record(working,i,"open",d.comment||"",null,"",ref)}
 for(let i of native.filter(x=>x.kind==="field")){
  let picItem=null;if(["cover32","dishImage"].includes(i.objectId))picItem=imageCard(D,s,r,"cover",cover(D,r),"","cover","cover");
  if(i.objectId==="ingredientImage")picItem=imageCard(D,s,r,"still",r.ingredientImage,"","still","ingredientImage");
  if(picItem&&isClosed(decision(s,picItem,D)))V.record(working,i,"resolved","Художественная проверка",i.proposed,"",ref);
  if(i.objectId==="recipeTip"&&native.some(x=>x.kind==="field"&&x.objectId==="advice"))V.record(working,i,"resolved","Текст совета связан с основным советом",i.proposed,"",ref);
 }
 const res=originalEffective(old,r,working,ref),rr=res.recipe;
 if(r.id===1){
  rr.markdown=rr.markdown.replace("Буханка 750 г.","Выход — 1 буханка. Настройка веса хлебопечки — 750 г.");
  const group=composition(r,s,D);if(group)rr.compositionGroups=[cp(group)];
 }
 const book=settings(s),p=rr.provenance||{},revision=s.decisions[id(r,"revision","content")]?.finalValue;
 if(book.recipeIds?.includes(String(r.id))){if(!p.author&&book.author)p.author=book.author;if(!p.source&&book.source)p.source=book.source}
 if(revision){p.updatedAt=revision.date;p.contentVersion=revision.version}
 const path=cover(D,rr),ci=imageCard(D,s,r,"cover",path,"","cover","cover"),cd=decision(s,ci,D);
 if(cd.status==="resolved"||cd.status==="modified"){if(ci.canAccept)rr.cover32=path}
 if(cd.status==="rejected"){rr.cover32=ci.original||null;rr.dishImage=ci.original||null}
 if(!isClosed(cd)||!meta(D,s,cover(D,rr)))res.pending.push("Обложка: требуется решение владельца или файл");
 for(let step of C.flat(r).filter(C.actionable)){
  let previous=old&&C.flat(old).find(x=>x.id===step.id);
  if(!step.image||!meta(D,s,step.image)||previous?.image!==step.image){
   let i=imageCard(D,s,r,step.id,step.image,"","step",step.id),d=decision(s,i,D),target=C.flat(rr).find(x=>x.id===step.id);
   if(target){if(d.status==="rejected")target.image=i.original;if(!isClosed(d))res.pending.push("Фотография шага «"+step.title+"»");}
  }
 }
 if(!r.ingredientImage||!meta(D,s,r.ingredientImage)||old?.ingredientImage!==r.ingredientImage){let i=imageCard(D,s,r,"still",r.ingredientImage,"","still","ingredientImage"),d=decision(s,i,D);if(d.status==="rejected")rr.ingredientImage=i.original;if(!isClosed(d))res.pending.push("Фотография ингредиентов")}
 for(let d of rr.ingredientDetails.flatMap(x=>x.alternatives32?.length?x.alternatives32:[x])){
  let p=s.products[d.productId],i=iconCard(D,s,r,d),v=decision(s,i,D);
  if((!p||!["verified","shared","unused"].includes(p.artworkStatus)||d.icon32||p.icon32)&&!isClosed(v))res.pending.push("Иконка «"+d.name+"»: нужна оценка");
 }
 // Eliminate duplicate prose only when represented by a concrete check/decision.
 let source=(rr.provenance?.missing||[]);
 rr.provenance.missing=source.filter(t=>{
  if(/^Подтвердить автора/.test(t))return !(p.author&&p.source&&p.createdAt&&p.updatedAt&&p.contentVersion&&book.textRights&&book.imageRights&&book.recipeIds.includes(String(r.id)));
  if(/^Утвердить перенос/.test(t))return !isClosed(cd)||!ci.canAccept;
  if([1,8].includes(r.id)&&/750 г/.test(t)&&rr.yield?.amount===1)return false;
  if(r.id===9&&/Варианты формы пасты/.test(t)&&rr.ingredientDetails.some(d=>/фетучини.*тальятелле.*спагетти/i.test(d.name)))return false;
  if(r.id===9&&/Вода от варки/.test(t)&&rr.ingredientDetails.some(d=>d.productId==="pasta_water"&&d.shopping===false))return false;
  if(r.id===10&&/Стаканы и приблизительная/.test(t)&&rr.ingredientDetails.some(d=>/стакан.*180–200 г/.test(d.quantity.raw)))return false;
  if(r.id===11&&/Примерно 4 порции/.test(t)&&rr.yield?.amount===4)return false;
  if(r.id===1&&/альтернативу с 300 мл/.test(t))return !rr.compositionGroups&&!isClosed(decision(s,liquidItem(r),D));
  if([1,8].includes(r.id)&&(r.review32?.exclusions||[]).some(x=>x.text===t))return false;
  if(/Активное время|Общее время зависит/.test(t))return res.pending.some(x=>/^Уточнить время|^Время:/.test(x));
  if(/Редакторская проверка|Согласовать редакционный проект/.test(t))return res.pending.some(x=>!/^Уточнить время|^Время:/.test(x));
  if(/Утвердить редакционную формулировку/.test(t)){let i=originalItems(old,r).find(x=>x.kind==="field"&&x.objectId==="advice");return i?!isClosed(V.decision(s,i,ref)):!rr.advice}
  if((r.review32?.proposals||[]).some(x=>x.text===t)){let p1=r.review32.proposals.find(x=>x.text===t),related=originalItems(old,r).filter(i=>i.aggregate===p1.key||i.kind==="proposal"&&i.objectId===p1.key);return !related.length||related.some(i=>!isClosed(V.decision(s,i,ref)))}
  if((r.review32?.exclusions||[]).some(x=>x.text===t)){let n=r.review32.exclusions.findIndex(x=>x.text===t),i={id:id(r,"exclusion",n),recipeId:r.id,kind:"exclusion",objectId:String(n),original:"Исходные способы сохранены",proposed:t};return !isClosed(decision(s,i,D))}
  if(/Иконки или семантика/.test(t))return rr.ingredientDetails.some(d=>{let p=s.products[d.productId];return !p||!["verified","shared","unused"].includes(p.artworkStatus)&&!isClosed(decision(s,iconCard(D,s,r,d),D))});
  if(/отдельн.*иконк/.test(t))return rr.ingredientDetails.some(d=>{let p=s.products[d.productId];return !p||!["verified","shared","unused"].includes(p.artworkStatus)});if(/3-rest:/.test(t))return !C.flat(rr).find(x=>x.id==="3-rest")?.image;
  if(/Крабовые палочки или красная рыба/.test(t))return !rr.ingredientDetails.some(d=>d.alternatives32?.length===2);
  let i=specific(r,t,(r.provenance.missing||[]).indexOf(t)),d=decision(s,i,D);return !isClosed(d)||d.status==="rejected";
 });
 // An independent composition group is not an equipment choice; retain it and block old app export.
 if(rr.compositionGroups?.length)res.blocks.push("Варианты состава: требуется поддержка независимого выбора состава в Android; схема 1.0.1 не содержит такую группу.");
 return res;
}
function install(D){V.effective=(o,r,s,ref)=>effective(o,r,s,ref,D);G.G102.exportIssues=s=>queue(D,s,true).filter(i=>!isClosed(decision(s,i,D))).map(i=>({id:i.id,recipeIds:i.recipeIds,category:i.category,title:i.title,detail:i.detail||"",status:decision(s,i,D).status,objectId:i.objectId}))}
function audit(D,s){
 const all=queue(D,s,true);return s.recipes.map(r=>{let legacy=C.issuesFor(r,s.products),v101=originalItems(oldFor(D,r),r),rows=all.filter(i=>i.recipeIds.includes(r.id)),counts1=counts(rows,s,D);return {id:r.id,title:r.title,before:legacy.length,beforeNewQueue:v101.length,after:rows.length,globalShared:rows.filter(i=>i.recipeIds.length>1).length,...counts1,legacy:legacy.map(x=>({id:x.id,title:x.title,current:x.current})),issues:rows.map(i=>({id:i.id,kind:i.kind,category:i.category,title:i.title,status:decision(s,i,D).status,detail:i.detail||""})),automatic:r.id===1?["Настройка веса 750 г; исходный Markdown сохранён","Ограничение полного цикла хлебопечки","Подтверждённая владельцем альтернатива жидкости"]:r.id===8?["Ограничение полного цикла хлебопечки"]:[]}});
}
G.G102={OLD,REF,compositionKey,selectionKey,originalEffective,oldFor,id,meta,cover,pathFor,liquidProposal,liquidItem,composition,applyLiquid,selectedComposition,settings,decision,record,queue,tasks,recipeTasks,counts,install,effective,audit,isClosed,fieldNames,iconCard,imageCard};
})(globalThis);
if(typeof module!=="undefined")module.exports=globalThis.G102;
