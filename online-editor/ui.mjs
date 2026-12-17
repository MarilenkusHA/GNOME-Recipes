import {draftRecipe,rows,stepList,preview,quantityParts,quantityText,quantityUnits,moveChoice,linkedSteps,choiceBlock} from './core.mjs';
import {renderVariantForm,appendWirePreview} from './variant-form.mjs';
import {showAuthor} from './author-ui.mjs';
import {iconFor,aliasesFor} from './icons.mjs';
const app=document.querySelector('#app'),status=document.querySelector('#status'),logout=document.querySelector('#logout');
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x};
const button=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=()=>Promise.resolve(fn()).catch(error);return b};
const field=(label,value,fn,tag='input')=>{const box=el('label',label),x=el(tag);x.value=value??'';x.oninput=()=>fn(x.value);box.append(x);return box};
const note=s=>status.textContent=s;
const statusLabel=(s,author=false)=>({accepted:'Принято',checking:'Проверяется',recorded:'Записано в каталог',published:author?'Опубликован':'Опубликовано на стенде',review:'На проверке','merge-pending':'Каталог обновляется',unknown:'Статус неизвестен',retry:'Ожидает повторной отправки',closed:'Закрыто без публикации',submitting:'Публикуется',partial:'Записано частично',conflict:'Конфликт',error:'Требуется исправление'}[s]||s);
const error=e=>{note(e.status===401?'Сессия истекла. Войдите снова; неподтверждённые правки остаются в этой вкладке.':e.message||'Ошибка');if(e.status===401){document.querySelector('#reauth')?.remove();const b=button('Войти снова',()=>login());b.id='reauth';app.prepend(b)}if(e.details?.draft||e.details?.current)showConflict(e)};
async function api(url,data){let res;try{res=await fetch('./api/'+url,{cache:'no-store',credentials:'same-origin',...(data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})})}catch{throw Error('Нет связи с сервером. Правка не подтверждена; восстановите связь и нажмите «Сохранить черновик».')}let r;try{r=await res.json()}catch{throw Error('Сервер недоступен или вернул страницу входа. Сохранение не подтверждено.')}if(!res.ok)throw Object.assign(Error(r.error||'Ошибка сервера'),{details:r,status:res.status});return r}
let state=null,profile=null,saveTimer=null,saving=null,dirty=false,version=0,searchTerm='',activeView='all',authorDirty=false,authorRoute='',closeAuthor=()=>{},routeStamp=0;
const copy=x=>JSON.parse(JSON.stringify(x));
function login(){
 app.replaceChildren();const form=el('form',undefined,'card login');form.append(el('h1','Вход владельца'));
 const u=el('input'),p=el('input'),b=el('button','Войти','primary'),hint=el('p','','muted');
 u.autocomplete='username';u.required=true;p.type='password';p.autocomplete='current-password';p.required=true;
 const ul=el('label','Учётная запись');ul.append(u);const pl=el('label','Пароль');pl.append(p);
 hint.setAttribute('role','status');form.append(ul,pl,b,hint);
 let pending=false,until=0,timer=null;
 const update=()=>{if(!form.isConnected){clearTimeout(timer);return}const left=Math.max(0,Math.ceil((until-Date.now())/1000));b.disabled=pending||left>0;
  if(left){b.textContent='Повторить через '+left+' с';hint.textContent='Вход временно заблокирован после неверных попыток. Осталось '+left+' с.';note(hint.textContent);timer=setTimeout(update,250)}
  else{b.textContent='Войти';if(until){until=0;hint.textContent='Можно попробовать снова. Используйте пароль редактора, а не ключ GitHub.';note(hint.textContent)}}};
 form.onsubmit=async e=>{e.preventDefault();if(pending||Date.now()<until)return;pending=true;b.disabled=true;hint.textContent='Проверяем данные входа…';note(hint.textContent);
  try{await api('login',{owner:u.value.trim(),password:p.value});p.value='';await start()}
  catch(e){if(e.status===429){const n=Number(e.details?.retryAfter);until=Date.now()+1000*(Number.isFinite(n)&&n>0?Math.min(60,Math.ceil(n)):60)}
   else{hint.textContent=e.status===401?'Неверная учётная запись или пароль редактора. Проверьте конфигурацию дополнения HA. Ключ GitHub — отдельное поле.':e.message;note(hint.textContent)}}
  finally{pending=false;update()}};
 app.append(form);logout.hidden=true
}
async function start(){const previousStatus=status.textContent;try{profile=await api('profile');document.querySelector('#editor-mode').textContent=profile.liveMode?(profile.canSubmit?'Рабочая книга GitHub':'Рабочая книга GitHub · без ключа публикации'):'Режим черновиков · публикация отключена';logout.hidden=false;logout.onclick=async()=>{if(dirty||authorDirty){note(authorDirty?'Сохраните или отмените изменения авторского черновика перед выходом.':'Сначала сохраните черновик');return}await api('logout',{});state=null;closeAuthor();closeAuthor=()=>{};location.hash='';login()};await route();if(previousStatus&&status.textContent===previousStatus)note("Подключение к книге восстановлено")}catch(e){if(e.status===401){login();note('Войдите как владелец')}else{app.replaceChildren(el('p','Не удалось открыть редактор. Проверьте соединение.'),button('Повторить подключение',start));note(e.message)}}}
async function openAuthor(id){state=null;dirty=false;const stamp=routeStamp,result=await api('author/'+id);if(stamp!==routeStamp)return;if(result.confirmedId)window.history.replaceState(null,'','#/author/'+result.confirmedId);authorRoute=location.hash;closeAuthor=showAuthor(app,result,{api,note,error:e=>note(e.status===401?'Сессия истекла. Войдите в редактор в другой вкладке и повторите сохранение; текущие правки не закрывайте.':e.message),onDirty:v=>authorDirty=v,onConfirmed:realId=>{authorRoute='#/author/'+realId;window.history.replaceState(null,'',authorRoute)},onBack:()=>{location.hash=''},onLegacy:(realId=id)=>{location.hash='#/recipe/'+realId+'/ingredients'}})}
async function route(){if(authorDirty){window.history.replaceState(null,'',authorRoute);note('Сохраните черновик, отмените изменения или нажмите «Выйти без сохранения».');return}closeAuthor();closeAuthor=()=>{};routeStamp++;const author=location.hash.match(/^#\/author\/(\d+)$/);if(author){if(state?.invalid.size){note('Сначала примените или отмените незавершённый ввод');return}if(dirty)await flush();await openAuthor(Number(author[1]));return}if(state?.invalid.size){note('Сначала примените или отмените незавершённый ввод');return}if(dirty)await flush();const m=location.hash.match(/^#\/recipe\/(\d+)\/ingredients$/);if(m)await openRecipe(Number(m[1]));else await catalog()}
async function openAgentDraft(d){
 const query='branch='+encodeURIComponent(d.branch)+'&sha='+encodeURIComponent(d.sha),r=await api('agent-draft?'+query),recipe=r.recipe;
 app.replaceChildren(button('← К черновикам',()=>catalog()),el('h1',recipe.title),el('p','Черновик Гнома · ещё не опубликован','warning'));
 const image=(path,label)=>{const img=el('img');img.className='author-image';img.alt=label;img.loading='lazy';img.src='./api/agent-draft/image?'+query+'&path='+encodeURIComponent(path);return img};
 app.append(image(recipe.dishImage,'Готовое блюдо'),el('p',[recipe.category,recipe.yieldLabel,recipe.cookingTime,recipe.difficulty].join(' · ')));
 const ingredients=el('section');ingredients.append(el('h2','Ингредиенты'),image(recipe.ingredientImage,'Ингредиенты'));for(const row of recipe.ingredients){const item=el('div',row.name+' — '+row.quantity,'ingredient');if(row.image)item.prepend(image(row.image,row.name));ingredients.append(item)}app.append(ingredients);
 for(const group of recipe.stepGroups){const box=el('section');box.append(el('h2',group.title+(group.alternative?' · вариант':'')));for(const [i,st] of group.steps.entries()){box.append(el('h3',(i+1)+'. '+st.title),image(st.image,st.title),el('p',st.text));for(const timer of st.timers)box.append(el('p',timer.label+' · '+timer.minSeconds+(timer.maxSeconds!==timer.minSeconds?'–'+timer.maxSeconds:'')+' с','muted'));for(const a of st.advice)box.append(el('p',(a.type==='warning'?'Важно: ':'Совет Гнома: ')+a.text,'warning'))}app.append(box)}
 app.append(el('h2','Общий совет Гнома'),el('p',recipe.recipeTip));const full=el('details');full.append(el('summary','Полный рецепт и заметки'),el('pre',recipe.markdown));app.append(full);
 const publish=button('Опубликовать',async()=>{publish.disabled=true;note('Проверяю и публикую рецепт…');try{const result=await api('agent-draft/publish',{branch:d.branch,sha:d.sha});if(!result.published)throw Error('Публикация не подтверждена');activeView='all';await catalog();note('Рецепт опубликован · №'+result.id)}finally{publish.disabled=!r.canSubmit}},'primary');
 publish.disabled=!r.canSubmit;app.append(publish);
}
async function catalog(){state=null;app.replaceChildren();const title=el('h1','Книга рецептов'),q=el('input');q.placeholder='Номер, название или продукт';q.value=searchTerm;q.setAttribute('aria-label','Поиск рецептов');const list=el('section');const nav=el('nav');for(const [id,label] of [['all','Все'],['history','История изменений']])nav.append(button(label,()=>{activeView=id;refresh()}));if(profile?.publicationEnabled!==true){let createKey=null;const create=button('+ Новый рецепт',async()=>{create.disabled=true;try{createKey??=crypto.randomUUID();const r=await api('author/new',{key:createKey});createKey=null;location.hash='#/author/'+r.doc.id}finally{create.disabled=false}},'primary');nav.prepend(create)}if(profile?.liveMode){nav.append(button('Черновики Гнома',()=>{activeView='agent';refresh()}));nav.append(button('Обновить книгу из GitHub',async()=>{const r=await api('live-refresh',{});note('Актуальный каталог: '+r.count+' рецептов');await refresh()}));app.append(el('p','Рабочая книга GitHub','muted'))}app.append(title,q,nav,list);let serial=0;async function refresh(){const stamp=++serial;if(activeView==='agent'){const drafts=await api('agent-drafts');if(stamp!==serial)return;list.replaceChildren();if(!drafts.length)list.append(el('p','Нет новых черновиков Гнома'));for(const d of drafts){const b=button(d.title+' · '+(d.ready?'Черновик готов':'Ожидает проверки'),()=>openAgentDraft(d),'result');b.disabled=!d.ready;list.append(b)}return}if(activeView==='history'){const ops=await api('operations');if(stamp!==serial)return;list.replaceChildren(...ops.map(o=>button('#'+o.id+' · '+statusLabel(o.status,o.author)+' · '+o.created,()=>{location.hash=o.author?'#/author/'+o.id:'#/recipe/'+o.id+'/ingredients'} ,'result')));return}const result=await api('catalog?q='+encodeURIComponent(searchTerm));if(stamp!==serial)return;list.replaceChildren(...result.map(r=>{const b=button(String(r.id).padStart(3,'0')+' · '+r.title,()=>{location.hash=r.authorDraft?'#/author/'+r.id:'#/recipe/'+r.id+'/ingredients'},'result');if(r.status||r.authorDraft){b.append(el('div',r.status?.label||'Авторский черновик','muted'));if(r.status?.changes?.length)b.append(el('div',r.status.changes.slice(0,3).join(' · '),'muted'))}const img=el('img');img.src='./api/photo/'+r.id;img.alt=r.dishImage?'Фото блюда':'Иллюстрация шага';img.loading='lazy';img.className='thumb';img.onerror=()=>img.remove();b.prepend(img);if(r.hits.length&&searchTerm)b.append(el('div',r.hits.map(x=>x.name+' — '+x.quantity).join('; '),'muted'));return b}));if(!result.length)list.append(el('p','Ничего не найдено'))}q.oninput=()=>{searchTerm=q.value;activeView='all';refresh().catch(error)};await refresh()}
async function openRecipe(id){const c=await api('recipe/'+id);const d=c.draft;state={id,c,patch:d?.payload.patch||[],groups:d?.payload.groups||c.groups,restoreKey:d?.payload.restoreKey||null,...(d&&Object.hasOwn(d.payload,'ingredientChoices')?{ingredientChoices:d.payload.ingredientChoices}:c.recipe.ingredientChoices?{ingredientChoices:c.recipe.ingredientChoices}:{}),...(d&&Object.hasOwn(d.payload,'conditionalInstructions')?{conditionalInstructions:d.payload.conditionalInstructions}:c.recipe.conditionalInstructions?{conditionalInstructions:c.recipe.conditionalInstructions}:{}),revision:d?.revision||0,base:d?.base||c.base,undo:[],redo:[],selected:{},portions:c.recipe.basePortions||1,key:null,blocked:d?.blocked||null,invalid:new Set()};state.serverSnapshot=snapshot();if(state.restoreKey){const h=await api('recipe/'+id+'/history');state.restoreSnapshot=h.find(o=>o.key===state.restoreKey)?.previous}dirty=false;const pending=readPending();if(pending&&pending.base===state.base&&pending.revision===state.revision){Object.assign(state,pending.payload);dirty=true;version++;}renderRecipe();note(dirty?'Есть локальные неотправленные изменения':d?'Серверный черновик от '+d.updated:'Открыта версия книги');if(dirty)flush().catch(error);else if(pending)note('Есть неотправленная версия с другой ревизией; не перезаписываем автоматически')}
function snapshot(){return copy({patch:state.patch,groups:state.groups,restoreKey:state.restoreKey,...(Object.hasOwn(state,'ingredientChoices')?{ingredientChoices:state.ingredientChoices}:{}),...(Object.hasOwn(state,'conditionalInstructions')?{conditionalInstructions:state.conditionalInstructions}:{})})}
const pendingKey=()=> 'red01-pending:'+profile?.owner+':'+state?.id;
function readPending(){try{return JSON.parse(sessionStorage.getItem(pendingKey())||'null')}catch{return null}}
function storePending(){try{sessionStorage.setItem(pendingKey(),JSON.stringify({base:state.base,revision:state.revision,payload:snapshot()}))}catch{}}
function clearPending(){try{sessionStorage.removeItem(pendingKey())}catch{}}
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function restoreSnapshot(p){delete state.ingredientChoices;delete state.conditionalInstructions;Object.assign(state,p)}
function mutate(fn){state.undo.push(snapshot());state.redo=[];fn();state.restoreKey=null;state.restoreSnapshot=null;changed()}
function changed(){dirty=true;version++;state.key=null;state.blocked=null;storePending();note('Есть несохранённые изменения');clearTimeout(saveTimer);saveTimer=setTimeout(()=>flush().catch(error),650);refreshPreview()}
async function flush(){if(state?.invalid.size)throw Error('Исправьте количество или название перед сохранением');if(!dirty||!state)return;if(saving){await saving;if(dirty)return flush();return}const s=state,v=version,p={base:s.base,revision:s.revision,...snapshot()};note('Сохраняю…');saving=api('recipe/'+s.id+'/draft',p).then(d=>{s.revision=d.revision;s.serverSnapshot=copy(d.payload);if(v===version&&state===s)s.blocked=d.blocked||null;if(v===version&&state===s){dirty=false;clearPending()}else if(state===s)storePending();note('Черновик сохранён: '+new Date(d.updated).toLocaleTimeString()+' · Сохранено в черновике. В приложении пока не изменено.');if(state===s)refreshPublish()}).catch(e=>{note('Черновик не сохранён: '+e.message);throw e}).finally(()=>saving=null);await saving}
function showConflict(e){
  if(!state)return;
  document.querySelector('#conflict')?.remove();
  const box=el('section',undefined,'warning');box.id='conflict';box.append(el('h2','Конфликт версий'));
  app.prepend(box);
  const remote=e.details?.draft;
  if(!remote||remote.base!==state.base||state.restoreKey||remote.payload.restoreKey||Object.hasOwn(remote.payload,'ingredientChoices')||Object.hasOwn(state,'ingredientChoices')||Object.hasOwn(remote.payload,'conditionalInstructions')||Object.hasOwn(state,'conditionalInstructions')){
    const c=e.details?.current;
    box.append(el('p','Версия книги изменилась. Автоматическая замена заблокирована. Ваши неподтверждённые правки сохранены в этой вкладке.'));
    if(c){const original=el('pre',JSON.stringify({было:state.c.recipe.title,сейчас:c.recipe.title,вашиПравки:snapshot()},null,2));box.append(original)}
    box.append(button('Сравнить с текущей книгой в новой вкладке',()=>{window.open(location.href,'_blank','noopener')}));
    return;
  }
  const key=p=>p.kind==='row'?'row:'+p.index:'step:'+p.id;
  const before=state.serverSnapshot||{patch:[],groups:state.c.groups},mine=snapshot(),theirs=remote.payload;
  const maps=[before,mine,theirs].map(x=>new Map((x.patch||[]).map(p=>[key(p),p])));
  const keys=new Set(maps.flatMap(m=>[...m.keys()])),merged=[],decisions=[];
  const describe=p=>p?(p.kind==='row'?p.name+' — '+p.quantity:p.text):'Без правки';
  for(const k of keys){
    const [b,m,t]=maps.map(x=>x.get(k));
    if(eq(m,t)||eq(t,b)){if(m)merged.push(m);continue}
    if(eq(m,b)){if(t)merged.push(t);continue}
    const item=el('section');item.append(el('strong',k),el('p','Было: '+describe(b)),el('p','Сейчас: '+describe(t)),el('p','Ваш вариант: '+describe(m)));
    const select=el('select');for(const [v,label] of [['','Выберите вариант'],['server','Серверный'],['mine','Мой']]){const opt=el('option',label);opt.value=v;select.append(opt)}item.append(select);box.append(item);decisions.push({select,m,t});
  }
  let mergedGroups=eq(mine.groups,before.groups)?theirs.groups:mine.groups,groupSelect=null;
  if(!eq(mine.groups,theirs.groups)&&!eq(mine.groups,before.groups)&&!eq(theirs.groups,before.groups)){
    box.append(el('p','Группы выбора изменены в обеих вкладках: '+JSON.stringify(theirs.groups)+' / '+JSON.stringify(mine.groups)));
    groupSelect=el('select');for(const [v,label] of [['','Выберите группы'],['server','Серверные'],['mine','Мои']]){const o=el('option',label);o.value=v;groupSelect.append(o)}box.append(groupSelect)
  }
  box.append(button('Применить выбранные изменения',async()=>{
    if(decisions.some(x=>!x.select.value)||groupSelect&&!groupSelect.value){note('Выберите вариант каждого конфликта');return}
    const patches=[...merged];for(const d of decisions){const p=d.select.value==='mine'?d.m:d.t;if(p)patches.push(p)}
    if(groupSelect)mergedGroups=groupSelect.value==='mine'?mine.groups:theirs.groups;
    state.patch=patches;state.groups=mergedGroups;state.revision=remote.revision;state.serverSnapshot=copy(theirs);state.selected={};changed();renderRecipe();await flush();
  },'primary'));
}
function updatePatch(p){const i=state.patch.findIndex(x=>x.kind===p.kind&&(p.kind==='row'?x.index===p.index:x.id===p.id));if(i>=0)state.patch[i]=p;else state.patch.push(p);state.patch=state.patch.filter(x=>x.kind==='row'?x.name!==x.oldName||x.quantity!==x.oldQuantity:x.text!==x.oldText)}
function blockedReason(){
  if(!state)return null;
  if(profile?.publicationEnabled!==true)return 'Публикация выключена. Сохранение черновика не изменяет книгу.';
  if(state.invalid.size)return 'Исправьте выделенные поля';
  return choiceBlock(state.c.groups,state.groups,state.patch)||state.blocked;
}
function refreshPublish(){
  const b=document.querySelector('#publish'),warning=document.querySelector('#publication-warning');
  if(!state)return;
  const reason=blockedReason();
  if(b)b.disabled=!!state.publishing||!!reason||(!state.patch.length&&eq(state.groups,state.c.groups)&&!state.restoreKey);
  if(warning){warning.hidden=!reason;warning.textContent=reason||''}
}
function refreshPreview(){refreshPublish();const panel=document.querySelector('#preview');if(!panel||!state)return;panel.replaceChildren(el('h2','Как в тестовом клиенте'));try{const r=state.restoreKey&&state.restoreSnapshot?state.restoreSnapshot.recipe:draftRecipe(state.c.recipe,state.patch);const portions=el('input');portions.type='number';portions.min=1;portions.max=100;portions.value=state.portions;portions.onchange=()=>{state.portions=Math.max(1,Math.min(100,+portions.value||1));refreshPreview()};const l=el('label','Порции');l.append(portions);panel.append(l);for(const g of state.ingredientChoices?[]:state.groups){const box=el('section');box.append(el('h3',g.mode==='optional'?'Можно добавить':'Выбрать один'));const options=g.indices.map(i=>rows(r).find(x=>x.index===i));for(const row of options){if(!row)continue;const lab=el('label',row.name+' — '+row.quantity),ch=el('input');ch.type=g.mode==='optional'?'checkbox':'radio';ch.name=g.id;ch.checked=(Object.hasOwn(state.selected,g.id)?state.selected[g.id]:g.mode==='one'?g.indices[0]:null)===row.index;ch.onchange=()=>{state.selected[g.id]=ch.checked?row.index:null;refreshPreview()};lab.prepend(ch);box.append(lab)}panel.append(box)}panel.append(el('h3','Покупки'));for(const x of state.ingredientChoices?[]:preview(r,state.groups,state.selected,state.portions))panel.append(el('div',x.name+' — '+x.quantity));panel.append(el('h3','Связанные шаги'));for(const s of stepList(r))if(!state.ingredientChoices)panel.append(el('p',s.title+': '+s.text));appendWirePreview(panel,state);if(state.groups.length)panel.append(el('p','Предпросмотр модели выбора. Изменения групп не публикуются до отдельного согласования формата Android/PWA.','warning'))}catch(e){panel.append(el('p',e.message,'warning'))}}
function renderRecipe(){const s=state,r=s.c.recipe;app.replaceChildren();app.append(button('← К книге',async()=>{await flush();location.hash=''}),el('h1',String(r.id).padStart(3,'0')+' · '+r.title),el('p',profile?.liveMode?'Актуальная книга GitHub. Для публикации откройте полный редактор.':'Тестовая копия. Реальная книга не изменяется.','warning'));const layout=el('div',undefined,'layout'),form=el('section'),panel=el('section');panel.id='preview';if(profile?.publicationEnabled!==true)app.append(button('Полный редактор: название, советы, шаги и фото',async()=>{if(s.invalid.size){note('Сначала исправьте поля');return}await flush();location.hash='#/author/'+s.id},'primary'));form.append(el('h2','Ингредиенты'));
for(const row of rows(r)){
  const box=el('div',undefined,'ingredient'),inputs=el('div',undefined,'ingredients'),existing=s.patch.find(x=>x.kind==='row'&&x.index===row.index);
  let name=existing?.name??row.name,quantity=existing?.quantity??row.quantity,parts=quantityParts(quantity);
  const mark=(key,valid)=>{if(valid)s.invalid.delete(key);else s.invalid.add(key);refreshPublish()};
  const save=()=>mutate(()=>updatePatch({kind:'row',index:row.index,oldName:row.name,oldQuantity:row.quantity,name,quantity}));
  const n=field(row.group+' · Название',name,v=>{if(!v.trim()||/[\r\n|<>\\]/.test(v)){mark('name-'+row.index,false);return}name=v;mark('name-'+row.index,true);save()});
  const amount=field(parts.complex?'Количество / составная мера':'Количество или диапазон',parts.amount,v=>{parts.amount=v;setQuantity()});
  const unitLabel=el('label','Единица'),unit=el('select');unit.setAttribute('aria-label','Единица');
  for(const u of ['',...quantityUnits]){const opt=el('option',u||'—');opt.value=u;unit.append(opt)}unit.value=parts.unit;unit.disabled=parts.complex;unit.onchange=()=>{parts.unit=unit.value;setQuantity()};unitLabel.append(unit);
  const tasteLabel=el('label','По вкусу'),taste=el('input');taste.type='checkbox';taste.checked=parts.taste;taste.disabled=parts.complex;taste.onchange=()=>{parts.taste=taste.checked;setQuantity()};tasteLabel.prepend(taste);
  function setQuantity(){
    try{quantity=quantityText(parts);amount.querySelector('input').removeAttribute('aria-invalid');mark('qty-'+row.index,true);save()}
    catch(e){amount.querySelector('input').setAttribute('aria-invalid','true');mark('qty-'+row.index,false);note(e.message)}
  }
  inputs.append(n,amount,unitLabel,tasteLabel);box.append(inputs);
  if(parts.complex)box.append(el('p','Составная мера сохранена текстом; автоматическое масштабирование не применяется.','muted'));
  const icon=iconFor(name);box.append(el('p',icon?'Иконка: '+icon.split('/').pop()+' · справочник Android':'Иконка: сопоставление не подтверждено','muted'));
  const group=s.groups.find(g=>g.indices.includes(row.index)),choices=el('div',undefined,'choice-editor'),groupLabel=el('label','Режим продукта'),mode=el('select');mode.setAttribute('aria-label','Режим продукта');
  const options=[['common','В общем списке'],['optional','Можно добавить'],['new-one','Выбрать один — новая группа'],...s.groups.filter(g=>g.mode==='one').map(g=>['group:'+g.id,'В существующую группу: '+g.indices.map(i=>rows(r).find(x=>x.index===i)?.name||i).join(' / ')])];
  for(const [v,label] of options){const o=el('option',label);o.value=v;mode.append(o)}
  mode.value=group?(group.mode==='optional'?'optional':'group:'+group.id):'common';groupLabel.append(mode);
  const otherLabel=el('label','Второй продукт'),other=el('select');other.setAttribute('aria-label','Второй продукт');
  for(const x of rows(r).filter(x=>x.index!==row.index)){const o=el('option',x.name);o.value=String(x.index);other.append(o)}otherLabel.append(other);otherLabel.hidden=true;
  mode.onchange=()=>otherLabel.hidden=mode.value!=='new-one';
  const removeLabel=el('label','Убрать пометку «(по желанию)» из названия'),remove=el('input');remove.type='checkbox';removeLabel.prepend(remove);removeLabel.hidden=!/\(по желанию\)/i.test(name);
  choices.append(groupLabel,otherLabel,removeLabel,button('Применить режим продукта',()=>{
    if(s.invalid.size){note('Сначала исправьте поля');return}
    if(s.ingredientChoices){note('Группы с постоянными ID редактируются в разделе вариантов; смена состава требует миграции.');return}
    const target=mode.value==='common'?null:mode.value==='optional'?{mode:'optional'}:mode.value==='new-one'?{mode:'one',other:Number(other.value)}:{id:mode.value.slice(6)};
    const next=moveChoice(s.groups,row.index,target);
    mutate(()=>{s.groups=next;s.selected={};if(target&&remove.checked){name=name.replace(/\s*\(по желанию\)/i,'');updatePatch({kind:'row',index:row.index,oldName:row.name,oldQuantity:row.quantity,name,quantity})}});renderRecipe()
  }));
  box.append(choices,button('Найти связанные шаги',()=>showRelated(row.index),'related-button'));form.append(box)
}
form.append(el('h2','Связанные шаги'));
const related=el('section');related.id='related';related.append(el('p','Выберите ингредиент и нажмите «Найти связанные шаги» или откройте любой шаг вручную.','muted'));
form.append(related);
function showRelated(index){
  const row=rows(r).find(x=>x.index===index),change=s.patch.find(x=>x.kind==='row'&&x.index===index);
  const candidates=row?linkedSteps(r,row,{aliases:aliasesFor(row.name),newName:change?.name||''}):stepList(r).map(x=>({...x,match:'manual'}));
  related.replaceChildren(el('h3',row?'Связанные шаги: '+row.name:'Все шаги'));
  const matching=candidates.filter(x=>x.match!=='manual');
  related.append(el('p',matching.length?'Найдены кандидаты: '+matching.length+'. Проверьте смысл и выберите нужный шаг.':'Совпадений нет. Выберите шаг вручную — текст не изменяется автоматически.','muted'));
  for(const step of candidates){
    const labels={structure:'структурная связь',name:'совпадение названия',partial:'частичное совпадение',manual:'ручной выбор'};
    const b=button(step.group+' · '+step.title+' — '+labels[step.match],()=>editStep(step));
    b.className='result';related.append(b)
  }
  related.scrollIntoView({block:'start'});
}
function editStep(step){
  const box=el('section');box.append(el('h3',step.group+' · '+step.title),el('strong','Было'),el('p',step.text));
  const existing=s.patch.find(x=>x.kind==='step'&&x.id===step.id),label=el('label','Будет'),input=el('textarea');input.value=existing?.text??step.text;label.append(input);box.append(label);
  const others=stepList(r).filter(x=>x.id!==step.id&&x.text===step.text);
  const ambiguous=step.mirrors.length!==1||others.length>0;
  let selected=existing?.mirrorIndices??(ambiguous?[]:step.mirrors);
  if(ambiguous){
    box.append(el('p','Синхронная копия неоднозначна. Можно сохранить предложение только в черновике. Независимые формулировки не заменяются автоматически.','warning'));
    const ml=el('label','Копия Markdown'),sel=el('select');const none=el('option','Только выбранный шаг');none.value='';sel.append(none);
    for(const i of step.mirrors){const o=el('option','Строка '+(i+1)+' · '+r.markdown.split('\n')[i]);o.value=String(i);sel.append(o)}sel.value=selected.length?String(selected[0]):'';sel.onchange=()=>selected=sel.value===''?[]:[Number(sel.value)];ml.append(sel);box.append(ml)
  }else box.append(el('p','Синхронная копия Markdown: строка '+(step.mirrors[0]+1)+'. Будет изменена вместе с выбранным шагом.','muted'));
  box.append(button('Подтвердить изменение текста',()=>{if(!input.value.trim()){note('Введите текст');return}mutate(()=>updatePatch({kind:'step',id:step.id,oldText:step.text,text:input.value,mirrorIndices:selected}));box.remove();note('Изменение шага подтверждено; сохранение черновика')},'primary'),button('Не менять',()=>box.remove()));
  related.append(box);box.scrollIntoView({block:'start'})
}
form.append(button('Выбрать любой шаг вручную',()=>showRelated(null)));if(profile?.publicationEnabled!==true)renderVariantForm(form,s,{mutate,render:renderRecipe,note});
const actions=el('div',undefined,'actions');actions.append(button('Отменить действие',()=>{if(s.invalid.size){note('Сначала отмените незавершённый ввод');return}if(!s.undo.length)return;s.redo.push(snapshot());restoreSnapshot(s.undo.pop());s.selected={};changed();renderRecipe()}),button('Вернуть',()=>{if(s.invalid.size){note('Сначала отмените незавершённый ввод');return}if(!s.redo.length)return;s.undo.push(snapshot());restoreSnapshot(s.redo.pop());s.selected={};changed();renderRecipe()}),button('Посмотреть изменения',()=>{const d=el('pre',JSON.stringify(snapshot(),null,2));form.append(d)}),button(profile?.publicationEnabled===true?'Сохранить и опубликовать':'Публикация выключена',async()=>{if(s.publishing||blockedReason())return;s.publishing=true;try{await flush();s.key??=crypto.randomUUID();const o=await api('recipe/'+s.id+'/publish',{revision:s.revision,key:s.key});note('Принято сервером. Можно закрыть страницу. '+o.key);await history()}finally{s.publishing=false;refreshPublish()}},'primary'));const warning=el('p',undefined,'warning');warning.id='publication-warning';warning.hidden=true;form.append(warning,button('Сохранить черновик',async()=>{await flush()}),actions);actions.lastElementChild.id='publish';layout.append(form,panel);app.append(layout);const hist=el('section');hist.id='history';app.append(hist);refreshPreview();history().catch(error)}
async function history(){const s=state;if(!s)return;const ops=await api('recipe/'+s.id+'/history');if(s!==state)return;const h=document.querySelector('#history');if(!h)return;h.replaceChildren(el('h2','История'));for(const o of ops){const box=el('div',o.created+' · '+statusLabel(o.status)+(o.error?' · '+o.error:''));if(o.status==='published')box.append(button('Восстановить эту версию',async()=>{
    if(dirty||s.invalid.size){note('Сначала сохраните или отмените текущие правки');return}
    const latest=await api('recipe/'+s.id);
    if(state!==s)return;
    if(latest.draft){note('Сначала разрешите существующий черновик; восстановление не перезаписывает его');return}
    // Reload the authoritative base before opening an independent restoration draft.
    await openRecipe(s.id);
    const fresh=state;
    fresh.undo.push(snapshot());fresh.redo=[];fresh.patch=[];fresh.restoreKey=o.key;fresh.restoreSnapshot=o.previous;fresh.groups=copy(o.previous.groups);fresh.selected={};changed();renderRecipe();
    note('Подготовлено восстановление; сохраните и опубликуйте')
  }));if(profile?.publicationEnabled===true&&['partial','error'].includes(o.status))box.append(button(o.status==='partial'?'Повторить манифест':'Повторить проверку',async()=>{await api('recipe/'+s.id+'/retry',{key:o.key});await history()}));h.append(box)}}
window.addEventListener('offline',()=>{if(dirty)note('Нет связи. Черновик ещё не сохранён на сервере.')});window.addEventListener('online',()=>{if(dirty)flush().catch(error)});window.addEventListener('hashchange',()=>route().catch(error));window.addEventListener('beforeunload',e=>{if(dirty||authorDirty||state?.invalid.size){e.preventDefault();e.returnValue=''}});setInterval(()=>{if(state)history().catch(()=>{})},4000);start();
