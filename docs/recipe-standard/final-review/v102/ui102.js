/* GNOME CHEF 10.2: shared owner queue, two entry points, offline. */
const U102=G102;
let queueCache102=null,filter102="Нужно ваше решение",notice102="",afterSave102=null,questionIndex102=0;
U102.install(D);
const queue102=()=>queueCache102||(queueCache102=U102.queue(D,state,true));
const forRecipe102=(id)=>queue102().filter(i=>i.recipeIds.some(x=>String(x)===String(id)));
const decision102=i=>U102.decision(state,i,D);
const displayRecipe102=r=>U102.selectedComposition(result101(r).recipe,state,D);
const ownerOpen102=i=>i.category!=="technical"&&!U102.isClosed(decision102(i));
const statuses102={open:"Нужно решение",resolved:"Согласовано",modified:"Изменено и согласовано",rejected:"Отклонено",deferred:"Отложено"};
function renderKeep102(message,id){
 let y=window.scrollY;notice102=message||"";render();requestAnimationFrame(()=>{window.scrollTo(0,y);let n=[...document.querySelectorAll("[data-issue]")].find(x=>x.dataset.issue===id);if(n&&n.getBoundingClientRect().top<0)n.scrollIntoView({block:"start"})});
}
function acceptEdited102(i,oldValue){
 const r=find(i.recipeId);if(!r)return;
 let fresh=U102.tasks(D,state,r,false).find(x=>x.id===i.id);
 if(!fresh)return;
 if(fresh.native&&eq(fresh.proposed,oldValue)){notice102="Поле не изменилось. Вопрос остаётся открытым.";return}
 let val=fresh.proposed;
 if(fresh.kind==="source102"){
  if(fresh.objectId==="yield"){if(!r.yield?.amount||!r.yield.unit)throw Error("Выход ещё не указан");val=copy(r.yield)}
  else{let d=r.ingredientDetails.find(x=>x.id===fresh.objectId),step=C.flat(r).find(x=>x.id===fresh.objectId);if(d&&(!eq(d,oldValue)&&d.shopping!==null))val=copy(d);else if(step&&step.temperatureC!=null&&/температура/.test(fresh.detail))val=copy(step);else {notice102="Значение сохранено, но вопрос требует дополнительных данных.";return}}
 }
 commit("Применено исправление владельца: "+fresh.title,()=>U102.record(state,fresh,"modified",decision102(i).comment||"",val,D),r.id,{invalidate:false});
 notice102="Изменение сохранено и проверено.";
}
function withEdit102(i,action){
 afterSave102=()=>acceptEdited102(i,copy(i.proposed??i.original??null));
 action();
}
function compositionControls102(p,r,onChange=()=>render()){
 let g=U102.composition(r,state,D);if(!g)return;
 let f=field(p,g.title,state.choices[U102.selectionKey]||g.defaultOptionId,"text",g.options.map(x=>[x.id,x.title]));f.dataset.composition102=g.id;
 f.onchange=()=>{commit("Выбор состава",()=>{state.choices[U102.selectionKey]=f.value},r.id,{invalidate:false});onChange()};
}
function human102(p,v,i){
 if(v==null){add(p,"p","Нет");return}
 if(i.kind==="composition"){for(let o of v.options||[v]){add(p,"strong",o.title);for(let a of o.amounts||[])add(p,"p",(a.ingredientId==="1-i1"?"Вода":"Молоко")+" — "+(a.quantity?.raw||"без добавления"))}return}
 if(i.kind==="structure"){for(let g of v.methodGroups||[])add(p,"p",g.title+": "+g.options.map(x=>x.title).join(" / "));for(let g of v.stepGroups||[])add(p,"p",g.title+" · "+g.steps.length+" этапов");for(let x of v.overview||[])add(p,"p",x.text);return}
 if(Array.isArray(v)){for(let x of v)human102(p,x,i);return}
 if(typeof v!=="object"){add(p,"p",String(v));return}
 if(v.type&&v.text&&["tip","warning","waiting","success"].includes(v.type)){char(p,v);return}
 if(v.quantity){add(p,"p",v.name+" — "+v.quantity.raw);if(v.required===false)add(p,"small","Необязательный продукт");if(v.shopping===false)add(p,"small","Не добавляется в покупки");for(let a of v.alternatives32||[])human102(p,a,i);return}
 if(v.alternatives32){for(let a of v.alternatives32)human102(p,a,i);return}
 if(v.title)add(p,"strong",v.title.replace(/ · на согласование$/,""));
 if(v.text)add(p,"p",v.text);
 if(v.temperatureC!=null)add(p,"p","Температура: "+v.temperatureC+" °C");
 for(let t of v.timers||[])add(p,"p",t.label+": "+C.timerLabel(t));
 if(v.equipment?.length)add(p,"p","Оборудование: "+v.equipment.join(", "));
 if(v.amount!=null)add(p,"p",v.amount+" "+(v.unit||""));
 if(v.totalMinutes!=null)add(p,"p",v.totalMinutes+" мин всего, "+(v.activeMinutes??"неизвестно")+" мин активно");
 if(!v.title&&!v.text&&!v.equipment&&!v.amount&&!v.totalMinutes)add(p,"p","Требуется уточнение конкретного значения.");
}
function currentImage102(i,r){
 if(i.kind==="icon")return i.actualPath||i.path;
 if(i.artKind==="cover")return cover(r);
 if(i.artKind==="still")return r.ingredientImage;
 return C.flat(r).find(x=>x.id===i.target)?.image||null;
}
function iconTarget102(i,r){return r.ingredientDetails.flatMap(d=>[d,...(d.alternatives32||[])]).find(d=>d.id===i.objectId)||r.ingredientDetails.flatMap(d=>[d,...(d.alternatives32||[])]).find(d=>d.productId===i.productId)}
function replaceImage102(i,r){
 if(i.kind==="icon"){
  let d=iconTarget102(i,r),p=state.products[i.productId];if(!d||!p)throw Error("Продукт отсутствует в справочнике");
  imageDialog(r,"Заменить иконку «"+p.name+"»",currentImage102(i,r),v=>{if(i.id.startsWith("product:")){p.icon32=v;p.artworkStatus="pending";p.artworkApproved32=false}else d.icon32=v},null,"icon");return
 }
 let step=C.flat(r).find(x=>x.id===i.target);
 imageDialog(r,i.title,currentImage102(i,r),v=>{if(i.artKind==="cover")r.cover32=v;else if(i.artKind==="still")r.ingredientImage=v;else if(step)step.image=v;else throw Error("Шаг не найден")},null);
}
async function verifiedImage102(p){
 if(!p)throw Error("Изображение отсутствует");
 let im=new Image();if(p.startsWith("local-media:")){let m=state.media[p.slice(12)];if(!m)throw Error("Файл отсутствует");im.src="data:"+m.mime+";base64,"+m.data}else{let path=A.has(p)?p:A.has("assets/"+p)?"assets/"+p:null;if(!path)throw Error("Файл отсутствует в автономном архиве");im.src=path}
 await im.decode();if(!im.naturalWidth||!im.naturalHeight)throw Error("Файл не открывается");return im;
}
async function applyDecision102(i,st,comment,value=i.proposed){
 const r=find(i.recipeId);if(!r)throw Error("Рецепт отсутствует");
 if(st==="resolved"&&["art","icon"].includes(i.kind))await verifiedImage102(i.path);
 commit("Согласование: "+i.title,()=>{
  U102.record(state,i,st,comment,value,D);
  if(i.kind==="icon"){
   let p=state.products[i.productId],d=iconTarget102(i,r);
   if(st==="resolved"&&p&&d&&i.id.startsWith("product:")){
    p.artworkApproved32=true;let normal=i.normalization;
    if(normal)p.icon32=normal.path;
    let m=U102.meta(D,state,p.icon32||i.path);
    if(!PUB101.artProblem(m,"icon"))p.artworkStatus="verified";
   }
   if(st==="rejected"&&p&&d){if(i.id.startsWith("product:")){p.icon32=i.original?.path||null;p.artworkApproved32=false;p.artworkStatus=BASE.products[p.id]?.artworkStatus||"pending"}else if(i.original?.path)d.icon32=i.original.path;else delete d.icon32}
   if(st==="open"&&p&&i.id.startsWith("product:"))p.artworkApproved32=false;
  }
 },r.id,{invalidate:false});
 let msg=st==="resolved"?"Принято. Решение сохранено.":st==="modified"?"Изменение применено.":st==="rejected"?"Предложение отклонено. Проверь итоговый рецепт.":st==="deferred"?"Вопрос перенесён в отложенные.":"Вопрос снова открыт.";
 if(i.kind==="icon"&&st==="resolved"&&PUB101.artProblem(U102.meta(D,state,state.products[i.productId]?.icon32||i.path),"icon"))msg="Вы подтвердили изображение. Требуется техническая подготовка файла; повторно выбирать картинку не нужно.";
 renderKeep102(msg,i.id);
}
function editSimple102(i,r){
 let k=i.objectId,v=i.proposed,f={};
 if(["advice","successAdvice","recipeTip"].includes(k)){withEdit102(i,()=>adviceDialog(r,null,k==="successAdvice"?"successAdvice":"advice"));return}
 if(k==="yield"||i.kind==="source102"&&k==="yield"){
  modal("Выход готового блюда",p=>{f.amount=field(p,"Количество",r.yield?.amount,"number");f.unit=field(p,"Единица (например, порции)",r.yield?.unit);f.label=field(p,"Подпись на странице рецепта",r.yieldLabel);if(i.detail)add(p,"p",i.detail)},()=>{let n=number(f.amount);if(!n||!f.unit.value.trim())throw Error("Укажи положительное количество и единицу");commit("Выход блюда",()=>{r.yield={amount:n,unit:f.unit.value.trim()};r.yieldLabel=f.label.value.trim()||n+" "+f.unit.value.trim();let fresh=U102.tasks(D,state,r,false).find(x=>x.id===i.id);if(fresh)U102.record(state,fresh,"modified",decision102(i).comment,r.yield,D)},r.id,{invalidate:false})});return
 }
 if(k==="basePortions"){
  modal("Количество порций",p=>{f.value=field(p,"Количество порций",v,"number")},()=>{let n=number(f.value);if(!Number.isInteger(n)||n<=0)throw Error("Укажи положительное целое число");commit("Количество порций",()=>U102.record(state,i,"modified",decision102(i).comment,n,D),r.id,{invalidate:false})});return;
 }
 if(typeof v==="string"||v==null||Array.isArray(v)&&v.every(x=>typeof x==="string")){
  modal(i.title,p=>{f.value=field(p,i.title,Array.isArray(v)?v.join("\n"):v??"","textarea")},()=>{let x=Array.isArray(v)?vals(f.value):f.value.value.trim();if(k==="title"&&!x)throw Error("Название обязательно");commit("Изменить "+i.title,()=>U102.record(state,i,"modified",decision102(i).comment,x,D),r.id,{invalidate:false})});return
 }
 withEdit102(i,()=>editMain(r));
}
function editSource102(i,r){
 let d=r.ingredientDetails.find(x=>x.id===i.objectId);
 if(d){withEdit102(i,()=>editIngredient(r,d));return}
 if(i.objectId==="yield"){editSimple102(i,r);return}
 let t=i.sourceText||i.detail||"",step=C.flat(r).find(x=>x.id===i.objectId)||(/таймеры креветок/i.test(t)?C.flat(r).find(x=>x.id==="9-1-4"):/температура режима аэрогриля/i.test(t)?C.flat(r).find(x=>x.id==="12-3-1"):null);
 if(step){withEdit102(i,()=>editStep(r,r.stepGroups.find(g=>g.steps.includes(step)),step));return}
 // This question cannot be resolved by a free-text approval; show the source and leave it open.
 modal(i.title,p=>{add(p,"p",i.detail);add(p,"p","Для этого вопроса недостаточно однозначного значения. Сохрани сведения для разработчика; вопрос останется открытым.");let f=field(p,"Уточнение владельца",decision102(i).comment||"","textarea");btn(p,"Сохранить уточнение",()=>{commit("Уточнение владельца",()=>U102.record(state,i,"open",f.value,null,D),r.id,{invalidate:false});dialog.close();renderKeep102("Уточнение сохранено. Нужна проверка данных.",i.id)})},null);
}
function editComposition102(i,r){
 if(!i.proposed)throw Error("Нет исходных позиций воды и молока");
 let f={};modal("Варианты состава хлеба",p=>{add(p,"p","Два взаимоисключающих варианта. Остальные продукты не меняются.");f.water=field(p,"На воде и молоке: вода, мл",i.proposed.options[0].amounts[0].quantity.value,"number");f.milk=field(p,"На воде и молоке: молоко, мл",i.proposed.options[0].amounts[1].quantity.value,"number");f.only=field(p,"Только молоко, мл",i.proposed.options[1].amounts[1].quantity.value,"number")},()=>{
  let a=number(f.water),b=number(f.milk),c=number(f.only);if(![a,b,c].every(x=>Number.isFinite(x)&&x>0))throw Error("Укажи положительные объёмы");
  let v=copy(i.proposed),s=C.flat(r).find(x=>x.id==="1-1-1"),match=/200 мл воды и 100 мл молока/;if(!match.test(s.text))throw Error("Исходная инструкция изменена; сначала согласуй её точный текст");
  v.options[0].amounts[0].quantity=C.quantity(String(a),"ml","",true);v.options[0].amounts[1].quantity=C.quantity(String(b),"ml","",true);v.options[1].amounts[1].quantity=C.quantity(String(c),"ml","",true);
  v.options[0].stepText[s.id]=s.text.replace(match,a+" мл воды и "+b+" мл молока");v.options[1].stepText[s.id]=s.text.replace(match,c+" мл молока");
  commit("Изменить варианты состава",()=>U102.record(state,i,"modified",decision102(i).comment,v,D),r.id,{invalidate:false});
 });
}
function editQuestion102(i,r){
 if(i.kind==="art"||i.kind==="icon"){replaceImage102(i,r);return}
 if(i.kind==="composition"){editComposition102(i,r);return}
 if(i.kind==="time102"){timeForm101(r,i.row);return}
 if(i.kind==="source102"){editSource102(i,r);return}
 if(i.kind==="exclusion"){modal(i.title,p=>{add(p,"p",i.detail);add(p,"p","Изменение ограничения означает новую рецептуру. Можно оставить пояснение для разработки нового способа.")},null);return}
 if(i.kind==="field"){editSimple102(i,r);return}
 if(i.kind==="ingredient"){let d=r.ingredientDetails.find(x=>x.id===i.objectId);if(!d)throw Error("Позиция удалена. Отклони удаление, чтобы восстановить её.");withEdit102(i,()=>editIngredient(r,d));return}
 if(i.kind==="choice"){
  let d=r.ingredientDetails.find(x=>x.id===i.objectId);if(!d)throw Error("Позиция отсутствует");
  modal("Варианты продукта «"+d.name+"»",p=>{for(let a of d.alternatives32||[]){let b=panel(p,a.name+" — "+a.quantity.raw);btn(b,"Изменить этот вариант",()=>withEdit102(i,()=>editAlternative(r,d,a)))}btn(p,"Добавить вариант",()=>withEdit102(i,()=>editAlternative(r,d,null)))},null);return
 }
 if(i.kind==="step"||i.kind==="step-advice"){
  let s=C.flat(r).find(x=>x.id===i.objectId);if(!s)throw Error("Шаг удалён. Отклони удаление, чтобы восстановить исходный шаг.");
  withEdit102(i,()=>i.kind==="step-advice"?adviceDialog(r,s,"advice"):editStep(r,r.stepGroups.find(g=>g.steps.includes(s)),s));return
 }
 if(i.kind==="option"){
  let g=r.methodGroups.find(x=>x.id===i.groupId),o=g?.options.find(x=>x.id===i.optionId);if(!o)throw Error("Вариант отсутствует");
  let f={};modal("Изменить способ «"+o.title+"»",p=>{f.title=field(p,"Название",o.title);f.equipment=field(p,"Оборудование",o.equipment.join("\n"),"textarea");add(p,"p","Шаги и интервалы можно отдельно изменить в пошаговом приготовлении.")},()=>{if(!f.title.value.trim())throw Error("Укажи название");let v={...copy(o),title:f.title.value.trim(),equipment:vals(f.equipment)};commit("Изменить способ",()=>U102.record(state,i,"modified",decision102(i).comment,v,D),r.id,{invalidate:false})});return
 }
 if(i.kind==="proposal"){
  if(i.objectId==="filling"){let d=r.ingredientDetails.find(x=>x.id==="11-i6");modal("Варианты начинки",p=>{for(let a of d?.alternatives32||[])btn(p,a.name+" — "+a.quantity.raw,()=>withEdit102(i,()=>editAlternative(r,d,a)))},null);return}
  if(i.objectId==="fish-safety"){let s=C.flat(r).find(x=>x.id==="11-v1-oven");if(s){withEdit102(i,()=>editStep(r,r.stepGroups.find(g=>g.steps.includes(s)),s));return}}
 }
 if(i.kind==="structure"){openRecipe(r.id,true,"Как будем готовить");return}
 throw Error("Для этого предложения требуется уточнение разработчиком");
}
function technicalAction102(p,i,r){
 if(/book-metadata|автор|происхожд/i.test(i.id+" "+i.detail)){btn(p,"Настройки кулинарной книги",()=>go("Настройки кулинарной книги"));return}
 let step=C.flat(r).find(x=>x.id===i.objectId),d=r.ingredientDetails.flatMap(d=>[d,...(d.alternatives32||[])]).find(x=>x.id===i.objectId);
 if(i.technicalKind==="art"||i.technicalKind==="icon"){
  if(i.objectId==="cover"||i.objectId==="ingredientImage"||step){let item=U102.imageCard(D,state,r,i.objectId==="ingredientImage"?"still":i.objectId, i.objectId==="cover"?cover(r):i.objectId==="ingredientImage"?r.ingredientImage:step.image,i.title,i.objectId==="cover"?"cover":i.objectId==="ingredientImage"?"still":"step",i.objectId);btn(p,"Открыть файл",()=>replaceImage102(item,r));return}
  if(d){let item=U102.iconCard(D,state,r,d);btn(p,"Открыть иконку",()=>replaceImage102(item,r));return}
 }
 if(d&&r.ingredientDetails.includes(d)){btn(p,"Открыть продукт «"+d.name+"»",()=>editIngredient(r,d));return}
 if(step){btn(p,"Открыть шаг «"+step.title+"»",()=>editStep(r,r.stepGroups.find(g=>g.steps.includes(step)),step));return}
 add(p,"p","Для разработчика: автоматическое исправление не подтверждено. Публикация остаётся заблокированной.","note");
}
function issueCard102(p,i){
 let r=find(i.recipeId);if(!r)return;let d=decision102(i),box=add(p,"article",null,"panel issue "+d.status);box.dataset.issue=i.id;
 add(box,"small",(i.recipeIds||[r.id]).map(id=>find(id)?.title).filter(Boolean).join(" · "));add(box,"h3",i.title);
 if(i.category==="technical"){pill(box,"Техническая проверка");add(box,"p",i.detail);technicalAction102(tools(box),i,r);let det=add(box,"details");add(det,"summary","Подробности для разработчика");add(det,"pre",i.id+"\n"+i.detail);return}
 pill(box,statuses102[d.status]||"Нужно решение");if(d.conflict){add(box,"p","В прежних разделах сохранены противоречащие решения. Выбери заново; обе записи сохранены.","note");add(box,"p","Первое: "+statuses102[d.previousDecision.status]+" — "+(d.previousDecision.comment||""));add(box,"p","Второе: "+statuses102[d.legacyDecision.status]+" — "+(d.legacyDecision.comment||""))}
 if(i.detail)add(box,"p",i.detail);
 if(i.kind==="art"||i.kind==="icon"){
  let im=pic(box,i.path,"medium",i.title);if(!im)add(box,"p","Фотография отсутствует.","note");
  if(i.original&&typeof i.original==="string"&&i.original!==i.path){add(box,"small","Исходное изображение");pic(box,i.original,"medium")}
  let problem=PUB101.artProblem(U102.meta(D,state,i.actualPath||i.path),i.kind==="icon"?"icon":i.artKind);
  if(i.normalization)add(box,"p","Есть проверенная техническая копия с прозрачными полями; оригинал сохранён.");
  if(problem)add(box,"p",(U102.isClosed(d)?"Вы подтвердили изображение. ":"")+"Техническая проверка: "+problem,"note");
 }else{
  let grid=add(box,"div",null,"grid2"),left=panel(grid,"Сейчас"),right=panel(grid,"Предлагается");
  human102(left,i.original,i);human102(right,i.proposed,i);
  if(i.kind==="time102")add(right,"p","Укажи интервалы работы, ожидания и программы; неизвестные значения не подставляются.");
  if(i.kind==="source102")add(right,"p","Введи конкретное значение, если оно известно.");
  if(U102.isClosed(d)&&d.finalValue!=null){let fin=panel(box,"Итоговое решение");human102(fin,d.finalValue,i)}
 }
 add(box,"strong","Где это появится");add(box,"p",i.where);
 let c=field(box,"Комментарий владельца (необязательно)",d.comment||"","textarea");
 c.onchange=()=>{commit("Комментарий: "+i.title,()=>U102.record(state,i,d.status||"open",c.value,d.finalValue,D),r.id,{invalidate:false})};
 let b=tools(box);btn(b,"Сохранить комментарий",()=>{commit("Комментарий: "+i.title,()=>U102.record(state,i,d.status||"open",c.value,d.finalValue,D),r.id,{invalidate:false});renderKeep102("Комментарий сохранён.",i.id)});
 if(U102.isClosed(d)||d.status==="deferred")btn(b,"Пересмотреть",()=>applyDecision102(i,"open",c.value));
 if(!U102.isClosed(d)){
  if(i.canAccept!==false&&i.kind!=="time102")btn(b,i.kind==="icon"?"Иконка подходит":i.kind==="art"?(i.artKind==="cover"?"Оставить эту фотографию":"Оставить изображение"):i.kind==="step-advice"||i.objectId==="advice"||i.objectId==="successAdvice"?"Оставить совет":"Принять",()=>applyDecision102(i,"resolved",c.value),"primary");
  btn(b,i.kind==="art"?(i.path?"Заменить фотографию":"Добавить фотографию"):i.kind==="icon"?(i.path?"Заменить иконку":"Добавить иконку"):i.kind==="time102"?"Уточнить время":i.kind==="step-advice"||i.objectId==="advice"||i.objectId==="successAdvice"?"Изменить текст или настроение":"Изменить",()=>editQuestion102(i,r));
  if(!["time102","source102"].includes(i.kind)&&(i.kind!=="art"||i.original&&i.original!==i.proposed)&&(i.kind!=="icon"||i.original?.path!==i.proposed?.path))btn(b,"Отклонить",()=>applyDecision102(i,"rejected",c.value));
  if(i.kind==="step-advice"||i.kind==="field"&&["advice","successAdvice"].includes(i.objectId))btn(b,"Убрать совет",()=>applyDecision102(i,"modified",c.value,null));
  btn(b,"Решить позже",()=>applyDecision102(i,"deferred",c.value));
 }
 btn(b,"Перейти к рецепту",()=>openRecipe(r.id,false,"Основное"));
 let det=add(box,"details");add(det,"summary","Подробности для разработчика");add(det,"pre",i.id+"\n"+JSON.stringify({original:i.original,proposed:i.proposed,decision:d},null,2));
}
function renderIssues102(id=null){
 if(id===null)heading("Требуют проверки","Кулинарные решения и изображения — отдельно от технических проверок.");
 else heading("Согласование",find(id)?.title);
 let list=id===null?queue102():forRecipe102(id),counts=U102.counts(list,state,D),p=panel(main,"Сводка"),g=tools(p);
 for(let [k,n] of [["owner","Нужно ваше решение"],["images","Нужны изображения"],["deferred","Отложенные"],["closed","Согласованные"],["technical","Техническая проверка"]])btn(g,n+" · "+counts[k],()=>{filter102=n;renderKeep102("",null)},filter102===n?"primary":"");
 btn(g,"Все вопросы",()=>{filter102="Все вопросы";renderKeep102("",null)},filter102==="Все вопросы"?"primary":"");
 if(notice102)add(p,"p",notice102,"note").setAttribute("role","status");
 if(!counts.owner&&!counts.images&&!counts.deferred)add(p,"p","Вы проверили все вопросы по этому рецепту. "+(counts.technical?"Технических вопросов: "+counts.technical:"Техническая проверка завершена."));
 let filtered=list.filter(i=>{let d=decision102(i);return filter102==="Все вопросы"||filter102==="Техническая проверка"&&i.category==="technical"||filter102==="Согласованные"&&i.category!=="technical"&&U102.isClosed(d)||filter102==="Отложенные"&&d.status==="deferred"||filter102==="Нужно ваше решение"&&i.category==="owner"&&!U102.isClosed(d)&&d.status!=="deferred"||filter102==="Нужны изображения"&&i.category==="images"&&!U102.isClosed(d)&&d.status!=="deferred"});
 let navigation=tools(p),move=delta=>{if(!filtered.length)return;questionIndex102=(questionIndex102+delta+filtered.length)%filtered.length;[...main.querySelectorAll("[data-issue]")].find(x=>x.dataset.issue===filtered[questionIndex102].id)?.scrollIntoView({block:"start"})};
 btn(navigation,"Предыдущий вопрос",()=>move(-1));btn(navigation,"Следующий вопрос",()=>move(1));
 if(id!==null)btn(navigation,"Перейти к следующему рецепту",()=>{let n=state.recipes.findIndex(x=>String(x.id)===String(id));if(n+1<state.recipes.length)openRecipe(state.recipes[n+1].id,false,"Согласование");else go("Требуют проверки")});
 if(!filtered.length)add(main,"p","В этом разделе нет вопросов.");
 for(let i of filtered)issueCard102(main,i);
}
function previewWorkspace102(r){
 let p=panel(main,"Предпросмотр рецепта"),b=tools(p);for(let mode of ["Исходный рецепт","Предложенная редакция","После моих изменений"])btn(b,mode,()=>{view101=mode;render()},view101===mode?"primary":"");
 btn(b,"Согласование",()=>{reviewTab101=false;tab="Согласование";render()});
 preview101(p,r,view101);
}
function bookSettings102(){
 heading("Настройки кулинарной книги","Подтверди общие сведения один раз. Они применяются только к выбранным собственным рецептам.");
 let b=U102.settings(state),p=panel(main,"Общие сведения"),f={};
 for(let [k,l] of [["author","Автор по умолчанию"],["title","Название книги"],["source","Источник"],["textRights","Права на тексты"],["imageRights","Права на изображения"]])f[k]=field(p,l,b[k]||"");
 let ids=mult(p,"Применить к собственным рецептам",state.recipes.map(r=>[String(r.id),r.title]),b.recipeIds||[]);
 btn(p,"Сохранить настройки книги",()=>{let value=Object.fromEntries(Object.entries(f).map(([k,x])=>[k,x.value.trim()]));value.recipeIds=ids();if(value.recipeIds.length&&(!value.author||!value.source||!value.textRights||!value.imageRights))throw Error("Укажи достоверные общие сведения и права на выбранные материалы");commit("Настройки книги",()=>state.decisions["book:v102:settings"]={status:"resolved",finalValue:value,date:new Date().toISOString(),baseRef:D.baseRef},null,{invalidate:false});renderKeep102("Настройки сохранены.",null)});
 let q=panel(main,"Индивидуальные сведения");add(q,"p","Неизвестные даты не выдумываются. Первый коммит не равен дате создания рецепта.");
 for(let r of state.recipes){let row=panel(q,r.title),p1=result101(r).recipe.provenance;add(row,"p",(p1.author||"Автор не указан")+" · "+(p1.createdAt||"Дата создания неизвестна")+" · "+(p1.contentVersion?"Редакция "+p1.contentVersion:"Версия не назначена"));
 btn(row,"Уточнить сведения этого рецепта",()=>{let x={};modal(r.title,p=>{for(let [k,l] of [["author","Автор (индивидуальное значение)"],["source","Источник"],["createdAt","Подтверждённая дата создания ISO 8601"]])x[k]=field(p,l,r.provenance[k]||"")},()=>{let date=x.createdAt.value.trim();if(date&&(!/T.*(?:Z|[+-]\d\d:\d\d)$/.test(date)||!Number.isFinite(Date.parse(date))))throw Error("Укажи подтверждённую дату и часовой пояс или оставь пустым");commit("Сведения рецепта",()=>{for(let k of Object.keys(x))r.provenance[k]=x[k].value.trim()||null},r.id,{invalidate:false})})});
 btn(row,"Зафиксировать редакцию",async()=>{let issues=forRecipe102(r.id).filter(ownerOpen102);if(issues.length)throw Error("Сначала реши кулинарные вопросы и графику");let p2=result101(r).recipe;delete p2.provenance;let hash=await C.sha(new TextEncoder().encode(JSON.stringify(p2))),key=U102.id(r,"revision","content"),prior=state.decisions[key]?.finalValue;if(prior?.hash===hash){renderKeep102("Содержимое не изменилось. Номер редакции сохранён.",null);return}let v={hash,date:new Date().toISOString(),version:(prior?.version||r.provenance.contentVersion||0)+1};commit("Зафиксирована редакция",()=>state.decisions[key]={recipeId:r.id,status:"resolved",finalValue:v,date:v.date,baseRef:D.baseRef},r.id,{invalidate:false});renderKeep102("Редакция зафиксирована.",null)});
 }
}
function help102(){
 heading("Помощь","Локальный редактор GNOME CHEF. Публичный каталог не меняется автоматически.");
 let steps=[["Открыть рецепт","Все рецепты → Открыть рецепт. Для проверки выбери Согласование."],["Изменить ингредиент","Рецепт → Редактирование → Ингредиенты → карандаш у нужного продукта."],["Добавить способ замеса или приготовления","Рецепт → Редактирование → Как будем готовить. Добавь независимую группу или вариант. Не смешивай состав и оборудование."],["Привязать шаг к способу","Шаги приготовления → карандаш нужного шага → Когда показывать этот шаг. Выбери варианты группы."],["Добавить фотографию","Согласование → Нужны изображения → Добавить фотографию. Уже имеющуюся можно оставить."],["Изменить совет Гнома","Согласование → конкретный совет → Изменить текст или настроение. Сохрани."],["Принять или отклонить","Сейчас и Предлагается → Принять или Отклонить. Состояние видно в обеих очередях. Пересмотреть возвращает вопрос."],["Перенести проект 10.1","В прежнем редакторе нажми Сохранить проект. В новом выбери импорт ZIP; не удаляй старую папку. Сделай резервную копию."],["Передать изменения Астре","Сохранение и экспорт → пакет изменений; передай ZIP Астре. Это не публикация."]];
 for(let [i,[t,body]] of steps.entries()){let p=panel(main,t);add(p,"p",body);let screenshot="help/"+(i<4?"recipe":i<7?"approval":"export")+".png",im=add(p,"img",null,"cover");im.src=screenshot;im.alt=t;im.onerror=()=>im.remove()}
}
async function import102(file){
 if(!file)return;
 let bytes=new Uint8Array(await file.arrayBuffer()),next,legacy=null;
 for(let ref of [D.baseRef,U102.OLD,V101.OLD])try{next=await C.unpack(bytes,ref);legacy=ref===D.baseRef?null:ref;break}catch(e){}
 if(!next)throw Error("Не удалось открыть проверенный ZIP проекта 10.1/10.2.");
 for(let m of Object.values(next.media)){let im=new Image();im.src="data:"+m.mime+";base64,"+m.data;await im.decode();if(im.naturalWidth!==m.width||im.naturalHeight!==m.height)throw Error("Размер изображения не совпадает")}
 if(!confirm("Сохранить резервную копию текущего проекта и неизменённый исходный ZIP перед переносом?"))return;
 let backup=await C.pack(state,"backup",BASE);if(localOK){let k=key+":before-import:"+new Date().toISOString();await writeDB(k,copy(state));if(!eq(await readDB(k),state))throw Error("Не удалось проверить резервную копию")}
 download(backup,"GNOME-CHEF-BEFORE-IMPORT.zip");if(legacy){download(bytes,"GNOME-CHEF-ORIGINAL-PROJECT.zip");let oldBase=copy(BASE);oldBase.baseRef=legacy;
  if(next.migration101?.conflicts?.some(c=>c.status==="open")){next=copy(next);next.baseRef=D.baseRef}else next=V101.migrate(oldBase,next,BASE);
 }
 let problems=C.validateState(next).errors;if(problems.length)throw Error("Перенос заблокирован; исходный ZIP сохранён. "+problems.slice(0,4).map(x=>x.message).join("; "));
 state=next;undoStack=[];redoStack=[];selected=null;page="Все рецепты";dashboardFilter101=null;save();render();if(state.migration101?.conflicts?.some(c=>c.status==="open"))conflictDialog101();
}
