'use strict';
const BASE='https://xekbzeeiohkuboxveezn.supabase.co';
const KEY='sb_publishable_35ANz4qnpr5UTEhANCrF8A_gy8_hOTs';
const stages={received:'В очереди',review:'В работе',needs_info:'На уточнении',ready:'Готовы к публикации',completed:'Завершённые'};
const names={received:'Получен',review:'В работе',needs_info:'На уточнении',published:'Опубликован',rejected:'Отклонён',withdrawn:'Отозван',begin:'Взят в работу',save_draft:'Черновик сохранён',mark_ready:'Готов к публикации',reject:'Отклонён',publish_family:'Опубликован только семье'};
const $=id=>document.getElementById(id);
let token=null,stage='received',offset=0,selected=null,dirty=false,busy=false;
function el(tag,text,cls){const node=document.createElement(tag);if(text!=null)node.textContent=String(text);if(cls)node.className=cls;return node;}
function notice(text,error=false){$('notice').textContent=text;$('notice').className=error?'notice-error':'';}
function date(value){const d=new Date(value);return Number.isNaN(d.getTime())?'':d.toLocaleString('ru-RU');}
function discard(){return !dirty||confirm('Несохранённые изменения черновика будут потеряны. Продолжить?');}
function button(label,fn,cls){const b=el('button',label,cls);b.type='button';b.onclick=fn;return b;}
function visibility(item){return item.visibility==='family'?'Только семье · НЕ ПУБЛИКОВАТЬ в GitHub':'Для общего каталога';}
async function request(path,data,access=token){
 const headers={'apikey':KEY,'Content-Type':'application/json','Accept':'application/json'};if(access)headers.Authorization='Bearer '+access;
 const r=await fetch(BASE+path,{method:'POST',headers,body:JSON.stringify(data),cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
 if(!r.ok){const e=new Error(r.status===401?'Сессия истекла или данные входа неверны.':r.status===403?'Редакторский доступ не предоставлен.':r.status===404?'API панели ещё не подключён.':'Сервер отклонил запрос ('+r.status+').');e.status=r.status;throw e;}const raw=await r.text();return raw?JSON.parse(raw):null;
}
function rpc(name,data={}){if(!token)throw Error('Войдите в аккаунт.');return request('/rest/v1/rpc/chef_workshop_'+name,data);}
function clearSession(){token=null;selected=null;dirty=false;offset=0;stage='received';$('workspace').hidden=true;$('login').hidden=false;$('logout').hidden=true;$('queue').replaceChildren();$('detail').replaceChildren(el('p','Выберите заявку.'));$('stages').replaceChildren();}
async function guard(fn){if(busy)return;busy=true;try{await fn();}catch(e){if(e.status===401||e.status===403)clearSession();notice(e.message||'Ошибка соединения',true);}finally{busy=false;}}
$('loginForm').onsubmit=e=>{e.preventDefault();guard(async()=>{
 notice('Вход…');const password=$('password').value;$('password').value='';
 const a=await request('/auth/v1/token?grant_type=password',{email:$('email').value.trim(),password},null);
 if(!a.access_token)throw Error('Не удалось получить сессию.');token=a.access_token;
 try{await load();}catch(e){clearSession();throw e;}
 $('login').hidden=true;$('workspace').hidden=false;$('logout').hidden=false;
});};
$('logout').onclick=()=>{if(!discard())return;guard(async()=>{try{if(token)await request('/auth/v1/logout?scope=local',{});}finally{clearSession();notice('Вы вышли из панели.');}});};
function move(nextStage,nextOffset){if(!discard())return;guard(async()=>{stage=nextStage;offset=nextOffset;selected=null;dirty=false;$('detail').replaceChildren(el('p','Выберите заявку из списка.'));await load();});}
$('refresh').onclick=()=>move(stage,offset);
$('previous').onclick=()=>move(stage,Math.max(0,offset-40));
$('next').onclick=()=>move(stage,offset+40);
async function load(){
 const r=await rpc('panel',{p_stage:stage,p_offset:offset});if(!r.counts||!Array.isArray(r.items))throw Error('Неверный ответ панели.');
 $('stages').replaceChildren(...Object.entries(stages).map(([key,title])=>{const b=button('',()=>move(key,0),'stage'+(stage===key?' active':''));b.append(el('strong',r.counts[key]??0),el('span',title));return b;}));
 $('stageTitle').textContent=stages[stage];$('queue').replaceChildren();$('previous').disabled=offset===0;$('next').disabled=r.items.length<40;
 if(!r.items.length)$('queue').append(el('p','В этом разделе пока нет заявок.'));
 for(const item of r.items){const b=button('',()=>{if(discard())guard(()=>open(item.id));},'queue-item'+(selected===item.id?' selected':''));b.append(el('strong',item.title),el('span',item.author_name+' · '+date(item.created_at),'meta'),el('span',visibility(item),'meta'));$('queue').append(b);}
 notice('Данные обновлены.');
}
function section(root,title,text){const s=el('section',null,'section');s.append(el('h3',title),el('div',text||'—','source'));root.append(s);return s;}
async function open(id){
 const r=await rpc('panel',{p_id:id});const item=r.items?.[0];if(!item||item.id!==id)throw Error('Заявка недоступна.');
 selected=id;dirty=false;const root=$('detail');root.replaceChildren(el('h2',item.title),el('p',item.author_name+' · '+date(item.created_at),'meta'),el('p',visibility(item),'meta'),el('p',stages[item.stage]+' · '+(names[item.status]||item.status)));
 section(root,'Исходные ингредиенты',item.ingredients);section(root,'Исходное приготовление',item.preparation);if(item.details)section(root,'Дополнительные сведения',item.details);
 if(item.photo&&/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(item.photo)&&item.photo.length<=200000){const img=el('img',null,'photo');img.src='data:image/jpeg;base64,'+item.photo;img.alt='Фотография автора';root.append(img);}
 section(root,'Имя для публикации',item.credit||'Без указания имени');
 if(item.editor_message)section(root,'Последнее сообщение автору',item.editor_message);
 const draftSection=el('section',null,'section');draftSection.append(el('h3','Редакторский черновик'),el('p','Исходный рецепт не изменяется. Черновик хранится в закрытой базе.'));
 const draft=el('textarea',null,'editor');draft.value=item.draft||'';draft.maxLength=100000;draft.setAttribute('aria-label','Редакторский черновик');draft.oninput=()=>dirty=true;draftSection.append(draft);root.append(draftSection);
 const msgLabel=el('label','Сообщение автору (для уточнения или отказа)');const msg=el('textarea');msg.maxLength=10000;msgLabel.append(msg);
 const actions=el('div',null,'actions');
 function act(action,label,cls){actions.append(button(label,()=>guard(async()=>{
  if(action==='reject'&&!confirm('Отклонить заявку? Это завершит её обработку.'))return;
  if(['needs_info','reject'].includes(action)&&!msg.value.trim()){notice('Введите сообщение автору.',true);return;}
  if(action==='mark_ready'&&!draft.value.trim()){notice('Сначала подготовьте черновик.',true);return;}
  const ok=await rpc('panel_action',{p_id:id,p_expected_updated:item.updated_at,p_action:action,p_message:msg.value,p_draft:draft.value});
  if(ok!==true){notice('Заявка изменилась или недоступна. Скопируйте несохранённый черновик перед обновлением.',true);return;}
  dirty=false;await load();await open(id);notice('Изменения сохранены.');
 }),cls));}
 if(item.stage!=='completed'){
  root.append(msgLabel);
  if(item.stage!=='review')act('begin',item.stage==='ready'?'Вернуть в работу':'Взять в работу','primary');
  if(item.stage==='review'){act('save_draft','Сохранить черновик','primary');act('mark_ready','Готов к публикации');}
  act('needs_info','Запросить уточнение');act('reject','Отклонить','danger');
  root.append(actions);
 }else draft.readOnly=true;
 if(item.stage==='ready'&&item.visibility==='family'){
  const publish=el('section',null,'section');
  publish.append(el('h3','Публикация только семье'),el('p','Импортируйте проверенный JSON-комплект готового рецепта с иллюстрациями JPEG. Он будет передан прямо в закрытое хранилище, без GitHub.'));
  const file=el('input');file.type='file';file.accept='.json,application/json';publish.append(file);
  const agree=el('label');const checkbox=el('input');checkbox.type='checkbox';agree.append(checkbox,document.createTextNode(' Проверены текст, количества, шаги, таймеры, иллюстрации и семейная видимость'));publish.append(agree);
  publish.append(button('Опубликовать только семье',()=>guard(async()=>{
   if(!checkbox.checked||!file.files?.[0]){notice('Выберите комплект и подтвердите проверку.',true);return;}
   if(dirty){notice('Сначала сохраните черновик и снова отметьте готовность.',true);return;}
   if(file.files[0].size>6200000){notice('Комплект превышает 6,2 МБ.',true);return;}
   let pack;try{pack=JSON.parse(await file.files[0].text());}catch{notice('Некорректный JSON.',true);return;}
   if(!confirm('Опубликовать «'+item.title+'» ТОЛЬКО для этой семьи? Материал не будет добавлен в общий каталог.'))return;
   const ok=await rpc('publish_family',{p_id:id,p_expected_updated:item.updated_at,p_package:pack});
   if(ok!==true){notice('Заявка изменилась или публикация запрещена.',true);return;}
   file.value='';dirty=false;stage='completed';offset=0;await load();await open(id);notice('Рецепт опубликован в закрытом семейном каталоге.');
  }),'primary'));root.append(publish);
 }else if(item.stage==='ready')root.append(el('p','Публичная публикация: требуется отдельная проверка канонического каталога и подтверждение выпуска. Автоматическая публикация отключена.','meta'));
 const history=el('section',null,'section');history.append(el('h3','История обработки'));for(const event of item.events||[])history.append(el('p',date(event.created_at)+' · '+(names[event.action]||event.action)+(event.message?' — '+event.message:'')));if(!item.events?.length)history.append(el('p','Действий пока нет.'));root.append(history);
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
