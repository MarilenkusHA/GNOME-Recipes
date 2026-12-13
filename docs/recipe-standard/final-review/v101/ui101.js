/* 10.1 owner workspace, local only. Existing 3.2.1 editing forms remain intact. */
const V101=G101, PUB101=P101;
let view101="Предложенная редакция", reviewTab101=false, dashboardFilter101=null, previewSelections101={}, nextIssue101=0;
const original101=r=>D.original.find(x=>String(x.id)===String(r.id))||null;
const itemList101=r=>V101.items(original101(r),r);
const result101=r=>V101.effective(original101(r),r,state,D.baseRef);
const prepare101=r=>PUB101.prepare(original101(r),r,state,D,globalThis.validateApp101);
const status101={open:"Ожидает проверки",resolved:"Подтверждено",modified:"Изменено владельцем",rejected:"Отклонено",deferred:"Отложено"};
const names101={title:"Название",shortTitle:"Краткое название",description:"Описание",category:"Категория",additionalCategories:"Дополнительные категории",tags:"Теги",cookingTime:"Описание времени",catalogLabel:"Подпись каталога",catalogIcon:"Значок каталога",yieldLabel:"Выход",basePortions:"Порции",yield:"Выход блюда",difficulty:"Сложность",equipment:"Оборудование",dishImage:"Обложка",ingredientImage:"Натюрморт",cover32:"Новая обложка",recipeTip:"Текст совета",advice:"Совет Гнома",successAdvice:"Поздравление",storage:"Хранение"};
function label101(i){return i.kind==="field"?names101[i.objectId]||i.title:i.title}
function text101(v){
 if(v==null)return "Нет";
 if(typeof v!=="object")return String(v);
 if(Array.isArray(v))return v.map(text101).join("\n");
 if(v.quantity)return v.name+" — "+v.quantity.raw+(v.conditions?.length?" · условный ингредиент":"")+(v.alternatives32?.length?" · "+v.alternatives32.map(a=>a.name+" "+a.quantity.raw).join(" / "):"");
 if(v.text)return (v.title?v.title+"\n":"")+v.text+(v.timers?.length?"\nТаймеры: "+v.timers.map(t=>t.label+" "+C.timerLabel(t)).join("; "):"");
 if(v.title)return v.title;
 return JSON.stringify(v,null,2);
}
function comparison101(p,r){
 let d=add(p,"details",null,"panel");d.id="tz10-source";add(d,"summary","Исходная и предложенная редакция · сравнение");
 let old=original101(r);if(!old){add(d,"p","У нового рецепта нет авторского исходника.");return}
 let t=add(d,"details");add(t,"summary","Исходный рецепт");add(t,"pre",old.markdown);
 add(d,"h3","Ингредиенты по постоянным позициям");
 for(let x of V101.ingredients(old,r)){let row=add(d,"div",null,"row");row.dataset.compareIngredient=x.id;
 let b=add(row,"div",null,"grow");add(b,"strong",(x.proposed||x.original).name);add(b,"p","Исходное: "+text101(x.original));add(b,"p","Предлагаемое: "+text101(x.proposed));pill(row,x.changes.join(" · ")||"Без изменений")}
}
function decisionCard101(p,r,i){
 let d=V101.decision(state,i,D.baseRef),box=panel(p,label101(i));box.dataset.decision101=i.id;
 pill(box,status101[d.status]||d.status);if(i.changes)for(let change of i.changes)pill(box,change);
 let g=add(box,"div",null,"grid2");let a=panel(g,"Исходное"),b=panel(g,"Предлагаемое");
 if(i.kind==="structure"){add(a,"p","Авторская последовательность шагов и обзора");add(b,"p","Текущая последовательность и независимые способы");let dd=add(box,"details");add(dd,"summary","Подробное сравнение структуры");add(dd,"pre",text101(i.original));add(dd,"pre",text101(i.proposed))}
 else {add(a,"p",text101(i.original));add(b,"p",text101(i.proposed))}
 if(d.date){add(box,"small","Решение: "+d.date);if(d.inheritedFrom)add(box,"small","Перенесено из предыдущей версии");if(d.finalValue!==null)add(box,"p","Итог: "+text101(d.finalValue))}
 let comment=field(box,"Комментарий владельца",d.comment||"","textarea");
 const save=(st,val)=>{commit("Решение: "+label101(i),()=>V101.record(state,i,st,comment.value,val,new Date().toISOString(),D.baseRef),r.id,{invalidate:false});render()};
 comment.onchange=()=>{commit("Комментарий: "+label101(i),()=>V101.record(state,i,d.status,comment.value,d.finalValue,new Date().toISOString(),D.baseRef),r.id,{invalidate:false})};
 let buttons=tools(box);btn(buttons,"Подтвердить",()=>save("resolved",i.proposed),"primary");btn(buttons,"Моё исправленное значение",()=>save("modified",i.proposed));btn(buttons,"Отклонить",()=>save("rejected",i.original));btn(buttons,"Отложить",()=>save("deferred",null));btn(buttons,"Вернуть на проверку",()=>save("open",null));
 if(["ingredient","choice"].includes(i.kind))btn(buttons,"Редактировать ингредиент",()=>{reviewTab101=false;openRecipe(r.id,true,"Ингредиенты")});
 if(["step","step-advice"].includes(i.kind))btn(buttons,"Редактировать шаг",()=>{reviewTab101=false;openRecipe(r.id,true,"Шаги приготовления")});
 if(["field","structure","option","proposal"].includes(i.kind))btn(buttons,"Редактировать рецепт",()=>{reviewTab101=false;openRecipe(r.id,true,i.kind==="structure"?"Как будем готовить":"Основное")});
}
function timeForm101(r,row){
 let d=state.decisions[V101.timeKey(r,row.selected)],calc=V101.calculate(row.steps),legacy=V101.legacyTime(r,row),t=d?.finalValue||legacy||row.time||calc.time||{},f={};
 modal("Время выбранного сочетания",p=>{
   add(p,"p",Object.entries(row.selected).map(([k,v])=>C.methodGroups(r).find(g=>g.id===k)?.options.find(o=>o.id===v)?.title||v).join(" / ")||"Основной маршрут");
   add(p,"p",calc.time?"Длительности однозначно рассчитаны по этапам; проверь их.":calc.reason||"Укажи фактическое время.","note");
   if(calc.range)add(p,"p","Расчётный диапазон: "+calc.range.minMinutes+"–"+calc.range.maxMinutes+" мин");if(legacy&&!d)add(p,"p","Активное и общее время перенесены из согласованной оценки предыдущего редактора; уточни только отсутствующие интервалы.","note");
   const fields=[["activeMinutes","Активная работа, мин"],["waitingMinutes","Ожидание (может пересекаться с другими операциями), мин"],["automaticMinutes","Автоматическая программа, мин"],["minMinutes","Минимум, мин"],["maxMinutes","Максимум, мин"],["totalMinutes","Общее время, мин"]];
   let g=add(p,"div",null,"grid2");for(let [k,label] of fields)f[k]=field(g,label,t[k]??calc.time?.[k]??null,"number");
   f.estimated=field(p,"Приблизительная оценка",t.estimated!==false,"checkbox");f.comment=field(p,"Комментарий владельца",d?.comment||"","textarea");
   if(calc.time)btn(p,"Использовать рассчитанные интервалы",()=>{for(let [k] of fields)f[k].value=calc.time[k];f.estimated.checked=true});
 },()=>{let value=Object.fromEntries(["activeMinutes","waitingMinutes","automaticMinutes","minMinutes","maxMinutes","totalMinutes"].map(k=>[k,number(f[k])]));value.estimated=f.estimated.checked;commit("Согласование времени",()=>V101.timeDecision(state,r,row,value,f.comment.value,new Date().toISOString(),D.baseRef),r.id,{invalidate:false})});
}
function timePanel101(p,r,res){
 let box=panel(p,"Время приготовления");for(let row of res.audit.rows){let rowbox=add(box,"div",null,"row"),body=add(rowbox,"div",null,"grow");
 let t=row.time,sel=Object.entries(row.selected).map(([k,v])=>C.methodGroups(res.recipe).find(g=>g.id===k)?.options.find(o=>o.id===v)?.title||v).join(" / ")||"Основной маршрут";
 add(body,"strong",sel);add(body,"p",t?(t.totalMinutes??(t.minMinutes!=null?t.minMinutes+"–"+t.maxMinutes:"не задано"))+" мин всего · "+(t.activeMinutes??"не задано")+" мин активно":"Требует уточнения");
 let d=state.decisions[V101.timeKey(r,row.selected)];pill(body,d?.status==="modified"&&t?.waitingMinutes!=null?"Время указано владельцем":"Требует проверки");
 btn(rowbox,"Уточнить время",()=>timeForm101(r,row))}
}
function originForm101(r){
 let f={};modal("Происхождение и обязательные сведения",p=>{
  for(let [k,n] of [["author","Автор"],["source","Источник"],["createdAt","Дата создания (ISO 8601, с часовым поясом)"],["updatedAt","Дата изменения (ISO 8601, с часовым поясом)"],["contentVersion","Версия содержимого"]])f[k]=field(p,n,r.provenance[k],k==="contentVersion"?"number":"text");
  add(p,"p","Отметь только действительно решённые вопросы. Ничего не подтверждается автоматически.","note");f.missing=(r.provenance.missing||[]).map(t=>[t,field(p,t,false,"checkbox")]);
 },()=>commit("Происхождение и подтверждённые замечания",()=>{for(let k of ["author","source","createdAt","updatedAt"])r.provenance[k]=nullable(f[k]);r.provenance.contentVersion=number(f.contentVersion,true);for(let [t,x] of f.missing)if(x.checked){let id=r.id+":v101:provenance:"+t;state.decisions[id]={recipeId:r.id,objectId:t,original:t,proposed:"Уточнено владельцем",finalValue:"Уточнено владельцем",status:"resolved",comment:"Владелец отметил решённый вопрос",date:new Date().toISOString(),baseRef:D.baseRef}}r.provenance.missing=f.missing.filter(([t,x])=>!x.checked).map(([t])=>t)},r.id,{invalidate:false}));
}
function copyPrompt101(text){if(navigator.clipboard?.writeText)return navigator.clipboard.writeText(text).catch(()=>prompt("Скопируй промпт:",text));prompt("Скопируй промпт:",text)}
function graphics101(p,r){
 let box=panel(p,"Графика этого рецепта"),res=result101(r),rr=res.recipe;
 function card(title,src,kind,promptText,set,restore){let row=add(box,"div",null,"panel");add(row,"strong",title);pic(row,src,"medium",title);let m=src&&(src.startsWith("local-media:")?state.media[src.slice(12)]:D.assetMeta101[src]||D.assetMeta101["assets/"+src]);let reason=PUB101.artProblem(m,kind);
 add(row,"p",reason||"Формат и размер соответствуют стандарту",reason?"note":"muted");if(promptText){let dt=add(row,"details");add(dt,"summary","Промпт иллюстрации");let t=field(dt,"Подготовленный промпт",promptText,"textarea");t.readOnly=true;btn(dt,"Копировать промпт",()=>copyPrompt101(promptText))}
 btn(row,src?"Заменить изображение":"Загрузить изображение",()=>imageDialog(r,title,src,set,restore,kind==="icon"?"icon":"photo"));if(restore)btn(row,"Отменить замену",()=>{if(confirm("Восстановить исходную ссылку?")){commit("Вернуть изображение",restore,r.id);render()}})}
 card("Обложка",cover(rr),"cover",null,v=>r.cover32=v,()=>{let b=baseRecipe(r.id);if(b?.cover32)r.cover32=b.cover32;else delete r.cover32});
 card("Натюрморт",rr.ingredientImage,"still",null,v=>r.ingredientImage=v,()=>r.ingredientImage=baseRecipe(r.id)?.ingredientImage||null);
 for(let s of C.flat(rr).filter(C.actionable)){let raw=C.flat(r).find(x=>x.id===s.id);if(!raw)continue;let promptText=D.prompts101[s.id]||(!s.image?"Создай кулинарную иллюстрацию GNOME CHEF, 2:1, WebP, текущий этап: "+s.text+"; блюдо "+r.title+". Без текста, без добавления ингредиентов.":null);
 if(!s.image||PUB101.artProblem(s.image.startsWith("local-media:")?state.media[s.image.slice(12)]:D.assetMeta101[s.image]||D.assetMeta101["assets/"+s.image],"step"))card(s.title,s.image,"step",promptText,v=>raw.image=v,()=>raw.image=C.flat(baseRecipe(r.id)||{stepGroups:[]}).find(x=>x.id===s.id)?.image||null);
 }
 for(let d of r.ingredientDetails){for(let a of d.alternatives32||[d]){let src=iconPath(a),m=src.startsWith("local-media:")?state.media[src.slice(12)]:D.assetMeta101[src];if(PUB101.artProblem(m,"icon"))card("Иконка · "+a.name,src,"icon",D.prompts101[a.productId]||"Отдельная иконка "+a.name+", WebP 600×600, прозрачный фон, стиль GNOME CHEF.",v=>a.icon32=v,()=>delete a.icon32)}}
 for(let g of r.methodGroups||[])for(let o of g.options)card("Способ · "+o.title,o.image||null,"method",null,v=>o.image=v,()=>delete o.image);
}
function preview101(p,r,mode){
 const res=mode==="После моих изменений"?result101(r):null,rr=mode==="Исходный рецепт"?original101(r):res?res.recipe:r;
 if(!rr){add(p,"p","Нет исходного рецепта.");return}
 let selected=previewSelections101[mode+":"+r.id]||state.selectedMethods[String(r.id)]||{},groups=C.methodGroups(rr),fallback=C.methodSelection(rr,{});
 selected=Object.fromEntries(groups.map(g=>[g.id,g.options.some(o=>o.id===selected[g.id])?selected[g.id]:fallback[g.id]]));
 let route=C.compose(rr,selected),box=panel(p,rr.title);box.id="preview101";pic(box,cover(rr),"cover",rr.title);add(box,"p",rr.description||"");
 for(let g of groups){let f=field(box,g.title,route.selected[g.id]||"","text",[["","Выбрать"],...g.options.map(o=>[o.id,o.title])]);f.dataset.previewMethod=g.id;f.onchange=()=>{previewSelections101[mode+":"+r.id]={...route.selected,[g.id]:f.value||null};render()};let o=g.options.find(o=>o.id===route.selected[g.id]);if(o?.image)pic(box,o.image,"medium",o.title)}
 if(!route.ready){for(let m of route.errors)add(box,"p",m,"note");return}
 const t=route.time;add(box,"p",t?"Время: "+(t.totalMinutes??(t.minMinutes+"–"+t.maxMinutes))+" мин; активно "+(t.activeMinutes??"не задано")+" мин":"Время требует уточнения");
 if(t?.waitingMinutes!=null)add(box,"p","Ожидание: "+t.waitingMinutes+" мин; автоматическая программа: "+t.automaticMinutes+" мин");
 add(box,"h3","Ингредиенты");for(let d of route.ingredients){let row=add(box,"div",null,"row");row.dataset.previewIngredient=d.id;icon(row,d);add(row,"p",d.name+" — "+d.quantity.raw);if(d.alternatives32?.length){let f=field(row,"Выбери вариант",state.choices[d.id]||"","text",[["","Не выбран"],...d.alternatives32.map(a=>[a.id,a.name+" "+a.quantity.raw])]);f.onchange=()=>{commit("Выбор начинки для просмотра",()=>{if(f.value)state.choices[d.id]=f.value;else delete state.choices[d.id]},r.id,{invalidate:false});render()}}}
 add(box,"h3","Как будем готовить");for(let o of route.actionableOverview)add(box,"p",o.text);
 add(box,"h3","Шаги");for(let s of route.actionableSteps){let card=panel(box,s.title);card.dataset.previewStep=s.id;pic(card,s.image,"stepimg",s.title);let text=s.text;for(let d of route.ingredients){let a=d.alternatives32?.find(a=>a.id===state.choices[d.id]);if(a?.stepText?.[s.id])text=a.stepText[s.id]}add(card,"p",text);for(let timer of s.timers)add(card,"p",timer.label+" · "+C.timerLabel(timer));for(let child of route.steps.filter(x=>x.timing?.mode==="included"&&x.timing.includedIn===s.id))add(card,"p","Включено: "+child.title+" — "+child.text);char(card,s.advice)}
 char(box,route.advice||rr.advice);char(box,route.successAdvice||rr.successAdvice);
 add(box,"h3","Покупки");let q=C.shopping(rr,rr.basePortions||1,state.choices,{}, {},route.selected);for(let a of q.lines)add(box,"p",a.name+" — "+a.text);for(let a of q.pending)add(box,"p",a,"note");
 if(res){add(box,"h3","Оставшиеся замечания");for(let x of [...res.blocks,...res.pending])add(box,"p",x,"note")}
}
function workspace101(r){
 let p=panel(main,"Согласование и итоговый рецепт");let nav=tools(p);
 for(let mode of ["Исходный рецепт","Предложенная редакция","После моих изменений"])btn(nav,mode,()=>{view101=mode;render()},view101===mode?"primary":"");
 preview101(p,r,view101);let res=result101(r);
 let d=add(p,"details",null,"panel");d.open=true;add(d,"summary","Решения владельца");
 let list=itemList101(r),pending=list.filter(i=>["open","deferred"].includes(V101.decision(state,i,D.baseRef).status));add(d,"p",pending.length+" вопросов требуют решения");
 btn(d,"Следующее нерешённое замечание",()=>{if(!pending.length)return;let i=pending[nextIssue101++%pending.length];[...d.querySelectorAll("[data-decision101]")].find(x=>x.dataset.decision101===i.id)?.scrollIntoView({block:"start"})});
 for(let i of list)decisionCard101(d,r,i);
 timePanel101(p,r,res);btn(p,"Уточнить происхождение и обязательные сведения",()=>originForm101(r));
 let gp=add(p,"details",null,"panel");add(gp,"summary","Изображения и промпты");graphics101(gp,r);
 let q=panel(p,"Готовность к публикации");let a=prepare101(r);add(q,"p",a.blocks.length?a.blocks.length+" блокирующих замечаний":"Проверки пройдены");
 for(let x of a.blocks)add(q,"p",x.message,"note");btn(q,"Подготовить этот рецепт к публикации",()=>publishDialog101(r.id));
}
function summary101(r){let issues=allIssues().filter(i=>String(i.recipeId)===String(r.id)),res=result101(r),prep=prepare101(r),m=prep.blocks;return {r,issues,res,prep,ready:!m.length,approval:m.some(x=>x.kind==="approval"||x.kind==="provenance"),time:m.some(x=>x.kind==="time"),photos:m.some(x=>x.kind==="art"&&!x.message.startsWith("Иконка")),icons:m.some(x=>x.kind==="icon"||x.kind==="art"&&x.message.startsWith("Иконка")),errors:m.some(x=>["dependency","migration"].includes(x.kind)),changed:!eq(r,baseRecipe(r.id))||Object.values(state.decisions).some(d=>String(d.recipeId)===String(r.id)&&["resolved","modified","rejected","deferred"].includes(d.status))}}
function dashboard101(){
 const p=panel(main,"Готовность каталога"),rows=state.recipes.map(summary101),g=tools(p);
 let stats=[["Всего рецептов",null],["Готовы к публикации","ready"],["Требуют согласования","approval"],["Требуют уточнения времени","time"],["Отсутствуют фотографии","photos"],["Отсутствуют иконки","icons"],["Обнаружены ошибки","errors"],["Изменены владельцем","changed"]];
 for(let [label,k] of stats)btn(g,label+" · "+(k?rows.filter(x=>x[k]).length:rows.length),()=>{dashboardFilter101=k;filter="Все рецепты";render()},dashboardFilter101===k?"primary":"");
 if(dashboardFilter101)add(p,"small","Показан отфильтрованный список ниже");
 let c=state.migration101?.conflicts?.filter(x=>x.status==="open")||[];if(c.length){add(p,"p",c.length+" конфликтов переноса требуют решения.","note");btn(p,"Разрешить конфликты",()=>conflictDialog101())}
 btn(p,"Следующее нерешённое замечание",()=>{let found=rows.find(x=>x.prep.blocks.length);if(found){reviewTab101=true;openRecipe(found.r.id,false);document.querySelector("#preview101")?.scrollIntoView()}});
}
function matchDashboard101(r){return !dashboardFilter101||summary101(r)[dashboardFilter101]}
function conflictDialog101(){modal("Конфликты переноса проекта",p=>{for(let c of state.migration101?.conflicts||[]){if(c.status!=="open")continue;let box=panel(p,"Одно поле изменено с двух сторон");add(box,"p",c.path.map(x=>typeof x==="string"?x:x.id||"порядок").join(" / "));add(box,"p","Моё значение: "+text101(c.owner.value));add(box,"p","Новая версия: "+text101(c.developer.value));
 for(let [k,label] of [["owner","Оставить моё"],["developer","Принять новую версию"]])btn(box,label,()=>{commit("Решение конфликта переноса",()=>{V101.resolveConflict(state,c.id,k);state.decisions["migration:"+c.id]={status:"modified",recipeId:c.path[1]?.id||null,objectId:c.id,original:c.base,proposed:c.developer,finalValue:c[k],comment:label,date:new Date().toISOString(),baseRef:D.baseRef}},null,{invalidate:false});dialog.close();render();if(state.migration101.conflicts.some(x=>x.status==="open"))conflictDialog101()})}},null)}
async function import101(file){
 if(!file)return;let bytes=new Uint8Array(await file.arrayBuffer()),next,legacy=false;
 try{next=await C.unpack(bytes,D.baseRef)}catch(e){try{next=await C.unpack(bytes,V101.OLD);legacy=true}catch(e2){throw Error("Архив не относится к этой или проверенной предыдущей версии: "+e.message)}}
 for(let m of Object.values(next.media)){let im=new Image();im.src="data:"+m.mime+";base64,"+m.data;await im.decode();if(im.naturalWidth!==m.width||im.naturalHeight!==m.height)throw Error("Размер изображения не совпадает")}
 if(!confirm("Перед импортом будут сохранены резервная копия текущего проекта и неизменённый исходный ZIP. Продолжить?"))return;
 let backup=await C.pack(state,"backup",BASE);if(localOK){let backupKey=key+":before-import:"+new Date().toISOString();await writeDB(backupKey,copy(state));if(!eq(await readDB(backupKey),state))throw Error("Не удалось проверить резервную копию перед переносом")}download(backup,"GNOME-CHEF-BEFORE-IMPORT.zip");
 if(legacy){download(bytes,"GNOME-CHEF-TZ10-ORIGINAL-BACKUP.zip");let oldBase=copy(BASE);oldBase.baseRef=V101.OLD;next=V101.migrate(oldBase,next,BASE)}
 let problems=C.validateState(next).errors;if(problems.length)throw Error("Перенос заблокирован; исходный ZIP сохранён. "+problems.slice(0,4).map(x=>x.message).join("; "));
 state=next;undoStack=[];redoStack=[];selected=null;page="Все рецепты";dashboardFilter101=null;save();render();if(state.migration101?.conflicts?.some(c=>c.status==="open"))conflictDialog101();
}
async function readAsset101(path,meta){
 let key=meta.sha256,script=document.createElement("script");globalThis.assets101=globalThis.assets101||{};script.src="publication-assets/"+key+".js";
 try{await new Promise((resolve,reject)=>{script.onload=resolve;script.onerror=()=>reject(Error("Не найден локальный исходный ресурс "+path));document.head.append(script)});let data=globalThis.assets101[key];if(!data)throw Error("Не найдено содержимое ресурса");return C.from64(data)}finally{script.remove();delete globalThis.assets101[key]}
}
function publishDialog101(id=null){
 modal("Подготовить к публикации",p=>{
  add(p,"p","Только локальный пакет обновления выбранных рецептов. Остальные опубликованные рецепты не удаляются.","note");
  let rows=state.recipes.filter(r=>id===null||String(r.id)===String(id)).map(r=>({r,prep:prepare101(r)})),checks=[];
  for(let {r,prep} of rows){let box=panel(p,r.title);if(prep.blocks.length){pill(box,"Заблокировано");for(let x of prep.blocks)add(box,"p",x.message,"note");btn(box,"Перейти к исправлению",()=>{dialog.close();reviewTab101=true;openRecipe(r.id,false)})}else{let x=field(box,"Добавить рецепт в пакет",id!==null,"checkbox");checks.push([x,prep]);pill(box,"Проверка пройдена")}}
  btn(p,"Сформировать ZIP выбранных рецептов",async()=>{let chosen=checks.filter(([x])=>x.checked).map(([,prep])=>prep);let b=await PUB101.pack(chosen,state,D,readAsset101);download(b,"GNOME-CHEF-PUBLICATION-CANDIDATE.zip")},"primary");
 },null)
}
function exportPanel101(){let p=panel(main,"Публикационный пакет");add(p,"p","Отдельная строгая проверка. Ничего не отправляется в рабочее приложение.");btn(p,"Подготовить к публикации",()=>publishDialog101(),"primary")}
