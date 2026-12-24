'use strict';
const $=s=>document.querySelector(s), main=$('#main'), dlg=$('#dialog'), dc=$('#dialog-content');
const BASE='https://xekbzeeiohkuboxveezn.supabase.co', KEY='sb_publishable_35ANz4qnpr5UTEhANCrF8A_gy8_hOTs';
let recipes=[],photos=new Map(),page='home',session=null,sessionLogoutMarker=null,family=null,activeRecipe=null,query='',category='',busy=false,toastTimer,photoLoaded=false,photoLoading=false;
const timers=new Map(); // Projection of the durable owner state; no persisted data in history.
let cookStore,cookState=ChefCooking.fresh(),cookRefreshing=false,cookAccountEpoch=0,accountSwitching=false,cookSignature='',cookStorageWarning='';
let homePage=0,homeDate=0,homeOrderDay=0,homeOrder=[],homeInbox=null,familyGeneration=0,homeTimerSignature='';
const BOOK_CHECK_INTERVAL_MS=30000;
let bookState='cached',pendingRecipe=null,bookMessage='',bookPaintPending=false;
let store,router,ready=false,syncing=false,privateRecipe=null,privateReturn=null;
const windows=[];
// Existing public production origin and key; other origins remain isolated.
// The local QA stand may supply its own synthetic key, never a production credential.
function localFamilyConfig(){
 const key=document.querySelector('meta[name="chef-family-qa-key"]')?.content;
 if(location.origin==='https://marilenkusha.github.io'&&['/GNOME-Recipes/chef/','/GNOME-Recipes/chef/index.html'].includes(location.pathname))return {origin:BASE,apikey:KEY};
 return key&&['127.0.0.1','localhost','[::1]'].includes(location.hostname)?{origin:location.origin,apikey:key}:null;
}
const FC=ChefFamilyCooking;
const emptyFamilyData=()=>({progress:[],plan:[],shopping:[]});
let familyVault=new Map(),familyCook=ChefCooking.fresh(),familyContextKey=null,familyEpoch=0,familyQueue=Promise.resolve(),familyRefreshTicket=0;
function selectedFamily(){const s=familyState.snapshot();return session&&s.status==='ready'&&s.account===session.user.id?s.selected?.id:null}
function familyAllowed(ref,epoch=familyEpoch){return FC.ref(ref)&&epoch===familyEpoch&&selectedFamily()===ref.family}
function lockFamily(){
 const sensitive=familyVault.size>0||!!privateRecipe?.familyRef||!!activeRecipe?.familyRef;
 familyEpoch++;familyRefreshTicket++;familyVault.clear();familyCook=ChefCooking.fresh();familyContextKey=null;
 if(privateRecipe?.familyRef){privateRecipe=null;privateReturn=null}
 if(activeRecipe?.familyRef)activeRecipe=null;
 if(sensitive&&dlg.open)restoreWindows(0);
 if(cookStore)applyCookingState();
}
function updateFamilyContext(s){
 const k=s.status==='ready'&&s.account===session?.user?.id&&s.selected? [s.account,s.epoch,s.selectionEpoch,s.selected.id].join(':'):null;
 if(k!==familyContextKey){lockFamily();familyContextKey=k}
}
function familyData(){return read('family-data',emptyFamilyData())}
async function familyWrite(fn){
 const owner=store.owner,epoch=familyEpoch;
 const task=familyQueue.then(async()=>{
  if(store.owner!==owner||epoch!==familyEpoch||!selectedFamily())return false;
  const data=familyData();fn(data);if(!FC.validData(data))throw Error('Не удалось сохранить семейные данные.');
  return await save('family-data',data)
 });familyQueue=task.catch(()=>{});return task
}
async function familyFetch(ref,epoch=familyEpoch){
 if(!familyAllowed(ref,epoch))throw Error('Доступ к семье изменился.');
 const rows=await familyApi.request('/rest/v1/chef_shared_recipes?select=id,recipe&id=eq.'+ref.id+'&family_id=eq.'+ref.family);
 if(!familyAllowed(ref,epoch))throw Error('Доступ к семье изменился.');
 if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==ref.id){familyVault.delete(FC.key(ref));return null}
 const r=FC.normalize(rows[0],ref.family);familyVault.set(FC.key(ref),r);return r
}
async function openFamily(ref){
 try{const r=await familyFetch(ref);if(!r){toast('Рецепт недоступен.');return}openRecipe(r)}catch{toast('Не удалось подтвердить доступ к рецепту.')}
}
async function hydrateFamily(){
 const id=selectedFamily();if(!id)return;
 const epoch=familyEpoch,ticket=++familyRefreshTicket,d=familyData(),revision=familyCook.rev;
 const refs=new Map([...d.progress,...d.plan,...d.shopping].filter(x=>x.ref.family===id).map(x=>[FC.key(x.ref),x.ref]));
 for(const r of familyVault.values())if(r.familyRef.family===id)refs.set(FC.key(r.familyRef),r.familyRef);
 try{
  const loaded=await Promise.all([...refs.values()].map(async ref=>({ref,r:await familyFetch(ref,epoch)})));
  if(epoch!==familyEpoch||ticket!==familyRefreshTicket)return;
  const available=new Map(loaded.filter(x=>x.r).map(x=>[FC.key(x.ref),x.r]));
  const sessions=[],timers=[];
  for(const p of d.progress){
   const r=available.get(FC.key(p.ref));if(!r)continue;
   const version=await ChefBook.digest('SHA-256',new TextEncoder().encode(JSON.stringify(r)));
   if(epoch!==familyEpoch||ticket!==familyRefreshTicket)return;
   try{const restored=FC.restore(p,r,version);sessions.push(restored.s);timers.push(...restored.timers)}catch{}
  }
  if(epoch!==familyEpoch||ticket!==familyRefreshTicket)return;
  if(familyCook.rev!==revision)return;
  const missing=[...refs.keys()].some(k=>!available.has(k));if(missing&&dlg.open)restoreWindows(0);
  familyCook={schema:1,rev:familyCook.rev+1,sessions,timers,quarantine:[]};
  if(privateRecipe?.familyRef&&!available.has(FC.key(privateRecipe.familyRef))){privateRecipe=null;activeRecipe=null;if(dlg.open)restoreWindows(0)}
  if(activeRecipe?.familyRef&&!available.has(FC.key(activeRecipe.familyRef)))activeRecipe=null;
  applyCookingState();if(ready&&!dlg.open&&!familyUI.isOpen()&&(['plan','shopping','cookRun','cooking','timers','home'].includes(page)||privateRecipe))redraw()
 }catch{
  if(epoch===familyEpoch&&ticket===familyRefreshTicket){lockFamily();if(ready)redraw()}
 }
}
function privateCommand(c){
 if(c.type==='start')return !!c.value?.recipe?.familyRef;
 if(c.type==='claim')return familyCook.timers.some(t=>ChefCooking.status(t)==='done'&&!t.notified);
 if(c.type==='timer')return familyCook.sessions.some(s=>s.run===c.session);
 if(['step','product','finish'].includes(c.type))return familyCook.sessions.some(s=>s.run===c.session);
 return familyCook.timers.some(t=>t.run===c.run)
}
async function familyChange(c){
 const epoch=familyEpoch,id=selectedFamily();if(!id)return {ok:false,reason:'owner-changed'};
 if(c.type==='start'&&!familyAllowed(c.value.recipe.familyRef,epoch))return {ok:false,reason:'owner-changed'};
 const before=familyCook,out=ChefCooking.reduce(before,c,Date.now());if(!out.result.ok)return out.result;
 const next=out.state;
 const saved=await familyWrite(d=>{
  const refs=new Set(before.sessions.map(s=>s.run));
  d.progress=d.progress.filter(p=>!refs.has(p.run));
  d.progress.push(...next.sessions.map(s=>FC.pack(s,next.timers)))
 });
 if(!saved||epoch!==familyEpoch)return {ok:false,reason:'storage-error'};
 familyCook=next;return out.result
}

let familyUI=null;
const familyApi={
 async rpc(name,body={}){const owner=session?.user?.id,epoch=cookAccountEpoch,token=await access();if(!owner||session?.user?.id!==owner||epoch!==cookAccountEpoch)throw Object.assign(Error('Семейный контекст изменился.'),{kind:'stale'});return request('/rest/v1/rpc/'+name,{method:'POST',body,token})},
 async request(path){const owner=session?.user?.id,epoch=cookAccountEpoch,token=await access();if(!owner||session?.user?.id!==owner||epoch!==cookAccountEpoch)throw Object.assign(Error('Семейный контекст изменился.'),{kind:'stale'});return request(path,{token})},
 async removePrivate(ref){const scope=familyState.scope(ref.family),token=await access();familyState.guard(scope,true);const rows=await request('/rest/v1/chef_shared_recipes?id=eq.'+ref.id+'&family_id=eq.'+ref.family,{method:'DELETE',token,prefer:'return=representation'});familyState.guard(scope,true);if(!Array.isArray(rows)||!rows.some(r=>r.id===ref.id))throw Error('Удаление не подтверждено. Проверьте права доступа.');familyVault.delete(FC.key(ref));await hydrateFamily()},
 async sharePrivate(id,recipe){const scope=familyState.scope(id),token=await access();familyState.guard(scope);await request('/rest/v1/chef_shared_recipes',{method:'POST',token,prefer:'return=minimal',body:{family_id:id,title:recipe.title,recipe}});familyState.guard(scope)}
};
const familyState=ChefFamilyV2.state({api:familyApi,storage:{getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)},onChange:s=>{
 family=s.selected?{...s.selected,name:ChefFamilyV2.display(s.selected),verifiedOwner:s.account}:null;
 homeInbox=null;updateFamilyContext(s);
 familyUI?.reconcile(s);
 if(ready&&['home','family'].includes(page))redraw();
}});
familyUI=ChefFamilyUI.create({state:familyState,api:familyApi,notify:toast,redraw:()=>{if(ready)redraw()},personalNote:(family,id,title)=>familyNoteDialog(family,id,title),openFamily,openPublic:r=>{const recipe=recipes.find(x=>String(x.id)===String(r));if(!recipe)return false;openRecipe(recipe);return page==='recipe'&&String(activeRecipe?.id)===String(r)},isPublicOpen:r=>page==='recipe'&&String(activeRecipe?.id)===String(r)});

const stateView=()=>({query,category,scroll:window.scrollY,homePage,...(['catalog','favorites'].includes(page)?{catalogOptions:catalogFilters}:{})});
const INVITE_KEY='gnome-chef-pending-invite';
let familyAuthMode='';
function clearInvite(){try{sessionStorage.removeItem(INVITE_KEY)}catch{}}
clearInvite();
if(location.search||new URLSearchParams(location.hash.slice(1)).has('invite')){try{const u=new URL(location.href);u.searchParams.delete('invite');if(new URLSearchParams(u.hash.slice(1)).has('invite'))u.hash='';history.replaceState(null,'',u.href)}catch{}}
function showConfirm(email){const form=el('div','','form'),otp=field(form,'Код из письма');otp.inputMode='numeric';otp.autocomplete='one-time-code';form.append(btn('Подтвердить почту',()=>cloud(async()=>{if(!/^[0-9]{6,10}$/.test(otp.value.trim()))throw Error('Введите код из письма');const result=await request('/auth/v1/verify',{method:'POST',body:{email,token:otp.value.trim(),type:'email'}});if(!result?.access_token)throw Error('Не удалось подтвердить почту');await bindSession(result);closeDialog();await loadFamily();try{await acceptPending()}finally{familyPage()}}),'primary'),btn('Отправить код снова',()=>cloud(async()=>{await request('/auth/v1/resend',{method:'POST',body:{email,type:'signup'}});toast('Код отправлен')})));dialog('Подтверждение почты',form)}
async function acceptPending(){}

let personalEngine=null,personalOwner=null,personalTimer=null,personalStatus='Вход не выполнен',personalBusy=false;
const deviceVault=()=>ChefPersonalSession.vault(indexedDB);
function stopPersonalSync(){clearTimeout(personalTimer);personalEngine=null;personalOwner=null;personalStatus='Вход не выполнен';personalBusy=false}
function personalContext(){
 const id=session?.user?.id,epoch=cookAccountEpoch;
 if(!id||!store||!cookStore)return null;
 if(personalEngine&&personalOwner===id+':'+epoch)return personalEngine;
 const guard=()=>session?.user?.id===id&&cookAccountEpoch===epoch&&store.owner==='user:'+id.toLowerCase();
 const adapter=ChefPersonalSyncAdapter.create({store,cookStore,guard,onApply:()=>{applyCookingState();if(ready)redraw();hydrateFamily().catch(()=>{})}});
 const transport={
  pull:after=>request('/rest/v1/rpc/chef_personal_sync_pull',{method:'POST',token:session?.access_token,body:{p_after:after}}),
  push:async op=>request('/rest/v1/rpc/chef_personal_sync_push',{method:'POST',token:await access(),body:{p_id:op.id,p_key:op.key,p_expected:op.expected,p_deleted:op.deleted,p_value:op.value}})
 };
 transport.pull=async after=>request('/rest/v1/rpc/chef_personal_sync_pull',{method:'POST',token:await access(),body:{p_after:after}});
 const lock=(name,fn)=>navigator.locks?navigator.locks.request('gnome-chef-'+id+'-'+name,fn):Promise.reject(Error('Браузер не поддерживает безопасную синхронизацию.'));
 personalOwner=id+':'+epoch;
 personalEngine={...ChefPersonalSync.create({journal:ChefPersonalSync.idbJournal(indexedDB,id),transport,capture:adapter.capture,apply:adapter.apply,guard,lock}),guest:adapter.guest,guard};
 return personalEngine
}
function schedulePersonalSync(){
 if(!session)return;clearTimeout(personalTimer);personalTimer=setTimeout(()=>runPersonalSync(),1200)
}
async function runPersonalSync(){
 const engine=personalContext();if(!engine||personalBusy)return;
 personalBusy=true;personalStatus='Синхронизация…';
 try{
  const result=await engine.sync();if(!engine.guard())return;
  personalStatus=Object.keys(result.conflicts).length||Object.keys(result.imports).length?'Нужно разрешить конфликты':'Синхронизировано';
 }catch(e){if(engine.guard())personalStatus=navigator.onLine?'Синхронизация недоступна. Локальные данные сохранены.':'Нет сети. Изменения сохранены на устройстве.'}
 finally{if(engine.guard()){personalBusy=false;if(ready&&page==='family'&&!dlg.open&&!familyUI.isOpen())redraw()}}
}
function syncLabel(k){
 if(k.startsWith('recipe:'))return 'Личный рецепт '+k.slice(7);
 if(k.startsWith('note:'))return 'Личная заметка '+k.slice(5);
 if(k.startsWith('cook:'))return 'Приготовление';
 if(k.startsWith('timer:'))return 'Таймер';
 return ({favorites:'Избранное',plan:'План питания',shopping:'Покупки','family-data':'Семейный план и покупки'})[k]||'Настройки рецепта'
}
function syncPreview(value){
 if(value===undefined||value===null)return 'Удалено или отсутствует';
 const s=JSON.stringify(value,(k,v)=>typeof v==='string'&&v.startsWith('data:image/')?'[Фотография]':v,2);
 return s.length>2500?s.slice(0,2500)+'…':s
}
async function syncPanel(){
 const engine=personalContext();if(!engine)return;
 const state=await engine.status();if(!engine.guard())return;
 const box=el('div','','form');box.append(el('p',personalStatus));
 const refresh=async()=>{closeDialog();afterCookDialog(()=>syncPanel())};
 for(const [k,c] of Object.entries(state.conflicts)){
  const section=panel(el('h3',syncLabel(k)),el('p','На этом устройстве'),el('pre',syncPreview(c.local)),el('p','На сервере'),el('pre',syncPreview(c.remote?.deleted?undefined:c.remote?.value)));
  for(const [title,choice] of [['Оставить локальную версию','local'],['Принять серверную версию','remote']])section.append(btn(title,async()=>{
   if(!confirm('Подтвердить выбор? Обе версии сохранятся в локальном архиве конфликтов.'))return;
   const ok=await engine.resolve(k,choice);if(!ok)toast('Версия изменилась. Проверьте её снова.');await runPersonalSync();await refresh()
  },'secondary'));box.append(section)
 }
 for(const [k,c] of Object.entries(state.imports)){
  const section=panel(el('h3','Перенос гостевых данных · '+syncLabel(k)),el('p','В аккаунте'),el('pre',syncPreview(c.local)),el('p','У гостя'),el('pre',syncPreview(c.guest)));
  for(const [title,choice] of [['Оставить данные аккаунта','local'],['Принять гостевую версию','guest']])section.append(btn(title,async()=>{if(!confirm('Подтвердить выбор версии?'))return;await engine.resolveImport(k,choice);await runPersonalSync();await refresh()},'secondary'));box.append(section)
 }
 if(!Object.keys(state.conflicts).length&&!Object.keys(state.imports).length)box.append(el('p','Конфликтов нет.'));
 if(state.archive.length)box.append(btn('Скачать архив конфликтов',()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(state.archive)],{type:'application/json'})),a=el('a');a.href=url;a.download='gnome-chef-conflicts.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
 },'secondary'));
 dialog('Личная синхронизация',box,btn('Проверить сейчас',async()=>{await runPersonalSync();await refresh()},'primary'))
}
async function importGuestData(){
 const engine=personalContext();if(!engine)return;
 const data=await engine.guest();if(!engine.guard())return;
 if(!Object.keys(data).length){toast('Гостевых данных для переноса нет.');return}
 if(!confirm('Перенести гостевые данные в этот аккаунт? При совпадениях потребуется выбрать версию. Гостевой оригинал останется на устройстве.'))return;
 await engine.importGuest(data);await runPersonalSync();applyCookingState();redraw();await syncPanel()
}
async function restorePersonalSession(){
 if(!localFamilyConfig()||session)return;
 try{
  const saved=await deviceVault().get();if(!saved||readLogoutMarker(saved.session.user.id)!==saved.marker)return;
  let next=saved.session,offline=!navigator.onLine;
  if(!offline){
   try{
    if(next.expires_at<Date.now()/1000+90){const refreshed=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:next.refresh_token}});if(refreshed.user?.id!==next.user.id)throw Error('Аккаунт изменился.');next={...refreshed,user:refreshed.user}}
    await bindSession(next,{remember:true});
   }catch(e){if(e.kind==='network')offline=true;else{await deviceVault().clear(next.user.id);return}}
  }
  if(offline&&!session)await bindSession(next,{offline:true,remember:false});
  if(session){redraw();schedulePersonalSync();if(!offline)loadFamily().catch(()=>{})}
 }catch{}
}

function read(k,d){return store&&(k==='catalog-cache'||store.owner===(session?'user:'+session.user.id.toLowerCase():'guest'))?store.get(k,d):d}
async function saveMany(entries){if(store.owner!==(session?'user:'+session.user.id.toLowerCase():'guest'))return false;const ok=await store.write(entries);if(!ok)toast('Не удалось сохранить данные. Исходные записи сохранены; откройте приложение снова.');else {schedulePersonalSync();try{localStorage.setItem('gnome-chef-personal-sync-ping',crypto.randomUUID())}catch{}}return ok}
function save(k,v){return saveMany({[k]:v})}
async function bindSession(next,{offline=false,remember=true}={}){
  const epoch=++cookAccountEpoch,verified=offline?next.user:await request('/auth/v1/user',{token:next.access_token});
  if(epoch!==cookAccountEpoch)throw Error('Аккаунт изменился');
  if(!ChefStore.uuid(verified?.id)||!verified.email_confirmed_at||next.user?.id&&next.user.id!==verified.id)throw Error('Подтвердите электронную почту и войдите снова');
  stopPersonalSync();const previous=session?.user?.id,marker=readLogoutMarker(verified.id);accountSwitching=true;session=null;sessionLogoutMarker=null;timers.clear();cookState=ChefCooking.fresh();activeRecipe=null;pendingRecipe=null;familyGeneration++;family=null;homeInbox=null;privateRecipe=null;privateReturn=null;
  if(previous){familyUI.suspend();restoreWindows(0);if(previous!==verified.id)try{localStorage.setItem(familyLogoutKey(previous),crypto.randomUUID())}catch{}}familyState.bind(null);
  redraw();const switching=cookStore.switchOwner(verified.id);
  if(!await store.switchOwner(verified.id)||epoch!==cookAccountEpoch){if(epoch===cookAccountEpoch){await store.switchOwner(null);await cookStore.switchOwner(null);accountSwitching=false;applyCookingState();redraw()}throw Error('Не удалось открыть хранилище аккаунта')}
  const switched=await switching;if(epoch!==cookAccountEpoch)throw Error('Аккаунт изменился');if(!switched)cookStorageWarning='Хранилище готовки недоступно.';accountSwitching=false;applyCookingState();
  if(readLogoutMarker(verified.id)!==marker){await dropSession(false);throw Error('Аккаунт изменился')}session={...next,user:verified};sessionLogoutMarker=marker;familyGeneration++;family=null;homeInbox=null;privateRecipe=null;privateReturn=null;query='';category='';recipePortionPreview=null;catalogFilters=catalogOptions(null);router?.clearView();familyState.bind(verified.id);
  if(remember&&!offline){try{await deviceVault().put(session,marker)}catch{toast('Не удалось сохранить вход на устройстве.')}}schedulePersonalSync();
}
const familyLogoutKey=id=>'gnome-chef-family-v2:logout:'+id;
function readLogoutMarker(id){try{return localStorage.getItem(familyLogoutKey(id))}catch{return null}}
async function verifyResumedAccount(){if(session&&readLogoutMarker(session.user.id)!==sessionLogoutMarker){await dropSession(false);if(page==='family')familyPage();return false}return true}
async function dropSession(broadcast=true){
  const previous=session?.user?.id,epoch=++cookAccountEpoch;stopPersonalSync();if(previous)deviceVault().clear(previous).catch(()=>{});accountSwitching=true;
  if(broadcast&&previous)try{localStorage.setItem(familyLogoutKey(previous),crypto.randomUUID())}catch{}
  familyAuthMode='';session=null;sessionLogoutMarker=null;familyGeneration++;family=null;homeInbox=null;privateRecipe=null;privateReturn=null;activeRecipe=null;pendingRecipe=null;timers.clear();cookState=ChefCooking.fresh();familyState.bind(null);familyUI.suspend();restoreWindows(0);clearInvite();
  const switching=cookStore.switchOwner(null);redraw();await store.switchOwner(null);await switching;if(epoch!==cookAccountEpoch)return;accountSwitching=false;applyCookingState();query='';category='';catalogFilters=catalogOptions(null);router?.clearView();
  if(page!=='family')redraw();
}
function el(tag,txt='',cls=''){const e=document.createElement(tag);if(txt!=='')e.textContent=String(txt);if(cls)e.className=cls;return e}
function btn(txt,fn,cls=''){const b=el('button',txt,cls);b.type='button';b.addEventListener('click',async()=>{if(b.disabled)return;b.disabled=true;try{await fn()}finally{b.disabled=false}});return b}
function add(parent,...children){parent.append(...children);return parent}
function toast(t){const s=$('#status');s.textContent=t;s.className='visible';clearTimeout(toastTimer);toastTimer=setTimeout(()=>s.className='',4000)}
function panel(...c){return add(el('section','','panel'),...c)}
function actions(...c){return add(el('div','','actions'),...c)}
function dialog(title,...c){
  if(!router?.openModal())return;
  windows.push({nodes:[typeof title==='string'?el('h2',title):title,...c]});
  dc.replaceChildren(...windows.at(-1).nodes);if(!dlg.open)dlg.showModal();
}
function restoreWindows(depth){
  windows.splice(depth);
  if(windows.length){dc.replaceChildren(...windows.at(-1).nodes);if(!dlg.open)dlg.showModal()}
  else if(dlg.open){dlg.close();if(['catalog','favorites'].includes(page))router?.record();if(typeof cookStamp==='function'&&cookStore&&cookSignature!==cookStamp())repaintCooking()}
}
function closeDialog(){if(router?.state?.modal)router.back();else restoreWindows(0)}
$('#dialog-close').onclick=closeDialog;
dlg.addEventListener('cancel',e=>{e.preventDefault();closeDialog()});
let quickOutside=false;dlg.addEventListener('pointerdown',e=>{quickOutside=e.target===dlg&&!!dlg.querySelector('.quick-ingredients-dialog')});dlg.addEventListener('click',e=>{if(quickOutside&&e.target===dlg&&dlg.querySelector('.quick-ingredients-dialog'))closeDialog();quickOutside=false});
function show(p){if(ready&&!busy){familyUI.suspend();router.go({page:p})}}
function openRecipe(r){
  if(!ready)return;
  if(r.familyRef){if(familyAllowed(r.familyRef)&&familyVault.has(FC.key(r.familyRef))&&router.openTransient()){privateRecipe=r;privateReturn=window.scrollY;detail(r);window.scrollTo(0,0)}return}
  if(ChefStore.publicId(String(r.id))){privateRecipe=null;pendingRecipe=r;const moved=router.go({page:'recipe',id:String(r.id)});if(!moved)pendingRecipe=null;else{catalogCountOpen(r);recordProfileView(r)}}
  else if(session&&String(r.id).startsWith('family-')&&router.openTransient()){privateRecipe=r;privateReturn=window.scrollY;detail(r);window.scrollTo(0,0)}
}
function backRecipe(){
  router.back();
}
function applyRoute(route,view,source){
  familyUI.suspend();
  privateRecipe=null;activeRecipe=null;page=route.page;query=view?.query||'';category=view?.category||'';if(page==='catalog'||page==='favorites')catalogFilters=catalogOptions(view?.catalogOptions);if(page==='home')homePage=view?.homePage||0;
  if(page!=='recipe')recipePortionPreview=null;const selected=page==='cookRun'||page==='cooking'||page==='cookingDone'?'timers':page==='recipe'||page==='favorites'?'catalog':page==='pantry'?'home':page==='shopping'?(source==='plan'?'plan':source==='catalog'||source==='favorites'||source==='recipe'?'catalog':source==='family'?'family':source==='timers'?'timers':'home'):page;
  document.querySelectorAll('nav button').forEach(b=>b.dataset.page===selected?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  $('#masthead-art').src=page==='family'?'./art/header-profile.webp':'./art/header-home.webp';
  $('#masthead-art').alt='Кулинарная книга Гнома';$('#masthead-brand').toggleAttribute('hidden',page==='family');
  $('#masthead-back').hidden=page==='home';$('#masthead-settings').hidden=page!=='home';updateLiveNav();
  render();
  const y=view?.scroll||0;if(window.scrollY!==y)window.scrollTo(0,y);
}
function redraw(){const y=window.scrollY,toolsOpen=!!main.querySelector('.catalog-book-tools[open]');render();if(toolsOpen){const tools=main.querySelector('.catalog-book-tools');if(tools)tools.open=true}if(Math.abs(window.scrollY-y)>1)window.scrollTo(0,y)}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{if(privateRecipe&&b.dataset.page===page){router.back();return}if(b.dataset.page==='timers')goCooking();else show(b.dataset.page)});

$('#masthead-back').onclick=()=>{if(page==='catalog'&&!router?.state?.depth)show('home');else router?.back()};
$('#masthead-bell').onclick=()=>show('timers');
$('#masthead-settings').onclick=()=>show('family');
function stageArt(name){const img=el('img');img.src='./art/'+name+'.png';img.alt='';return img}
function glyph(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d','M12 21C10 19 2 14 2 8C2 3 8 2 12 7C16 2 22 3 22 8C22 14 14 19 12 21');svg.append(path);return svg
}
function difficultyLevel(label){return ChefBook.difficulty(label)||0}
function difficultyBadge(label){
  const level=difficultyLevel(label),wrap=el('span','','difficulty');
  if(!level){wrap.textContent=label||'';return wrap}
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  for(let i=0;i<3;i++){const rect=document.createElementNS(svg.namespaceURI,'rect');for(const [k,v] of Object.entries({x:1+8*i,y:14-6*i,width:6,height:8+6*i,rx:1.4}))rect.setAttribute(k,String(v));if(i<level)rect.setAttribute('class','is-filled');svg.append(rect)}
  wrap.append(svg,el('span',label));return wrap
}
function recipeMeta(r){const line=el('p','','recipe-meta muted');for(const v of [r.category,r.cookingTime,r.yieldLabel].filter(Boolean))line.append(el('span',v));if(r.difficulty)line.append(difficultyBadge(r.difficulty));return line}
function heading(t,tag='h2'){return el(tag,t,'section-heading')}
function actionTile(t,icon,route){const b=btn('',()=>show(route));b.append(stageArt(icon),el('span',t));return b}
function localDay(now=new Date()){
  const y=now.getFullYear(),d=Math.round((Date.UTC(y,now.getMonth(),now.getDate())-Date.UTC(y,0,1))/86400000)+1;return y*1000+d
}
function dailyOrder(list,day,previous){
  const byId=new Map(list.map(r=>[String(r.id),r])),ids=[...byId.keys()];
  const old=Array.isArray(previous?.ids)?previous.ids.map(String):[];
  // Same Java Random / Collections.shuffle as Android, with 48-bit state.
  let seed=(BigInt(day)*497237n^0x5deece66dn)&((1n<<48n)-1n);
  function next(bits){seed=(seed*0x5deece66dn+11n)&((1n<<48n)-1n);return Number(seed>>BigInt(48-bits))}
  function rand(n){if((n&(n-1))===0)return Math.floor(n*next(31)/2147483648);let bits,val;do{bits=next(31);val=bits%n}while(bits-val+n-1>=2147483648);return val}
  for(let i=ids.length;i>1;i--){const j=rand(i);[ids[i-1],ids[j]]=[ids[j],ids[i-1]]}
  if(previous?.day===day){const kept=old.filter(id=>byId.has(id));return [...new Set([...kept,...ids])]}
  if(ids.length>1&&ids[0]===old[0])[ids[0],ids[1]]=[ids[1],ids[0]];
  if(ids.length>4&&old.length>=4&&ids.slice(1,4).every(id=>old.slice(1,4).includes(id)))[ids[3],ids[4]]=[ids[4],ids[3]];
  return ids
}
function chooseHomeRecipes(){
  const day=localDay();let prev={day:homeOrderDay,ids:homeOrder};if(!homeOrderDay){try{const saved=JSON.parse(localStorage.getItem('gnome-chef-home-order-v1')||'null');if(Number.isInteger(saved?.day)&&Array.isArray(saved.ids))prev=saved}catch{}}
  if((homeDate&&day!==homeDate)||(!homeDate&&prev.day&&day!==prev.day))homePage=0;
  homeDate=day;
  // Empty/unavailable catalog must not relabel yesterday's selection as today's.
  if(!recipes.length){homeOrderDay=prev.day;homeOrder=Array.isArray(prev.ids)?prev.ids:[];return []}
  const ids=dailyOrder(recipes,day,prev);
  homeOrderDay=day;homeOrder=ids;
  if(ids.length){try{localStorage.setItem('gnome-chef-home-order-v1',JSON.stringify({day,ids}))}catch{}}
  const byId=new Map(recipes.map(r=>[String(r.id),r]));return ids.map(id=>byId.get(id)).filter(Boolean)
}
function homeTitle(r){return ({1:'Белый хлеб',2:'Маньтоу',3:'Куриная грудка с черносливом',4:'Куриные рулетики',5:'Ленивые хачапури',6:'Московские плюшки',7:'Свинина в аэрогриле',8:'Цельнозерновой хлеб',9:'Паста с креветками',10:'Свиные рёбрышки'})[r.id]||r.title}
function homeCover(r,cls='home-cover'){const slot=el('div','','home-picture'),pic=cover(r,cls);slot.append(pic);return slot}
function homeTile(label,icon,fn,available=true){const b=btn('',fn,'home-tile');b.append(stageArt(icon),el('span',label));if(!available){b.disabled=true;b.append(el('small','Позже'));b.setAttribute('aria-label',label+' (пока недоступно в PWA)')}return b}
function openHomeCategory(key){if(!ready||busy)return;router.go({page:'catalog'},{query:'',category:key,scroll:0});if(!key)requestAnimationFrame(()=>main.querySelector('.catalog-selector')?.click())}
function homeInboxCard(inbox,owner){if(!inbox||!owner||inbox.owner!==owner)return null;const p=panel(heading('Входящее','h3'),el('strong',inbox.title),el('p',inbox.text||''));p.classList.add('home-inbox');if(inbox.delivery)p.append(btn('Открыть',()=>cloud(async()=>{await familyUI.openInbox(inbox.delivery);await loadInbox()}),'primary'));return p}
function timerCount(n){const k=n%10,h=n%100;return n+' '+(h>=11&&h<=14?'активных таймеров':k===1?'активный таймер':k>=2&&k<=4?'активных таймера':'активных таймеров')}
function timerRecipe(v){return v.rid==null?null:v.snapshot?.recipe??findRecipeById(v.rid)}
function homeResume(v){
 const s=v.durable?cookRun(v.session):null,r=s?.recipe??timerRecipe(v),id=v.stepId||v.snapshot?.stepId;
 if(s&&(!id||s.stepId===id)){openCook(s);return}
 if(!r){show('timers');return}
 openRecipe(r);
 if(id)requestAnimationFrame(()=>{
  if(!privateRecipe&&(page!=='recipe'||String(activeRecipe?.id)!==String(r.id)))return;
  for(const x of main.querySelectorAll('.step'))if(x.dataset.stepId===id){const legacy=x.closest('.recipe-full-details');if(legacy)legacy.style.removeProperty('display');x.scrollIntoView({block:'start'});break}
 })
}
function homeCookingCard(){
  if(cookState.sessions.length)return add(el('div','','cook-home-sessions'),...cookState.sessions.map(sessionCard));
  const entry=activeTimerList().filter(([,v])=>timerRecipe(v)).at(-1);if(!entry)return null;
  const [id,v]=entry,r=timerRecipe(v),steps=groupList(r).flatMap(g=>g.steps||[]),pos=steps.findIndex(s=>String(s.id)===v.snapshot?.stepId),cancel=btn('×',()=>{dialog('Отменить приготовление?',el('p','Будут остановлены таймеры только этого блюда.'),btn('Отменить приготовление',()=>{for(const [k,t] of timers)if(t.rid===v.rid)timers.delete(k);closeDialog();redraw()},'primary'))},'small');cancel.setAttribute('aria-label','Отменить приготовление');
  return add(el('section','','panel home-resume'),add(el('div','','home-resume-head'),el('h3','Продолжить готовить'),btn('К рецепту',()=>openRecipe(r),'small'),cancel),add(el('div','','home-resume-row'),homeCover(r),add(el('div'),el('strong',homeTitle(r)),el('p',pos>=0?'Шаг '+(pos+1)+' из '+steps.length+' · '+(steps[pos].title||''):'Активный таймер','muted'),el('p',r.cookingTime||'','muted')),btn(pos>=0?'К шагу':'К таймерам',()=>pos>=0?homeResume(v):show('timers'),'primary')))
}
function homeTimers(){
  const active=activeTimerList();homeTimerSignature=active.map(([id,v])=>id+(v.durable?':'+ChefCooking.status(v)+':'+v.rev:'')).join('|');if(!active.length)return null;
  const sec=el('section','','panel home-timers'),pic=stageArt('home-timer-main');pic.className='home-timer-art';
  const content=el('div','','home-timer-content'),title=heading('Таймеры','h3');title.classList.add('home-timer-heading');content.append(title,el('p',timerCount(active.length),'home-ribbon'));
  for(const [id,v] of active.slice(0,2)){const r=timerRecipe(v);if(v.durable){const b=btn('',()=>homeResume(v),'home-timer-row');b.setAttribute('aria-label',(r?r.title+', ':'')+v.title+', '+(r?'открыть рецепт':'открыть таймеры'));const progress=el('progress');progress.max=v.duration;progress.value=ChefCooking.left(v);progress.dataset.cookProgress=v.run;progress.setAttribute('aria-label','Оставшееся время: '+v.title);b.append(r?homeCover(r):stageArt('home-timer'),add(el('div'),el('strong',r?homeTitle(r):v.title),cookClock(v,'home-clock'),progress));content.append(add(el('div','','home-durable-timer'),b,timerControls(v,{stop:false})));continue}const clock=el('strong',timerText(v.end),'home-clock');clock.dataset.homeEnd=String(v.end);const progress=el('progress');progress.setAttribute('aria-label','Оставшееся время: '+v.title);progress.max=Math.max(1,v.duration||v.end-Date.now());progress.value=Math.min(progress.max,Math.max(0,v.end-Date.now()));progress.dataset.homeEnd=String(v.end);
    const b=btn('',()=>homeResume(v),'home-timer-row');b.setAttribute('aria-label',(r?r.title+', ':'')+v.title+', '+(r?'открыть рецепт':'открыть таймеры'));b.append(r?homeCover(r):stageArt('home-timer'),add(el('div'),add(el('div','','home-timer-line'),el('strong',r?homeTitle(r):v.title),add(el('span','','home-clock-face'),stageArt('home-timer-small'),clock)),progress));content.append(b)}
  if(active.length>2){const more=btn('Ещё '+(active.length-2)+' · Все таймеры',()=>show('timers'),'small');more.setAttribute('aria-label','Все таймеры');content.append(more)}
  sec.append(pic,content);return sec
}
function homeFamilyCard(){const s=familyState.snapshot();if(!session?.user?.id||s.account!==session.user.id||s.status!=='ready'||!s.rows.length)return null;const b=btn('',()=>{const now=familyState.snapshot();if(now.status!=='ready'||!now.rows.length)return;return now.selected?cloud(()=>familyUI.notebook(now.selected.id)):familyUI.picker(id=>familyUI.notebook(id))},'home-family panel');b.append(stageArt('home-family'),add(el('div'),el('h3','Семейные секреты'),el('p','Записки с домашней кухни')),add(el('span','','home-family-side'),stageArt('home-family-olive'),stageArt('home-next')));return b}
function homeSuggestions(list){
  const count=Math.min(12,list.length-1);if(count<1)return null;const pages=Math.ceil(count/3),wrap=el('section','','home-suggestions'),row=el('div','','home-suggestions-row'),dots=el('div','','home-dots');
  function paint(){homePage=Math.min(Math.max(0,homePage),pages-1);const start=Math.min(homePage*3,Math.max(0,count-3));row.replaceChildren();dots.replaceChildren();
    for(let i=0;i<3;i++){const r=list[start+i+1];if(start+i>=count||!r){row.append(el('div'));continue}const tile=el('article','','home-suggestion panel'),open=btn('',()=>openRecipe(r),'home-suggestion-open');open.setAttribute('aria-label','Открыть рецепт '+r.title);open.dataset.recipeId=String(r.id);open.append(homeCover(r),el('strong',homeTitle(r)));const heart=btn('',()=>favorite(r),'heart');heart.append(glyph('heart'));heart.setAttribute('aria-pressed',String(isFavorite(r)));heart.setAttribute('aria-label',isFavorite(r)?'Убрать из избранного':'В избранное');tile.append(open,heart);row.append(tile)}
    if(pages>1)for(let i=0;i<pages;i++){const b=btn('',()=>{homePage=i;paint();router?.record()},'home-dot');b.setAttribute('aria-label','Страница '+(i+1)+' из '+pages);b.setAttribute('aria-pressed',String(i===homePage));dots.append(b)}
  }
  let touch=null,suppressUntil=0;
  row.addEventListener('touchstart',e=>{touch=e.touches.length===1?[e.changedTouches[0].clientX,e.changedTouches[0].clientY]:null},{passive:true});
  row.addEventListener('touchcancel',()=>{touch=null},{passive:true});
  row.addEventListener('touchend',e=>{if(!touch)return;const dx=e.changedTouches[0].clientX-touch[0],dy=e.changedTouches[0].clientY-touch[1];touch=null;if(pages>1&&Math.abs(dx)>45&&Math.abs(dx)>1.4*Math.abs(dy)){suppressUntil=Date.now()+450;homePage=(homePage+(dx<0?1:pages-1))%pages;paint();router?.record()}},{passive:true});
  row.addEventListener('click',e=>{if(Date.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation()}},true);
  wrap.append(heading('Сегодня можно приготовить'),row,dots);paint();return wrap
}
function homeBridge(){
  const list=chooseHomeRecipes();main.replaceChildren();main.dataset.home='true';
  const feature=list[0];if(feature){const badge=add(el('div','','home-day-badge'),stageArt('chef_hat'),el('span','Рецепт дня'),stageArt('home-featured-olive')),next=btn('',()=>openRecipe(feature),'home-next');next.setAttribute('aria-label','Открыть рецепт дня');next.append(stageArt('home-next'));const card=add(el('section','','panel home-featured'),homeCover(feature),add(el('div','','home-featured-copy'),badge,el('h2',homeTitle(feature)),add(el('div','','home-featured-bottom'),el('p',feature.cookingTime||'—'),next)));card.dataset.recipeId=String(feature.id);card.addEventListener('click',e=>{if(!e.target.closest('button'))openRecipe(feature)});main.append(card)}else{const empty=panel(el('p',bookState==='loading'?'Загружаем рецепты…':'Рецепты пока недоступны. Обновите книгу.'));empty.classList.add('home-empty');main.append(empty)}
  const inbox=homeInboxCard(homeInbox,session?.user?.id);if(inbox)main.append(inbox);
  const warning=cookWarning();if(warning)main.append(warning);const resume=homeCookingCard();if(resume)main.append(resume);const timer=homeTimers();if(timer)main.append(timer);
  main.append(heading('Категории рецептов'));
  const categories=el('div','','home-categories');for(const [label,key,icon] of [['Первые блюда','Супы','soups'],['Основные блюда','Основные блюда','main-dishes'],['Салаты','Салаты','salads'],['Выпечка','Выпечка','baking'],['Десерты','Десерты','desserts'],['Все категории','','cookbook']])categories.append(homeTile(label,'home-'+icon,()=>openHomeCategory(key)));main.append(categories);
  const familyCard=homeFamilyCard();if(familyCard)main.append(familyCard);const suggestions=homeSuggestions(list);if(suggestions)main.append(suggestions);
  const quick=el('div','','home-actions');quick.append(homeTile('Таймеры','home-timer',()=>show('timers')),homeTile('Список покупок','nav-shopping',()=>show('shopping')),homeTile('Продукты дома','home-pantry',()=>show('pantry')),homeTile('Калькулятор','home-calculator',calculatorShortcut));main.append(quick);
  const divider=stageArt('home-footer');divider.className='divider-art home-footer';main.append(divider);updateBookStatus()
}
function activeTimerList(){return [...timers.entries()].filter(([,v])=>v.durable||v.end>Date.now())}
function updateLiveNav(){const n=activeTimerList().length,live=$('#nav-live'),label=n?n+' тайм.':'',bell=$('#masthead-bell'),name=n?'Таймеры, активных: '+n:'Таймеры';if(live.textContent!==label)live.textContent=label;live.hidden=!n;$('#masthead-bell .timer-dot').hidden=!n;if(bell.getAttribute('aria-label')!==name)bell.setAttribute('aria-label',name)}
function timerText(end){const sec=Math.max(0,Math.ceil((end-Date.now())/1000));return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')}

function cookRun(id){return cookState.sessions.find(s=>s.run===id)}
function currentRun(){return page==='cookRun'?cookRun(router?.state?.route.id):null}
function applyCookingState(){
  const publicState=cookStore.snapshot();cookState={...publicState,rev:publicState.rev+familyCook.rev,sessions:[...publicState.sessions,...familyCook.sessions],timers:[...publicState.timers,...familyCook.timers]};
  for(const [id,t] of timers)if(t.durable)timers.delete(id);
  for(const t of cookState.timers){const s=cookRun(t.session);timers.set(t.run,{...t,durable:true,rid:s?String(s.recipe.id):null,snapshot:s?ChefBook.pinRecipe(s.recipe,{stepId:t.stepId,methods:s.settings.methods,choices:s.settings.choices}):null})}
}
function cookWarning(){const msg=cookStorageWarning||(cookStore?.mode==='temporary'?'Временный режим: приготовление не сохранится после закрытия.':cookStore?.mode==='readonly'?'Хранилище готовки только для чтения.':cookState.quarantine.length?'Повреждённые записи готовки изолированы; остальные сохранены.':'');return msg?el('p',msg,'cook-storage-warning'):null}
function cookStamp(){return JSON.stringify([cookStore?.scope,cookState.rev,cookState.timers.map(t=>[t.run,ChefCooking.status(t),t.rev]),cookState.sessions.map(s=>[s.run,s.stepId])])}
function repaintCooking(){if(!dlg.open&&!familyUI.isOpen())cookSignature=cookStamp();if(!dlg.open&&!familyUI.isOpen()&&['home','cookRun','cooking','timers'].includes(page))redraw();updateLiveNav()}
async function cookChange(c,expected=cookStore.scope,{paint=true}={}){
 const epoch=cookAccountEpoch;if(accountSwitching)return {ok:false,reason:'owner-changed'};const result=privateCommand(c)?await familyChange(c):await cookStore.change(c,expected);
 if(epoch!==cookAccountEpoch||accountSwitching)return {ok:false,reason:'owner-changed'};applyCookingState();if(!result.ok){cookStorageWarning=/storage/.test(result.reason)?'Не удалось сохранить готовку. Предыдущая запись сохранена.':cookStorageWarning;toast(result.reason==='timer-decision'?'Выберите, что делать с таймером.':result.reason==='owner-changed'?'Аккаунт изменился.':/storage/.test(result.reason)?'Не удалось сохранить готовку.':'Состояние уже изменилось. Обновлено.')}
 if(result.ok)schedulePersonalSync();if(paint)repaintCooking();else if(c.type==='product')cookSignature=cookStamp();return result
}
async function refreshCooking(){
 if(!cookStore||cookRefreshing||accountSwitching)return;const epoch=cookAccountEpoch;cookRefreshing=true;
 try{
  if(!await cookStore.refresh()){if(cookStore.mode!=='temporary')cookStorageWarning='Не удалось прочитать хранилище готовки.';return}
  if(epoch!==cookAccountEpoch||accountSwitching)return;const before=cookStamp();applyCookingState();
  // Only a visible tab may claim a completion. Claim is an atomic IDB mutation.
  if(document.visibilityState==='visible'&&cookState.timers.some(t=>ChefCooking.status(t)==='done'&&!t.notified)){
   const result=await cookStore.change({type:'claim'},cookStore.scope);const privateResult=privateCommand({type:'claim'})?await familyChange({type:'claim'}):{claimed:[]};result.claimed=[...(result.claimed||[]),...(privateResult.claimed||[])];if(epoch!==cookAccountEpoch||accountSwitching)return;applyCookingState();
   if(result.ok&&result.claimed?.length){ringQuickCookBell();toast('Время вышло: '+result.claimed.map(t=>t.title).join(', '));for(const t of result.claimed){const timer=cookState.timers.find(x=>x.run===t.run);if(timer)notifyTimer(timer)}}
  }
  if(before!==cookStamp()||cookSignature!==cookStamp())repaintCooking()
 }finally{cookRefreshing=false}
}
function openCook(s){if(!s||!cookRun(s.run))return;router.go({page:'cookRun',id:s.run})}
function goCooking(){if(!ready||busy)return;const ss=cookState.sessions;if(ss.length===1){openCook(ss[0]);return}if(ss.length>1){show('cooking');return}show('timers')}
async function ensureCooking(r,settings={},expected=cookStore.scope){
 if(r.familyRef&&!familyAllowed(r.familyRef))return null;if(!ChefStore.publicId(String(r.id)))return null;
 if(expected!==cookStore.scope)return null;const existing=cookState.sessions.find(s=>s.recipe.id===r.id);if(existing)return existing;
 try{
  const version=await ChefBook.digest('SHA-256',new TextEncoder().encode(JSON.stringify(r)));
  if(expected!==cookStore.scope)return null;
  const s=ChefCooking.newSession(r,settings,version,crypto.randomUUID(),Date.now());
  const result=await cookChange({type:'start',value:s},expected,{paint:false});return result.ok?cookRun(result.run):null
 }catch(e){toast(e.message||'Не удалось начать приготовление');return null}
}
function selectField(label,options,value,allowEmpty=false){
 const wrap=el('label','','cook-field'),sel=el('select');sel.setAttribute('aria-label',label);
 if(allowEmpty){const o=el('option','Не выбрано');o.value='';sel.append(o)}
 for(const x of options){const o=el('option',x.title||x.name||x.id);o.value=x.id;sel.append(o)}
 sel.value=value??'';wrap.append(el('span',label),sel);return {wrap,sel}
}

const methodArtRows=[
 ['knead_manual','Вручную','manual','hand','ручной замес','замес вручную'],
 ['knead_mixer','В тестомесе','mixer','тестомес','замес в тестомесе'],
 ['breadmaker','В хлебопечке','bread_maker','хлебопечка','замес в хлебопечке'],
 ['air_fryer','В аэрогриле','airfryer','аэрогриль','аэрогриль (вариант)'],
 ['oven','В духовке','духовка','духовка (вариант)'],
 ['frying_pan','На сковороде','pan','skillet','сковорода'],
 ['multicooker','В мультиварке','multi_cooker','мультиварка'],
 ['steamer','На пару','steam','пароварка','в пароварке'],
 ['pot','В кастрюле','boil','кастрюля'],
 ['grill','На гриле','гриль'],
 ['microwave','В микроволновке','микроволновка'],
 ['no_heat','Без нагрева','noheat']
];
function methodArtwork(o){if(!o)return null;for(const value of [o.artworkKey,o.id,o.title]){const k=catalogKey(value);if(!k)continue;const row=methodArtRows.find(x=>x.some(t=>catalogKey(t)===k));if(row)return row}return null}
function defaultMethodTitle(g){const keys=g.options.map(o=>methodArtwork(o)?.[0]);if(g.id==='kneading'||keys.length&&keys.every(k=>['knead_manual','knead_mixer','breadmaker'].includes(k)))return 'Как замесим тесто?';if(['baking','cooking'].includes(g.id)||keys.length&&keys.every(k=>['oven','air_fryer','frying_pan','multicooker','steamer','pot','grill','microwave','no_heat'].includes(k)))return 'Где приготовим?';return g.title||g.label||'Способ приготовления'}
function methodTitle(g,recipe=null){
 const fallback=defaultMethodTitle(g),field=fallback==='Как замесим тесто?'?'kneadingQuestion':fallback==='Где приготовим?'||g.id==='legacy-route'?'cookingQuestion':null;
 if(!field||!recipe||typeof recipe[field]!=='string')return fallback;
 const question=recipe[field].trim();
 return !question||Array.from(question).length>100||/[\r\n]/.test(question)?fallback:question;
}
function methodOptionGroup(g,initial,onChange,allowEmpty=false,recipe=null){
 const wrap=el('fieldset','','method-group'),legend=el('legend',methodTitle(g,recipe),'method-legend');wrap.append(legend);const list=el('div','','method-options'),inputs=[];const groupName='chef-method-'+g.id;
 const options=[...g.options,...(allowEmpty?[null]:[])];
 for(const o of options){const value=o?.id||'',art=methodArtwork(o),label=String((g.id==='legacy-route'?o?.title:null)||art?.[1]||o?.title||o?.name||o?.id||'Без выбора').replace(/\s*\(вариант\)\s*$/iu,''),row=el('label','','method-option'),radio=el('input');radio.type='radio';radio.name=groupName;radio.value=value;radio.checked=value===(initial??'');radio.setAttribute('aria-label',label);
 const pic=el('span','','method-picture');if(art){const im=el('img');im.src='./art/method-'+art[0]+'.webp';im.alt='';im.onerror=()=>im.remove();pic.append(im)}
 row.append(pic,el('span',label,'method-option-label'),radio,el('span','','method-radio'));list.append(row);inputs.push(radio);radio.onchange=()=>{if(radio.checked)onChange()}}
 wrap.append(list);return {wrap,inputs,get value(){return inputs.find(x=>x.checked)?.value??null}}
}
function prepareCooking(r){
 if(r.familyRef&&!familyAllowed(r.familyRef))return;if(!ChefStore.publicId(String(r.id)))return;
 const old=cookState.sessions.find(s=>s.recipe.id===r.id);if(old){openCook(old);return}
 const expected=cookStore.scope,outer=el('section','','method-dialog'),head=el('div','','method-head'),title=el('h2','Как будем готовить?','method-title'),close=btn('×',closeDialog,'round-control method-close');
 title.tabIndex=-1;title.setAttribute('autofocus','');close.setAttribute('aria-label','Закрыть');const olive=stageArt('home-timer-olive-right');olive.classList.add('method-corner');head.append(olive,title,close,el('p',r.title,'method-dish'));outer.append(head);
 const content=el('div','','method-scroll'),form=el('div','','method-choices');
 const methods=[],products=recipeProductState(r);let legacy=null;
 const explanation=el('p','','method-explanation');explanation.setAttribute('role','status');explanation.hidden=true;
 const confirm=recipeAction('К первому шагу','hat',submit,true);confirm.classList.add('method-confirm');confirm.append(el('span','→','method-arrow'));confirm.setAttribute('aria-label','К первому шагу');
 let submitting=false;
 function values(){return {portions:r.basePortions>0?(recipePortions(r)||r.basePortions):null,methods:Object.fromEntries(methods.map(([k,f])=>[k,f.value||null])),choices:products.wire,legacyProducts:products.legacy,legacyRoute:legacy?.value||null,equipment:[]}}
 function validate(){const s=values();let error='';try{if(s.portions!==null&&(!Number.isInteger(s.portions)||s.portions<1||s.portions>10000))throw Error('Укажите допустимое количество порций.');ChefBook.methodSelection(r,s.methods);ChefBook.choiceSelection(r,s.choices);ChefCooking.legacyIngredientSelection(r,s.legacyProducts);if(!ChefCooking.steps(r,s.methods,s.legacyRoute).length)throw Error('Нет шагов для выбранного способа.')}catch(e){error='Уточните сочетание способов, продукты или количество порций.'}explanation.textContent=error;explanation.hidden=!error;confirm.disabled=submitting||!!error;return !error}
 try{
 const routes=ChefCooking.legacyRoutes(r);if(routes.length){legacy=methodOptionGroup({id:'legacy-route',title:'Способ приготовления',options:routes},routes[0].id,validate,false,r);form.append(legacy.wrap)}
 for(const g of ChefBook.methodGroups(r)){const f=methodOptionGroup(g,g.defaultOptionId??(g.required&&g.options.length===1?g.options[0].id:null),validate,!g.required,r);methods.push([g.id,f]);if(g.options.length>1||!g.required)form.append(f.wrap);else f.wrap.hidden=true}
 }catch(e){toast('Рецепт несовместим.');return}
 if(!form.childElementCount)form.append(el('p','Всё готово. Можно начинать приготовление.','method-ready'));
 content.append(form);outer.append(content,explanation,confirm);
 async function submit(){if(submitting||!validate()||expected!==cookStore.scope)return;submitting=true;confirm.disabled=true;const settings=values();const s=await ensureCooking(r,settings,expected);if(!s){submitting=false;validate();return}if(!outer.isConnected||expected!==cookStore.scope)return;closeDialog();afterCookDialog(()=>openCook(s))}
 dialog('Как будем готовить?',outer);if(outer.isConnected&&dlg.open)title.focus({preventScroll:true});validate()
}

function afterCookDialog(fn){const start=performance.now();function check(){if(!router?.pending&&!router?.state?.modal){fn();return}if(performance.now()-start<3000)setTimeout(check,40)}check()}
let completedCooking=null;
function cookingDone(){
 const s=completedCooking?.epoch===cookAccountEpoch&&completedCooking.scope===cookStore.scope?completedCooking.session:null;
 if(!s||(s.recipe.familyRef&&!familyAllowed(s.recipe.familyRef))){
  main.replaceChildren(heading('Готовим'),btn('К рецептам',()=>show('catalog'),'primary'));return
 }
 const art=el('img');art.src='./art/cook-character-success.webp';art.alt='';
 const card=add(el('section','','cook-completion'),heading('Готово!'),art,el('h3',s.recipe.title),el('p','Поздравляю! Приготовление завершено.'),stageArt('home-footer'));
 if(!s.recipe.familyRef)card.append(recipeAction('Добавить заметку','note',()=>recipeNoteDialog(s.recipe)));
 card.append(btn('Вернуться к рецепту',()=>openRecipe(s.recipe),'primary'),btn('На главную',()=>show('home'),'secondary'));main.replaceChildren(card)
}
function stopCooking(s,complete=false){
 const scope=cookStore.scope,epoch=cookAccountEpoch;let saving=false;
 dialog(complete?'Завершить приготовление?':'Отменить приготовление?',el('p','Прогресс этого блюда будет закрыт, его таймеры остановлены. Остальные приготовления и таймеры сохранятся.'),btn(complete?'Завершить':'Отменить приготовление',async()=>{
  if(saving)return;saving=true;
  const result=await cookChange({type:'finish',session:s.run},scope,{paint:false});if(!result.ok){saving=false;return}
  for(const key of cookAcknowledged)if(key.startsWith(scope+'|'+s.run+'|'))cookAcknowledged.delete(key);
  closeDialog();afterCookDialog(()=>{
   if(epoch!==cookAccountEpoch||scope!==cookStore.scope)return;
   if(page==='cookRun'&&router.state.route.id===s.run){
    if(complete){completedCooking={epoch,scope,session:s};router.replaceRoute({page:'cookingDone'})}
    else if(s.recipe.familyRef)openRecipe(s.recipe);
    else{pendingRecipe=s.recipe;router.replaceRoute({page:'recipe',id:String(s.recipe.id)})}
   }else repaintCooking();
   if(!complete)toast('Приготовление отменено.')
  })
 },'primary'))
}
async function launchCookTimer(s,key,definition,stepId=s?.stepId,expected=cookStore.scope){
 const duration=Number(definition.minSeconds)*1000;if(!Number.isFinite(duration)||duration<=0||duration>86400000*7){toast('Недопустимое время таймера');return null}
 const t={run:crypto.randomUUID(),session:s?.run??null,stepId:s?stepId:null,slot:String(key),title:definition.label||'Таймер',duration,end:Date.now()+duration,remaining:duration,status:'running',notified:false,rev:0};
 const result=await cookChange({type:'timer',session:t.session,value:t},expected,{paint:false});if(result.ok){repaintCooking();return timers.get(result.run)}return null
}
function cookTimerText(t){const secs=Math.ceil(ChefCooking.left(t)/1000);return Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0')}
function cookClock(t,cls='cook-clock'){const x=el('strong',ChefCooking.status(t)==='done'?'Готово!':cookTimerText(t),cls);x.dataset.cookClock=t.run;return x}
function timerControls(t,{stop=true}={}){
 const scope=cookStore.scope,run=t.run,rev=t.rev,st=ChefCooking.status(t),wrap=el('div','','cook-timer-controls');
 const action=(title,type,cls='small')=>btn(title,()=>cookChange({type,run,rev},scope),cls);
 if(st==='done'){
  const ack=action('✓','ack','primary');ack.setAttribute('aria-label','Подтвердить таймер '+t.title);wrap.append(ack);
  wrap.append(btn('Повторить',()=>changeTimerTime(t,'restart',null,scope),'small'))
 }else wrap.append(action(st==='paused'?'Продолжить':'Пауза',st==='paused'?'resume':'pause'));
 const edit=btn('Настроить',()=>timerSettings(t,scope),'small');edit.setAttribute('aria-label','Настроить таймер '+t.title);wrap.append(edit);
 if(stop){const b=action('×','stop');b.setAttribute('aria-label','Остановить таймер '+t.title);wrap.append(b)}
 return wrap
}
async function changeTimerTime(t,mode,ms,scope=cookStore.scope){
 if(mode==='restart'||mode==='set'||mode==='add')primeQuickCookBell();
 return cookChange({type:'timer-time',run:t.run,rev:t.rev,mode,ms},scope)
}
function timerSettings(t,scope){
 const choose=mode=>{closeDialog();afterCookDialog(()=>timerTimeDialog(t,mode,scope))};
 const confirm=mode=>{closeDialog();afterCookDialog(()=>dialog(mode==='reset'?'Сбросить таймер?':'Удалить таймер?',
  el('p',mode==='reset'?'Исходное время будет восстановлено на паузе.':t.title),
  btn(mode==='reset'?'Сбросить':'Удалить',async()=>{const r=mode==='reset'?await changeTimerTime(t,'reset',null,scope):await cookChange({type:'stop',run:t.run,rev:t.rev},scope);if(r.ok){closeDialog();afterCookDialog(repaintCooking)}},'primary'),btn('Отмена',closeDialog,'secondary')))};
 dialog('Настройки таймера',el('p',t.title),btn('Изменить оставшееся время',()=>choose('set'),'secondary'),
  btn('Продлить',()=>choose('add'),'secondary'),btn('Сбросить',()=>confirm('reset'),'secondary'),btn('Удалить',()=>confirm('stop'),'secondary'))
}
function timerTimeDialog(t,mode,scope){
 const total=mode==='add'?60:Math.ceil(ChefCooking.left(t)/1000);
 const fields=el('div','','timer-time-fields'),inputs=[];
 for(const [label,value] of [['Часы',Math.floor(total/3600)],['Минуты',Math.floor(total/60)%60],['Секунды',total%60]]){
  const input=el('input');input.type='number';input.min='0';input.max=label==='Часы'?'168':'59';input.step='1';input.value=String(value);input.setAttribute('aria-label',label);
  fields.append(add(el('label','','cook-field'),el('span',label),input));inputs.push(input)
 }
 dialog(mode==='add'?'Продлить таймер':'Оставшееся время',fields,btn(mode==='add'?'Продлить':'Сохранить',async()=>{
  const [h,m,s]=inputs.map(i=>Number(i.value)),ms=(h*3600+m*60+s)*1000;
  if(inputs.some(i=>i.value==='')||![h,m,s].every(Number.isSafeInteger)||h<0||m<0||m>59||s<0||s>59||ms<1000||ms>604800000){toast('Укажите время от 1 секунды до 168 часов.');return}
  const result=await changeTimerTime(t,mode,ms,scope);if(result.ok){closeDialog();afterCookDialog(repaintCooking)}
 },'primary'))
}
function timerCard(id,v){
 const r=timerRecipe(v),row=el('article','','timer-page-card cook-timer-card'),phase=v.durable?ChefCooking.status(v):'running';
 const clock=v.durable?cookLCD(ChefCooking.left(v),v.duration>=3600000,phase,v.run):el('p',timerText(v.end),'timer');
 if(!v.durable)clock.dataset.end=String(v.end);
 const info=add(el('div','','cook-timer-info'),el('strong',v.title,'timer-name'),r?el('p',homeTitle(r),'muted'):el('p','Кухонный таймер','muted'),clock);
 if(phase==='done')info.append(el('strong','Время вышло!','cook-timer-ended'));
 if(phase==='paused')info.append(el('span','На паузе','muted'));
 row.append(r?homeCover(r):stageArt('home-timer-main'),info);
 if(v.durable&&phase!=='done'){const progress=el('progress');progress.max=v.duration;progress.value=ChefCooking.left(v);progress.dataset.cookProgress=v.run;progress.setAttribute('aria-label','Оставшееся время');row.append(progress)}
 if(v.durable)row.append(timerControls(v));else row.append(btn('Остановить',()=>{timers.delete(id);updateLiveNav();timerBridge()},'secondary'));
 if(r)row.append(btn(v.stepId?'К шагу':'Открыть рецепт',()=>homeResume(v),'small'));return row
}
function timerPageHeading(){
 const h=el('div','','timer-page-heading');h.append(stageArt('home-timer-olive-left'),heading('Таймеры','h2'),stageArt('home-timer-olive-right'));return h
}
function alarmDialog(){
 const input=el('input');input.type='time';const now=new Date(Date.now()+3600000);input.value=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');input.setAttribute('aria-label','Время будильника');
 const name=el('input');name.placeholder='Название';name.setAttribute('aria-label','Название будильника');const scope=cookStore.scope;
 dialog('Будильник',add(el('label','','cook-field'),el('span','Разбудить в'),input),name,btn('Установить будильник',async()=>{
  if(!/^\d{2}:\d{2}$/.test(input.value)){toast('Укажите время.');return}
  const [h,m]=input.value.split(':').map(Number),target=new Date();target.setHours(h,m,0,0);if(target.getTime()<=Date.now())target.setDate(target.getDate()+1);
  primeQuickCookBell();const t=await launchCookTimer(null,crypto.randomUUID(),{minSeconds:Math.ceil((target.getTime()-Date.now())/1000),label:name.value.trim()||'Будильник · '+input.value},null,scope);
  if(t){closeDialog();afterCookDialog(repaintCooking)}
 },'primary'))
}
function manualTimer(){
 const fields=el('div','','timer-time-fields'),inputs=[];
 for(const [label,value] of [['Часы',0],['Минуты',5],['Секунды',0]]){
  const input=el('input');input.type='number';input.min='0';input.max=label==='Часы'?'168':'59';input.step='1';input.value=String(value);input.setAttribute('aria-label',label);
  fields.append(add(el('label','','cook-field'),el('span',label),input));inputs.push(input)
 }
 const scope=cookStore.scope,caption=el('h2','Кухонный таймер','manual-timer-title');caption.tabIndex=-1;caption.autofocus=true;let starting=false;
 dialog(caption,fields,btn('Запустить',async()=>{
  if(starting)return;
  const [h,m,s]=inputs.map(i=>Number(i.value)),seconds=h*3600+m*60+s;
  if(inputs.some(i=>i.value==='')||![h,m,s].every(Number.isSafeInteger)||h<0||m<0||m>59||s<0||s>59||seconds<1||seconds>604800){toast('Укажите время от 1 секунды до 168 часов.');return}
  starting=true;primeQuickCookBell();const t=await launchCookTimer(null,crypto.randomUUID(),{minSeconds:seconds,label:'Кухонный таймер'},null,scope);
  starting=false;if(t){closeDialog();afterCookDialog(repaintCooking)}
 },'primary'));if(caption.isConnected)caption.focus({preventScroll:true})
}
function sessionCard(s){
 const route=ChefCooking.steps(s.recipe,s.settings.methods,s.settings.legacyRoute),i=route.findIndex(x=>x.id===s.stepId),count=cookState.timers.filter(t=>t.session===s.run).length;
 const row=add(el('article','','panel home-resume cook-session-card'),add(el('div','','home-resume-head'),el('h3','Продолжить готовить'),btn('К рецепту',()=>openRecipe(s.recipe),'small'),btn('×',()=>stopCooking(s),'small')),add(el('div','','home-resume-row'),homeCover(s.recipe),add(el('div'),el('strong',homeTitle(s.recipe)),el('p','Шаг '+(i+1)+' из '+route.length+' · '+(route[i]?.title||''),'muted'),el('p',count?timerCount(count):'Без таймеров','muted')),btn('Продолжить',()=>openCook(s),'primary')));
 row.querySelector('.home-resume-head button:last-child').setAttribute('aria-label','Отменить приготовление '+s.recipe.title);return row
}
function cookingChooser(){main.replaceChildren(heading('Готовим'));const warning=cookWarning();if(warning)main.append(warning);for(const s of cookState.sessions)main.append(sessionCard(s));main.append(btn('Все таймеры',()=>show('timers'),'secondary'));if(!cookState.sessions.length)main.append(quietKitchen())}
function quietKitchen(){return add(el('section','','panel cook-quiet'),stageArt('cook-quiet-gnome'),heading('Что сегодня приготовим?','h3'),el('p','Нет активных таймеров.'),el('p','Загляните в книгу и выберите блюдо по душе.'),btn('К рецептам',()=>show('catalog'),'primary'))}
function moveStep(s,target){
 stopCookVoice();
 const active=cookState.timers.filter(t=>t.session===s.run&&t.stepId===s.stepId),scope=cookStore.scope;
 const move=decision=>cookChange({type:'step',session:s.run,from:s.stepId,to:target,decision},scope);
 if(!active.length)return move(null);
 dialog('Таймер ещё не подтверждён',el('p','Вы можете оставить таймер работать или остановить таймеры текущего шага.'),btn('Оставить таймеры',async()=>{const result=await move('keep');if(result.ok){closeDialog();afterCookDialog(repaintCooking)}},'primary'),btn('Остановить и перейти',async()=>{const result=await move('stop');if(result.ok){closeDialog();afterCookDialog(repaintCooking)}},'secondary'))
}

const cookAcknowledged=new Set();
const cookSlotKey=(s,slot)=>cookStore.scope+'|'+s.run+'|'+slot;
const cookDigitBits=[0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f];
const cookPolys=['2,0 14,0 16,2 14,4 2,4 0,2','12,5 14,3 16,5 16,12 14,14 12,12','12,17 14,15 16,17 16,24 14,26 12,24','2,25 14,25 16,27 14,29 2,29 0,27','0,17 2,15 4,17 4,24 2,26 0,24','0,5 2,3 4,5 4,12 2,14 0,12','2,12.5 14,12.5 16,14.5 14,16.5 2,16.5 0,14.5'];
function cookDigitalTime(ms){const n=Math.max(0,Math.ceil(ms/1000)),pad=x=>String(x).padStart(2,'0');return n>=3600?pad(Math.floor(n/3600))+':'+pad(Math.floor(n/60)%60)+':'+pad(n%60):pad(Math.floor(n/60))+':'+pad(n%60)}
function cookSvg(tag,attrs={}){const x=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,String(v));return x}
function paintCookDigits(box,time){
 if(box.dataset.value===time)return;box.dataset.value=time;box.setAttribute('aria-label',time);
 let x=0;const svg=cookSvg('svg',{'aria-hidden':'true',preserveAspectRatio:'xMidYMid meet'});
 for(const ch of time){const g=cookSvg('g',{transform:'translate('+x+' 0)'});if(ch===':'){for(const y of [7,18])g.append(cookSvg('rect',{x:1,y,width:4,height:4,rx:1,fill:'currentColor'}));x+=8.8}else{const bits=cookDigitBits[Number(ch)];cookPolys.forEach((points,i)=>g.append(cookSvg('polygon',{points,fill:bits&(1<<i)?'currentColor':'#7e854e',opacity:bits&(1<<i)?1:.08})));x+=18.8}svg.append(g)}
 svg.setAttribute('viewBox','0 0 '+Math.max(1,x-2.8)+' 29');box.replaceChildren(svg);
}
function cookLCD(ms,long,phase,run){
 const face=el('span','','cook-lcd'+(long?' is-long':'')+(phase==='done'?' is-expired':phase==='paused'?' is-paused':''));
 const digits=el('span','','cook-lcd-digits');digits.setAttribute('role','img');if(run)digits.dataset.cookLcd=run;paintCookDigits(digits,cookDigitalTime(ms));face.append(digits);return face
}
let cookSpeaking=null,cookVoiceSerial=0;
function stopCookVoice(){
 cookVoiceSerial++;const active=cookSpeaking;cookSpeaking=null;
 if(active){try{window.speechSynthesis?.cancel()}catch{}active.button.setAttribute('aria-label','Озвучить шаг');active.button.classList.remove('is-speaking')}
}
function cookVoice(text){
 const b=btn('',()=>{
  if(cookSpeaking?.button===b){stopCookVoice();return}
  stopCookVoice();
  try{
   if(!window.speechSynthesis||typeof SpeechSynthesisUtterance!=='function'){toast('Озвучка недоступна на этом устройстве.');return}
   const synth=window.speechSynthesis,voices=synth.getVoices(),ru=voices.filter(v=>/^ru(?:-|_|$)/i.test(v.lang));
   if(voices.length&&!ru.length){toast('Русский голос недоступен. Проверьте настройки устройства.');return}
   const u=new SpeechSynthesisUtterance(text);u.lang='ru-RU';if(ru.length)u.voice=ru.find(v=>v.localService)||ru[0];
   const serial=++cookVoiceSerial;cookSpeaking={button:b,utterance:u,serial,run:currentRun()?.run,step:currentRun()?.stepId};b.classList.add('is-speaking');b.setAttribute('aria-label','Остановить озвучку');
   const finish=()=>{if(cookSpeaking?.serial!==serial)return;cookSpeaking=null;b.classList.remove('is-speaking');b.setAttribute('aria-label','Повторить озвучку')};
   u.onend=finish;u.onerror=e=>{if(cookSpeaking?.serial!==serial)return;finish();if(!['canceled','interrupted'].includes(e.error))toast('Не удалось озвучить шаг. Проверьте русский голос в настройках устройства.')};
   synth.speak(u)
  }catch{stopCookVoice();toast('Озвучка недоступна.')}
 },'cook-voice');b.setAttribute('aria-label','Озвучить шаг');
 const svg=cookSvg('svg',{viewBox:'0 0 24 24','aria-hidden':'true'});svg.append(cookSvg('path',{d:'M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',fill:'none',stroke:'currentColor','stroke-width':1.5,'stroke-linecap':'round','stroke-linejoin':'round'}));b.append(svg);return b
}
function cookSegments(n,i){const wrap=el('div','','cook-segment-stack'),bar=el('div','','cook-segments');bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','Прогресс приготовления');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(n));bar.setAttribute('aria-valuenow',String(i+1));bar.style.setProperty('--segment-count',String(n));for(let j=0;j<n;j++)bar.append(el('span','','cook-segment'+(j<=i?' is-filled':'')));wrap.append(el('strong','Шаг '+(i+1)+' из '+n,'cook-step-count'),bar);return wrap}
function cookRangeDialog(s,slot,t,step,scope){const min=Number(t.minSeconds),max=Math.max(min,Number(t.maxSeconds)||min),launch=seconds=>launchCookTimer(s,slot,{...t,minSeconds:seconds},step.id,scope);if(min===max)return launch(min);const input=el('input');input.type='number';input.min=String(min/60);input.max=String(max/60);input.step='any';input.value=String(min/60);input.setAttribute('aria-label','Минуты таймера');dialog(t.label||'Таймер',el('p','Выберите время от '+(min/60)+' до '+(max/60)+' мин.'),add(el('label','','cook-field'),el('span','Минуты'),input),btn('Запустить',()=>{const seconds=Math.round(Number(input.value)*60);if(!Number.isFinite(seconds)||seconds<min||seconds>max){toast('Укажите время в пределах рецепта.');return}closeDialog();afterCookDialog(()=>launch(seconds))},'primary'))}
function cookPanelTimer(s,step,t,slot,active,scope){
 const phase=active?ChefCooking.status(active):'idle',ms=active?ChefCooking.left(active):Number(t.minSeconds)*1000,long=(active?active.duration:ms)>=3600000;
 const row=el('div','','cook-photo-timer'),lcd=cookLCD(ms,long,phase,active?.run),controls=el('div','','cook-timer-controls cook-photo-controls');
 if(phase==='idle'){const start=btn('▶ Запустить',()=>{primeQuickCookBell();return cookRangeDialog(s,slot,t,step,scope)},'cook-timer-start');start.setAttribute('aria-label','Запустить · '+(t.label||'Таймер'));controls.append(start)}
 else{const name=phase==='done'?'Подтвердить таймер '+active.title:phase==='paused'?'Продолжить':'Пауза',caption=phase==='done'?'✓':phase==='paused'?'▶':'Ⅱ';const action=btn(caption,async()=>{const result=await cookChange({type:phase==='done'?'ack':phase==='paused'?'resume':'pause',run:active.run,rev:active.rev},scope,{paint:false});if(result.ok&&phase==='done')cookAcknowledged.add(cookSlotKey(s,slot));repaintCooking()},'cook-timer-start cook-timer-state');action.setAttribute('aria-label',name);if(phase==='done')controls.append(el('span','Время вышло!','cook-timer-ended'));controls.append(action);const stop=btn('×',async()=>{const result=await cookChange({type:'stop',run:active.run,rev:active.rev},scope,{paint:false});if(result.ok)cookAcknowledged.add(cookSlotKey(s,slot));repaintCooking()},'cook-timer-stop');stop.setAttribute('aria-label','Остановить таймер '+active.title);controls.append(stop);
 const edit=btn('⋯',()=>timerSettings(active,scope),'cook-timer-stop');edit.setAttribute('aria-label','Настроить таймер '+active.title);controls.append(edit)}
 row.append(lcd,controls);return row
}
function cookAdvice(s,step,active){
 const tips=ChefBook.adviceFor(s.recipe,step,s.settings.methods);
 if(!tips.length&&active.some(t=>ChefCooking.status(t)!=='done'))tips.push({type:'waiting',text:'',status:true});
 return tips.map((tip,i)=>{const row=el('aside','','cook-advice'),img=el('img'),type=i===0&&tip.type==='tip'&&active.some(t=>ChefCooking.status(t)==='running')?'waiting':tip.type;img.src='./art/cook-character-'+type+(type==='warning'?'.png':'.webp');img.alt='';const copy=el('div','','cook-advice-copy');copy.append(add(el('div','','cook-advice-heading'),el('h3',tip.status?'Следим за временем':({warning:'Обрати внимание',waiting:'Пока ждём',tip:'Совет Гнома'})[tip.type]),stageArt('olive-right')));if(tip.text)copy.append(el('p',tip.text));row.append(img,copy);return row})
}


let quickCookBell=null,quickCookBellReady=false,quickCookBellPriming=false,signalBanner=null;
function bellEnabled(){return read('timer-sound',true)!==false}
function clearCookSignal(){
 if(quickCookBell){try{quickCookBell.pause();quickCookBell.currentTime=0}catch{}}
 signalBanner?.remove();signalBanner=null
}
function primeQuickCookBell(){
 if(!bellEnabled()||quickCookBellReady||quickCookBellPriming||typeof Audio!=='function')return;
 try{
  const a=quickCookBell||(quickCookBell=new Audio('./art/quick-bell.mp3'));a.preload='auto';a.muted=false;a.volume=0;quickCookBellPriming=true;
  const play=a.play();Promise.resolve(play).then(()=>{a.pause();a.currentTime=0;quickCookBellReady=true}).catch(()=>{}).finally(()=>{a.muted=false;quickCookBellPriming=false})
 }catch{quickCookBellPriming=false}
}
function ringQuickCookBell(){
 if(!bellEnabled())return;
 clearCookSignal();
 if(typeof Audio!=='function')return;
 try{
  const a=quickCookBell||(quickCookBell=new Audio('./art/quick-bell.mp3'));a.muted=false;a.volume=1;a.currentTime=0;
  signalBanner=el('aside','','cook-signal');signalBanner.setAttribute('role','status');
  signalBanner.append(el('strong','Время вышло!'),btn('Отключить сигнал',clearCookSignal,'secondary'));document.body.append(signalBanner);
  a.onended=()=>{signalBanner?.remove();signalBanner=null};
  Promise.resolve(a.play()).catch(()=>{signalBanner?.remove();signalBanner=null;toast('Звук заблокирован браузером. Нажмите на страницу перед запуском таймера.')})
 }catch{}
}

function quickCookingIngredients(s){
 if(dlg.open||familyUI.isOpen()||page!=='cookRun'||currentRun()?.run!==s.run||!cookStore.scope)return;
 const owner=cookStore.scope,live=currentRun();if(!live)return;
 let rows;try{rows=ChefCooking.quickIngredients(live)}catch{toast('Список ингредиентов недоступен. Приготовление сохранено.');return}
 if(owner!==cookStore.scope)return;
 if(cookState.timers.some(t=>ChefCooking.status(t)==='running'))primeQuickCookBell();
 const outer=el('section','','quick-ingredients-dialog'),header=el('div','','quick-ingredients-head'),title=heading('Ингредиенты','h2'),close=btn('×',closeDialog,'round-control quick-ingredients-close');title.tabIndex=-1;title.setAttribute('autofocus','');close.setAttribute('aria-label','Закрыть ингредиенты');header.append(title,close);outer.append(header,el('p',live.recipe.title,'quick-ingredients-dish'),el('p',live.settings.portions===null?(live.recipe.yieldLabel||'Исходное количество'):'Порции: '+live.settings.portions,'quick-ingredients-portions'));
 const scroll=el('div','','quick-ingredients-scroll'),list=el('div','','recipe-ingredient-list');let previous=null;
 for(const p of rows){const group=p.group||'';if(group!==previous&&group&&!/^ингредиенты$/i.test(group))list.append(el('h3',group,'recipe-ingredient-group'));previous=group;const icon=recipePageIcon(p.name,p.image,live.recipe.id,p.iconKey);
 const line=el('div','','recipe-ingredient-row');line.append(icon,el('span',p.name,'recipe-product-name'),el('span','','recipe-leader'),el('span',p.quantity,'recipe-amount'));list.append(line)}
 if(!rows.length)list.append(el('p','Ингредиенты не указаны','muted'));scroll.append(list);outer.append(scroll);
 dialog('Ингредиенты',outer);if(outer.isConnected&&dlg.open)title.focus({preventScroll:true})
}
function quickIngredientTrigger(s){const b=btn('',()=>quickCookingIngredients(s),'round-control quick-ingredients-trigger');b.setAttribute('aria-label','Ингредиенты');const im=el('img');im.alt='';im.src='./art/quick-basket.webp';b.append(im);return b}

function cookScreen(){
 const s=currentRun();main.dataset.cooking='true';
 if(!s){activeRecipe=null;main.replaceChildren(heading('Готовим'),panel(el('p','Приготовление недоступно для текущего профиля.'),btn('К рецептам',()=>show('catalog'),'primary')));return}
 activeRecipe=s.recipe;const route=ChefCooking.steps(s.recipe,s.settings.methods,s.settings.legacyRoute),i=route.findIndex(x=>x.id===s.stepId),baseStep=route[i],scope=cookStore.scope;
 let step=baseStep;try{if(baseStep)step=ChefBook.projectStep(s.recipe,baseStep,s.settings.methods,s.settings.choices)}catch{main.replaceChildren(el('p','Выбор ингредиентов устарел. Приготовление сохранено.'));return}
 if(!step){main.replaceChildren(el('p','Сохранённый шаг недоступен. Таймеры сохранены.'));return}
 main.replaceChildren(el('h2',s.recipe.title,'cook-reading-title'));const warning=cookWarning();if(warning)main.append(warning);
 const picture=el('div','','cook-photo cook-reading-photo'),src=(s.recipe.personal&&ChefPersonal.photo(step.userPhoto)?step.userPhoto:null)||asset(step.image),instruction=ChefBook.instruction(step);if(src){const img=el('img');img.src=src;img.alt=step.title||'Шаг приготовления';img.onerror=()=>img.replaceWith(el('div','','placeholder'));picture.append(img)}else picture.append(el('div','','placeholder'));
 const bar=el('div','','cook-photo-bar cook-reading-bar'),inner=el('div','','cook-bar-content'),active=cookState.timers.filter(t=>t.session===s.run&&t.stepId===s.stepId);
 const definitions=(step.timers||[]).map((t,j)=>({t,slot:step.id+':'+j})).filter(({t})=>Number(t?.minSeconds)>0&&(!Array.isArray(t.conditions)||!t.conditions.length||t.conditions.some(c=>Object.entries(c).every(([k,vs])=>Array.isArray(vs)&&vs.includes(s.settings.methods[k])))));
 for(const t of active)if(!definitions.some(d=>d.slot===t.slot))definitions.push({slot:t.slot,t:{label:t.title,minSeconds:t.duration/1000}});
 // Active timers stay visible; idle timers have the original digital preset.
 const shown=definitions.filter(d=>active.some(t=>t.slot===d.slot)||!cookAcknowledged.has(cookSlotKey(s,d.slot)));
 if(shown.length)for(const d of shown)inner.append(cookPanelTimer(s,step,d.t,d.slot,active.find(t=>t.slot===d.slot),scope));
 else inner.append(cookSegments(route.length,i));
 bar.append(inner);if(instruction&&step.voice!==false)bar.append(cookVoice(instruction));picture.append(bar,quickIngredientTrigger(s));main.append(picture,el('h3',step.title||'Шаг '+(i+1),'cook-reading-step'));if(instruction&&instruction!==step.title)main.append(el('p',instruction,'cook-reading-instruction'));
 for(const advice of cookAdvice(s,step,active))main.append(advice);
 for(const d of definitions.filter(d=>!shown.includes(d)))main.append(btn('Повторить: '+(d.t.label||'Таймер'),()=>{cookAcknowledged.delete(cookSlotKey(s,d.slot));redraw()},'secondary cook-return'));
 main.append(btn('К рецепту',()=>openRecipe(s.recipe),'secondary cook-return'));
 const buttons=el('div','','cook-reading-footer'),prev=btn('',()=>moveStep(s,route[i-1].id),'cook-back-step secondary');prev.append(el('span','←'),el('span','Назад'));prev.setAttribute('aria-label','Предыдущий шаг');prev.disabled=i===0;const next=btn('',()=>i+1<route.length?moveStep(s,route[i+1].id):stopCooking(s,true),'cook-next-step primary');next.append(el('span',i+1<route.length?'Следующий шаг':'Завершить'),el('span','→'));next.setAttribute('aria-label',i+1<route.length?'Следующий шаг':'Завершить готовку');buttons.append(prev,next);main.append(buttons);
 const cancel=btn('Отменить приготовление',()=>stopCooking(s),'recipe-link cook-cancel');main.append(cancel)
}

function timerBridge(){
  main.replaceChildren(timerPageHeading());const warning=cookWarning();if(warning)main.append(warning);
  const active=activeTimerList();
  if(!active.length)main.append(add(el('section','','timer-page-empty'),stageArt('cook-quiet-gnome'),el('h3','Пока всё спокойно!'),el('p','Нет запущенных таймеров.')));
  else for(const [id,v] of active)main.append(timerCard(id,v));
  const controls=el('div','','timer-page-actions');
  controls.append(btn('Новый таймер',manualTimer,'primary'),add(btn('',alarmDialog,'secondary'),el('strong','Будильник'),el('small','На выбранное время')));main.append(controls)
}
const bottomNav=document.querySelector('nav'),rootStyle=document.documentElement.style;
function navSize(){
 const box=bottomNav.getBoundingClientRect(),v=window.visualViewport;
 rootStyle.setProperty('--nav-space',Math.ceil(box.height)+'px');
 // iOS standalone and Safari can report different layout and visible heights.
 const gap=v&&v.scale===1?Math.max(0,box.bottom-v.height-v.offsetTop):0;
 if(!document.documentElement.classList.contains('chef-keyboard-open'))rootStyle.setProperty('--nav-viewport-gap',Math.ceil(gap)+'px')
}
if(typeof ResizeObserver==='function')new ResizeObserver(navSize).observe(bottomNav,{box:'border-box'});
window.addEventListener('resize',navSize,{passive:true});window.visualViewport?.addEventListener('resize',navSize,{passive:true});navSize();
setInterval(()=>{if(!ready)return;refreshCooking();for(const x of document.querySelectorAll('[data-cook-lcd]')){const t=timers.get(x.dataset.cookLcd);if(t)paintCookDigits(x,cookDigitalTime(ChefCooking.left(t)))}for(const x of document.querySelectorAll('[data-cook-progress]')){const t=timers.get(x.dataset.cookProgress);if(t)x.value=ChefCooking.left(t)}for(const x of document.querySelectorAll('[data-cook-clock]')){const t=timers.get(x.dataset.cookClock);if(t){const value=ChefCooking.status(t)==='done'?'Готово!':cookTimerText(t);if(x.textContent!==value)x.textContent=value}}if(!dlg.open){for(const [id,v] of timers)if(!v.durable&&v.end<=Date.now()){timers.delete(id);toast('Время вышло: '+v.title)}}updateLiveNav();if(page==='home'&&!dlg.open){const sig=activeTimerList().map(([id,v])=>id+(v.durable?':'+ChefCooking.status(v)+':'+v.rev:'')).join('|');if(homeDate!==localDay()||sig!==homeTimerSignature)redraw();else for(const x of main.querySelectorAll('[data-home-end]')){const end=Number(x.dataset.homeEnd);if(x.tagName==='PROGRESS')x.value=Math.min(x.max,Math.max(0,end-Date.now()));else{const t=timerText(end);if(x.textContent!==t)x.textContent=t}}}if(page==='timers'&&!dlg.open){const old=main.querySelectorAll('[data-end]');if(old.length!==activeTimerList().filter(([,v])=>!v.durable).length)timerBridge();else old.forEach(x=>x.textContent=timerText(Number(x.dataset.end)))}},1000);
function favorites(){return read('favorites',[])}
function isFavorite(r){return favorites().includes(String(r.id))}
async function favorite(r){const k=String(r.id),a=favorites();if(await save('favorites',a.includes(k)?a.filter(x=>x!==k):[...a,k])){if(activeRecipe)detail(r);else redraw()}}
const publicBookRoot=document.querySelector('meta[name="chef-public-book"]')?.content||null;
const approvedBookRoot='https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/main/';
function asset(path){const local=ChefBook.assetPath(path,location.href);if(!local||publicBookRoot!==approvedBookRoot)return local;
 const book=new URL('../',location.href);return new URL(new URL(local).pathname.slice(book.pathname.length),publicBookRoot).href
}
function cover(r,cls){const fallback=r.artworkException&&r.dishImage==null?null:photos.get(String(r.id)),path=(r.personal&&ChefPersonal.photo(r.userPhoto)?r.userPhoto:null)||asset(r.dishImage)||fallback;if(!path)return el('div','','placeholder');const i=el('img','',cls);i.alt=r.title;i.loading='lazy';i.decoding='async';i.onerror=()=>{if(fallback&&i.src!==fallback){i.src=fallback;return}i.replaceWith(el('div','','placeholder'))};i.src=path;return i}

const CATALOG_TILES=[["Блины и оладьи","breakfast"],["Чай и напитки","drinks"],["Выпечка","baking","Выпечка"],["Основные блюда","main_dishes"],["Супы","soups"],["Салаты","salads"],["Мясные блюда","meat"],["Рыба и морепродукты","seafood"],["Паста и лапша","pasta"],["Десерты","desserts"],["Аэрогриль","air_fryer"],["Хлебопечка","bread_maker"],["Пароварка","steamer"],["Тестомес","mixer"],["Духовка","oven"],["Сковорода","frying_pan"]];
const CATALOG_SORT=['По популярности','По алфавиту','Порядок книги'];
const catalogKey=s=>String(s??'').toLocaleLowerCase('ru').replace(/ё/g,'е').trim().replace(/\s+/g,' ');
const catalogKnown=s=>!!catalogKey(s)&&!['—','-','null','не указано','неизвестно','скоро'].includes(catalogKey(s));
const catalogBlank=()=>({max:0,difficulty:'',equipment:'',favorites:false,quick:false});
function catalogOptions(raw){const x=raw&&typeof raw==='object'?raw:{};return {sort:[0,1,2].includes(x.sort)?x.sort:catalogSavedSort(),max:[0,30,60,90,120,180,240,300].includes(x.max)?x.max:0,difficulty:typeof x.difficulty==='string'?x.difficulty.slice(0,100):'',equipment:typeof x.equipment==='string'?x.equipment.slice(0,100):'',favorites:x.favorites===true,quick:x.quick===true}}
function catalogSavedSort(){try{const n=Number(localStorage.getItem('gnome-chef-catalog-sort'));return [0,1,2].includes(n)?n:0}catch{return 0}}
let catalogFilters=catalogOptions(null);
function catalogOpens(){try{const x=JSON.parse(localStorage.getItem('gnome-chef-catalog-opens-v1')||'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{}}catch{return {}}}
function catalogCountOpen(r){if(r.personal||!ChefStore.publicId(String(r.id)))return;try{const x=catalogOpens(),k=String(r.id);x[k]=Math.min(1000000000,Math.max(0,Number(x[k])||0)+1);localStorage.setItem('gnome-chef-catalog-opens-v1',JSON.stringify(x))}catch{}}
function catalogTitle(r){const t=String(r.title||'');const short={1:[/^Белый хлеб на молоке/i,'Белый хлеб'],2:[/^Китайские паровые булочки/i,'Маньтоу'],3:[/^Куриная грудка с черносливом/i,'Куриная грудка с черносливом'],4:[/^Куриные рулетики/i,'Куриные рулетики'],5:[/^Ленивые хачапури/i,'Ленивые хачапури'],6:[/^Московские плюшки/i,'Московские плюшки'],7:[/^Сочная свинина в аэрогриле/i,'Свинина в аэрогриле'],8:[/^Цельнозерновой хлеб/i,'Цельнозерновой хлеб'],9:[/^Паста с креветками/i,'Паста с креветками'],10:[/^Свиные р[её]бра/i,'Рёбрышки в двух соусах'],11:[/^Ролл-торт/i,'Ролл-торт']}[r.id];return short&&short[0].test(t)?short[1]:t}
function catalogMinutes(raw){const s=catalogKey(raw).replace(/^(?:≈|~|около|примерно|до)\s*/,'');if(!catalogKnown(s))return null;const p=/(\d+(?:[.,]\d+)?)(?:\s*[-–—]\s*(\d+(?:[.,]\d+)?))?\s*(ч(?:ас(?:а|ов)?)?\.?|мин(?:ут(?:а|ы)?)?\.?|сек(?:унд(?:а|ы)?)?\.?)/g;let end=0,total=0;const units=new Set();for(const m of s.matchAll(p)){if(s.slice(end,m.index).trim())return null;const u=m[3][0],lo=Number(m[1].replace(',','.')),hi=Number((m[2]||m[1]).replace(',','.'));if(units.has(u)||hi<lo)return null;units.add(u);total+=hi*(u==='ч'?60:u==='с'?1/60:1);end=m.index+m[0].length}return units.size&&s.slice(end).trim()===''&&total>0&&total<=10080?Math.ceil(total):null}
function catalogEntry(r,opens){
 const names=[],equip=new Set(),categories=new Set([r.category,...(Array.isArray(r.additionalCategories)?r.additionalCategories:[])].filter(catalogKnown).map(catalogKey));
 function addNames(xs){for(const i of Array.isArray(xs)?xs:[]){if(!i||typeof i!=='object')continue;names.push(i.name||i.product||i.title||'',i.productId||'');addNames(i.alternatives);addNames(i.alternatives32)}}
 addNames(ChefBook.ingredients(r));addNames(r.ingredientDetails);
 function addEquip(x){for(const e of Array.isArray(x)?x:[x])if(typeof e==='string'&&catalogKnown(e))equip.add(catalogKey(e))}
 function walk(node){if(!node||typeof node!=='object')return;addEquip(node.equipment);addEquip(node.commonEquipment32);for(const k of ['methodGroups','options','methods','groups','stepGroups','steps'])for(const x of Array.isArray(node[k])?node[k]:[])walk(x)}
 walk(r);
 if(!Array.isArray(r.methodGroups)||!r.methodGroups.length)addEquip(({1:'Хлебопечка',8:'Хлебопечка',2:'Пароварка',5:'Сковорода',9:'Плита',7:'Аэрогриль',6:'Духовка',10:'Духовка'})[r.id]);
 const t=catalogKey(r.title), ing=catalogKey(names.join(' '));
 if(categories.has('домашняя выпечка'))categories.add('выпечка');
 if(/(?:^|\s)(?:блин|олад|панкейк)/.test(t))categories.add('блины и оладьи');
 if(categories.has('напитки')||/(?:^|\s)(?:чай|лимонад|компот|морс)/.test(t))categories.add('чай и напитки');
 if(/(?:говядин|свинин|свиные|курин|грудк|карбонат)/.test(ing))categories.add('мясные блюда');
 if(/(?:рыб|лосос|кревет|крабов|икр)/.test(ing))categories.add('рыба и морепродукты');
 const groupTitles=ChefBook.groups(r).map(g=>g.title||'').join(' '),equipmentText=catalogKey(r.title+' '+groupTitles);
 for(const [label,,alias] of CATALOG_TILES.slice(10)){const k=catalogKey(alias||label),stem=({сковорода:'сковород',пароварка:'паровар',духовка:'духовк',хлебопечка:'хлебопеч',тестомес:'тестомес'})[k]||k;if(categories.has(k)||equip.has(k)||equipmentText.includes(stem)){categories.add(k);equip.add(k)}}
 return {r,search:catalogKey([r.title,catalogTitle(r),r.category,...names].join(' ')),categories,equip,minutes:catalogMinutes(r.cookingTime),difficulty:catalogKey(r.difficulty),opens:Math.max(0,Number(opens[String(r.id)])||0)}
}
function catalogResults(options=catalogFilters,fav=false){const opens=catalogOpens(),q=catalogKey(query),cat=catalogKey(category),f=options;const rows=[...recipes,...personalRecipes()].filter(r=>!r.demoOnly32).map(r=>catalogEntry(r,opens)).filter(x=>q.split(' ').every(t=>x.search.includes(t))&&(!cat||x.categories.has(cat))&&(!f.max||x.minutes!==null&&x.minutes<=f.max)&&(!f.difficulty||x.difficulty===catalogKey(f.difficulty))&&(!f.equipment||x.equip.has(catalogKey(f.equipment)))&&(!(fav||f.favorites)||isFavorite(x.r))&&(!f.quick||[5,9].includes(Number(x.r.id))));if(f.sort===0)rows.sort((a,b)=>b.opens-a.opens);else if(f.sort===1)rows.sort((a,b)=>String(a.r.title).localeCompare(String(b.r.title),'ru'));return rows.map(x=>x.r)}
function catalogIcon(name){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.classList.add('catalog-icon');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',({search:'M20 20l-5-5M10 17a7 7 0 1 1 0-14 7 7 0 0 1 0 14',filter:'M3 5h8m4 0h6M3 12h3m4 0h11M3 19h11m4 0h3M11 3v4m-5 3v4m8 3v4',chevron:'m6 9 6 6 6-6',clock:'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0'})[name]);svg.append(p);return svg}
function catalogLabel(){return CATALOG_TILES.find(([label,,key])=>(key||label)===category||label===category)?.[0]||category||'Все категории'}
function catalogActive(f=catalogFilters){return Number(!!f.max)+Number(!!f.difficulty)+Number(!!f.equipment)+Number(f.favorites)+Number(f.quick)}
function catalogCount(n){const k=n%10,h=n%100;return n+' '+(h>=11&&h<=14?'рецептов':k===1?'рецепт':k>=2&&k<=4?'рецепта':'рецептов')}
function card(r){const a=el('article','','card catalog-card'),f=btn('',()=>favorite(r),'heart');a.dataset.recipeId=String(r.id);f.append(glyph('heart'));f.setAttribute('aria-pressed',String(isFavorite(r)));f.setAttribute('aria-label',isFavorite(r)?'Убрать из избранного':'В избранное');f.title=r.title;
 const pic=el('div','','catalog-picture');pic.append(cover(r,'cover'),f);
 const title=el('h3',catalogTitle(r));title.title=r.title;
 const meta=el('div','','catalog-facts');if(catalogKnown(r.cookingTime))meta.append(add(el('span','','catalog-fact'),catalogIcon('clock'),el('span',r.cookingTime)));if(catalogKnown(r.difficulty))meta.append(difficultyBadge(r.difficulty));
 const open=btn('Открыть рецепт',()=>openRecipe(r),'catalog-open');open.setAttribute('aria-description',r.title);open.title=r.title;open.append(el('span',r.title,'catalog-sr'));
 a.append(pic,add(el('div','','card-content'),title,meta),open);return a}
function catalogSheet(title,content,foot=null){const shell=el('section','','catalog-sheet');const head=el('div','','catalog-sheet-head'),close=btn('×',closeDialog,'catalog-close');close.setAttribute('aria-label','Закрыть');head.append(heading(title),close);const body=el('div','','catalog-sheet-body');body.append(content);shell.append(head,body);if(foot){foot.classList.add('catalog-sheet-foot');shell.append(foot)}dialog(title,shell)}
function catalogChoice(label,selected,fn){const b=btn(label,fn,'catalog-choice'+(selected?' is-selected':''));b.setAttribute('aria-pressed',String(selected));return b}
function catalogCategorySheet(refresh){const body=el('div'),select=key=>{category=key;closeDialog();refresh();};body.append(catalogChoice('Все рецепты',!category,()=>select('')));const grid=el('div','','catalog-category-grid');for(const [label,icon,alias] of CATALOG_TILES){const key=alias||label,b=catalogChoice('',category===key||category===label,()=>select(key));b.classList.add('catalog-category-tile');const im=el('img');im.src='./art/catalog-'+icon+'.webp';im.alt='';b.append(im,el('span',label));grid.append(b)}body.append(grid);catalogSheet('Категории рецептов',body)}
function catalogSortSheet(refresh){const body=el('div','','catalog-sort-list');CATALOG_SORT.forEach((s,i)=>body.append(catalogChoice(s,catalogFilters.sort===i,()=>{catalogFilters={...catalogFilters,sort:i};try{localStorage.setItem('gnome-chef-catalog-sort',String(i))}catch{}closeDialog();refresh()})));catalogSheet('Сортировка',body)}
function catalogFilterSheet(refresh,fav){let draft={...catalogFilters};const body=el('div','','catalog-filter-groups'),foot=el('div');const entries=recipes.map(r=>catalogEntry(r,{})),diff=[...new Set(recipes.map(r=>r.difficulty).filter(catalogKnown))].sort((a,b)=>a.localeCompare(b,'ru')),equipmentKeys=[...new Set(entries.flatMap(e=>[...e.equip]))];const equipment=equipmentKeys.map(k=>CATALOG_TILES.find(t=>catalogKey(t[0])===k)?.[0]||k[0].toUpperCase()+k.slice(1)).sort((a,b)=>a.localeCompare(b,'ru'));
 function draw(){body.replaceChildren();foot.replaceChildren();function group(title,options,key){const g=el('div','','catalog-filter-grid');for(const [label,value] of options)g.append(catalogChoice(label,draft[key]===value,()=>{draft[key]=value;draw()}));body.append(el('h3',title),g)}group('Время приготовления',[['Любое время',0],['До 30 мин',30],['До 1 ч',60],['До 1 ч 30 мин',90],['До 2 ч',120],['До 3 ч',180],['До 4 ч',240],['До 5 ч',300]],'max');group('Сложность',[['Любая сложность',''],...diff.map(s=>[s,s])],'difficulty');group('Оборудование и способы',[['Любое оборудование',''],...equipment.map(s=>[s,s])],'equipment');body.append(catalogChoice('Только избранные',fav||draft.favorites,()=>{draft.favorites=!draft.favorites;draw()}),catalogChoice('Быстрая подборка',draft.quick,()=>{draft.quick=!draft.quick;draw()}));foot.append(catalogChoice('Сбросить',false,()=>{draft={sort:draft.sort,...catalogBlank()};draw()}),catalogChoice('Показать рецепты ('+catalogResults(draft,fav).length+')',true,()=>{catalogFilters=catalogOptions(draft);closeDialog();refresh()}))}
 draw();catalogSheet('Фильтры',body,foot)}
function catalog(fav=false){main.dataset.catalog='true';main.replaceChildren();const input=el('input');input.type='search';input.placeholder='Найти рецепт или ингредиент';input.value=query;input.setAttribute('aria-label','Поиск рецептов');const clear=btn('×',()=>{input.value='';query='';refresh();input.focus()},'catalog-clear');clear.setAttribute('aria-label','Очистить поиск');const search=add(el('div','','catalog-search catalog-relief'),catalogIcon('search'),input,clear);const filter=btn('',()=>catalogFilterSheet(refresh,fav),'catalog-filter catalog-relief');const badge=el('span','','catalog-filter-badge');filter.append(catalogIcon('filter'),badge);const c=btn('',()=>catalogCategorySheet(refresh),'catalog-selector catalog-relief'),s=btn('',()=>catalogSortSheet(refresh),'catalog-selector catalog-relief');c.setAttribute('aria-label','Категория');s.setAttribute('aria-label','Сортировка');const cl=el('span'),sl=el('span');c.append(cl,catalogIcon('chevron'));s.append(sl,catalogIcon('chevron'));const h=heading('Все рецепты'),count=el('p','','catalog-count'),grid=el('div','','grid catalog-grid');
 main.append(add(el('div','','catalog-search-row'),search,filter),add(el('div','','catalog-selectors'),c,s),h,count,grid);
 const status=el('p','','muted');status.id='book-status';status.setAttribute('role','status');const retry=btn('Обновить книгу',sync,'small');retry.id='book-retry';const tools=el('details','','catalog-book-tools');tools.open=bookState==='failed';tools.append(el('summary','Книга и дополнительные действия'),status,actions(retry,btn(fav?'Все рецепты':'Избранное',()=>show(fav?'catalog':'favorites'),'secondary'),btn('Покупки',()=>show('shopping'),'secondary')));main.append(tools);
 function refresh(){cl.textContent=catalogLabel();sl.textContent=CATALOG_SORT[catalogFilters.sort];const n=catalogActive()+(fav&&!catalogFilters.favorites?1:0);filter.setAttribute('aria-label',n?'Фильтры рецептов, активных: '+n:'Фильтры рецептов');badge.textContent=n||'';badge.hidden=!n;clear.hidden=!query;h.textContent=query.trim()?'Результаты поиска':category?catalogLabel():fav?'Любимые рецепты':'Все рецепты';const rows=catalogResults(catalogFilters,fav);count.textContent=catalogCount(rows.length);count.hidden=!(n||query.trim()||category);grid.replaceChildren(...rows.map(card));if(!rows.length){const empty=el('div','','catalog-empty');empty.append(el('p',fav&&!query&&!category&&!catalogActive()?'Здесь появятся любимые рецепты':'По вашему запросу ничего не найдено'),catalogChoice('Сбросить фильтры',false,()=>{catalogFilters={sort:catalogFilters.sort,...catalogBlank()};category='';query='';input.value='';refresh()}));grid.append(empty)}router?.record()}
 input.oninput=()=>{query=input.value;refresh()};input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();input.blur()}});refresh();updateBookStatus()}

function ingredients(r){let rows;try{rows=Object.hasOwn(r,'ingredientChoices')?ChefBook.projectIngredients(r):ChefBook.ingredients(r)}catch{rows=ChefBook.ingredients(r)}return rows.filter(i=>typeof i.name==='string').map(i=>[i.name,typeof i.quantity==='string'?i.quantity:''])}
function groupList(r){return ChefBook.groups(r)}

const recipeIconMap={"вода комнатной температуры":"ingredients/water","вода":"ingredients/water","молоко комнатной температуры":"ingredients/milk","молоко":"ingredients/milk","сливочное масло":"ingredients/butter","соль":"ingredients/salt","сахар":"ingredients/sugar","мука molino grassi":"ingredients/flour","сухие дрожжи":"ingredients/yeast","сухие быстродействующие дрожжи":"ingredients/yeast","мука пшеничная":"ingredients/flour","пшеничная мука":"ingredients/flour","мука":"ingredients/flour","цельнозерновая мука":"ingredients/flour","растительное масло":"ingredients/vegetable_oil","куриное филе":"ingredients/chicken","чернослив без косточек":"ingredients/prunes","твердый сыр":"ingredients/cheese","сметана 20%":"ingredients/sour_cream","сметана":"ingredients/sour_cream","чеснок":"ingredients/garlic","горчица":"ingredients/mustard","паприка":"ingredients/spices","черный перец":"ingredients/spices","черный молотый перец":"ingredients/spices","грецкие орехи":"ingredients/walnuts","грецкие орехи (по желанию)":"ingredients/walnuts","яйцо":"ingredients/eggs","куриное яйцо":"ingredients/eggs","яйцо куриное":"ingredients/eggs","яйца":"ingredients/eggs","сыр":"ingredients/cheese","свинина (лучше шея)":"ingredients/pork","соевый соус":"ingredients/soy_sauce","мед":"ingredients/honey","мед (по желанию)":"ingredients/honey","паста (фетучини, тальятелле или спагетти)":"ingredients/dry_pasta","креветки очищенные":"ingredients/shrimp","сливки 20%":"ingredients/cream","вода от варки пасты":"ingredients/water","соус горчичный готовый":"ingredients/mustard","соус терияки":"ingredients/teriyaki","рис басмати (сухой)":"ingredients/rice","рис сухой":"ingredients/rice","майонез":"product_icons/mayonnaise","икра в сливочном соусе":"product_icons/roe","крабовые палочки":"product_icons/crab_sticks","красная рыба":"ingredients/fish","нори":"product_icons/nori","кефир":"product_icons/kefir","лук":"ingredients/onion","картофель":"ingredients/potato","помидор":"ingredients/tomato","томат":"ingredients/tomato","морковь":"ingredients/carrot","зелень":"ingredients/greens","грибы":"ingredients/mushrooms","говядина":"ingredients/beef","рыба":"ingredients/fish","лимон":"ingredients/lemon","томатная паста":"ingredients/tomato_paste"};
let recipePortionPreview=null;
function recipeLineIcon(name){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.classList.add('recipe-line-icon');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',({share:'M6 12 18 5M6 12l12 7M9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0',basket:'M3 9h18l-3 11H6L3 9m5 0 4-6 4 6M9 12l1 5m5-5-1 5',calc:'M6 2h12v20H6zM9 6h6M9 11h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1',note:'m4 16 12-12 4 4L8 20l-5 1 1-5M14 6l4 4',loaf:'M3 15c-2-4 3-8 9-9s11 1 10 5-6 7-12 7-6 0-7-3ZM8 9l2 3m3-4 2 3m3-3 1 2'})[name]);svg.append(p);return svg
}
function recipePageIcon(name,image,id,iconKey){
 const slot=el('span','','recipe-product-icon'),path=recipeIconMap[catalogKey(name)],custom=ChefBook.productImagePath(id,image),explicit=ChefBook.productIconPath(iconKey);
 const urls=[custom&&asset(custom),explicit&&asset(explicit),path&&'./art/recipe-product-'+path.replace('/','-')+'.webp'].filter(Boolean);
 if(urls.length){const im=el('img');im.alt='';im.loading='lazy';let index=0;im.src=urls[index];im.onerror=()=>{if(++index<urls.length)im.src=urls[index];else im.remove()};slot.append(im)}return slot
 }
function recipePortions(r){return recipePortionPreview?.id===String(r.id)&&recipePortionPreview.owner===store?.owner?recipePortionPreview.value:null}
function recipeProductState(r){const saved=read('recipe-products:'+r.id,{legacy:{},wire:{}});const wire={};for(const g of ChefBook.choiceGroups(r)){const value=saved.wire?.[g.id];wire[g.id]=g.options.some(o=>o.id===value)||g.mode==='optional'&&value===null?value:g.default}return {legacy:ChefCooking.legacyRecipeSelection(r,saved.legacy),wire}}
function recipeRows(r){try{const sel=recipeProductState(r);if(Object.hasOwn(r,'ingredientChoices'))return ChefBook.projectIngredients(r,sel.wire);return ChefCooking.legacyRecipeRows(r,sel.legacy)}catch{return ChefBook.ingredients(r)}}
function recipeAmount(r,value){const p=recipePortions(r);return p&&r.basePortions>0?ChefBook.scale(value,p/r.basePortions):value}
function recipePageRows(r){
 const root=el('div','','recipe-ingredient-list'),sel=recipeProductState(r),legacy=ChefCooking.legacyIngredientGroups(r),wire=ChefBook.choiceGroups(r);
 let previous=null,optionalPanel=null;
 function rowElement(row,compact=false){
  const name=String(row.name||''),value=recipeAmount(r,String(row.quantity||'')),line=el('div','','recipe-ingredient-row'+(compact?' is-compact':''));
  line.append(recipePageIcon(name,row.image,r.id,row.iconKey),el('span',name,'recipe-product-name'));
  if(!compact)line.append(el('span','','recipe-leader'));
  line.append(el('span',value,'recipe-amount'));return line
 }
 function optionalList(){
  if(!optionalPanel){optionalPanel=el('fieldset','','recipe-optional-list');optionalPanel.append(el('legend','По желанию'));root.append(optionalPanel)}
  return optionalPanel
 }
 function toggle(input,g,kind,o){
  input.onchange=async()=>{
   if(g.mode==='one'&&!input.checked)return;
   const before=sel[kind][g.id],y=window.scrollY;sel[kind][g.id]=input.checked?o.id:null;
   if(await save('recipe-products:'+r.id,sel)){if(activeRecipe?.id===r.id){redraw();window.scrollTo(0,y)}}
   else{sel[kind][g.id]=before;input.checked=before===o.id}
  }
 }
 function renderGroup(g,kind,base){
  const optional=g.mode==='optional',box=optional?optionalList():el('fieldset','','recipe-product-choice');
  if(!optional){box.append(el('legend','На выбор'));root.append(box)}
  for(const o of g.options){
   const label=el('label','',optional?'recipe-optional-row':'recipe-product-choice-row'),input=el('input');
   input.type=optional?'checkbox':'radio';input.name='recipe-'+r.id+'-'+kind+'-'+g.id;input.checked=sel[kind][g.id]===o.id;input.setAttribute('aria-label',o.name);
   const quantity=o.quantity??String(base?.quantity??'').replace(/\s*\(один вариант\)\s*$/iu,'');
   label.append(input,rowElement({...o,quantity,image:o.image??(optional?base?.image:undefined)},optional));box.append(label);toggle(input,g,kind,o)
  }
 }
 const ordinary=ChefBook.ingredients(r),deferred=[];
 for(const [i,row] of ordinary.entries()){
  const g=legacy.find(x=>x.index===i);
  if(g?.mode==='optional'||!g&&ChefBook.optionalIngredient(row)){deferred.push([row,g,i]);continue}
  const group=row.group||'';if(group!==previous&&group&&!/^ингредиенты$/i.test(group))root.append(el('h3',group,'recipe-ingredient-group'));previous=group;
  if(g)renderGroup(g,'legacy',row);else root.append(rowElement(row))
 }
 for(const [row,g,i] of deferred){
  if(g)renderGroup(g,'legacy',row);
  else optionalList().append(rowElement({...row,name:ChefBook.optionalName(row.name),quantity:/^по желанию$/iu.test(row.quantity)?'':row.quantity},true))
 }
 for(const g of wire.filter(x=>x.mode!=='optional'))renderGroup(g,'wire',null);
 for(const g of wire.filter(x=>x.mode==='optional'))renderGroup(g,'wire',null);
 if(!root.childElementCount)root.append(el('p','Ингредиенты смотрите в исходной инструкции.','muted'));return root
}
function calculatorShortcut(){
 const input=el('input');input.type='search';input.placeholder='Найти рецепт';input.setAttribute('aria-label','Найти рецепт для пересчёта');
 const list=el('div','','calculator-choices'),title=el('h3','Укажите рецепт');title.tabIndex=-1;title.autofocus=true;
 const owner=store.owner,rows=[...recipes,...personalRecipes()].filter(r=>r.basePortions>0&&ChefStore.publicId(String(r.id)));
 function paint(){const q=catalogKey(input.value),matches=rows.filter(r=>catalogKey(r.title).includes(q));list.replaceChildren(...matches.map(r=>btn(r.title,()=>{
  closeDialog();afterCookDialog(()=>{if(store.owner!==owner||page!=='home')return;openRecipe(r);if(activeRecipe?.id===r.id)recipeRecalculate(r)})
 },'secondary')));if(!matches.length)list.append(el('p','Рецепты не найдены.','muted'))}
 input.oninput=paint;paint();dialog('Калькулятор',title,input,list);if(title.isConnected)title.focus({preventScroll:true})
}
function recipeRecalculate(r){
 if(!Number.isFinite(r.basePortions)||r.basePortions<=0){toast('Для этого рецепта не указано исходное количество порций.');return}
 const input=el('input');input.type='number';input.min='1';input.max=String(Math.min(10000,Math.floor(r.basePortions*10)));input.step='1';input.value=String(recipePortions(r)||r.basePortions);input.setAttribute('aria-label','Количество порций');
 const preview=el('div','','recipe-calc-preview'),draw=()=>{preview.replaceChildren();const n=Number(input.value);if(!Number.isInteger(n)||n<1||n>Number(input.max)||n/r.basePortions<.1)return;for(const row of recipeRows(r)){const q=ChefBook.scale(row.quantity,n/r.basePortions);preview.append(add(el('div','','recipe-calc-row'),el('span',row.name),el('strong',q)))}};
 input.oninput=draw;draw();
 dialog('Пересчёт',el('p','Исходный выход: '+(r.yieldLabel||r.basePortions)+'; базовое количество: '+r.basePortions+'. Составные количества и «по вкусу», которые нельзя однозначно пересчитать, остаются без изменений.'),add(el('label','','cook-field'),el('span','Количество порций'),input),preview,btn('Применить',()=>{const n=Number(input.value);if(!Number.isInteger(n)||n<1||n>Number(input.max)||n/r.basePortions<.1){toast('Укажите допустимое количество порций.');return}recipePortionPreview={id:String(r.id),value:n,owner:store.owner};closeDialog();afterCookDialog(()=>{if(activeRecipe?.id===r.id)redraw()})},'primary'),btn('Исходные количества',()=>{recipePortionPreview=null;closeDialog();afterCookDialog(()=>{if(activeRecipe?.id===r.id)redraw()})}));
}
function recipeNoteDialog(r){
 if(!ChefStore.publicId(String(r.id))){toast('Личные заметки к закрытому семейному рецепту пока недоступны.');return}
 const key='recipe-note:'+r.id,owner=store.owner,field=el('textarea');field.rows=5;field.maxLength=10000;field.value=read(key,'');field.setAttribute('aria-label','Заметка к рецепту');
 dialog('Заметка к рецепту',field,btn('Сохранить',async()=>{if(store.owner!==owner)return;if(await save(key,field.value.trim())){closeDialog();toast('Заметка сохранена');afterCookDialog(()=>{if(activeRecipe?.id===r.id)redraw()})}},'primary'))
}
function familyNoteDialog(family,id,title){
 const owner=store.owner,allowed=()=>!!session&&store.owner===owner&&selectedFamily()===family&&ChefStore.uuid(id);
 if(!allowed()){toast('Доступ к семейной записи не подтверждён.');return}
 const key='recipe-note:family-'+id,field=el('textarea');field.rows=5;field.maxLength=10000;field.value=read(key,'');field.setAttribute('aria-label','Личная заметка');
 dialog('Личная заметка · '+title,field,btn('Сохранить',async()=>{if(!allowed()||!await confirmFamilyRecipe({familyRef:{family,id}})){toast('Доступ к семье изменился.');closeDialog();return}if(await save(key,field.value.trim())){closeDialog();toast('Личная заметка сохранена на устройстве')}},'primary'))
}
function personalRecipes(){return read('personal-recipes',[])}
function findRecipeById(id){return recipes.find(r=>String(r.id)===String(id))||personalRecipes().find(r=>String(r.id)===String(id))||[...familyVault.values()].find(r=>String(r.id)===String(id)&&familyAllowed(r.familyRef))}
function personalRecipeEditor(existing=null){
 const owner=store.owner,form=el('div','','personal-editor'),p=ChefPersonal;
 const state={cover:existing?.userPhoto||'',ingredients:(existing?.ingredients||[]).map(x=>({original:x,name:x.name||'',quantity:x.quantity||''})),
  steps:groupList(existing||{}).flatMap(g=>(g.steps||[]).map(s=>({original:s,title:s.title||'',text:ChefBook.instruction(s),photo:s.userPhoto||'',minutes:s.timers?.[0]?String(Math.ceil(s.timers[0].minSeconds/60)):''})))};
 if(!state.ingredients.length)state.ingredients.push({name:'',quantity:''});
 if(!state.steps.length)state.steps.push({title:'',text:'',photo:'',minutes:''});
 const section=t=>add(form,add(el('section','','personal-section'),el('h3',t))).lastElementChild;
 function input(parent,label,value,kind,change,max=200){const box=kind==='textarea'?el('textarea'):el('input');if(kind!=='textarea')box.type=kind||'text';else box.rows=3;
  box.value=value??'';box.maxLength=max;box.addEventListener('input',()=>change(box.value));parent.append(add(el('label','','personal-field'),el('span',label),box));return box}
 let busyPhotos=0,saveButton;
 function photoField(parent,label,value,change){
  const area=el('div','','personal-photo'),preview=el('div','','personal-preview'),controls=actions();area.append(el('strong',label),preview,controls);parent.append(area);
  let current=value,seq=0;
  function paint(){preview.replaceChildren();if(current&&p.photo(current)){const img=el('img');img.src=current;img.alt=label;preview.append(img)}else preview.append(el('span','Фото не выбрано','muted'));remove.disabled=!current}
  function picker(camera){const f=el('input');f.type='file';f.accept='image/*';if(camera)f.setAttribute('capture','environment');f.hidden=true;area.append(f);
   f.onchange=async()=>{const file=f.files?.[0];f.remove();if(!file)return;const ticket=++seq;busyPhotos++;if(saveButton)saveButton.disabled=true;
    try{const data=await p.optimize(file);if(ticket===seq){current=data;change(data);paint()}}catch(e){if(area.isConnected)toast(e.message)}finally{busyPhotos--;if(saveButton)saveButton.disabled=busyPhotos>0}};
   f.click()}
  const remove=btn('Удалить фото',()=>{seq++;current='';change('');paint()},'secondary');
  controls.append(btn('Из галереи',()=>picker(false),'secondary'),btn('Камера',()=>picker(true),'secondary'),remove);paint()
 }
 const basic=section('О рецепте');let title=existing?.title||'',category=existing?.category||'',difficulty=existing?.difficulty||'',portions=String(existing?.basePortions||2);
 const time=ChefBook.timeRange(existing?.cookingTime);let minutes=time&&time.minMinutes===time.maxMinutes?String(time.minMinutes):'',minutesChanged=false;
 input(basic,'Название',title,'text',v=>title=v);input(basic,'Категория',category,'text',v=>category=v);
 input(basic,'Сложность',difficulty,'text',v=>difficulty=v);
 const num=input(basic,'Количество порций',portions,'number',v=>portions=v);num.min='1';num.max='10000';
 const dur=input(basic,'Время приготовления, мин',minutes,'number',v=>{minutes=v;minutesChanged=true});dur.min='0';dur.max='10080';
 photoField(section('Фотография блюда'),'Главная фотография',state.cover,v=>state.cover=v);
 const products=section('Ингредиенты'),productRows=el('div','','personal-rows');products.append(productRows);
 function drawProducts(){productRows.replaceChildren();state.ingredients.forEach((row,i)=>{
  const card=el('div','','personal-row');input(card,'Продукт '+(i+1),row.name,'text',v=>row.name=v);
  input(card,'Количество и единица '+(i+1),row.quantity,'text',v=>row.quantity=v);
  card.append(btn('Удалить ингредиент '+(i+1),()=>{state.ingredients.splice(i,1);drawProducts()},'secondary'));productRows.append(card)
 })}
 products.append(btn('Добавить ингредиент',()=>{if(state.ingredients.length>=150)return;state.ingredients.push({name:'',quantity:''});drawProducts()},'primary'));drawProducts();
 const steps=section('Приготовление'),stepRows=el('div','','personal-rows');steps.append(stepRows);
 function drawSteps(){stepRows.replaceChildren();state.steps.forEach((row,i)=>{
  const card=el('div','','personal-row personal-step');card.append(el('h4','Шаг '+(i+1)));
  input(card,'Название шага '+(i+1),row.title,'text',v=>row.title=v);
  input(card,'Описание шага '+(i+1),row.text,'textarea',v=>row.text=v,10000);
  photoField(card,'Фотография шага '+(i+1),row.photo,v=>row.photo=v);
  const t=input(card,'Таймер шага '+(i+1)+', мин',row.minutes,'number',v=>row.minutes=v);t.min='0';t.max='10080';
  const up=btn('Выше',()=>{state.steps=p.move(state.steps,i,-1);drawSteps()},'secondary');up.disabled=i===0;
  const down=btn('Ниже',()=>{state.steps=p.move(state.steps,i,1);drawSteps()},'secondary');down.disabled=i===state.steps.length-1;
  const del=btn('Удалить шаг',()=>{state.steps.splice(i,1);drawSteps()},'secondary');del.disabled=state.steps.length===1;
  card.append(actions(up,down,del));stepRows.append(card)
 })}
 steps.append(btn('Добавить шаг',()=>{if(state.steps.length>=200)return;state.steps.push({title:'',text:'',photo:'',minutes:''});drawSteps()},'primary'));drawSteps();
 const noteSection=section('Заметки автора');let note=(existing?.notes||[]).find(x=>x.title==='Заметки автора')?.text||'';
 input(noteSection,'Заметки и советы',note,'textarea',v=>note=v,10000);
 saveButton=btn('Сохранить',async()=>{
  if(store.owner!==owner||busyPhotos)return;
  const products=state.ingredients.filter(x=>x.name.trim()||x.quantity.trim());
  if(products.some(x=>!x.name.trim())){toast('Укажите название каждого ингредиента.');return}
  let id=existing?.id;if(id==null){do{id=1000000000+crypto.getRandomValues(new Uint32Array(1))[0]%1000000000}while(findRecipeById(id))}
  let recipe;try{recipe=p.build(existing,id,{title,category,difficulty,portions,minutes,minutesChanged,cover:state.cover,ingredients:products,steps:state.steps,note});ChefBook.validateRecipe(recipe)}catch(e){toast(e.message||'Проверьте данные рецепта.');return}
  const list=personalRecipes(),at=list.findIndex(r=>r.id===id);if(existing&&at<0){toast('Рецепт уже удалён.');return}
  if(at<0)list.push(recipe);else list[at]=recipe;
  if(await save('personal-recipes',list)){closeDialog();toast('Личный рецепт сохранён на устройстве');afterCookDialog(()=>{if(page==='family')familyPage();else if(page==='recipe')detail(recipe);else redraw()})}
 },'primary');
 form.append(actions(saveButton));dialog(existing?'Изменить личный рецепт':'Личный рецепт',form)
}
function deletePersonalRecipe(r){
 const owner=store.owner;if(cookState.sessions.some(s=>s.recipe.id===r.id)){toast('Сначала завершите сохранённое приготовление.');return}
 dialog('Удалить личный рецепт?',el('p',r.title),btn('Удалить',async()=>{
  if(store.owner!==owner)return;const id=String(r.id);
  if(await saveMany({'personal-recipes':personalRecipes().filter(x=>x.id!==r.id),favorites:favorites().filter(x=>x!==id),plan:read('plan',[]).filter(x=>x.id!==id),['recipe-note:'+id]:'', ['recipe-products:'+id]:{legacy:{},wire:{}}})){
   closeDialog();afterCookDialog(()=>{if(page==='family')familyPage();else show('catalog')})
  }
 },'primary'),btn('Отмена',closeDialog,'secondary'))
}
function notificationSettings(){
 const box=panel(heading('Уведомления','h3')),supported=typeof Notification!=='undefined';
 const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
 const installed=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const enabled=read('notification-settings',{timers:false}).timers;
 const sound=el('label','','cook-sound-setting'),check=el('input');check.type='checkbox';check.checked=bellEnabled();
 check.onchange=async()=>{if(!await save('timer-sound',check.checked))check.checked=bellEnabled();if(!check.checked)clearCookSignal()};
 sound.append(check,el('span','Звуковой сигнал таймера'));box.append(sound);
 const label=el('p',!supported?'Уведомления браузера недоступны.':Notification.permission==='denied'?'Уведомления запрещены в настройках браузера.':'Уведомление при открытой книге или после возврата в неё. Для фоновой доставки нужен сервер.','muted');box.append(label);
 if(ios&&!installed){box.append(el('p','На iPhone и iPad добавьте книгу на экран «Домой» и откройте её оттуда для уведомлений.','muted'));return box}
 if(!supported||Notification.permission==='denied'){
  if(!supported)box.append(el('p','На iPhone и iPad добавьте книгу на экран «Домой» для поддержки Web Push. Фоновая доставка требует сервера.','muted'));
  return box
 }
 box.append(btn(enabled&&Notification.permission==='granted'?'Выключить уведомления':'Включить уведомления',async()=>{
  if(enabled&&Notification.permission==='granted'){if(await save('notification-settings',{timers:false}))box.replaceWith(notificationSettings());return}
  let permission=Notification.permission;try{if(permission==='default')permission=await Notification.requestPermission()}catch{}
  if(permission==='granted'){if(await save('notification-settings',{timers:true}))box.replaceWith(notificationSettings())}else{toast('Разрешение на уведомления не получено.');box.replaceWith(notificationSettings())}
 },'secondary'));return box
}
async function notifyTimer(t){
 if(typeof Notification==='undefined'||Notification.permission!=='granted'||!read('notification-settings',{timers:false}).timers)return;
 const s=t.session?cookRun(t.session):null,id=s&&ChefStore.publicId(String(s.recipe.id))?String(s.recipe.id):null;
 const options={body:s?.recipe.familyRef?'Таймер семейного рецепта':t.title,tag:'chef-timer-'+t.run,data:{recipeId:s?.recipe.familyRef?null:id}};
 try{const reg=await navigator.serviceWorker?.getRegistration();if(reg?.active&&reg.showNotification){await reg.showNotification('Время вышло',options);return}}catch{}
 try{const n=new Notification('Время вышло',options);n.onclick=()=>{window.focus();if(!dlg.open&&!familyUI.isOpen())show('timers');n.close()}}catch{}
}
function recipeShare(r){
 const publicId=!r.personal&&ChefStore.publicId(String(r.id)),canFamily=publicId&&session&&familyState.snapshot().status==='ready'&&familyState.snapshot().rows.length;
 const items=[];if(publicId){const link=new URL(location.href);link.hash='#/recipe/'+r.id;const payload={title:r.title,url:link.href};items.push(btn('Поделиться ссылкой',async()=>{try{if(navigator.share){await navigator.share(payload)}else if(navigator.clipboard){await navigator.clipboard.writeText(payload.url);toast('Ссылка скопирована')}else{const field=el('input');field.value=payload.url;field.readOnly=true;dialog('Ссылка на рецепт',field);field.select();return}closeDialog()}catch(e){if(e.name!=='AbortError')toast('Не удалось поделиться ссылкой.')}},'primary'))}if(canFamily)items.push(btn('Поделиться с семьёй',()=>{closeDialog();afterCookDialog(()=>shareRecipe(r))}));items.push(btn('В план',()=>{closeDialog();afterCookDialog(()=>addPlan(r))}));
 dialog('Поделиться',...items)
}
function recipePreviewSteps(r){try{const session=cookState.sessions.find(s=>s.recipe.id===r.id);if(session)return ChefCooking.steps(session.recipe,session.settings.methods,session.settings.legacyRoute);return ChefCooking.steps(r,ChefBook.methodSelection(r),null)}catch{return groupList(r).filter(g=>!g.alternative).flatMap(g=>g.steps||[])}}
function recipeStepCount(n){const k=n%10,h=n%100;return n+' '+(h>=11&&h<=14?'шагов':k===1?'шаг':k>=2&&k<=4?'шага':'шагов')}
function recipeAction(label,icon,fn,primary=false){const b=btn('',fn,'recipe-action'+(primary?' recipe-start primary':''));b.append(icon==='hat'?stageArt('chef_hat'):recipeLineIcon(icon),el('span',label));return b}
function detail(r){
 delete main.dataset.profile;activeRecipe=r;main.dataset.recipe='true';let usable=true;try{ChefBook.validateRecipe(r)}catch{usable=false}
 const valid=usable||!ChefStore.publicId(String(r.id)),publicId=ChefStore.publicId(String(r.id)),hasSteps=groupList(r).some(g=>g.steps?.length);
 main.replaceChildren();
 const hero=el('div','','recipe-hero'),controls=el('div','','recipe-hero-controls'),heart=btn('',()=>{const y=window.scrollY;return favorite(r).then(()=>window.scrollTo(0,y))},'round-control recipe-round');heart.append(glyph('heart'));heart.setAttribute('aria-pressed',String(isFavorite(r)));heart.setAttribute('aria-label',isFavorite(r)?'Убрать из избранного':'В избранное');
 const share=btn('',()=>recipeShare(r),'round-control recipe-round');share.append(recipeLineIcon('share'));share.setAttribute('aria-label','Поделиться');if(!r.familyRef)controls.append(heart);if(!r.personal)controls.append(share);hero.append(cover(r,'detail-cover'),controls);main.append(hero,el('h2',r.title,'recipe-title'));
 const facts=el('div','','recipe-facts');if(catalogKnown(r.cookingTime))facts.append(add(el('span','','recipe-fact'),catalogIcon('clock'),el('span',r.cookingTime)));if(r.yieldLabel||recipePortions(r))facts.append(add(el('span','','recipe-fact'),recipeLineIcon('loaf'),el('span',recipePortions(r)?recipePortions(r)+' порц.':r.yieldLabel)));if(catalogKnown(r.difficulty))facts.append(add(el('span','','recipe-fact'),difficultyBadge(r.difficulty)));main.append(facts);
 if(!valid)main.append(el('p','Сохранённая запись неполная или несовместима. Обновите книгу; исходные данные сохранены.','muted'));
 const ingredientsHead=el('div','','recipe-ingredient-head'),recalc=recipeAction('Пересчёт','calc',()=>recipeRecalculate(r));recalc.classList.add('recipe-link');recalc.disabled=!valid||!(r.basePortions>0);ingredientsHead.append(el('h3','Ингредиенты','recipe-ingredient-title'),recalc);main.append(ingredientsHead,recipePageRows(r));
 const shop=recipeAction(hasRecipeShopping(r)?'Обновить продукты в покупках':'Добавить продукты в покупки','basket',()=>addShopping(r,recipePortions(r)));shop.disabled=!valid;main.append(shop);
 const steps=recipePreviewSteps(r),prep=el('section','','recipe-overview');prep.append(heading('Приготовление','h3'),el('p',[recipeStepCount(steps.length),r.cookingTime].filter(Boolean).join(' · '),'recipe-overview-count'),el('p','Краткий обзор. Подробные инструкции, фотографии и таймеры — в режиме готовки.','recipe-overview-hint'));
 const timeline=el('ol','','recipe-timeline');const draw=all=>{timeline.replaceChildren(...steps.slice(0,all?steps.length:6).map((s,i)=>add(el('li','','recipe-timeline-row'),el('span',String(i+1),'recipe-step-number'),el('span',s.title||'Этап '+(i+1)))))};draw(false);prep.append(timeline);
 if(steps.length>6){let expanded=false;const all=btn('Все шаги',()=>{expanded=!expanded;draw(expanded);all.textContent=expanded?'Свернуть шаги':'Все шаги';all.setAttribute('aria-expanded',String(expanded))},'recipe-all');all.setAttribute('aria-expanded','false');prep.append(all)}
 main.append(prep);
 if(valid&&(publicId||r.familyRef)&&hasSteps)main.append(recipeAction(cookState.sessions.some(s=>s.recipe.id===r.id)?'Продолжить готовить':'Начать готовить','hat',()=>prepareCooking(r),true));
 if(r.personal&&!r.familyRef){main.append(recipeAction('Изменить рецепт','note',()=>personalRecipeEditor(r)));if(session&&familyState.snapshot().status==='ready'&&familyState.snapshot().rows.length)main.append(recipeAction('Передать семье','share',()=>familyUI.sharePersonal(r)))}
 if(r.familyRef){main.append(recipeAction(read('recipe-note:family-'+r.familyRef.id,'')?'Изменить заметку':'Добавить заметку','note',()=>familyNoteDialog(r.familyRef.family,r.familyRef.id,r.title)))}
 if(publicId&&!r.familyRef){const note=recipeAction(read('recipe-note:'+r.id,'')?'Изменить заметку':'Добавить заметку','note',()=>recipeNoteDialog(r));note.classList.add('recipe-link','recipe-note-link');main.append(note)}
 // Keep historical notes and the legacy timer/step deep link accessible in one place.
 const extra=el('section','','recipe-extra recipe-full-details');if(hasSteps)extra.style.display='none';
 for(const note of r.notes||[])if(note&&typeof note.text==='string')extra.append(el('h3',note.title||'Заметки автора'),el('p',note.text));
 if(r.recipeTip||r.tip)extra.append(el('h3','Совет Гнома'),el('p',r.recipeTip||r.tip));
 const ing=ingredients(r),ip=el('div','','recipe-legacy-ingredients'),state=read('ingredients:'+r.id,{});ing.forEach(([n,q],i)=>{const label=el('label','','ingredient'),check=el('input');check.type='checkbox';check.checked=!!state[i];check.onchange=async()=>{const before=!!state[i];state[i]=check.checked;if(!await save('ingredients:'+r.id,state)){state[i]=before;check.checked=before}};label.append(check,el('span',n),el('strong',q));ip.append(label)});extra.append(ip);
 const key='steps:'+r.id,done=read(key,{});for(const group of groupList(r)){extra.append(el('h3',(group.title||'Приготовление')));(group.steps||[]).forEach((s,i)=>{const sid=String(s.id||group.title+'-'+i),block=el('section','','step'+(done[sid]?' done':'')),ch=el('input');block.dataset.stepId=sid;ch.type='checkbox';ch.checked=!!done[sid];ch.setAttribute('aria-label','Отметить шаг');ch.onchange=async()=>{const before=!!done[sid];done[sid]=ch.checked;if(!await save(key,done)){done[sid]=before;ch.checked=before}block.classList.toggle('done',ch.checked)};block.append(add(el('div','','step-heading'),ch,el('h3',s.title||'Шаг '+(i+1),'step-text')));const img=asset(s.image);if(img){const im=el('img','','step-img');im.src=img;im.alt=s.title||'Шаг приготовления';im.loading='lazy';im.onerror=()=>im.remove();block.append(im)}block.append(el('p',ChefBook.instruction(s),'step-text'));(Array.isArray(s.timers)?s.timers:[]).filter(t=>t&&typeof t==='object').forEach((t,j)=>{if(valid&&ChefBook.instruction(s)&&Number(t.minSeconds)>0)block.append(btn('◷ '+(t.label||'Таймер')+' · '+Math.ceil(t.minSeconds/60)+' мин',()=>startTimer(r,sid+'-'+j,t,sid)))});extra.append(block)})}
 extra.append(btn('Сбросить прогресс',()=>dialog('Сбросить отметки?',el('p','Отметки шагов и ингредиентов этого рецепта будут очищены.'),btn('Сбросить',async()=>{if(!await saveMany({[key]:{},['ingredients:'+r.id]:{}}))return;for(const [k,v] of timers)if(!v.durable&&v.rid===String(r.id))timers.delete(k);closeDialog();detail(r)},'primary')),'secondary'));
 const original=el('details','','recipe-extra');original.append(el('summary','Исходный рецепт'),el('div',r.markdown||r.sourceMarkdown||'','original'));if(!groupList(r).some(g=>(g.steps||[]).some(s=>ChefBook.instruction(s))))original.open=true;extra.append(original);main.append(extra);
 const tools=actions(btn('В план',()=>addPlan(r),'secondary'));tools.classList.add('recipe-secondary-actions');if(!valid)tools.firstElementChild.disabled=true;main.append(tools)
}

async function startTimer(r,key,t,stepId=key){
 if(router?.state?.modal)return;const scope=cookStore.scope;let legacyRoute=null;try{const candidates=ChefCooking.legacyRoutes(r).filter(x=>x.ids.includes(stepId));if(candidates.length===1)legacyRoute=candidates[0].id}catch(e){toast(e.message);return}const s=await ensureCooking(r,{stepId,legacyRoute},scope);if(!s)return;
 const actual=s.stepId;if(stepId!==key&&stepId!==actual){toast('Откройте сохранённый шаг приготовления.');openCook(s);return}
 const v=await launchCookTimer(s,key,t,actual,scope);if(!v)return;
 const label=cookClock(v,'timer');dialog(t.label||'Таймер',label,btn('Остановить',async()=>{const current=timers.get(v.run);if(current&&current.rev===v.rev){const result=await cookChange({type:'stop',run:v.run,rev:v.rev},scope,{paint:false});if(result.ok){closeDialog();afterCookDialog(repaintCooking)}}}));
}
const planMeals=['Завтрак','Обед','Ужин','Перекус','Полдник','Десерт'];
let planSelected='',planMealPending=null;
function dateText(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function planDateValue(s){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');if(!m)return null;const d=new Date(+m[1],+m[2]-1,+m[3],12);return dateText(d)===s?d:null}
function shiftDate(s,n){const d=planDateValue(s)||new Date();d.setDate(d.getDate()+n);return dateText(d)}
function weekStart(s){const d=planDateValue(s)||new Date();return shiftDate(dateText(d),-((d.getDay()+6)%7))}
function planEntryKey(x,i){return x.uid||'old:'+i+':'+x.date+':'+x.id}
function editPlan(r=null,index=null,date=null,meal=planMealPending??0){
 const owner=store.owner,entries=read('plan',[]),old=index===null?null:entries[index];
 if(index!==null&&!old)return;
 if(!r&&old)r=findRecipeById(old.id);
 if(!r){toast('Рецепт недоступен.');return}
 const form=el('div','','form'),d=field(form,'Дата','date'),m=el('select'),p=field(form,'Количество порций','number');
 const ml=el('label','Приём пищи');ml.append(m);form.append(ml);
 for(const [i,name] of planMeals.entries()){const o=el('option',name);o.value=String(i);m.append(o)}
 d.value=old?.date||date||planSelected||dateText();m.value=String(old?.meal??meal);
 p.min='1';p.max='10000';p.step='1';p.value=String(old?.portions||r.basePortions||1);
 dialog(old?'Изменить блюдо':'Добавить в план',el('p',r.title),form,btn('Сохранить',async()=>{
  const portions=Number(p.value);if(!planDateValue(d.value)||!Number.isInteger(portions)||portions<1||portions>10000){toast('Проверьте дату и количество порций.');return}
  if(store.owner!==owner)return;
  const latest=read('plan',[]);if(old&&JSON.stringify(latest[index])!==JSON.stringify(old)){toast('План изменился. Откройте запись снова.');return}
  const entry={...old,uid:old?.uid||crypto.randomUUID(),date:d.value,meal:Number(m.value),id:String(r.id),title:r.title,portions,products:old?.products||recipeProductState(r)};
  if(old)latest[index]=entry;else latest.push(entry);
 if(await save('plan',latest)){const picking=planMealPending!==null;planSelected=d.value;planMealPending=null;closeDialog();toast(old?'План изменён':'Добавлено в план');afterCookDialog(()=>{if(picking)show('plan');else if(page==='plan')plan()})}
 },'primary'))
}
function familyProducts(r,portions,sel){
 const factor=portions&&r.basePortions?portions/r.basePortions:1;
 return Object.hasOwn(r,'ingredientChoices')?ChefBook.projectIngredients(r,sel.wire,portions):
  ChefCooking.legacyRecipeRows(r,sel.legacy).map(p=>({...p,quantity:ChefBook.scale(p.quantity,factor)}))
}
async function confirmFamilyRecipe(r){
 try{return familyAllowed(r.familyRef)&&!!await familyFetch(r.familyRef)}catch{return false}
}
async function familyShopping(r,portions,products=recipeProductState(r),source=null){
 if(!await confirmFamilyRecipe(r))return;
 const ref=r.familyRef;
 const ok=await familyWrite(d=>{
  const uid=source||'recipe:'+FC.key(ref),old=d.shopping.find(x=>x.source===uid);
  const entry={uid:old?.uid||crypto.randomUUID(),source:uid,ref,portions:portions||r.basePortions||1,products,checked:old?.checked||{}};
  d.shopping=d.shopping.filter(x=>x.source!==uid);d.shopping.push(entry)
 });
 if(ok){toast('Список покупок обновлён');if(activeRecipe?.id===r.id||page==='shopping')redraw()}
}
function familyPlan(r,old=null){
 if(!familyAllowed(r.familyRef))return;
 const form=el('div','','form'),d=field(form,'Дата','date'),m=el('select'),p=field(form,'Количество порций','number'),label=el('label','Приём пищи');
 label.append(m);form.append(label);planMeals.forEach((v,i)=>{const o=el('option',v);o.value=String(i);m.append(o)});
 d.value=old?.date||planSelected||dateText();m.value=String(old?.meal??planMealPending??0);p.min='1';p.max='10000';p.value=String(old?.portions||r.basePortions||1);
 dialog(old?'Изменить блюдо':'Добавить в план',el('p',r.title),form,btn('Сохранить',async()=>{
  const portions=Number(p.value);if(!planDateValue(d.value)||!Number.isInteger(portions)||portions<1||portions>10000){toast('Проверьте дату и порции.');return}
  if(!await confirmFamilyRecipe(r))return;
  if(await familyWrite(data=>{
   const entry={uid:old?.uid||crypto.randomUUID(),ref:r.familyRef,date:d.value,meal:Number(m.value),portions,products:old?.products||recipeProductState(r)};
   data.plan=data.plan.filter(x=>x.uid!==entry.uid);data.plan.push(entry)
  })){planSelected=d.value;planMealPending=null;closeDialog();toast('План сохранён');afterCookDialog(()=>{if(page==='plan')redraw()})}
 },'primary'))
}
function familyPlanRows(date,meal){
 return familyData().plan.filter(x=>x.date===date&&x.meal===meal&&familyAllowed(x.ref)).map(x=>({x,r:familyVault.get(FC.key(x.ref))})).filter(v=>v.r)
}
function planDishRow(r,title,portions,open,edit,remove){
 const row=el('div','','plan-entry'),copy=el('div','','plan-entry-copy'),menu=el('details','','plan-entry-menu');
 const name=btn(title,open,'plan-entry-title');copy.append(name,el('span','Порции: '+portions,'muted'));
 const toggle=el('summary','•••');toggle.setAttribute('aria-label','Действия с блюдом: '+title);
 const choices=el('div','','plan-entry-choices');
 for(const [label,action] of [['Изменить',edit],['Удалить',remove]])choices.append(btn(label,()=>{menu.open=false;action()},'small'));
 menu.append(toggle,choices);row.append(r?cover(r,'plan-photo'):el('div','','placeholder plan-photo'),copy,menu);return row
}
function familyPlanRow(x,r){
 return planDishRow(r,r.title,x.portions,()=>openFamily(x.ref),()=>familyPlan(r,x),
  ()=>dialog('Удалить блюдо?',el('p',r.title),btn('Удалить',async()=>{if(await familyWrite(d=>{d.plan=d.plan.filter(v=>v.uid!==x.uid)})){closeDialog();afterCookDialog(redraw)}},'primary')))
}
function familyShoppingPanel(){
 const entries=familyData().shopping.filter(x=>familyAllowed(x.ref)&&familyVault.has(FC.key(x.ref)));
 if(!entries.length)return null;
 const box=panel(heading('Семейные рецепты','h3'));
 for(const x of entries){
  const r=familyVault.get(FC.key(x.ref));let rows=[];try{rows=familyProducts(r,x.portions,x.products)}catch{continue}
  box.append(el('h4',r.title));
  rows.filter(v=>v.shopping!==false).forEach((v,i)=>{
   const ch=el('input');ch.type='checkbox';ch.checked=!!x.checked[i];
   ch.onchange=async()=>{const checked=ch.checked;if(await familyWrite(d=>{const item=d.shopping.find(y=>y.uid===x.uid);if(item)item.checked[i]=checked}))redraw()};
   box.append(add(el('label','','ingredient'),ch,el('span',ChefBook.optionalName(v.name)),el('strong',v.quantity)))
  });
  box.append(btn('Удалить из покупок',async()=>{if(await familyWrite(d=>{d.shopping=d.shopping.filter(y=>y.uid!==x.uid)}))redraw()},'secondary'))
 }
 return box
}

function addPlan(r){if(r.familyRef)familyPlan(r);else editPlan(r)}
function plan(){
 const selected=planSelected||dateText(),start=weekStart(selected),entries=read('plan',[]);
 const caption=d=>new Intl.DateTimeFormat('ru',{day:'numeric',month:'long'}).format(planDateValue(d));
 const select=d=>{planSelected=d;plan()};
 main.replaceChildren(heading('План питания'));
 const week=el('div','','plan-week-switch');week.append(btn('‹',()=>select(shiftDate(selected,-7)),'round-control'),el('strong',caption(start)+' – '+caption(shiftDate(start,6))),btn('›',()=>select(shiftDate(selected,7)),'round-control'));main.append(week);
 const days=el('div','','plan-days'),fmtDay=new Intl.DateTimeFormat('ru',{weekday:'short'});
 for(let i=0;i<7;i++){const day=shiftDate(start,i),b=btn('',()=>select(day),'plan-day'+(day===selected?' selected':''));b.append(el('span',fmtDay.format(planDateValue(day))),el('strong',String(planDateValue(day).getDate())));b.setAttribute('aria-pressed',String(day===selected));days.append(b)}
 main.append(days,heading(caption(selected),'h3'));
 if(selected!==dateText())main.append(btn('Сегодня',()=>select(dateText()),'secondary'));
 for(const [meal,name] of planMeals.entries()){
  const rows=entries.map((x,i)=>({x,i})).filter(({x})=>x.date===selected&&(x.meal??-1)===meal);
  const familyRows=familyPlanRows(selected,meal);if(meal>=3&&!rows.length&&!familyRows.length)continue;
  const card=el('section','','plan-meal'),head=el('div','','plan-meal-head');
  const art=['catalog-breakfast','catalog-soups','catalog-main_dishes','home-timer','home-timer','home-timer'][meal];
  const image=el('img');image.src='./art/'+art+(art.startsWith('catalog-')?'.webp':'.png');image.alt='';
  head.append(image,el('h3',name));card.append(head);
  for(const {x,i} of rows){
   const r=findRecipeById(x.id);card.append(planDishRow(r,x.title,x.portions||1,
    ()=>{if(r)openRecipe(r);else toast('Рецепт недоступен')},()=>editPlan(null,i),()=>removePlan(i,x)))
  }
  for(const {x,r} of familyRows)card.append(familyPlanRow(x,r))
  card.append(btn('⊕  Добавить блюдо',()=>{planSelected=selected;planMealPending=meal;show('catalog')},'plan-add'));main.append(card)
 }
 const old=entries.map((x,i)=>({x,i})).filter(({x})=>x.date===selected&&x.meal==null);
 if(old.length){const card=panel(heading('Без приёма пищи','h3'));for(const {x,i} of old)card.append(el('p',x.title),btn('Изменить',()=>editPlan(null,i),'secondary'),btn('Удалить',()=>removePlan(i,x),'secondary'));main.append(card)}
 main.append(btn('Покупки на неделю',()=>planShopping(start),'primary'),btn('Открыть покупки',()=>show('shopping'),'secondary'))
}
function removePlan(index,item){const owner=store.owner;dialog('Удалить блюдо из плана?',el('p',item.title),btn('Удалить',async()=>{const p=read('plan',[]);if(store.owner!==owner||JSON.stringify(p[index])!==JSON.stringify(item))return;p.splice(index,1);if(await save('plan',p)){closeDialog();afterCookDialog(plan)}},'primary'),btn('Отмена',closeDialog,'secondary'))}
function planShopping(start){
 const owner=store.owner,end=shiftDate(start,6),rows=read('plan',[]).map((x,i)=>({x,key:planEntryKey(x,i)})).filter(({x})=>x.date>=start&&x.date<=end);
 const familyRows=familyData().plan.filter(x=>x.date>=start&&x.date<=end&&familyAllowed(x.ref)&&familyVault.has(FC.key(x.ref)));if(!rows.length&&!familyRows.length){toast('На этой неделе нет блюд.');return}
 const list=el('div','','form'),checks=[];
 for(const {x,key} of rows){const c=el('input');c.type='checkbox';c.checked=true;checks.push({x,key,c});list.append(add(el('label','','ingredient'),c,el('span',x.date+' · '+x.title)))}
 for(const x of familyRows){const r=familyVault.get(FC.key(x.ref)),c=el('input');c.type='checkbox';c.checked=true;checks.push({family:x,c});list.append(add(el('label','','ingredient'),c,el('span',x.date+' · '+r.title)))}
 dialog('Покупки по плану',list,btn('Обновить покупки',async()=>{
  if(store.owner!==owner)return;
  const existing=read('shopping',[]),prior=existing.filter(x=>x.planContribution===start);
  const next=existing.filter(x=>x.planContribution!==start);
  for(const {x,key,c,family:fx} of checks){if(!c.checked||fx)continue;const r=findRecipeById(x.id);if(!r){toast('Рецепт недоступен: '+x.title);return}
   const sel=x.products||recipeProductState(r),factor=x.portions&&r.basePortions?x.portions/r.basePortions:1;
   let products;
   try{products=Object.hasOwn(r,'ingredientChoices')?ChefBook.projectIngredients(r,sel.wire||{},x.portions):ChefCooking.legacyRecipeRows(r,sel.legacy||{}).map(p=>({...p,quantity:ChefBook.scale(p.quantity,factor)}))}catch{toast('Проверьте варианты ингредиентов: '+r.title);return}
   products.filter(p=>p.shopping!==false).forEach((p,i)=>{const title=[ChefBook.optionalName(p.name),p.quantity].filter(Boolean).join(' — '),source=key+':'+(p.id||p.choiceGroupId||i);
    next.push({title,checked:prior.some(v=>v.planSource===source&&v.title===title&&v.checked),planContribution:start,planSource:source})})
  }
  for(const x of familyRows){const r=familyVault.get(FC.key(x.ref));if(r&&checks.some(v=>v.family===x&&v.c.checked))await familyShopping(r,x.portions,x.products,'plan:'+start+':'+x.uid);else await familyWrite(d=>{d.shopping=d.shopping.filter(v=>v.source!=='plan:'+start+':'+x.uid)})}
  if(await save('shopping',next)){closeDialog();toast('Покупки обновлены');afterCookDialog(()=>show('shopping'))}
 },'primary'))
}
function hasRecipeShopping(r){if(r.familyRef)return familyData().shopping.some(x=>x.source==='recipe:'+FC.key(r.familyRef));return read('shopping',[]).some(x=>x.recipeContribution===String(r.id))}
 async function addShopping(r,portions=null){
  if(r.familyRef)return familyShopping(r,portions);
  if(ChefStore.publicId(String(r.id))){try{ChefBook.validateRecipe(r)}catch{toast('Рецепт несовместим; обновите книгу.');return}}
  const rid=String(r.id),existing=read('shopping',[]),sel=recipeProductState(r);
  let next;
  if(Object.hasOwn(r,'ingredientChoices'))next=ChefBook.replaceContribution(existing,r,sel.wire,portions);
  else{
   const prior=existing.filter(x=>x.recipeContribution===rid),rows=recipeRows(r);
   next=[...existing.filter(x=>x.recipeContribution!==rid),...rows.filter(x=>x.shopping!==false).map((x,i)=>{
    const quantity=portions&&r.basePortions>0?ChefBook.scale(x.quantity,portions/r.basePortions):x.quantity;
    const title=[ChefBook.optionalName(x.name),quantity].filter(Boolean).join(' — '),key='legacy:'+i;
    return {title,checked:prior.some(p=>p.contributionKey===key&&p.title===title&&p.checked),recipeContribution:rid,contributionKey:key}
   })]
  }
  if(await save('shopping',next)){toast('Список покупок обновлён');if(activeRecipe?.id===r.id)redraw()}
 }
// Pantry stores only product names in the current account's local workspace.
const pantryKey=ChefPantry.key;
function pantryPage(){
 const all=[...recipes,...personalRecipes()],known=new Map();
 for(const r of all)for(const [name] of ingredients(r)){const key=pantryKey(name);if(key)known.set(key,ChefBook.optionalName(name))}
 const selected=new Set((Array.isArray(read('pantry',[]))?read('pantry',[]):[]).filter(x=>typeof x==='string'&&known.has(x)));
 const title=heading('Продукты дома'),section=panel(),count=el('strong'),search=el('input'),grid=el('div','','pantry-grid'),results=el('section','','pantry-results');
 search.type='search';search.placeholder='Найти продукт';search.setAttribute('aria-label','Найти продукт');
 const updateCount=()=>{count.textContent='Выбрано продуктов: '+selected.size};
 const persist=async next=>{if(await save('pantry',[...next])){selected.clear();for(const k of next)selected.add(k);updateCount();return true}return false};
 let busyPantry=false;
 function fill(){
  grid.replaceChildren();const q=pantryKey(search.value);
  for(const [key,name] of [...known].sort((a,b)=>a[1].localeCompare(b[1],'ru'))){
   if(!key.includes(q))continue;
   const ch=el('input');ch.type='checkbox';ch.checked=selected.has(key);
   const label=add(el('label','','pantry-item'),ch,el('span',name));
   ch.onchange=async()=>{if(busyPantry){ch.checked=selected.has(key);return}busyPantry=true;const next=new Set(selected);if(ch.checked)next.add(key);else next.delete(key);if(!await persist(next))ch.checked=selected.has(key);busyPantry=false};
   grid.append(label)
  }
  if(!grid.childElementCount)grid.append(el('p','Продукт не найден.'));
 }
 function match(){
  results.replaceChildren();results.append(heading('Подходящие идеи'));
  if(!selected.size){results.append(el('p','Пока ничего не отмечено.'));return}
  const scored=ChefPantry.match(all,selected);
  for(const {r,missing,score} of scored){
   results.append(panel(el('h3',r.title),el('p','Совпадение: '+Math.round(score*100)+'%'),el('p',missing.length?'Не отмечены: '+missing.join(', '):'Все обязательные продукты отмечены. Проверьте количество.'),btn('Открыть рецепт',()=>openRecipe(r),'primary')))
  }
  if(!scored.length)results.append(el('p','Подходящих рецептов пока нет.'));
 }
 section.append(count,search,grid,btn('Подобрать рецепты',()=>{match();results.scrollIntoView({block:'start',behavior:'smooth'})},'primary'),btn('Очистить список',async()=>{if(busyPantry)return;busyPantry=true;if(await persist(new Set())){fill();results.replaceChildren()}busyPantry=false},'secondary'));
 search.oninput=fill;updateCount();fill();
 main.replaceChildren(title,el('p','Отметьте продукты. Подбор сравнивает названия и не проверяет количество и срок годности.'),section,results)
}
function shopping(){
 main.replaceChildren(heading('Покупки'));const p=read('shopping',[]),i=el('input');i.placeholder='Добавить продукт';
 main.append(add(el('div','','toolbar'),i,btn('Добавить',async()=>{if(i.value.trim()){const next=[...p,{title:i.value.trim(),checked:false}];if(await save('shopping',next))shopping()}},'primary')));
 const groups=ChefBook.shoppingGroups(p);
 if(!p.length)main.append(panel(el('p','Список пока пуст. Добавьте продукты из рецепта.')));
 else{
  const section=el('section','','shopping-section'),head=el('div','','shopping-section-head'),art=el('img');
  art.src='./art/quick-basket.webp';art.alt='';head.append(el('span','Продукты ('+groups.length+')'),art);section.append(head);
  for(const group of groups){
   const ch=el('input');ch.type='checkbox';ch.checked=group.checked;ch.indeterminate=group.partial;ch.setAttribute('aria-label',group.title);
   ch.onchange=async()=>{const next=p.map((v,n)=>group.indices.includes(n)?{...v,checked:ch.checked}:v);if(await save('shopping',next))shopping();else{ch.checked=group.checked;ch.indeterminate=group.partial}};
   const row=el('div','','shopping-row'),label=el('label',group.name,'shopping-name');label.append(ch);label.prepend(ch);
   row.append(label);if(group.amount){const q=group.title.slice(group.title.lastIndexOf(' — ')+3);row.append(el('span',q,'shopping-amount'))}
   const remove=btn('×',async()=>{if(await save('shopping',p.filter((_,n)=>!group.indices.includes(n))))shopping()},'shopping-remove');remove.setAttribute('aria-label','Удалить '+group.title);row.append(remove);section.append(row)
  }
  main.append(section)
 }
 const familyBox=familyShoppingPanel();if(familyBox)main.append(familyBox);
 if(p.length)main.append(actions(btn('Удалить купленное',async()=>{if(await save('shopping',p.filter(v=>!v.checked)))shopping()},'secondary'),
  btn('Очистить список',()=>dialog('Очистить покупки?',el('p','Все продукты будут удалены из списка.'),btn('Очистить',async()=>{if(await save('shopping',[])){await familyWrite(d=>{d.shopping=[]});closeDialog();shopping()}},'primary'),btn('Отмена',closeDialog,'secondary')),'secondary')))
}
async function request(path,{method='GET',body,token,prefer}={}){
 const config=localFamilyConfig();if(!config)throw Object.assign(Error('Семейный сервер недоступен для этого адреса приложения.'),{kind:'configuration'});
 if(path.startsWith('/rest/v1/'))return ChefFamilyV2.transport({...config,access:async()=>token}).request(path,body,{method,prefer});
 if(!/^\/auth\/v1\/[a-z_]+(?:\?[a-z_]+=[a-z_]+)?$/.test(path))throw Error('Недопустимый путь авторизации.');
 const headers={apikey:config.apikey,Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;
 let r;try{r=await fetch(new URL(path,config.origin),{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error'})}catch{throw Object.assign(Error('Нет связи с сервером.'),{kind:'network'})}
 const raw=await r.text();let data=null;try{data=raw?JSON.parse(raw):null}catch{if(r.ok)throw Error('Некорректный ответ авторизации.')}
 if(!r.ok)throw ChefFamilyV2.httpFailure(r.status,data);return data
}
async function access(){if(!session)throw Object.assign(Error('Войдите в аккаунт'),{kind:'session'});const old=session;if(old.expires_at>Date.now()/1000+90)return old.access_token;const next=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:old.refresh_token}});if(session!==old)throw Object.assign(Error('Семейный контекст изменился.'),{kind:'stale'});if(next.user?.id!==old.user?.id){await dropSession();throw Object.assign(Error('Войдите снова'),{kind:'session'})}session={...next,user:old.user};deviceVault().put(session,sessionLogoutMarker).catch(()=>{});return session.access_token}
async function cloud(fn){if(busy)return;busy=true;try{await fn()}catch(e){toast(e instanceof TypeError?'Нет связи с сервером.':e.message||'Ошибка сервера')}finally{busy=false}}
function field(form,label,type='text'){const i=el('input');i.type=type;i.autocomplete=type==='password'?'current-password':type==='email'?'email':'off';add(form,add(el('label',label),i));return i}
async function loadInbox(){const owner=session?.user?.id,ticket=familyState.snapshot().selectionEpoch,epoch=cookAccountEpoch;if(!owner||familyState.snapshot().status!=='ready')return;try{const item=await familyUI.inbox();if(session?.user?.id!==owner||epoch!==cookAccountEpoch||ticket!==familyState.snapshot().selectionEpoch||familyState.snapshot().status!=='ready')return;homeInbox=item?{owner,title:item.title||'Входящее',text:[item.name,item.family_name].filter(Boolean).join(' · '),delivery:item.delivery}:null;if(page==='home')redraw()}catch(e){if(session?.user?.id===owner&&epoch===cookAccountEpoch&&ticket===familyState.snapshot().selectionEpoch){homeInbox=null;if(page==='home')redraw()}}}
async function loadFamily(){const owner=session?.user?.id,epoch=cookAccountEpoch;if(!owner)return;try{if(familyState.snapshot().account!==owner)familyState.bind(owner);await familyState.refresh({quiet:familyState.snapshot().status==='ready'});await hydrateFamily();await loadInbox()}catch(e){if(e.kind==='stale'||session?.user?.id!==owner||epoch!==cookAccountEpoch)return;if(e.kind==='session'){await dropSession();return}if(page==='family')familyPage();throw e}}
function profileImage(name,cls=''){
 const img=el('img','',cls);img.src='./profile-'+name+'.webp';img.alt='';return img
}
function profileKey(){
 const owner=session?'user:'+String(session.user.id).toLowerCase():'guest';
 return !accountSwitching&&store?.owner===owner?'gnome-chef-profile-v1:'+owner:null
}
function profileLocal(){
 const key=profileKey();
 try{if(key){const v=JSON.parse(localStorage.getItem(key));if(v&&typeof v==='object')return v}}catch{}
 return {}
}
function profileSave(key,value){
 if(!key||key!==profileKey())return false;
 try{localStorage.setItem(key,JSON.stringify({...profileLocal(),...value}));return true}
 catch{toast('Не удалось сохранить профиль на этом устройстве.');return false}
}
function recordProfileView(r){
 if(r.familyRef||!ChefStore.publicId(String(r.id)))return;
 const key=profileKey();if(!key)return;
 const id=String(r.id),stored=profileLocal().views;
 const views=Array.isArray(stored)?stored.filter(x=>ChefStore.publicId(x)&&x!==id):[];
 // History is device-local and never stores titles or private family IDs.
 try{localStorage.setItem(key,JSON.stringify({...profileLocal(),views:[id,...views].slice(0,40)}))}catch{}
}
function profileName(){
 const local=profileLocal().name,remote=session?.user?.user_metadata?.display_name;
 return (typeof local==='string'&&local.trim().slice(0,60))||(typeof remote==='string'&&remote.trim().slice(0,60))||'Ваш профиль'
}
function profileAction(label,icon,run,cls=''){
 const b=btn('',run,'profile-action '+cls);b.append(profileImage(icon),el('span',label));return b
}
function profileEdit(){
 const key=profileKey();if(!key)return;
 const local=profileLocal(),form=el('div','','profile-edit'),name=field(form,'Имя');
 name.value=profileName()==='Ваш профиль'?'':profileName();name.maxLength=60;
 let photo=ChefPersonal.photo(local.photo)?local.photo:'',requestId=0,pending=false;
 const portrait=el('div','','profile-photo-preview'),file=el('input');file.type='file';file.accept='image/*';file.hidden=true;
 const choose=btn('Выбрать фото',()=>file.click(),'secondary'),remove=btn('Убрать фото',()=>{++requestId;pending=false;photo='';paint()},'secondary');
 async function change(){
  const source=file.files[0];file.value='';if(!source)return;
  const token=++requestId;pending=true;paint();
  try{const img=await ChefPersonal.optimize(source);if(token===requestId&&form.isConnected&&key===profileKey())photo=img}
  catch(e){if(token===requestId&&form.isConnected&&key===profileKey())toast(e.message)}
  finally{if(token===requestId){pending=false;if(form.isConnected)paint()}}
 }
 file.addEventListener('change',change);
 const submit=btn('Сохранить',()=>{if(!pending&&profileSave(key,{name:name.value.trim(),photo})){closeDialog();afterCookDialog(()=>{if(page==='family')familyPage()})}},'primary');
 function paint(){portrait.replaceChildren();if(photo){const img=el('img');img.src=photo;img.alt='Предпросмотр аватара';portrait.append(img)}remove.hidden=!photo;submit.disabled=pending}
 form.append(portrait,file,actions(choose,remove),el('p','Имя и фото в этом профиле видны только на этом устройстве.','muted'),submit);
 paint();dialog('Изменить профиль',form)
}
function profileSummary(){
 const avatar=btn('',profileEdit,'profile-avatar');avatar.setAttribute('aria-label','Выбрать аватар');
 const name=profileName(),photo=profileLocal().photo;
 if(ChefPersonal.photo(photo)){const img=el('img','','profile-portrait');img.src=photo;img.alt='';avatar.append(img)}
 else avatar.append(el('span',name==='Ваш профиль'?'?':Array.from(name)[0].toLocaleUpperCase('ru'),'profile-portrait'));
 avatar.append(profileImage('avatar-frame','profile-portrait-frame'));
 const copy=add(el('div','','profile-identity-copy'),profileImage('hat','profile-hat'),el('h2',name),el('p','Готовим вместе.\nС любовью к семье.'));
 return add(el('section','','profile-intro profile-parchment'),profileImage('identity-olive','profile-identity-olive'),avatar,copy,profileAction('Изменить','pencil',profileEdit))
}
function profileNotebook(){
 const selected=selectedFamily();
 if(selected){familyUI.notebook(selected).catch(e=>{if(e.kind!=='stale')toast(e.message)});return}
 profileNotes()
}
function profileNotes(){
 const notes=recipes.filter(r=>String(read('recipe-note:'+r.id,'')).trim());
 const rows=el('div','','profile-modal-list');for(const r of notes)rows.append(btn(r.title,()=>recipeNoteDialog(r),'secondary'));
 if(!notes.length)rows.append(el('p','Здесь будут заметки, добавленные к рецептам.','muted'));
 dialog('Мои заметки',rows)
}
function profileHistory(){
 const rows=el('div','','profile-modal-list'),views=profileLocal().views;
 for(const id of Array.isArray(views)?views.slice(0,40):[]){
  if(!ChefStore.publicId(id))continue;
  const r=recipes.find(r=>String(r.id)===id)||personalRecipes().find(r=>String(r.id)===id);
  if(r)rows.append(btn(r.title,()=>{closeDialog();afterCookDialog(()=>openRecipe(r))},'secondary'))
 }
 if(!rows.childElementCount)rows.append(el('p','Здесь появятся рецепты, открытые на этом устройстве.','muted'));
 dialog('История просмотров',rows)
}
function profileRecipesCard(){
 const box=el('section','','profile-recipes profile-parchment'),head=add(el('div','','profile-ribbon'),profileImage('olive-left'),el('h3','Мои рецепты'),profileImage('olive-right'));
 const tiles=el('div','','profile-recipe-tiles');
 const notes=profileAction('Мои записки','my-notes',profileNotebook);
 const personal=profileAction('Личные рецепты','personal-recipes',profilePersonalList);
 const count=el('small',String(personalRecipes().length),'profile-count');count.setAttribute('aria-hidden','true');personal.append(count);
 const workshop=profileAction('На проверке у Гнома','gnome-review',()=>dialog('На проверке у Гнома',el('p','Мастерская пока доступна только в приложении Android. Здесь можно создать личный рецепт.')));
 const unavailable=el('small','—','profile-count');unavailable.setAttribute('aria-hidden','true');workshop.append(unavailable);
 const create=profileAction('Добавить рецепт','pencil',()=>personalRecipeEditor(),'profile-add-recipe');create.setAttribute('aria-label','Создать личный рецепт');
 tiles.append(notes,personal,workshop,create);
 return add(box,head,add(el('div','','profile-recipe-body'),profileImage('notebook','profile-notebook'),tiles))
}
function profilePersonalList(){
 const rows=el('div','','profile-modal-list'),list=personalRecipes();
 if(!list.length)rows.append(el('p','У вас пока нет личных рецептов.','muted'));
 for(const r of list){
  const next=fn=>()=>{closeDialog();afterCookDialog(fn)};
  rows.append(add(el('div','','profile-personal-row'),el('strong',r.title),actions(btn('Открыть',next(()=>openRecipe(r)),'small'),btn('Изменить',next(()=>personalRecipeEditor(r)),'small'),btn('Удалить',next(()=>deletePersonalRecipe(r)),'small'))))
 }
 dialog('Личные рецепты',rows)
}
function profileShortcuts(){
 const links=el('div','','profile-quick');
 links.append(profileAction('Избранные рецепты','favorites',()=>show('favorites')),profileAction('Мои заметки','notes',profileNotes),profileAction('История просмотров','view-history',profileHistory),profileAction('Мои покупки','shopping',()=>show('shopping')));return links
}
function profileFooter(){
 return add(el('div','','profile-footer'),profileImage('footer-left','profile-footer-olive'),
   profileAction('Настройки приложения','settings',profileSettings),
   profileAction('О приложении','about',()=>dialog('О приложении',el('p','Кулинарная книга Гнома'),el('p','Веб-версия для телефона и планшета. Готовим вместе. С любовью к семье.'))),
   profileImage('footer-right','profile-footer-olive'))
}
function profileSettings(){
 const content=el('div','','profile-settings-list');
 content.append(notificationSettings(),btn('Обновить книгу',()=>{closeDialog();afterCookDialog(sync)},'secondary'));
 content.append(btn('Подготовить книгу без интернета',()=>{closeDialog();afterCookDialog(prepareOfflineBook)},'secondary'));
 if(session)content.append(btn('Синхронизация и конфликты',()=>{closeDialog();afterCookDialog(syncPanel)},'secondary'));
 dialog('Настройки приложения',content)
}
function familyPage(){
 if(page!=='family')return;
 main.dataset.profile='';
 const familyBlock=el('section','','profile-family-region');
 main.replaceChildren(el('h1','Профиль','profile-accessible-title'),profileSummary(),familyBlock,profileRecipesCard(),profileShortcuts(),profileFooter());
 if(!localFamilyConfig()){familyBlock.append(el('p','В этой тестовой версии вход недоступен. Личные рецепты остаются на устройстве.','muted'));return}
 if(!session){
  if(!familyAuthMode){familyBlock.append(add(el('div','','profile-auth'),profileAction('Вход','account',()=>{familyAuthMode='login';familyPage()}),profileAction('Регистрация','pencil',()=>{familyAuthMode='signup';familyPage()})));return}
  const signup=familyAuthMode==='signup',form=el('div','','form'),name=signup?field(form,'Ваше имя'):null,mail=field(form,'Электронная почта','email'),pass=field(form,'Пароль','password');if(name)name.autocomplete='name';pass.autocomplete=signup?'new-password':'current-password';
  form.append(btn(signup?'Зарегистрироваться':'Войти',()=>cloud(async()=>{
   if(!mail.value.trim()||!pass.value||signup&&(!name.value.trim()||pass.value.length<8))throw Error(signup?'Введите имя, почту и пароль не короче 8 символов':'Введите почту и пароль');
   const email=mail.value.trim();
   const result=signup?await request('/auth/v1/signup',{method:'POST',body:{email,password:pass.value,data:{display_name:name.value.trim()}}}):await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password:pass.value}});
   pass.value='';
   if(signup&&!result?.access_token){showConfirm(email);return}
   await bindSession(result);familyAuthMode='';await loadFamily();familyPage();
  }),'primary'));
  if(signup)form.append(btn('Ввести код из письма',()=>{if(!mail.value.trim()){toast('Введите почту');return}showConfirm(mail.value.trim())},'secondary'));
  else form.append(btn('Восстановить пароль',()=>passwordRecovery(mail.value.trim()),'secondary'));
  form.append(btn('Назад',()=>{familyAuthMode='';familyPage()},'secondary'));familyBlock.append(panel(form));return
 }
 familyAuthMode='';familyUI.profile(familyBlock);
 main.append(panel(heading('Личные данные','h3'),el('p',personalStatus),btn('Синхронизация и конфликты',syncPanel,'secondary'),btn('Перенести данные гостя',importGuestData,'secondary')));
 const account=el('details','','panel');account.append(el('summary','Настройки аккаунта'),btn('Выйти',()=>cloud(async()=>{try{await request('/auth/v1/logout?scope=local',{method:'POST',token:await access()})}finally{await dropSession();familyPage()}}),'secondary'));main.append(account);
}
function passwordRecovery(initial=''){
 const form=el('div','','form'),mail=field(form,'Электронная почта','email');mail.value=initial;
 form.append(btn('Отправить код',()=>cloud(async()=>{const email=mail.value.trim();if(!email)throw Error('Введите почту');await request('/auth/v1/recover',{method:'POST',body:{email}});const reset=el('div','','form'),otp=field(reset,'Код из письма'),pass=field(reset,'Новый пароль','password');otp.inputMode='numeric';otp.autocomplete='one-time-code';pass.autocomplete='new-password';reset.append(btn('Сохранить пароль',()=>cloud(async()=>{if(!/^[0-9]{6,10}$/.test(otp.value.trim())||pass.value.length<8)throw Error('Проверьте код и пароль (не менее 8 символов)');const verified=await request('/auth/v1/verify',{method:'POST',body:{email,token:otp.value.trim(),type:'recovery'}});if(!verified?.access_token)throw Error('Не удалось подтвердить код');try{await request('/auth/v1/user',{method:'PUT',body:{password:pass.value},token:verified.access_token})}finally{try{await request('/auth/v1/logout?scope=local',{method:'POST',token:verified.access_token})}catch{}}closeDialog();toast('Пароль изменён. Войдите с новым паролем.')}),'primary'));dialog('Новый пароль',reset)}),'primary'));dialog('Восстановление пароля',form);
}
async function rpc(name,body){return request('/rest/v1/rpc/'+name,{method:'POST',body,token:await access()})}
function shareRecipe(r){if(!session||!ChefStore.publicId(String(r.id)))return;familyUI.share({kind:'public',id:String(r.id)})}
function render(){if(cookSpeaking&&(page!=='cookRun'||currentRun()?.run!==cookSpeaking.run||currentRun()?.stepId!==cookSpeaking.step))stopCookVoice();delete main.dataset.home;delete main.dataset.cooking;delete main.dataset.catalog;delete main.dataset.recipe;delete main.dataset.profile;if(page==='cookRun'){cookScreen();return}if(page==='cooking'){cookingChooser();return}if(page==='cookingDone'){cookingDone();return}if(privateRecipe){detail(privateRecipe);return}if(page==='recipe'){const rid=router?.state?.route.id,pinned=pendingRecipe&&String(pendingRecipe.id)===rid?pendingRecipe:null;pendingRecipe=null;const r=pinned||(activeRecipe&&String(activeRecipe.id)===rid?activeRecipe:null)||activeTimerList().find(([,v])=>v.rid===rid)?.[1]?.snapshot?.recipe||findRecipeById(rid);if(r){detail(r);return}main.replaceChildren(btn('← К списку',backRecipe,'secondary'),el('p','Рецепт пока недоступен. Проверьте подключение.'));return}if(page==='home')homeBridge();else if(page==='timers')timerBridge();else if(page==='catalog')catalog();else if(page==='favorites')catalog(true);else if(page==='plan')plan();else if(page==='shopping')shopping();else if(page==='pantry')pantryPage();else familyPage()}
function updateBookStatus(){
  const target=$('#book-status'),retry=$('#book-retry');if(!target)return;
  const meta=store?.book,when=meta?.checkedAt?new Date(meta.checkedAt).toLocaleString('ru-RU'):'не подтверждена';
  target.textContent=bookState==='loading'?'Обновляем книгу…':bookState==='failed'?(recipes.length?'Не удалось обновить книгу. Сохранённая копия доступна.':'Книга недоступна. Проверьте интернет и повторите.'):'';

  if(retry)retry.disabled=syncing;if(bookState==='failed'){const tools=main.querySelector('.catalog-book-tools');if(tools)tools.open=true}
}
function bookPaintSafe(){
  return document.visibilityState==='visible'&&!dlg.open&&!familyUI.isOpen()&&!busy&&!privateRecipe&&
    !document.activeElement?.isContentEditable&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName);
}
function paintBook(){
  if(!bookPaintPending||!bookPaintSafe()||!['home','catalog','favorites','recipe'].includes(page))return;
  if(page==='recipe'&&activeRecipe)activeRecipe=recipes.find(r=>String(r.id)===String(activeRecipe.id))??activeRecipe;
  redraw();bookPaintPending=false;
}
// This cache contains only public legacy cover thumbnails extracted from the published book.
const LEGACY_PHOTO_CACHE='gnome-chef-legacy-public-photos-v1';
const legacyPhotoKey=()=>new URL('./__public-legacy-photos-v1',location.href).href;
function validLegacyPhotos(rows){
 return Array.isArray(rows)&&rows.length<=1000&&rows.every(([id,p])=>/^[1-9]\d*$/.test(id)&&typeof p==='string'&&p.length<=8*1024*1024&&/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(p));
}
async function restoreLegacyPhotos(){
 try{
  if(!await caches.has(LEGACY_PHOTO_CACHE))return;
  const c=await caches.open(LEGACY_PHOTO_CACHE),r=await c.match(legacyPhotoKey());
  if(!r)return;
  const rows=await r.json();if(!validLegacyPhotos(rows))return;
  for(const [id,p] of rows)photos.set(id,p);
 }catch{}
}
async function prepareOfflineBook(){
 if(navigator.onLine===false||!('serviceWorker' in navigator)){toast('Для подготовки книги нужно подключение к интернету.');return}
 let candidate,reg;
 try{
  candidate=await ChefBook.fetchBook(fetch,location.href,{bookRoot:publicBookRoot});
  if(candidate.hash!==store.book?.version||!candidate.offlineAssets?.length)throw Error('Сначала обновите книгу и повторите подготовку.');
  reg=await navigator.serviceWorker.getRegistration();
  if(!reg?.active)throw Error('Офлайн-режим ещё не готов. Откройте приложение повторно.');
 }catch(e){toast(e.message||'Не удалось подготовить книгу.');return}
 const assets=candidate.offlineAssets,mb=Math.ceil(assets.reduce((n,a)=>n+a.size,0)/1024/1024);
 const body=el('div'),status=el('p',`Фотографии займут около ${mb} МБ. Для загрузки нужен интернет.`),start=btn('Загрузить фотографии',()=>{
  start.disabled=true;const channel=new MessageChannel();let timer;
  const finish=()=>{clearTimeout(timer);channel.port1.close()};
  const deadline=()=>{clearTimeout(timer);timer=setTimeout(()=>{finish();status.textContent='Загрузка прервалась. Повторите подготовку.';start.disabled=false},90000)};
  channel.port1.onmessage=e=>{
   const m=e.data||{};deadline();
   if(m.error||m.finished){finish();start.disabled=false;status.textContent=m.error?'Не удалось подготовить книгу.':m.failed?`Не загружено фотографий: ${m.failed}. Повторите подготовку.`:'Книга подготовлена для работы без интернета.';return}
   status.textContent=`Подготовлено: ${m.done} из ${m.total}.`;
  };
  deadline();try{reg.active.postMessage({type:'CHEF_PREPARE_PUBLIC_BOOK',assets,remote:publicBookRoot===approvedBookRoot},[channel.port2])}catch{finish();start.disabled=false;status.textContent='Не удалось начать загрузку.'}
 },'primary');
 body.append(status,start);dialog('Книга без интернета',body);
}
async function loadPhotos(){
  if(document.visibilityState!=='visible'||navigator.onLine===false||photoLoaded||photoLoading)return;
  photoLoading=true;
  try{
    const legacyIndex=publicBookRoot===approvedBookRoot?new URL('index.html',approvedBookRoot).href:new URL('../index.html',location.href).href;
    const r=await fetch(legacyIndex,{credentials:'omit',redirect:'error'});
    if(!r.ok)return;
    const next=ChefBook.legacyPhotos(await r.text(),recipes);
    for(const [id,p] of next)photos.set(id,p);
    photoLoaded=photos.size>0;
    if(next.size){try{const rows=[...photos];if(validLegacyPhotos(rows)){const c=await caches.open(LEGACY_PHOTO_CACHE);await c.put(legacyPhotoKey(),new Response(JSON.stringify(rows),{headers:{'Content-Type':'application/json'}}))}}catch{}}
    if(next.size){bookPaintPending=true;paintBook()}
  }catch{}finally{photoLoading=false}
}
async function sync(){
  if(!ready||syncing||document.visibilityState!=='visible')return;
  paintBook();
  if(navigator.onLine===false){bookState='failed';bookMessage='';updateBookStatus();return}
  syncing=true;bookState='loading';bookMessage='';updateBookStatus();
  try{
    const previousVersion=store.book?.version;
    const ticket=await store.beginBook();
    let candidate;
    try{candidate=await ChefBook.fetchBook(fetch,location.href,{bookRoot:publicBookRoot})}
    catch(e){if(!publicBookRoot||recipes.length)throw e;candidate=await ChefBook.fetchBook(fetch,location.href)}

    if(ticket===null){
      if(!recipes.length){recipes=candidate.rows;bookPaintPending=true}
      bookState='failed';bookMessage='Хранилище недоступно; обновление не сохранено';
    }else{
      const result=await store.commitBook(ticket,candidate);
      if(result==='failed'||result==='invalid')throw Error('Не удалось сохранить снимок');
      recipes=read('catalog-cache',recipes);bookState='fresh';
      if(result==='updated'||previousVersion!==store.book?.version)bookPaintPending=true;
      if(result==='stale')bookMessage='Используется более свежий снимок';
    }
    paintBook();
  }catch(e){bookState='failed';bookMessage='';if(!recipes.length)toast('Не удалось загрузить книгу. Проверьте интернет.')}
  finally{syncing=false;updateBookStatus()}
  loadPhotos();
}
let scrollTimer;
async function boot(){
  const oldController=await ChefUpdate.legacyController();
  try{store=ChefStore.createStore(oldController?{idb:null}:{});await store.init()}catch{store=ChefStore.createStore({idb:null,local:null});await store.init()}
  recipes=read('catalog-cache',[]);bookState='cached';await restoreLegacyPhotos();
  cookStore=ChefCooking.createStore(oldController?{idb:null}:{});await cookStore.init();if(oldController)cookStorageWarning='Старая оболочка: готовка доступна только временно до обновления.';applyCookingState();cookSignature=cookStamp();
  router=ChefRouter.createRouter({render:applyRoute,readView:stateView,notice:toast,closeWindows:()=>restoreWindows(0),restoreWindows});
  ready=true;
  router.start(null);
  if(oldController)toast('Открыта старая версия. Завершите работу и закройте все окна «Кулинарная книга Гнома» для обновления. Данные пока доступны только для чтения.');
  else if(store.mode!=='ready')toast('Хранилище недоступно. Данные не очищены; открыт режим чтения.');
  else if(store.report?.legacyChanged)toast('Старое хранилище изменилось после переноса. Обе копии сохранены.');
  window.addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>router.record(),300)},{passive:true});
  window.addEventListener('pagehide',()=>{if(session)document.documentElement.classList.add('account-frozen');familyUI.protect();router.record()});
  async function resume(){
    try{await verifyResumedAccount()}finally{document.documentElement.classList.remove('account-frozen')}
    router.resume();await refreshCooking();
    if(bookPaintSafe()&&!syncing){
      const version=store.book?.version,owner=store.owner;
      if(await store.refresh()){
        recipes=read('catalog-cache',recipes);
        if(version!==store.book?.version)bookPaintPending=true;
        paintBook();
        if(owner===store.owner&&bookPaintSafe()&&['shopping','plan'].includes(page))redraw();
      }
    }
    sync();
  }
  window.addEventListener('storage',e=>{if(session&&e.key===familyLogoutKey(session.user.id)&&e.newValue){dropSession(false).then(()=>{if(page==='family')familyPage()}).catch(()=>{})}});
  document.addEventListener('pointerdown',primeQuickCookBell,{passive:true});
  document.addEventListener('keydown',primeQuickCookBell);
  window.addEventListener('pageshow',()=>{if(session)familyUI.protect();resume().then(()=>{if(session)return loadFamily()}).catch(()=>{})});
  window.addEventListener('popstate',()=>familyUI.suspend());
  window.addEventListener('online',()=>{sync();schedulePersonalSync();if(session)loadFamily().catch(()=>{})});
  window.addEventListener('offline',()=>{lockFamily();familyUI.protect();if(ready)redraw();if(session)loadFamily().catch(()=>{})});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){stopCookVoice();clearCookSignal()}if(document.visibilityState==='visible'){resume().then(()=>{if(session)return loadFamily()}).catch(()=>{})}else{lockFamily();familyUI.protect();if(ready)redraw();router.record()}});
  document.addEventListener('focusout',()=>requestAnimationFrame(paintBook));
  dlg.addEventListener('close',()=>requestAnimationFrame(paintBook));
  window.addEventListener('storage',e=>{if(session&&e.key==='gnome-chef-personal-sync-ping')schedulePersonalSync()});
  setInterval(()=>{if(session&&document.visibilityState==='visible')runPersonalSync()},45000);
  setInterval(sync,BOOK_CHECK_INTERVAL_MS);
  setInterval(()=>{if(session&&document.visibilityState==='visible'&&!busy)loadFamily().catch(()=>{})},45000);
  ChefUpdate.init({safe:()=>ChefUpdate.canOfferUpdate({modal:dlg.open||familyUI.isOpen(),busy:busy||syncing,timers:[...timers.values()].filter(t=>t.end>Date.now()).length,editing:['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName),cooking:cookState.sessions.length>0}),notice:toast,installHost:$('#pwa-install')});
  sync();restorePersonalSession();
}
boot();
