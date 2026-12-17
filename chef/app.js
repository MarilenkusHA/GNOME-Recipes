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
const APP_VERSION='1.0';
const DEFAULT_SETTINGS={showBought:false,notifications:false,fontScale:100};
const TECHNICAL_TEXT=/\b(TEST|DEBUG|DEV|QA|PWA|Android|GitHub|Supabase|API|RPC|HTTP|SQL|JSON|UUID|SHA|commit|branch|manifest|IndexedDB|localStorage)\b|манифест|структур|снимок|оболоч|к[эе]ш|сервер|токен|сессия|х[эе]ш|идентификатор|следующ(?:ем|ий|ая|ие) этап|позже|заглушк|ошибка сервера/i;
function sanitizeDiagnostic(value){
 return String(value??'')
  .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g,'[email]')
  .replace(/Bearer\s+[A-Za-z0-9._~-]+/gi,'Bearer [token]')
  .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,'[token]')
  .replace(/https?:\/\/\S+/gi,'[url]')
  .slice(0,280);
}
function logDiagnostic(context,error){
 try{const e=error||{},info={name:e.name||'Error',code:e.code||e.kind||null,status:Number.isFinite(Number(e.status))?Number(e.status):null,message:sanitizeDiagnostic(e.message||e)};console.warn('[Кулинарная книга Гнома] '+context,info)}catch{}
}
function humanError(error,fallback='Не удалось выполнить действие. Попробуйте ещё раз.'){
 const e=error&&typeof error==='object'?error:{message:String(error||'')};
 const status=Number(e.status||e.statusCode||0);
 if(e.kind==='session'||status===401)return 'Нужно войти снова.';
 if(e.kind==='stale'||status===409)return 'Данные уже изменились. Обновите экран и повторите действие.';
 if(e.kind==='network'||e instanceof TypeError||e.name==='AbortError')return 'Нет связи. Проверьте интернет и попробуйте ещё раз.';
 if(status===403)return 'Недостаточно прав для этого действия.';
 if(status===404)return 'Данные не найдены. Возможно, они уже удалены.';
 if(status===429)return 'Слишком много попыток. Попробуйте немного позже.';
 if(status>=500)return 'Сейчас не получается выполнить действие. Попробуйте немного позже.';
 const message=typeof e.message==='string'?e.message.trim():'';
 if(message&&/[А-Яа-яЁё]/.test(message)&&!TECHNICAL_TEXT.test(message)&&message.length<=220)return message;
 return fallback;
}
// Existing public production origin and key; other origins remain isolated.
// The local QA stand may supply its own synthetic key, never a production credential.
function localFamilyConfig(){
 const key=document.querySelector('meta[name="chef-family-qa-key"]')?.content;
 if(location.origin==='https://marilenkusha.github.io'&&['/GNOME-Recipes/chef/','/GNOME-Recipes/chef/index.html'].includes(location.pathname))return {origin:BASE,apikey:KEY};
 return key&&['127.0.0.1','localhost','[::1]'].includes(location.hostname)?{origin:location.origin,apikey:key}:null;
}
let familyUI=null;
const familyApi={
 async rpc(name,body={}){const owner=session?.user?.id,epoch=cookAccountEpoch,token=await access();if(!owner||session?.user?.id!==owner||epoch!==cookAccountEpoch)throw Object.assign(Error('Данные семьи изменились. Обновите экран.'),{kind:'stale'});return request('/rest/v1/rpc/'+name,{method:'POST',body,token})},
 async request(path){const owner=session?.user?.id,epoch=cookAccountEpoch,token=await access();if(!owner||session?.user?.id!==owner||epoch!==cookAccountEpoch)throw Object.assign(Error('Данные семьи изменились. Обновите экран.'),{kind:'stale'});return request(path,{token})}
};
const familyState=ChefFamilyV2.state({api:familyApi,storage:{getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)},onChange:s=>{
 family=s.selected?{...s.selected,name:ChefFamilyV2.display(s.selected),verifiedOwner:s.account}:null;
 homeInbox=null;privateRecipe=null;privateReturn=null;
 familyUI?.reconcile(s);
 if(ready&&['home','family'].includes(page))redraw();
}});
familyUI=ChefFamilyUI.create({state:familyState,api:familyApi,notify:toast,errorText:humanError,redraw:()=>{if(ready)redraw()},openPublic:r=>{const recipe=recipes.find(x=>String(x.id)===String(r));if(!recipe)return false;openRecipe(recipe);return page==='recipe'&&String(activeRecipe?.id)===String(r)},isPublicOpen:r=>page==='recipe'&&String(activeRecipe?.id)===String(r)});

const stateView=()=>({query,category,scroll:window.scrollY,homePage,...(['catalog','favorites'].includes(page)?{catalogOptions:catalogFilters}:{})});
const INVITE_KEY='gnome-chef-pending-invite';
let familyAuthMode='';
function clearInvite(){try{sessionStorage.removeItem(INVITE_KEY)}catch{}}
clearInvite();
if(location.search||new URLSearchParams(location.hash.slice(1)).has('invite')){try{const u=new URL(location.href);u.searchParams.delete('invite');if(new URLSearchParams(u.hash.slice(1)).has('invite'))u.hash='';history.replaceState(null,'',u.href)}catch{}}
function showConfirm(email){const form=el('div','','form'),otp=field(form,'Код из письма');otp.inputMode='numeric';otp.autocomplete='one-time-code';form.append(btn('Подтвердить почту',()=>cloud(async()=>{if(!/^[0-9]{6,10}$/.test(otp.value.trim()))throw Error('Введите код из письма');const result=await request('/auth/v1/verify',{method:'POST',body:{email,token:otp.value.trim(),type:'email'}});if(!result?.access_token)throw Error('Не удалось подтвердить почту');await bindSession(result);closeDialog();await loadFamily();try{await acceptPending()}finally{familyPage()}}),'primary'),btn('Отправить код снова',()=>cloud(async()=>{await request('/auth/v1/resend',{method:'POST',body:{email,type:'signup'}});toast('Код отправлен')})));dialog('Подтверждение почты',form)}
async function acceptPending(){}

function read(k,d){return store&&(k==='catalog-cache'||store.owner===(session?'user:'+session.user.id.toLowerCase():'guest'))?store.get(k,d):d}
async function saveMany(entries){if(store.owner!==(session?'user:'+session.user.id.toLowerCase():'guest'))return false;const ok=await store.write(entries);if(!ok)toast('Не удалось сохранить изменения. Попробуйте ещё раз.');return ok}
function save(k,v){return saveMany({[k]:v})}
function appSettings(){const s=read('settings',null),out={...DEFAULT_SETTINGS};if(s&&typeof s==='object'){for(const key of Object.keys(out))if(typeof s[key]===typeof out[key])out[key]=s[key]}return out}
function applySettings(){const s=appSettings();try{document.documentElement.style.fontSize=(Number.isFinite(s.fontScale)?Math.min(150,Math.max(80,s.fontScale)):100)+'%'}catch{}}
async function saveSettings(patch){const next={...appSettings(),...patch};return save('settings',next)}
async function bindSession(next){
  const epoch=++cookAccountEpoch,verified=await request('/auth/v1/user',{token:next.access_token});
  if(epoch!==cookAccountEpoch)throw Error('Данные аккаунта изменились. Войдите снова.');
  if(!ChefStore.uuid(verified?.id)||!verified.email_confirmed_at||next.user?.id&&next.user.id!==verified.id)throw Error('Подтвердите электронную почту и войдите снова.');
  const previous=session?.user?.id,marker=readLogoutMarker(verified.id);accountSwitching=true;session=null;sessionLogoutMarker=null;timers.clear();cookState=ChefCooking.fresh();activeRecipe=null;pendingRecipe=null;familyGeneration++;family=null;homeInbox=null;privateRecipe=null;privateReturn=null;
  if(previous){familyUI.suspend();restoreWindows(0);if(previous!==verified.id)try{localStorage.setItem(familyLogoutKey(previous),crypto.randomUUID())}catch{}}familyState.bind(null);
  redraw();const switching=cookStore.switchOwner(verified.id);
  if(!await store.switchOwner(verified.id)||epoch!==cookAccountEpoch){if(epoch===cookAccountEpoch){await store.switchOwner(null);await cookStore.switchOwner(null);accountSwitching=false;applyCookingState();redraw()}throw Error('Не удалось открыть данные аккаунта. Попробуйте ещё раз.')}
  const switched=await switching;if(epoch!==cookAccountEpoch)throw Error('Данные аккаунта изменились. Войдите снова.');if(!switched)cookStorageWarning='Сохранение приготовления временно недоступно.';accountSwitching=false;applyCookingState();
  if(readLogoutMarker(verified.id)!==marker){await dropSession(false);throw Error('Данные аккаунта изменились. Войдите снова.')}session={...next,user:verified};sessionLogoutMarker=marker;familyGeneration++;family=null;homeInbox=null;privateRecipe=null;privateReturn=null;query='';category='';recipePortionPreview=null;catalogFilters=catalogOptions(null);router?.clearView();familyState.bind(verified.id);
}
const familyLogoutKey=id=>'gnome-chef-family-v2:logout:'+id;
function readLogoutMarker(id){try{return localStorage.getItem(familyLogoutKey(id))}catch{return null}}
async function verifyResumedAccount(){if(session&&readLogoutMarker(session.user.id)!==sessionLogoutMarker){await dropSession(false);if(page==='family')familyPage();return false}return true}
async function dropSession(broadcast=true){
  const previous=session?.user?.id,epoch=++cookAccountEpoch;accountSwitching=true;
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
  windows.push({nodes:[el('h2',title),...c]});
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
  if(ChefStore.publicId(String(r.id))){privateRecipe=null;pendingRecipe=r;const moved=router.go({page:'recipe',id:String(r.id)});if(!moved)pendingRecipe=null;else catalogCountOpen(r)}
  else if(session&&String(r.id).startsWith('family-')&&router.openTransient()){privateRecipe=r;privateReturn=window.scrollY;detail(r);window.scrollTo(0,0)}
}
function backRecipe(){
  router.back();
}
function applyRoute(route,view,source){
  familyUI.suspend();
  privateRecipe=null;activeRecipe=null;page=route.page;query=view?.query||'';category=view?.category||'';if(page==='catalog'||page==='favorites')catalogFilters=catalogOptions(view?.catalogOptions);if(page==='home')homePage=view?.homePage||0;
  if(page!=='recipe')recipePortionPreview=null;const selected=page==='pantry'?'home':page==='calculator'?'catalog':page==='cookRun'||page==='cooking'?'timers':page==='recipe'||page==='favorites'?'catalog':page==='shopping'?(source==='plan'?'plan':source==='catalog'||source==='favorites'||source==='recipe'?'catalog':source==='family'?'family':source==='timers'?'timers':'home'):page;
  document.querySelectorAll('nav button').forEach(b=>b.dataset.page===selected?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  $('#masthead-art').src='./art/header-home.webp';
  $('#masthead-art').alt='Кулинарная книга Гнома';$('#masthead-brand').removeAttribute('hidden');
  $('#masthead-back').hidden=page==='home';$('#masthead-settings').hidden=page!=='home';updateLiveNav();
  render();
  requestAnimationFrame(()=>{window.scrollTo(0,view?.scroll||0);updateCookFooter()});
}
function redraw(){const y=window.scrollY,toolsOpen=!!main.querySelector('.catalog-book-tools[open]');render();if(toolsOpen){const tools=main.querySelector('.catalog-book-tools');if(tools)tools.open=true}window.scrollTo(0,y)}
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
function homeTitle(r){return ({1:'Белый хлеб',2:'Маньтоу',3:'Куриная грудка с черносливом',4:'Куриные рулетики',5:'Ленивые хачапури',6:'Московские плюшки',7:'Свинина в аэрогриле',8:'Цельнозерновой хлеб',9:'Паста с креветками',10:'Свиные рёбрышки',12:'Батон на кефире',13:'Шарлотка',14:'Борщ',15:'Курник'})[r.id]||r.title}
function homeCover(r,cls='home-cover'){const slot=el('div','','home-picture'),pic=cover(r,cls);slot.append(pic);return slot}
function homeTile(label,icon,fn){const b=btn('',fn,'home-tile');b.append(stageArt(icon),el('span',label));return b}
function openHomeCategory(key){if(!ready||busy)return;router.go({page:'catalog'},{query:'',category:key,scroll:0});if(!key)requestAnimationFrame(()=>main.querySelector('.catalog-selector')?.click())}
function homeInboxCard(inbox,owner){if(!inbox||!owner||inbox.owner!==owner)return null;const p=panel(heading('Входящее','h3'),el('strong',inbox.title),el('p',inbox.text||''));p.classList.add('home-inbox');if(inbox.delivery)p.append(btn('Открыть',()=>cloud(async()=>{await familyUI.openInbox(inbox.delivery);await loadInbox()}),'primary'));return p}
function timerCount(n){const k=n%10,h=n%100;return n+' '+(h>=11&&h<=14?'активных таймеров':k===1?'активный таймер':k>=2&&k<=4?'активных таймера':'активных таймеров')}
function timerRecipe(v){return v.rid==null?null:v.snapshot?.recipe??recipes.find(r=>String(r.id)===String(v.rid))}
function homeResume(v){if(v.durable){const s=cookRun(v.session);if(s)openCook(s);else show('timers');return}const r=timerRecipe(v);if(!r){show('timers');return}openRecipe(r);const id=v.snapshot?.stepId;if(id)requestAnimationFrame(()=>{if(page!=='recipe'||String(activeRecipe?.id)!==String(r.id))return;for(const x of main.querySelectorAll('.step'))if(x.dataset.stepId===id){if(x.closest('details'))x.closest('details').open=true;x.scrollIntoView({block:'start'});break}})}
function homeCookingCard(){
  if(cookState.sessions.length){
    const sessions=[...cookState.sessions].sort((a,b)=>b.updated-a.updated||b.created-a.created),card=sessionCard(sessions[0],true);
    if(sessions.length>1)card.append(btn('Все приготовления · '+sessions.length+' →',()=>show('cooking'),'home-all-cooking'));
    return add(el('div','','cook-home-sessions'),card);
  }
  const entry=activeTimerList().filter(([,v])=>timerRecipe(v)).at(-1);if(!entry)return null;
  const [id,v]=entry,r=timerRecipe(v),steps=groupList(r).flatMap(g=>g.steps||[]),pos=steps.findIndex(s=>String(s.id)===v.snapshot?.stepId),cancel=btn('×',()=>{dialog('Отменить приготовление?',el('p','Будут остановлены таймеры только этого блюда.'),btn('Отменить приготовление',()=>{for(const [k,t] of timers)if(t.rid===v.rid)timers.delete(k);closeDialog();redraw()},'primary'))},'small');cancel.setAttribute('aria-label','Отменить приготовление');
  return homeResumeCard(r,pos>=0?'Шаг '+(pos+1)+' из '+steps.length+' · '+(steps[pos].title||''):'Активный таймер',cancel,()=>pos>=0?homeResume(v):show('timers'),pos>=0?'К шагу':'К таймерам')
}
// Compact Android home-only presentation. The chooser keeps its full controls.
function homeResumeCard(r,stage,cancel,onPlay,label='Продолжить'){
  const card=el('section','','panel home-resume home-resume-compact'),head=el('div','','home-resume-head'),heading=el('h3','','home-resume-label'),pot=el('span','','home-resume-pot');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d','M7 8h10M4 10h16v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-7ZM2 12h2m16 0h2M10 5h4v3M5 10V8h14v2');svg.append(path);pot.append(svg);heading.append(pot,el('span','Продолжить готовить','home-resume-heading-text'));
  const link=btn('К рецепту →',()=>openRecipe(r),'small home-recipe-link');cancel.classList.add('home-resume-cancel');
  head.append(heading,link,cancel);
  const play=btn('',onPlay,'home-resume-play');const playSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');playSvg.setAttribute('viewBox','0 0 24 24');playSvg.setAttribute('aria-hidden','true');const triangle=document.createElementNS(playSvg.namespaceURI,'path');triangle.setAttribute('d','M7 4 20 12 7 20Z');playSvg.append(triangle);play.append(playSvg);play.setAttribute('aria-label',label);
  const copy=add(el('div','','home-resume-copy'),el('strong',homeTitle(r)),el('p',stage,'home-resume-stage'),el('p','◷  '+(r.cookingTime||'—'),'home-resume-duration'));
  const row=add(el('div','','home-resume-row'),homeCover(r),copy,play);
  row.addEventListener('click',e=>{if(!e.target.closest('button'))onPlay()});
  card.append(head,row);return card
}
function homeTimers(){
  const active=activeTimerList();homeTimerSignature=active.map(([id,v])=>id+(v.durable?':'+ChefCooking.status(v)+':'+v.rev:'')).join('|');if(!active.length)return null;
  const sec=el('section','','panel home-timers'),pic=stageArt('home-timer-main');pic.className='home-timer-art';
  const content=el('div','','home-timer-content'),title=el('h3','','home-timer-heading');title.append(stageArt('home-timer-olive-left'),add(el('span','','home-timer-title'),stageArt('chef_hat'),el('span','Таймеры')),stageArt('home-timer-olive-right'));content.append(title,el('p',timerCount(active.length),'home-ribbon'));
  for(const [id,v] of active.slice(0,2)){const r=timerRecipe(v);if(v.durable){const b=btn('',()=>homeResume(v),'home-timer-row');b.setAttribute('aria-label',(r?r.title+', ':'')+v.title+', '+(r?'открыть рецепт':'открыть таймеры'));const progress=el('progress');progress.max=v.duration;progress.value=ChefCooking.left(v);progress.dataset.cookProgress=v.run;progress.setAttribute('aria-label','Оставшееся время: '+v.title);const state=ChefCooking.status(v),name=(state==='paused'?'Пауза · ':state==='done'?'Время вышло · ':'')+(r?homeTitle(r):v.title);b.append(r?homeCover(r):stageArt('home-timer-small'),add(el('div'),add(el('div','','home-timer-line'),el('strong',name),add(el('span','','home-clock-face'),stageArt('home-timer-small'),cookClock(v,'home-clock'))),progress));const item=add(el('div','','home-durable-timer'),b);if(state==='done')item.append(timerControls(v,{stop:false}));content.append(item);continue}const clock=el('strong',timerText(v.end),'home-clock');clock.dataset.homeEnd=String(v.end);const progress=el('progress');progress.setAttribute('aria-label','Оставшееся время: '+v.title);progress.max=Math.max(1,v.duration||v.end-Date.now());progress.value=Math.min(progress.max,Math.max(0,v.end-Date.now()));progress.dataset.homeEnd=String(v.end);
    const b=btn('',()=>homeResume(v),'home-timer-row');b.setAttribute('aria-label',(r?r.title+', ':'')+v.title+', '+(r?'открыть рецепт':'открыть таймеры'));b.append(r?homeCover(r):stageArt('home-timer'),add(el('div'),add(el('div','','home-timer-line'),el('strong',r?homeTitle(r):v.title),add(el('span','','home-clock-face'),stageArt('home-timer-small'),clock)),progress));content.append(b)}
  if(active.length>2){const more=btn('Ещё '+(active.length-2)+' · Все таймеры',()=>show('timers'),'small');more.setAttribute('aria-label','Все таймеры');content.append(more)}
  sec.append(pic,content);return sec
}
function homeFamilyCard(){if(!session?.user?.id||!family||family.verifiedOwner!==session.user.id)return null;const s=familyState.snapshot(),b=btn('',()=>s.status==='ready'&&s.selected?cloud(()=>familyUI.notebook(s.selected.id)):show('family'),'home-family panel');b.append(stageArt('home-family'),add(el('div'),el('h3','Семейные секреты'),el('p','Записки с домашней кухни')),add(el('span','','home-family-side'),stageArt('home-family-olive'),stageArt('home-next')));if(s.rows.length>1){const group=el('section','','family-v2-home');group.append(b,btn(family.name+' ▾',()=>familyUI.picker(),'family-v2-home-switch'));return group}return b}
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
  const quick=el('div','','home-actions');quick.append(homeTile('Таймеры','home-timer',()=>show('timers')),homeTile('Список покупок','nav-shopping',()=>show('shopping')),homeTile('Продукты дома','home-pantry',()=>show('pantry')),homeTile('Калькулятор рецептов','home-calculator',()=>show('calculator')));main.append(quick);
  const divider=stageArt('home-footer');divider.className='divider-art home-footer';main.append(divider)
}
function activeTimerList(){return [...timers.entries()].filter(([,v])=>v.durable||v.end>Date.now())}
function updateLiveNav(){const n=activeTimerList().length,live=$('#nav-live'),label=n?n+' тайм.':'',bell=$('#masthead-bell'),name=n?'Таймеры, активных: '+n:'Таймеры';if(live.textContent!==label)live.textContent=label;live.hidden=!n;$('#masthead-bell .timer-dot').hidden=!n;if(bell.getAttribute('aria-label')!==name)bell.setAttribute('aria-label',name)}
function timerText(end){return cookDigitalTime(Math.max(0,end-Date.now()))}

function cookRun(id){return cookState.sessions.find(s=>s.run===id)}
function currentRun(){return page==='cookRun'?cookRun(router?.state?.route.id):null}
function applyCookingState(){
  cookState=cookStore.snapshot();
  for(const [id,t] of timers)if(t.durable)timers.delete(id);
  for(const t of cookState.timers){const s=cookRun(t.session);timers.set(t.run,{...t,durable:true,rid:s?String(s.recipe.id):null,snapshot:s?ChefBook.pinRecipe(s.recipe,{stepId:t.stepId,methods:s.settings.methods,choices:s.settings.choices}):null})}
}
function cookWarning(){const msg=cookStorageWarning||(cookStore?.mode==='temporary'?'Приготовление сохранится только до закрытия приложения.':cookStore?.mode==='readonly'?'Сохранение приготовления временно недоступно.':cookState.quarantine.length?'Часть сохранённых данных не удалось прочитать. Остальные данные сохранены.':'');return msg?el('p',msg,'cook-storage-warning'):null}
function cookStamp(){return JSON.stringify([cookStore?.scope,cookState.rev,cookState.timers.map(t=>[t.run,ChefCooking.status(t),t.rev]),cookState.sessions.map(s=>[s.run,s.stepId])])}
function repaintCooking(){if(!dlg.open&&!familyUI.isOpen())cookSignature=cookStamp();if(!dlg.open&&!familyUI.isOpen()&&['home','cookRun','cooking','timers'].includes(page))redraw();updateLiveNav()}
async function cookChange(c,expected=cookStore.scope,{paint=true}={}){
 const epoch=cookAccountEpoch;if(accountSwitching)return {ok:false,reason:'owner-changed'};const result=await cookStore.change(c,expected);
 if(epoch!==cookAccountEpoch||accountSwitching)return {ok:false,reason:'owner-changed'};applyCookingState();if(!result.ok){cookStorageWarning=/storage/.test(result.reason)?'Не удалось сохранить приготовление. Попробуйте ещё раз.':cookStorageWarning;toast(result.reason==='timer-decision'?'Выберите, что делать с таймером.':result.reason==='owner-changed'?'Данные аккаунта изменились.':/storage/.test(result.reason)?'Не удалось сохранить приготовление.':'Состояние уже изменилось, экран обновлён.')}
 if(paint)repaintCooking();else if(c.type==='product')cookSignature=cookStamp();return result
}
async function refreshCooking(){
 if(!cookStore||cookRefreshing||accountSwitching)return;const epoch=cookAccountEpoch;cookRefreshing=true;
 try{
  if(!await cookStore.refresh()){if(cookStore.mode!=='temporary')cookStorageWarning='Не удалось открыть сохранённое приготовление. Попробуйте ещё раз.';return}
  if(epoch!==cookAccountEpoch||accountSwitching)return;const before=cookStamp();applyCookingState();
  // Only a visible tab may claim a completion. Claim is an atomic IDB mutation.
  if(document.visibilityState==='visible'&&cookState.timers.some(t=>ChefCooking.status(t)==='done'&&!t.notified)){
   const result=await cookStore.change({type:'claim'},cookStore.scope);if(epoch!==cookAccountEpoch||accountSwitching)return;applyCookingState();
   if(result.ok&&result.claimed?.length){ringQuickCookBell();for(const t of result.claimed)notifyTimer(t.title);toast('Время вышло: '+result.claimed.map(t=>t.title).join(', '))}
  }
  if(before!==cookStamp()||cookSignature!==cookStamp())repaintCooking()
 }finally{cookRefreshing=false}
}
function openCook(s){if(!s||!cookRun(s.run))return;router.go({page:'cookRun',id:s.run})}
function goCooking(){if(!ready||busy)return;const ss=cookState.sessions;if(ss.length===1){openCook(ss[0]);return}if(ss.length>1){show('cooking');return}show('timers')}
async function ensureCooking(r,settings={},expected=cookStore.scope){
 if(!ChefStore.publicId(String(r.id))){toast('Закрытые семейные рецепты пока нельзя сохранять для готовки.');return null}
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
 for(const o of options){const value=o?.id||'',art=methodArtwork(o),label=(g.id==='legacy-route'?o?.title:null)||art?.[1]||o?.title||o?.name||o?.id||'Без выбора',row=el('label','','method-option'),radio=el('input');radio.type='radio';radio.name=groupName;radio.value=value;radio.checked=value===(initial??'');radio.setAttribute('aria-label',g.id==='legacy-route'&&/\(вариант\)\s*$/u.test(label)&&art?art[1]:label);
 const pic=el('span','','method-picture');if(art){const im=el('img');im.src='./art/method-'+art[0]+'.webp';im.alt='';im.onerror=()=>im.remove();pic.append(im)}
 row.append(pic,el('span',label,'method-option-label'),radio,el('span','','method-radio'));list.append(row);inputs.push(radio);radio.onchange=()=>{if(radio.checked)onChange()}}
 wrap.append(list);return {wrap,inputs,get value(){return inputs.find(x=>x.checked)?.value??null}}
}
async function prepareCooking(r){
 if(!ChefStore.publicId(String(r.id))){toast('Приготовление семейных рецептов пока недоступно в этой версии.');return}
 const old=cookState.sessions.find(s=>s.recipe.id===r.id);if(old){openCook(old);return}
 const expected=cookStore.scope,outer=el('section','','method-dialog'),head=el('div','','method-head'),title=el('h2','Как будем готовить?','method-title'),close=btn('×',closeDialog,'round-control method-close');
 title.tabIndex=-1;title.setAttribute('autofocus','');close.setAttribute('aria-label','Закрыть');const olive=stageArt('home-timer-olive-right');olive.classList.add('method-corner');head.append(olive,title,close,el('p',r.title,'method-dish'));outer.append(head);
 const content=el('div','','method-scroll'),form=el('div','','method-choices'),extra=el('details','','method-extra'),fields=el('div','','method-extra-fields'),portions=el('input');portions.type='number';portions.min='1';portions.max='10000';portions.step='1';portions.setAttribute('aria-label','Порции');
 if(r.basePortions>0){portions.value=String(recipePortions(r)||r.basePortions);fields.append(add(el('label','','cook-field'),el('span','Порции'),portions))}
 const methods=[],choices=[],legacyProducts=[];let legacy=null,routes=[],methodChoices=[];const equipment=el('input');equipment.placeholder='Например, духовка или тестомес';equipment.setAttribute('aria-label','Прибор');
 const explanation=el('p','','method-explanation');explanation.setAttribute('role','status');explanation.hidden=true;
 const confirm=recipeAction('К первому шагу','hat',submit,true);confirm.classList.add('method-confirm');confirm.append(el('span','→','method-arrow'));confirm.setAttribute('aria-label','К первому шагу');
 let submitting=false;
 function values(){return {portions:r.basePortions>0?Number(portions.value):null,methods:Object.fromEntries(methods.map(([k,f])=>[k,f.value||null])),choices:Object.fromEntries(choices.map(([k,f])=>[k,f.value||null])),legacyProducts:Object.fromEntries(legacyProducts.map(([k,f])=>[k,f.value||null])),legacyRoute:legacy?.value||null,equipment:equipment.value.trim()?[equipment.value.trim()]:[]}}
 function validate(){const s=values();let error='';try{if(s.portions!==null&&(!Number.isInteger(s.portions)||s.portions<1||s.portions>10000))throw Error('Укажите допустимое количество порций.');ChefBook.methodSelection(r,s.methods);ChefBook.choiceSelection(r,s.choices);ChefCooking.legacyIngredientSelection(r,s.legacyProducts);if(!ChefCooking.steps(r,s.methods,s.legacyRoute).length)throw Error('Нет шагов для выбранного способа.')}catch(e){error='Уточните сочетание способов, продукты или количество порций.'}explanation.textContent=error;explanation.hidden=!error;confirm.disabled=submitting||!!error;return !error}
 try{
 routes=ChefCooking.legacyRoutes(r);if(routes.length){legacy=methodOptionGroup({id:'legacy-route',title:'Способ приготовления',options:routes},routes[0].id,validate,false,r);if(routes.length>1)form.append(legacy.wrap)}
 methodChoices=ChefBook.methodGroups(r);
 for(const g of methodChoices){const f=methodOptionGroup(g,g.defaultOptionId??(g.required&&g.options.length===1?g.options[0].id:null),validate,!g.required,r);methods.push([g.id,f]);if(g.options.length>1)form.append(f.wrap);else f.wrap.hidden=true}
 const productState=recipeProductState(r);
 for(const g of ChefBook.choiceGroups(r))choices.push([g.id,{get value(){return productState.wire[g.id]??null}}]);
 for(const g of ChefCooking.legacyIngredientGroups(r))legacyProducts.push([g.id,{get value(){return productState.legacy[g.id]??null}}]);
 }catch(e){toast('Рецепт несовместим.');return}
 fields.append(add(el('label','','cook-field'),el('span','Прибор (по желанию)'),equipment));extra.append(el('summary','Дополнительные параметры'),fields);
 portions.oninput=validate;
 if(!form.childElementCount)form.append(el('p','Всё готово. Можно начинать приготовление.','method-ready'));
 content.append(form,extra);outer.append(content,explanation,confirm);
 const needsChoice=routes.length>1||methodChoices.some(g=>g.options.length>1);
 if(!needsChoice){
  if(!validate())return;
  const settings=values(),session=await ensureCooking(r,settings,expected);
  if(session&&expected===cookStore.scope)openCook(session);
  return;
 }
 async function submit(){if(submitting||!validate()||expected!==cookStore.scope)return;submitting=true;confirm.disabled=true;const settings=values();const s=await ensureCooking(r,settings,expected);if(!s){submitting=false;validate();return}if(!outer.isConnected||expected!==cookStore.scope)return;closeDialog();afterCookDialog(()=>openCook(s))}
 dialog('Как будем готовить?',outer);if(outer.isConnected&&dlg.open)title.focus({preventScroll:true});validate()
}

function afterCookDialog(fn){const start=performance.now();function check(){if(!router?.pending&&!router?.state?.modal){fn();return}if(performance.now()-start<3000)setTimeout(check,40)}check()}
function stopCooking(s,complete=false){
 const scope=cookStore.scope;
 dialog(complete?'Завершить приготовление?':'Отменить приготовление?',el('p','Будут остановлены только таймеры этого приготовления. Другие блюда продолжат готовиться.'),btn(complete?'Завершить':'Отменить приготовление',async()=>{
  const result=await cookChange({type:'finish',session:s.run},scope,{paint:false});if(!result.ok)return;
  closeDialog();afterCookDialog(()=>{if(page==='cookRun')goCooking();else repaintCooking();toast(complete?'Приготовление завершено.':'Приготовление отменено.')})
 },'primary'))
}
async function launchCookTimer(s,key,definition,stepId=s?.stepId,expected=cookStore.scope){
 const duration=Number(definition.minSeconds)*1000;if(!Number.isFinite(duration)||duration<=0||duration>86400000*7){toast('Недопустимое время таймера');return null}
 const t={run:crypto.randomUUID(),session:s?.run??null,stepId:s?stepId:null,slot:String(key),title:definition.label||'Таймер',duration,end:Date.now()+duration,remaining:duration,status:'running',notified:false,rev:0};
 const result=await cookChange({type:'timer',session:t.session,value:t},expected,{paint:false});if(result.ok){repaintCooking();return timers.get(result.run)}return null
}
function cookTimerText(t){return cookDigitalTime(ChefCooking.left(t))}
function cookClock(t,cls='cook-clock'){const x=el('strong',ChefCooking.status(t)==='done'?'Готово!':cookTimerText(t),cls);x.dataset.cookClock=t.run;return x}
function timerControls(t,{stop=true}={}){
 const scope=cookStore.scope,run=t.run,rev=t.rev,st=ChefCooking.status(t),wrap=el('div','','cook-timer-controls');
 const action=(title,type,cls='small')=>btn(title,()=>cookChange({type,run,rev},scope),cls);
 if(st==='done'){const ack=action('✓','ack','primary');ack.setAttribute('aria-label','Подтвердить таймер '+t.title);wrap.append(ack)}
 else wrap.append(action(st==='paused'?'Продолжить':'Пауза',st==='paused'?'resume':'pause'));
 if(stop){const b=action('×','stop');b.setAttribute('aria-label','Остановить таймер '+t.title);wrap.append(b)}
 return wrap
}
function timerCard(id,v){
 const r=timerRecipe(v),row=el('article','','panel cook-timer-card'),clock=v.durable?cookClock(v,'timer'):el('p',timerText(v.end),'timer');
 if(!v.durable)clock.dataset.end=String(v.end);
 const info=add(el('div','','cook-timer-info'),el('strong',v.title,'timer-name'),r?el('p',homeTitle(r),'muted'):el('p','Независимый таймер','muted'),clock);
 row.append(r?homeCover(r):stageArt('home-timer'),info);
 if(v.durable)row.append(timerControls(v));else row.append(btn('Остановить',()=>{timers.delete(id);updateLiveNav();timerBridge()},'secondary'));
 if(r)row.append(btn('Открыть рецепт',()=>homeResume(v),'small'));return row
}
function manualTimer(){
 const input=el('input');input.type='number';input.min='1';input.max='10080';input.value='5';input.setAttribute('aria-label','Минуты');
 const name=el('input');name.placeholder='Название';name.setAttribute('aria-label','Название таймера');
 const scope=cookStore.scope;
 dialog('Кухонный таймер',add(el('label','','cook-field'),el('span','Минуты'),input),name,btn('Запустить',async()=>{const min=Number(input.value);if(!Number.isFinite(min)||min<=0||min>10080){toast('Укажите время от 1 до 10080 минут');return}const t=await launchCookTimer(null,crypto.randomUUID(),{minSeconds:min*60,label:name.value.trim()||'Кухонный таймер'},null,scope);if(t){closeDialog();afterCookDialog(repaintCooking)}},'primary'))
}
function sessionCard(s,compact=false){
 const route=ChefCooking.steps(s.recipe,s.settings.methods,s.settings.legacyRoute),i=route.findIndex(x=>x.id===s.stepId),count=cookState.timers.filter(t=>t.session===s.run).length;
 if(compact){const cancel=btn('×',()=>stopCooking(s),'small');cancel.setAttribute('aria-label','Отменить приготовление '+s.recipe.title);const card=homeResumeCard(s.recipe,'Шаг '+(i+1)+' из '+route.length+' · '+(route[i]?.title||''),cancel,()=>openCook(s));card.classList.add('cook-session-card');return card}
 const row=add(el('article','','panel home-resume cook-session-card'),add(el('div','','home-resume-head'),el('h3','Продолжить готовить'),btn('К рецепту',()=>openRecipe(s.recipe),'small'),btn('×',()=>stopCooking(s),'small')),add(el('div','','home-resume-row'),homeCover(s.recipe),add(el('div'),el('strong',homeTitle(s.recipe)),el('p','Шаг '+(i+1)+' из '+route.length+' · '+(route[i]?.title||''),'muted'),el('p',count?timerCount(count):'Без таймеров','muted')),btn('Продолжить',()=>openCook(s),'primary')));
 row.querySelector('.home-resume-head button:last-child').setAttribute('aria-label','Отменить приготовление '+s.recipe.title);return row
}
function cookingChooser(){main.replaceChildren(heading('Готовим'));const warning=cookWarning();if(warning)main.append(warning);for(const s of cookState.sessions)main.append(sessionCard(s));main.append(btn('Все таймеры',()=>show('timers'),'secondary'));if(!cookState.sessions.length)main.append(quietKitchen())}
function quietKitchen(){return add(el('section','','panel cook-quiet'),stageArt('cook-quiet-gnome'),heading('Что сегодня приготовим?','h3'),el('p','Нет активных таймеров.'),el('p','Загляните в книгу и выберите блюдо по душе.'),btn('К рецептам',()=>show('catalog'),'primary'))}
function moveStep(s,target){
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
function cookVoice(text){const b=btn('',()=>{try{if(!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance!=='function'){toast('Озвучка недоступна на этом устройстве.');return}const u=new SpeechSynthesisUtterance(text);u.lang='ru-RU';const voices=speechSynthesis.getVoices();const voice=voices.find(v=>v.lang.toLowerCase().startsWith('ru')&&v.localService)||voices.find(v=>v.lang.toLowerCase().startsWith('ru'));if(voice)u.voice=voice;u.onerror=()=>toast('Русский голос недоступен. Проверьте настройки устройства.');speechSynthesis.cancel();speechSynthesis.speak(u)}catch{toast('Озвучка недоступна.')}},'cook-voice');b.setAttribute('aria-label','Озвучить шаг');const svg=cookSvg('svg',{viewBox:'0 0 24 24','aria-hidden':'true'});svg.append(cookSvg('path',{d:'M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',fill:'none',stroke:'currentColor','stroke-width':1.5,'stroke-linecap':'round','stroke-linejoin':'round'}));b.append(svg);return b}
function cookSegments(n,i){const wrap=el('div','','cook-segment-stack'),bar=el('div','','cook-segments');bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','Прогресс приготовления');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(n));bar.setAttribute('aria-valuenow',String(i+1));bar.style.setProperty('--segment-count',String(n));for(let j=0;j<n;j++)bar.append(el('span','','cook-segment'+(j<=i?' is-filled':'')));wrap.append(el('strong','Шаг '+(i+1)+' из '+n,'cook-step-count'),bar);return wrap}
function cookRangeDialog(s,slot,t,step,scope){const min=Number(t.minSeconds),max=Math.max(min,Number(t.maxSeconds)||min),launch=seconds=>launchCookTimer(s,slot,{...t,minSeconds:seconds},step.id,scope);if(min===max)return launch(min);const input=el('input');input.type='number';input.min=String(min/60);input.max=String(max/60);input.step='any';input.value=String(min/60);input.setAttribute('aria-label','Минуты таймера');dialog(t.label||'Таймер',el('p','Выберите время от '+(min/60)+' до '+(max/60)+' мин.'),add(el('label','','cook-field'),el('span','Минуты'),input),btn('Запустить',()=>{const seconds=Math.round(Number(input.value)*60);if(!Number.isFinite(seconds)||seconds<min||seconds>max){toast('Укажите время в пределах рецепта.');return}closeDialog();afterCookDialog(()=>launch(seconds))},'primary'))}
function cookPanelTimer(s,step,t,slot,active,scope){
 const phase=active?ChefCooking.status(active):'idle',ms=active?ChefCooking.left(active):Number(t.minSeconds)*1000,long=(active?active.duration:ms)>=3600000;
 const row=el('div','','cook-photo-timer'),lcd=cookLCD(ms,long,phase,active?.run),controls=el('div','','cook-timer-controls cook-photo-controls');
 if(phase==='idle'){const start=btn('▶ Запустить',()=>{primeQuickCookBell();return cookRangeDialog(s,slot,t,step,scope)},'cook-timer-start');start.setAttribute('aria-label','Запустить · '+(t.label||'Таймер'));controls.append(start)}
 else{const name=phase==='done'?'Подтвердить таймер '+active.title:phase==='paused'?'Продолжить':'Пауза',caption=phase==='done'?'✓':phase==='paused'?'▶':'Ⅱ';const action=btn(caption,async()=>{const result=await cookChange({type:phase==='done'?'ack':phase==='paused'?'resume':'pause',run:active.run,rev:active.rev},scope,{paint:false});if(result.ok&&phase==='done')cookAcknowledged.add(cookSlotKey(s,slot));repaintCooking()},'cook-timer-start cook-timer-state');action.setAttribute('aria-label',name);if(phase==='done')controls.append(el('span','Время вышло!','cook-timer-ended'));controls.append(action);const stop=btn('×',async()=>{const result=await cookChange({type:'stop',run:active.run,rev:active.rev},scope,{paint:false});if(result.ok)cookAcknowledged.add(cookSlotKey(s,slot));repaintCooking()},'cook-timer-stop');stop.setAttribute('aria-label','Остановить таймер '+active.title);controls.append(stop)}
 row.append(lcd,controls);return row
}
function cookAdvice(s,step,active){
 const tips=ChefBook.adviceFor(s.recipe,step,s.settings.methods,s.settings.choices||{});
 if(!tips.length&&active.some(t=>ChefCooking.status(t)!=='done'))tips.push({type:'waiting',text:'',status:true});
 return tips.map((tip,i)=>{const row=el('aside','','cook-advice'),img=el('img'),type=i===0&&tip.type==='tip'&&active.some(t=>ChefCooking.status(t)==='running')?'waiting':tip.type;img.src='./art/cook-character-'+type+(type==='warning'?'.png':'.webp');img.alt='';const copy=el('div','','cook-advice-copy');copy.append(add(el('div','','cook-advice-heading'),el('h3',tip.status?'Следим за временем':({warning:'Обрати внимание',waiting:'Пока ждём',tip:'Совет Гнома'})[tip.type]),stageArt('olive-right')));if(tip.text)copy.append(el('p',tip.text));row.append(img,copy);return row})
}


let quickCookBell=null,quickCookBellReady=false,quickCookBellPriming=false;
function primeQuickCookBell(){
 if(quickCookBellReady||quickCookBellPriming||typeof Audio!=='function')return;
 try{const a=quickCookBell||(quickCookBell=new Audio('./art/quick-bell.mp3'));a.preload='auto';a.muted=true;quickCookBellPriming=true;Promise.resolve(a.play()).then(()=>{a.pause();a.currentTime=0;a.muted=false;quickCookBellReady=true}).catch(()=>{a.muted=false}).finally(()=>{quickCookBellPriming=false})}catch{quickCookBellPriming=false}
}
function ringQuickCookBell(){
 try{const a=quickCookBell||(quickCookBell=new Audio('./art/quick-bell.mp3'));a.muted=false;a.currentTime=0;Promise.resolve(a.play()).catch(()=>{})}catch{}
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
 activeRecipe=s.recipe;const route=ChefCooking.steps(s.recipe,s.settings.methods,s.settings.legacyRoute),i=route.findIndex(x=>x.id===s.stepId),step=route[i],scope=cookStore.scope;
 if(!step){main.replaceChildren(el('p','Сохранённый шаг недоступен. Таймеры сохранены.'));return}
 const choices=s.settings.choices||{},methods=s.settings.methods||{},stepTitle=ChefBook.conditionalOverview(s.recipe,step,choices);
 main.replaceChildren(el('h2',s.recipe.title,'cook-reading-title'));const warning=cookWarning();if(warning)main.append(warning);
 const picture=el('div','','cook-photo cook-reading-photo'),src=asset(step.image),instruction=ChefBook.conditionalInstruction(s.recipe,step,choices);if(src){const img=el('img');img.src=src;img.alt=stepTitle||'Шаг приготовления';img.onerror=()=>img.replaceWith(el('div','','placeholder'));picture.append(img)}else picture.append(el('div','','placeholder'));
 const bar=el('div','','cook-photo-bar cook-reading-bar'),inner=el('div','','cook-bar-content'),active=cookState.timers.filter(t=>t.session===s.run&&t.stepId===s.stepId);
 const definitions=(step.timers||[]).map((t,j)=>({t,slot:step.id+':'+j})).filter(({t})=>Number(t?.minSeconds)>0&&conditionsMatch(t,methods,choices));
 for(const t of active)if(!definitions.some(d=>d.slot===t.slot))definitions.push({slot:t.slot,t:{label:t.title,minSeconds:t.duration/1000}});
 // Active timers stay visible; idle timers have the original digital preset.
 const shown=definitions.filter(d=>active.some(t=>t.slot===d.slot)||!cookAcknowledged.has(cookSlotKey(s,d.slot)));
 if(shown.length)for(const d of shown)inner.append(cookPanelTimer(s,step,d.t,d.slot,active.find(t=>t.slot===d.slot),scope));
 else inner.append(cookSegments(route.length,i));
 bar.append(inner);if(instruction&&step.voice!==false)bar.append(cookVoice(instruction));picture.append(bar,quickIngredientTrigger(s));main.append(picture,el('h3',stepTitle||'Шаг '+(i+1),'cook-reading-step'));if(instruction&&instruction!==stepTitle)main.append(el('p',instruction,'cook-reading-instruction'));
 for(const advice of cookAdvice(s,step,active))main.append(advice);
 const settings=el('details','','cook-products cook-reading-settings');settings.append(el('summary','Продукты и настройки'),el('p',s.settings.portions===null?'Исходное количество':'Порции: '+s.settings.portions),el('p',s.settings.equipment.length?'Приборы: '+s.settings.equipment.join(', '):'Прибор не указан'));
 const legacy=ChefCooking.legacyRoutes(s.recipe).find(x=>x.id===s.settings.legacyRoute);if(legacy)settings.append(el('p','Вариант: '+legacy.title));
 for(const g of ChefBook.methodGroups(s.recipe)){const selected=g.options.find(o=>o.id===s.settings.methods[g.id]);if(selected)settings.append(el('p',(g.title||g.label||'Способ')+': '+(selected.title||selected.id)))}
 for(const [j,p] of s.products.entries()){const check=el('input');check.type='checkbox';check.checked=!!s.checked[j];check.onchange=()=>cookChange({type:'product',session:s.run,index:j,checked:check.checked},scope,{paint:false});settings.append(add(el('label','','ingredient'),check,el('span',p.name),el('strong',p.quantity)))}
 for(const d of definitions.filter(d=>!shown.includes(d)))settings.append(btn('Повторить: '+(d.t.label||'Таймер'),()=>{cookAcknowledged.delete(cookSlotKey(s,d.slot));redraw()},'secondary'));
 settings.append(btn('Отменить приготовление',()=>stopCooking(s),'secondary'));main.append(settings);
 const buttons=el('div','','cook-reading-footer'),prev=btn('',()=>moveStep(s,route[i-1].id),'cook-back-step secondary');prev.append(el('span','←'),el('span','Назад'));prev.setAttribute('aria-label','Предыдущий шаг');prev.disabled=i===0;const next=btn('',()=>i+1<route.length?moveStep(s,route[i+1].id):stopCooking(s,true),'cook-next-step primary');next.append(el('span',i+1<route.length?'Следующий шаг':'Завершить'),el('span','→'));next.setAttribute('aria-label',i+1<route.length?'Следующий шаг':'Завершить готовку');buttons.append(prev,next);main.append(btn('Отменить приготовление',()=>stopCooking(s),'cook-reading-cancel'),buttons);
 requestAnimationFrame(()=>{if(!buttons.isConnected)return;main.style.setProperty('--cook-footer-space',buttons.offsetHeight+'px');updateCookFooter();requestAnimationFrame(updateCookFooter)})
}
function conditionsMatch(element,methods={},choices={}){
 const scope={...choices,...methods};
 return !Array.isArray(element?.conditions)||!element.conditions.length||element.conditions.some(clause=>Object.entries(clause).every(([key,values])=>Object.prototype.hasOwnProperty.call(scope,key)&&Array.isArray(values)&&values.includes(scope[key])));
}
function updateCookFooter(){
 const footer=main.querySelector('.cook-reading-footer');if(!footer)return;
 const remaining=document.documentElement.scrollHeight-(window.scrollY+window.innerHeight);
 const overlap=Math.min(1,Math.max(0,remaining)/22);
 footer.style.opacity=String(1-.58*overlap);
}
function notifyTimer(title){
 const settings=appSettings();if(!settings.notifications||typeof Notification!=='function'||Notification.permission!=='granted')return;
 const body='Таймер «'+title+'» завершён.',icon=new URL('../download/chef.webp',location.href).href;
 try{if(navigator.serviceWorker?.ready)navigator.serviceWorker.ready.then(registration=>registration.showNotification('Кулинарная книга Гнома',{body,icon,badge:icon,tag:'chef-timer-'+title})).catch(()=>{});else new Notification('Кулинарная книга Гнома',{body,icon})}catch{}
}

function timerBridge(){
  main.replaceChildren(heading('Готовим'));const warning=cookWarning();if(warning)main.append(warning);
  const active=activeTimerList();if(!active.length)main.append(quietKitchen());else for(const [id,v] of active)main.append(timerCard(id,v));
  main.append(btn('Новый таймер',manualTimer,'secondary'))
}
const navSize=()=>document.documentElement.style.setProperty('--nav-space',document.querySelector('nav').getBoundingClientRect().height+'px');if(typeof ResizeObserver==='function')new ResizeObserver(navSize).observe(document.querySelector('nav'));navSize();
setInterval(()=>{if(!ready)return;refreshCooking();for(const x of document.querySelectorAll('[data-cook-lcd]')){const t=timers.get(x.dataset.cookLcd);if(t)paintCookDigits(x,cookDigitalTime(ChefCooking.left(t)))}for(const x of document.querySelectorAll('[data-cook-progress]')){const t=timers.get(x.dataset.cookProgress);if(t)x.value=ChefCooking.left(t)}for(const x of document.querySelectorAll('[data-cook-clock]')){const t=timers.get(x.dataset.cookClock);if(t){const value=ChefCooking.status(t)==='done'?'Готово!':cookTimerText(t);if(x.textContent!==value)x.textContent=value}}if(!dlg.open){for(const [id,v] of timers)if(!v.durable&&v.end<=Date.now()){timers.delete(id);toast('Время вышло: '+v.title)}}updateLiveNav();if(page==='home'&&!dlg.open){const sig=activeTimerList().map(([id,v])=>id+(v.durable?':'+ChefCooking.status(v)+':'+v.rev:'')).join('|');if(homeDate!==localDay()||sig!==homeTimerSignature)redraw();else for(const x of main.querySelectorAll('[data-home-end]')){const end=Number(x.dataset.homeEnd);if(x.tagName==='PROGRESS')x.value=Math.min(x.max,Math.max(0,end-Date.now()));else{const t=timerText(end);if(x.textContent!==t)x.textContent=t}}}if(page==='timers'&&!dlg.open){const old=main.querySelectorAll('[data-end]');if(old.length!==activeTimerList().filter(([,v])=>!v.durable).length)timerBridge();else old.forEach(x=>x.textContent=timerText(Number(x.dataset.end)))}},1000);
function favorites(){return read('favorites',[])}
function isFavorite(r){return favorites().includes(String(r.id))}
async function favorite(r){const k=String(r.id),a=favorites();if(await save('favorites',a.includes(k)?a.filter(x=>x!==k):[...a,k])){if(activeRecipe)detail(r);else redraw()}}
function asset(path){return ChefBook.assetPath(path,location.href)}
function cover(r,cls){const fallback=r.artworkException&&r.dishImage==null?null:photos.get(String(r.id)),path=asset(r.dishImage)||fallback;if(!path)return el('div','','placeholder');const i=el('img','',cls);i.alt=r.title;i.loading='lazy';i.decoding='async';i.onerror=()=>{if(fallback&&i.src!==fallback){i.src=fallback;return}i.replaceWith(el('div','','placeholder'))};i.src=path;return i}

const CATALOG_TILES=[["Блины и оладьи","breakfast"],["Чай и напитки","drinks"],["Выпечка","baking","Выпечка"],["Основные блюда","main_dishes"],["Супы","soups"],["Салаты","salads"],["Мясные блюда","meat"],["Рыба и морепродукты","seafood"],["Паста и лапша","pasta"],["Десерты","desserts"],["Аэрогриль","air_fryer"],["Хлебопечка","bread_maker"],["Пароварка","steamer"],["Тестомес","mixer"],["Духовка","oven"],["Сковорода","frying_pan"]];
const CATALOG_SORT=['По популярности','По алфавиту','Порядок книги'];
const catalogKey=s=>String(s??'').toLocaleLowerCase('ru').replace(/ё/g,'е').trim().replace(/\s+/g,' ');
const catalogKnown=s=>!!catalogKey(s)&&!['—','-','null','не указано','неизвестно','скоро'].includes(catalogKey(s));
const catalogBlank=()=>({max:0,difficulty:'',equipment:'',favorites:false,quick:false});
function catalogOptions(raw){const x=raw&&typeof raw==='object'?raw:{};return {sort:[0,1,2].includes(x.sort)?x.sort:catalogSavedSort(),max:[0,30,60,90,120,180,240,300].includes(x.max)?x.max:0,difficulty:typeof x.difficulty==='string'?x.difficulty.slice(0,100):'',equipment:typeof x.equipment==='string'?x.equipment.slice(0,100):'',favorites:x.favorites===true,quick:x.quick===true}}
function catalogSavedSort(){try{const n=Number(localStorage.getItem('gnome-chef-catalog-sort'));return [0,1,2].includes(n)?n:0}catch{return 0}}
let catalogFilters=catalogOptions(null);
function catalogOpens(){try{const x=JSON.parse(localStorage.getItem('gnome-chef-catalog-opens-v1')||'{}');return x&&typeof x==='object'&&!Array.isArray(x)?x:{}}catch{return {}}}
function catalogCountOpen(r){if(!ChefStore.publicId(String(r.id)))return;try{const x=catalogOpens(),k=String(r.id);x[k]=Math.min(1000000000,Math.max(0,Number(x[k])||0)+1);localStorage.setItem('gnome-chef-catalog-opens-v1',JSON.stringify(x))}catch{}}
function catalogTitle(r){const t=String(r.title||'');const short={1:[/^Белый хлеб на молоке/i,'Белый хлеб'],2:[/^Китайские паровые булочки/i,'Маньтоу'],3:[/^Куриная грудка с черносливом/i,'Куриная грудка с черносливом'],4:[/^Куриные рулетики/i,'Куриные рулетики'],5:[/^Ленивые хачапури/i,'Ленивые хачапури'],6:[/^Московские плюшки/i,'Московские плюшки'],7:[/^Сочная свинина в аэрогриле/i,'Свинина в аэрогриле'],8:[/^Цельнозерновой хлеб/i,'Цельнозерновой хлеб'],9:[/^Паста с креветками/i,'Паста с креветками'],10:[/^Свиные р[её]бра/i,'Рёбрышки в двух соусах'],11:[/^Ролл-торт/i,'Ролл-торт'],12:[/^Домашний батон/i,'Батон на кефире'],13:[/^Шарлотка/i,'Шарлотка'],14:[/^Борщ/i,'Борщ'],15:[/^Блинный курник/i,'Курник']}[r.id];return short&&short[0].test(t)?short[1]:t}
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
function catalogResults(options=catalogFilters,fav=false){const opens=catalogOpens(),q=catalogKey(query),cat=catalogKey(category),f=options;const rows=recipes.filter(r=>!r.demoOnly32).map(r=>catalogEntry(r,opens)).filter(x=>q.split(' ').every(t=>x.search.includes(t))&&(!cat||x.categories.has(cat))&&(!f.max||x.minutes!==null&&x.minutes<=f.max)&&(!f.difficulty||x.difficulty===catalogKey(f.difficulty))&&(!f.equipment||x.equip.has(catalogKey(f.equipment)))&&(!(fav||f.favorites)||isFavorite(x.r))&&(!f.quick||[5,9].includes(Number(x.r.id))));if(f.sort===0)rows.sort((a,b)=>b.opens-a.opens);else if(f.sort===1)rows.sort((a,b)=>String(a.r.title).localeCompare(String(b.r.title),'ru'));return rows.map(x=>x.r)}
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
 function refresh(){cl.textContent=catalogLabel();sl.textContent=CATALOG_SORT[catalogFilters.sort];const n=catalogActive()+(fav&&!catalogFilters.favorites?1:0);filter.setAttribute('aria-label',n?'Фильтры рецептов, активных: '+n:'Фильтры рецептов');badge.textContent=n||'';badge.hidden=!n;clear.hidden=!query;h.textContent=query.trim()?'Результаты поиска':category?catalogLabel():fav?'Любимые рецепты':'Все рецепты';const rows=catalogResults(catalogFilters,fav);count.textContent=catalogCount(rows.length);count.hidden=!(n||query.trim()||category);grid.replaceChildren(...rows.map(card));if(!rows.length){const empty=el('div','','catalog-empty');empty.append(el('p',fav&&!query&&!category&&!catalogActive()?'Здесь появятся любимые рецепты':'По вашему запросу ничего не найдено'),catalogChoice('Сбросить фильтры',false,()=>{catalogFilters={sort:catalogFilters.sort,...catalogBlank()};category='';query='';input.value='';refresh()}));grid.append(empty)}router?.record()}
 input.oninput=()=>{query=input.value;refresh()};input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();input.blur()}});refresh()}

function ingredients(r){let rows;try{rows=Object.hasOwn(r,'ingredientChoices')?ChefBook.projectIngredients(r):ChefBook.ingredients(r)}catch{rows=ChefBook.ingredients(r)}return rows.filter(i=>typeof i.name==='string').map(i=>[i.name,typeof i.quantity==='string'?i.quantity:''])}
function groupList(r){return ChefBook.groups(r)}

const recipeIconMap={"вода комнатной температуры":"ingredients/water","вода":"ingredients/water","молоко комнатной температуры":"ingredients/milk","молоко":"ingredients/milk","сливочное масло":"ingredients/butter","соль":"ingredients/salt","сахар":"ingredients/sugar","мука molino grassi":"ingredients/flour","сухие дрожжи":"ingredients/yeast","сухие быстродействующие дрожжи":"ingredients/yeast","мука пшеничная":"ingredients/flour","пшеничная мука":"ingredients/flour","мука":"ingredients/flour","цельнозерновая мука":"ingredients/flour","растительное масло":"ingredients/vegetable_oil","куриное филе":"ingredients/chicken","чернослив без косточек":"ingredients/prunes","твердый сыр":"ingredients/cheese","сметана 20%":"ingredients/sour_cream","сметана":"ingredients/sour_cream","чеснок":"ingredients/garlic","горчица":"ingredients/mustard","паприка":"ingredients/spices","черный перец":"ingredients/spices","черный молотый перец":"ingredients/spices","грецкие орехи":"ingredients/walnuts","грецкие орехи (по желанию)":"ingredients/walnuts","яйцо":"ingredients/eggs","куриное яйцо":"ingredients/eggs","яйцо куриное":"ingredients/eggs","яйца":"ingredients/eggs","сыр":"ingredients/cheese","свинина (лучше шея)":"ingredients/pork","соевый соус":"ingredients/soy_sauce","мед":"ingredients/honey","мед (по желанию)":"ingredients/honey","паста (фетучини, тальятелле или спагетти)":"ingredients/dry_pasta","креветки очищенные":"ingredients/shrimp","сливки 20%":"ingredients/cream","вода от варки пасты":"ingredients/water","соус горчичный готовый":"ingredients/mustard","соус терияки":"ingredients/teriyaki","рис басмати (сухой)":"ingredients/rice","рис сухой":"ingredients/rice","майонез":"product_icons/mayonnaise","икра в сливочном соусе":"product_icons/roe","крабовые палочки":"product_icons/crab_sticks","красная рыба":"ingredients/fish","нори":"product_icons/nori","кефир":"product_icons/kefir","лук":"ingredients/onion","картофель":"ingredients/potato","помидор":"ingredients/tomato","томат":"ingredients/tomato","морковь":"ingredients/carrot","зелень":"ingredients/greens","грибы":"ingredients/mushrooms","говядина":"ingredients/beef","рыба":"ingredients/fish","лимон":"ingredients/lemon","томатная паста":"ingredients/tomato_paste"};
let recipePortionPreview=null;
function recipeLineIcon(name){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.classList.add('recipe-line-icon');const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',({share:'M6 12 18 5M6 12l12 7M9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0',basket:'M3 9h18l-3 11H6L3 9m5 0 4-6 4 6M9 12l1 5m5-5-1 5',calc:'M6 2h12v20H6zM9 6h6M9 11h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1',note:'m4 16 12-12 4 4L8 20l-5 1 1-5M14 6l4 4',loaf:'M3 15c-2-4 3-8 9-9s11 1 10 5-6 7-12 7-6 0-7-3ZM8 9l2 3m3-4 2 3m3-3 1 2'})[name]);svg.append(p);return svg
}
function recipePageIcon(name,image,id,iconKey){
 const slot=el('span','','recipe-product-icon'),path=recipeIconMap[catalogKey(name)],fallback=path?'./art/recipe-product-'+path.replace('/','-')+'.webp':null;
 const custom=ChefBook.productImagePath(id,image);let url=custom?asset(custom):null;
 if(!url){const meta=store?.book||{},dynamic=ChefBook.productIcon?ChefBook.productIcon(name,iconKey,meta.iconRules,meta.iconFiles):null;url=dynamic?asset(dynamic):null}
 if(url||fallback){const im=el('img');im.alt='';im.src=url||fallback;im.loading='lazy';im.onerror=()=>{if(url&&fallback&&im.src===url){im.src=fallback;return}im.remove()};slot.append(im)}
 return slot
}
function recipePortions(r){return recipePortionPreview?.id===String(r.id)&&recipePortionPreview.owner===store?.owner?recipePortionPreview.value:null}
function recipeProductState(r){const saved=read('recipe-products:'+r.id,{legacy:{},wire:{}});const wire={};for(const g of ChefBook.choiceGroups(r)){const value=saved.wire?.[g.id];wire[g.id]=g.options.some(o=>o.id===value)||g.mode==='optional'&&value===null?value:g.default}return {legacy:ChefCooking.legacyRecipeSelection(r,saved.legacy),wire}}
function recipeRows(r){try{const sel=recipeProductState(r);if(Object.hasOwn(r,'ingredientChoices'))return ChefBook.projectIngredients(r,sel.wire);return ChefCooking.legacyRecipeRows(r,sel.legacy)}catch{return ChefBook.ingredients(r)}}
function recipeAmount(r,value){const p=recipePortions(r);return p&&r.basePortions>0?ChefBook.scale(value,p/r.basePortions):value}
function recipePageRows(r){
 const root=el('div','','recipe-ingredient-list');let previous=null;
 const sel=recipeProductState(r),legacy=ChefCooking.legacyIngredientGroups(r),wire=ChefBook.choiceGroups(r),ingredients=ChefBook.ingredients(r);
 const legacyByIndex=new Map(legacy.map(g=>[g.index,g]));
 function rowElement(row){const name=String(row.name||''),value=recipeAmount(r,String(row.quantity||''));const line=el('div','','recipe-ingredient-row');line.append(recipePageIcon(name,row.image,r.id,row.iconKey),el('span',name,'recipe-product-name'),el('span','','recipe-leader'),el('span',value,'recipe-amount'));return line}
 function choiceQuantity(option,base){return recipeAmount(r,option.quantity??String(base?.quantity??'').replace(/\s*\(один вариант\)\s*$/iu,''))}
 function choiceRow(group,kind,option,base,optional){
  const label=el('label','',optional?'recipe-optional-row':'recipe-product-choice-row'),input=el('input');
  input.type=group.mode==='optional'?'checkbox':'radio';input.name='recipe-'+r.id+'-'+kind+'-'+group.id;input.checked=sel[kind][group.id]===option.id;
  const name=String(option.name||base?.name||''),quantity=choiceQuantity(option,base),showQuantity=quantity&&!/^по желанию$/iu.test(quantity.trim());
  input.setAttribute('aria-label',name+(showQuantity?', '+quantity:'')+(optional?', по желанию':''));
  const image=option.image??(optional?base?.image:undefined),iconKey=option.iconKey??base?.iconKey;
  if(optional)label.append(input,recipePageIcon(name,image,r.id,iconKey),el('span',name,'recipe-product-name'),el('span',showQuantity?quantity:'','recipe-amount'));
  else{const line=el('div','','recipe-ingredient-row');line.append(recipePageIcon(name,image,r.id,iconKey),el('span',name,'recipe-product-name'),el('span','','recipe-leader'),el('span',quantity,'recipe-amount'));label.append(input,line)}
  input.onchange=async()=>{
   if(group.mode==='one'&&!input.checked)return;
   const previousValue=sel[kind][group.id],next=group.mode==='optional'?(input.checked?option.id:null):option.id;
   sel[kind][group.id]=next;
   if(await save('recipe-products:'+r.id,sel)){if(activeRecipe?.id===r.id){const y=window.scrollY;redraw();window.scrollTo(0,y)}}
   else{sel[kind][group.id]=previousValue;input.checked=!input.checked}
  };
  return label;
 }
 for(const [i,row] of ingredients.entries()){
  if(legacyByIndex.has(i))continue;
  const group=row.group||'';if(group!==previous&&group&&!/^ингредиенты$/i.test(group))root.append(el('h3',group,'recipe-ingredient-group'));previous=group;root.append(rowElement(row))
 }
 const choices=[];
 for(const g of legacy){const base=ingredients[g.index];choices.push({group:g,kind:'legacy',base})}
 for(const g of wire)choices.push({group:g,kind:'wire',base:null});
 for(const entry of choices.filter(x=>x.group.mode!=='optional')){
  const box=el('fieldset','','recipe-product-choice'),title=entry.kind==='legacy'?(entry.group.title||'На выбор'):'На выбор';box.append(el('legend',title));
  for(const option of entry.group.options)box.append(choiceRow(entry.group,entry.kind,option,entry.base,false));root.append(box)
 }
 const optional=choices.filter(x=>x.group.mode==='optional');
 if(optional.length){
  const box=el('fieldset','','recipe-product-choice recipe-optional-block');box.append(el('legend','По желанию'));
  for(const entry of optional)for(const option of entry.group.options)box.append(choiceRow(entry.group,entry.kind,option,entry.base,true));
  root.append(box)
 }
 if(!root.childElementCount)root.append(el('p','Состав рецепта не указан.','muted'));return root
}
function recipeRecalculate(r){
 if(!Number.isFinite(r.basePortions)||r.basePortions<=0){toast('Для этого рецепта не указано исходное количество порций.');return}
 const input=el('input');input.type='number';input.min='1';input.max=String(Math.min(10000,Math.floor(r.basePortions*10)));input.step='1';input.value=String(recipePortions(r)||r.basePortions);input.setAttribute('aria-label','Количество порций');
 const preview=el('div','','recipe-calc-preview'),draw=()=>{preview.replaceChildren();const n=Number(input.value);if(!Number.isInteger(n)||n<1||n>Number(input.max)||n/r.basePortions<.1)return;for(const row of recipeRows(r)){const q=ChefBook.scale(row.quantity,n/r.basePortions);preview.append(add(el('div','','recipe-calc-row'),el('span',row.name),el('strong',q)))}};
 input.oninput=draw;draw();
 dialog('Пересчёт',el('p','Исходный выход: '+(r.yieldLabel||r.basePortions)+'; базовое количество: '+r.basePortions+'. Составные количества и «по вкусу», которые нельзя однозначно пересчитать, остаются без изменений.'),add(el('label','','cook-field'),el('span','Количество порций'),input),preview,btn('Применить',()=>{const n=Number(input.value);if(!Number.isInteger(n)||n<1||n>Number(input.max)||n/r.basePortions<.1){toast('Укажите допустимое количество порций.');return}recipePortionPreview={id:String(r.id),value:n,owner:store.owner};closeDialog();afterCookDialog(()=>{if(activeRecipe?.id===r.id)redraw()})},'primary'),btn('Исходные количества',()=>{recipePortionPreview=null;closeDialog();afterCookDialog(()=>{if(activeRecipe?.id===r.id)redraw()})}));
}
function recipeNoteDialog(r){
 if(!ChefStore.publicId(String(r.id))&&!String(r.id).startsWith('family-')){toast('Заметка недоступна для этого рецепта.');return}
 const key='recipe-note:'+r.id,owner=store.owner,field=el('textarea');field.rows=5;field.maxLength=10000;field.value=read(key,'');field.setAttribute('aria-label','Заметка к рецепту');
 dialog('Заметка к рецепту',field,btn('Сохранить',async()=>{if(store.owner!==owner)return;if(await save(key,field.value.trim())){closeDialog();toast('Заметка сохранена');afterCookDialog(()=>{if(activeRecipe?.id===r.id)redraw()})}},'primary'))
}
function recipeShare(r){
 const publicId=ChefStore.publicId(String(r.id)),canFamily=publicId&&session&&familyState.snapshot().status==='ready'&&familyState.snapshot().rows.length;
 const items=[];if(publicId){const link=new URL(location.href);link.hash='#/recipe/'+r.id;const payload={title:r.title,url:link.href};items.push(btn('Поделиться ссылкой',async()=>{try{if(navigator.share){await navigator.share(payload)}else if(navigator.clipboard){await navigator.clipboard.writeText(payload.url);toast('Ссылка скопирована')}else{const field=el('input');field.value=payload.url;field.readOnly=true;dialog('Ссылка на рецепт',field);field.select();return}closeDialog()}catch(e){if(e.name!=='AbortError')toast('Не удалось поделиться ссылкой.')}},'primary'))}if(canFamily)items.push(btn('Поделиться с семьёй',()=>{closeDialog();afterCookDialog(()=>shareRecipe(r))}));items.push(btn('В план',()=>{closeDialog();afterCookDialog(()=>addPlan(r))}));
 dialog('Поделиться',...items)
}
function recipePreviewSteps(r){
 let steps,choices;try{const session=cookState.sessions.find(s=>s.recipe.id===r.id);if(session){steps=ChefCooking.steps(session.recipe,session.settings.methods,session.settings.legacyRoute);choices=session.settings.choices||{}}else{steps=ChefCooking.steps(r,ChefBook.methodSelection(r),null);choices=recipeProductState(r).wire}}catch{steps=groupList(r).filter(g=>!g.alternative).flatMap(g=>g.steps||[]);choices=recipeProductState(r).wire}
 return steps.map(step=>({...step,title:ChefBook.conditionalOverview(r,step,choices)}));
}
function recipeStepCount(n){const k=n%10,h=n%100;return n+' '+(h>=11&&h<=14?'шагов':k===1?'шаг':k>=2&&k<=4?'шага':'шагов')}
function recipeAction(label,icon,fn,primary=false){const b=btn('',fn,'recipe-action'+(primary?' recipe-start primary':''));b.append(icon==='hat'?stageArt('chef_hat'):recipeLineIcon(icon),el('span',label));return b}
function hasRecipeShopping(r){
 const rid=String(r.id),list=read('shopping',[]);
 if(list.some(x=>x&&(x.recipeContribution===rid||x.recipeId===rid)))return true;
 const titles=new Set(recipeRows(r).map(row=>[row.name,row.quantity].filter(Boolean).join(' — ')));
 return list.some(x=>x&&!x.recipeContribution&&!x.recipeId&&titles.has(x.title));
}
function detail(r){
 activeRecipe=r;main.dataset.recipe='true';let usable=true;try{ChefBook.validateRecipe(r)}catch{usable=false}
 const valid=usable||!ChefStore.publicId(String(r.id)),publicId=ChefStore.publicId(String(r.id)),hasSteps=groupList(r).some(g=>g.steps?.length);
 main.replaceChildren();
 const hero=el('div','','recipe-hero'),controls=el('div','','recipe-hero-controls'),heart=btn('',()=>{const y=window.scrollY;return favorite(r).then(()=>window.scrollTo(0,y))},'round-control recipe-round');heart.append(glyph('heart'));heart.setAttribute('aria-pressed',String(isFavorite(r)));heart.setAttribute('aria-label',isFavorite(r)?'Убрать из избранного':'В избранное');
 const share=btn('',()=>recipeShare(r),'round-control recipe-round');share.append(recipeLineIcon('share'));share.setAttribute('aria-label','Поделиться');controls.append(heart,share);hero.append(cover(r,'detail-cover'),controls);main.append(hero,el('h2',r.title,'recipe-title'));
 const facts=el('div','','recipe-facts');if(catalogKnown(r.cookingTime))facts.append(add(el('span','','recipe-fact'),catalogIcon('clock'),el('span',r.cookingTime)));if(r.yieldLabel||recipePortions(r))facts.append(add(el('span','','recipe-fact'),recipeLineIcon('loaf'),el('span',recipePortions(r)?recipePortions(r)+' порц.':r.yieldLabel)));if(catalogKnown(r.difficulty))facts.append(add(el('span','','recipe-fact'),difficultyBadge(r.difficulty)));main.append(facts);
 if(!valid)main.append(el('p','Не удалось полностью открыть рецепт. Попробуйте обновить книгу.','muted'));
 const ingredientsHead=el('div','','recipe-ingredient-head'),recalc=recipeAction('Пересчёт','calc',()=>recipeRecalculate(r));recalc.classList.add('recipe-link');recalc.disabled=!valid||!(r.basePortions>0);ingredientsHead.append(el('h3','Ингредиенты','recipe-ingredient-title'),recalc);main.append(ingredientsHead,recipePageRows(r));
 const shop=recipeAction(hasRecipeShopping(r)?'Обновить продукты в покупках':'Добавить продукты в покупки','basket',()=>addShopping(r,recipePortions(r)));shop.disabled=!valid;main.append(shop);
 const steps=recipePreviewSteps(r),prep=el('section','','recipe-overview');prep.append(heading('Приготовление','h3'),el('p',[recipeStepCount(steps.length),r.cookingTime].filter(Boolean).join(' · '),'recipe-overview-count'),el('p','Краткий обзор. Подробные инструкции, фотографии и таймеры — в режиме готовки.','recipe-overview-hint'));
 const timeline=el('ol','','recipe-timeline');const draw=all=>{timeline.replaceChildren(...steps.slice(0,all?steps.length:6).map((s,i)=>add(el('li','','recipe-timeline-row'),el('span',String(i+1),'recipe-step-number'),el('span',s.title||'Этап '+(i+1)))))};draw(false);prep.append(timeline);
 if(steps.length>6){let expanded=false;const all=btn('Все шаги',()=>{expanded=!expanded;draw(expanded);all.textContent=expanded?'Свернуть шаги':'Все шаги';all.setAttribute('aria-expanded',String(expanded))},'recipe-all');all.setAttribute('aria-expanded','false');prep.append(all)}
 main.append(prep);
 if(valid&&publicId&&hasSteps)main.append(recipeAction(cookState.sessions.some(s=>s.recipe.id===r.id)?'Продолжить готовить':'Начать готовить','hat',()=>prepareCooking(r),true));
 if(publicId||String(r.id).startsWith('family-')){const note=recipeAction(read('recipe-note:'+r.id,'')?'Изменить заметку':'Добавить заметку','note',()=>recipeNoteDialog(r));note.classList.add('recipe-link','recipe-note-link');main.append(note)}
 if(r.recipeTip||r.tip){const tip=el('details','','recipe-extra');tip.append(el('summary','Совет Гнома'),el('p',r.recipeTip||r.tip));main.append(tip)}
 const recipeNotes=(Array.isArray(r.notes)?r.notes:[]).filter(n=>n&&typeof n.title==='string'&&typeof n.text==='string'&&n.title.trim()&&n.text.trim()&&!/^(Источники|Режимы)/i.test(n.title.trim())&&!/^(Пока|Ожидаем)/i.test(n.text.trim()));
 if(recipeNotes.length){const box=el('section','','panel recipe-notes');box.append(heading('Заметки Гнома','h3'));for(const n of recipeNotes)box.append(el('h4',n.title.trim()),el('p',n.text.trim()));main.append(box)}
 // Preserve previous detailed instructions, checkmarks, timers, plan and fallback. They are
 // available below the overview on demand, not duplicated in the main reading layout.
 const extra=el('details','','recipe-extra recipe-full-details');extra.append(el('summary','Подробные инструкции и отметки'));
 const ing=ingredients(r),ip=el('div','','recipe-legacy-ingredients'),state=read('ingredients:'+r.id,{});ing.forEach(([n,q],i)=>{const label=el('label','','ingredient'),check=el('input');check.type='checkbox';check.checked=!!state[i];check.onchange=async()=>{const before=!!state[i];state[i]=check.checked;if(!await save('ingredients:'+r.id,state)){state[i]=before;check.checked=before}};label.append(check,el('span',n),el('strong',q));ip.append(label)});extra.append(ip);
 const key='steps:'+r.id,done=read(key,{}),choiceSel=recipeProductState(r).wire,methodSel=ChefBook.methodSelection(r),baseTip=r.recipeTip||r.tip||'';
 for(const group of groupList(r)){extra.append(el('h3',(group.title||'Приготовление')+(group.alternative?' (вариант)':'')));(group.steps||[]).forEach((s,i)=>{const sid=String(s.id||group.title+'-'+i),block=el('section','','step'+(done[sid]?' done':'')),ch=el('input'),stepTitle=ChefBook.conditionalOverview(r,s,choiceSel);block.dataset.stepId=sid;ch.type='checkbox';ch.checked=!!done[sid];ch.setAttribute('aria-label','Отметить шаг');ch.onchange=async()=>{const before=!!done[sid];done[sid]=ch.checked;if(!await save(key,done)){done[sid]=before;ch.checked=before}block.classList.toggle('done',ch.checked)};block.append(add(el('div','','step-heading'),ch,el('h3',stepTitle||'Шаг '+(i+1),'step-text')));const img=asset(s.image);if(img){const im=el('img','','step-img');im.src=img;im.alt=stepTitle||'Шаг приготовления';im.loading='lazy';im.onerror=()=>im.remove();block.append(im)}block.append(el('p',ChefBook.conditionalInstruction(r,s,choiceSel),'step-text'));const advice=ChefBook.adviceFor(r,s,methodSel,choiceSel).filter(a=>a.type!=='tip'||a.text!==baseTip);if(advice.length){const box=el('div','','step-advice');for(const a of advice){const text=ChefBook.conditionalTip(r,s,choiceSel);box.append(el('p',(a.type==='warning'?'Важно: ':a.type==='waiting'?'Подождите: ':'Совет Гнома: ')+(a.text||text),'step-advice-item is-'+a.type))}block.append(box)}for(const t of Array.isArray(s.timers)?s.timers:[])if(conditionsMatch(t,methodSel,choiceSel)){const j=s.timers.indexOf(t);if(valid&&ChefBook.instruction(s)&&Number(t.minSeconds)>0)block.append(btn('◷ '+(t.label||'Таймер')+' · '+Math.ceil(t.minSeconds/60)+' мин',()=>startTimer(r,sid+'-'+j,t,sid)))}extra.append(block)})}
 extra.append(btn('Сбросить прогресс',()=>dialog('Сбросить отметки?',el('p','Отметки шагов и ингредиентов этого рецепта будут очищены.'),btn('Сбросить',async()=>{if(!await saveMany({[key]:{},['ingredients:'+r.id]:{}}))return;for(const [k,v] of timers)if(!v.durable&&v.rid===String(r.id))timers.delete(k);closeDialog();detail(r)},'primary')),'secondary'));if(!hasSteps)extra.open=true;
 const original=el('details','','recipe-extra');original.append(el('summary','Исходный рецепт'),el('div',r.markdown||r.sourceMarkdown||'','original'));if(!groupList(r).some(g=>(g.steps||[]).some(s=>ChefBook.instruction(s))))original.open=true;extra.append(original);main.append(extra);
 const tools=actions(btn('В план',()=>addPlan(r),'secondary'),btn('← К списку',backRecipe,'secondary'));tools.classList.add('recipe-secondary-actions');if(!valid)tools.firstElementChild.disabled=true;main.append(tools)
}

async function startTimer(r,key,t,stepId=key){
 if(router?.state?.modal)return;const scope=cookStore.scope;let legacyRoute=null;try{const candidates=ChefCooking.legacyRoutes(r).filter(x=>x.ids.includes(stepId));if(candidates.length===1)legacyRoute=candidates[0].id}catch(e){toast(e.message);return}const s=await ensureCooking(r,{stepId,legacyRoute},scope);if(!s)return;
 const actual=s.stepId;if(stepId!==key&&stepId!==actual){toast('Откройте сохранённый шаг приготовления.');openCook(s);return}
 const v=await launchCookTimer(s,key,t,actual,scope);if(!v)return;
 const label=cookClock(v,'timer');dialog(t.label||'Таймер',label,btn('Остановить',async()=>{const current=timers.get(v.run);if(current&&current.rev===v.rev){const result=await cookChange({type:'stop',run:v.run,rev:v.rev},scope,{paint:false});if(result.ok){closeDialog();afterCookDialog(repaintCooking)}}}));
}
function addPlan(r){const d=el('input');d.type='date';d.value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);dialog('Добавить в план',d,btn('Сохранить',async()=>{if(!d.value)return;const p=read('plan',[]);if(!p.some(i=>i.date===d.value&&i.id===String(r.id)))p.push({date:d.value,id:String(r.id),title:r.title});if(await save('plan',p)){closeDialog();toast('Добавлено в план')}},'primary'))}
function plan(){
 main.replaceChildren(heading('План питания'),el('p','Составьте меню на неделю.','muted'),btn('Выбрать рецепт',()=>show('catalog'),'primary'));
 const p=read('plan',[]).sort((a,b)=>a.date.localeCompare(b.date));
 if(!p.length){main.append(panel(el('p','План пока пуст. Добавьте рецепты, чтобы составить меню.')));return}
 const days=new Map();for(const item of p){if(!days.has(item.date))days.set(item.date,[]);days.get(item.date).push(item)}
 for(const [date,items] of days){
  const section=el('section','','panel plan-day'),d=new Date(date+'T00:00:00');section.append(el('h3',Number.isNaN(d.getTime())?date:d.toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'})));
  for(const item of items)section.append(add(el('div','','line'),el('span',item.title),actions(btn('Открыть',()=>{const r=recipes.find(r=>String(r.id)===item.id);if(r)openRecipe(r);else toast('Рецепт недоступен')}),btn('Убрать',async()=>{const latest=read('plan',[]).filter(x=>x.date!==item.date||String(x.id)!==String(item.id));if(await save('plan',latest))plan()},'secondary'))));
  main.append(section)
 }
}
function pantryPage(){
 main.replaceChildren(heading('Продукты дома'),el('p','Отметьте продукты, которые уже есть на кухне.','muted'));
 const items=read('pantry',[]),name=el('input'),qty=el('input');name.placeholder='Например, мука';qty.placeholder='Например, 1 кг';
 const addItem=async()=>{const n=name.value.trim(),q=qty.value.trim();if(!n){toast('Введите название продукта');return}const current=read('pantry',[]);if(current.some(x=>catalogKey(x.name)===catalogKey(n)&&catalogKey(x.quantity||'')===catalogKey(q))){toast('Этот продукт уже в списке');return}if(await save('pantry',[...current,{name:n,quantity:q}]))pantryPage()};
 main.append(panel(add(el('label','','cook-field'),el('span','Продукт'),name),add(el('label','','cook-field'),el('span','Количество'),qty),btn('Добавить',addItem,'primary')));
 const list=panel(),listHeading='Мои продукты';
 if(!items.length)list.append(el('p','Список пока пуст. Добавьте то, что уже есть дома.','muted'));
 else{list.append(el('h3',listHeading));for(const item of items)list.append(add(el('div','','line'),el('span',item.name),el('strong',item.quantity||''),btn('×',async()=>{const latest=read('pantry',[]).filter(x=>x.name!==item.name||x.quantity!==item.quantity);if(await save('pantry',latest))pantryPage()},'small')))}
 main.append(list);
 if(items.length)main.append(btn('Очистить список',async()=>{if(await save('pantry',[]))pantryPage()},'secondary'));
}
function calculatorPage(id=null){
 main.replaceChildren(heading('Калькулятор рецептов'),el('p','Пересчитайте продукты под нужное количество порций.','muted'));
 const choices=recipes.filter(r=>Number.isFinite(Number(r.basePortions))&&Number(r.basePortions)>0).sort((a,b)=>String(a.title).localeCompare(String(b.title),'ru'));
 if(!choices.length){main.append(panel(el('p','Рецепты пока недоступны.','muted')));return}
 const select=el('select');select.setAttribute('aria-label','Рецепт');for(const r of choices){const o=el('option',catalogTitle(r));o.value=String(r.id);select.append(o)}
 if(id!=null&&choices.some(r=>String(r.id)===String(id)))select.value=String(id);
 const open=btn('Пересчитать',()=>{const r=choices.find(x=>String(x.id)===select.value);if(r)recipeRecalculate(r);else toast('Выберите рецепт')},'primary');
 main.append(panel(add(el('label','','cook-field'),el('span','Рецепт'),select),open));
 if(id!=null){const r=choices.find(x=>String(x.id)===String(id));if(r)requestAnimationFrame(()=>recipeRecalculate(r))}
}
function shoppingParts(row){
 let name=typeof row.name==='string'?row.name:'',quantity=typeof row.quantity==='string'?row.quantity:'';
 if(!name){const parts=String(row.title||'').split(' — ');name=parts.shift()||'';if(!quantity)quantity=parts.join(' — ')}
 return {name:name.trim(),quantity:quantity.trim()};
}
function shoppingCategory(name){
 const k=catalogKey(name);
 if(/(картоф|морков|лук|свекл|капуст|помидор|томат|перец|чеснок|зелень|укроп|петрушк|гриб|шампиньон|вешенк|кабач|баклаж|огурец)/.test(k))return 'Овощи';
 if(/(говядин|свинин|курин|мясо|рыб|лосос|кревет|краб|икр|фарш)/.test(k))return 'Мясо и рыба';
 if(/(молок|сливк|сыр|творог|масло сливоч|сметан|кефир|йогурт|яйц)/.test(k))return 'Молочное';
 if(/(мук|сахар|соль|рис|греч|макарон|паст|круп|масло растит|специ|пряност|карри|паприк|кориандр|куркум|лимонн|уксус|соус|мед|дрожж|орех|сухар|крахмал)/.test(k))return 'Бакалея';
 return 'Другое';
}
function manualShopping(){
 const name=el('input'),qty=el('input');name.placeholder='Например, молоко';qty.placeholder='Например, 1 л';
 const saveManual=async()=>{const n=name.value.trim(),q=qty.value.trim();if(!n){toast('Введите название продукта');return}const list=read('shopping',[]);const title=[n,q].filter(Boolean).join(' — ');if(!list.some(x=>x.title===title)){if(await save('shopping',[...list,{title,name:n,quantity:q,checked:false,manual:true}])){closeDialog();shopping()}}else closeDialog()};
 dialog('Добавить продукт',add(el('label','','cook-field'),el('span','Название'),name),add(el('label','','cook-field'),el('span','Количество'),qty),btn('Добавить',saveManual,'primary'));
}
function shareShopping(list){
 const lines=['Список покупок — Кулинарная книга Гнома',...shoppingAggregates(list).filter(x=>!x.checked).map(x=>x.name+(x.quantity?' — '+x.quantity:''))];
 const text=lines.join('\n'),show=()=>{const area=el('textarea');area.value=text;area.rows=Math.min(12,Math.max(4,lines.length));area.readOnly=true;area.setAttribute('aria-label','Список покупок для отправки');dialog('Поделиться списком',area)};
 const finish=()=>{if(navigator.share)return navigator.share({title:'Список покупок',text}).catch(e=>{if(e.name!=='AbortError')show()});return navigator.clipboard?.writeText?navigator.clipboard.writeText(text).then(()=>toast('Список покупок скопирован')).catch(show):Promise.resolve(show())};
 finish();
}
function formatShoppingQuantity(value){return String(Math.round(value*1000)/1000).replace('.',',')}
function mergeShoppingQuantities(values){
 const unique=[...new Set(values.map(value=>String(value||'').trim()).filter(Boolean))];
 if(!unique.length)return '';
 const parsed=unique.map(value=>ChefBook.quantity(value));
 if(parsed.every(Boolean)&&new Set(parsed.map(q=>q.unit+q.suffix)).size===1){
  const low=parsed.reduce((sum,q)=>sum+q.low,0),high=parsed.reduce((sum,q)=>sum+q.high,0);
  return formatShoppingQuantity(low)+(Math.abs(high-low)>.0001?'–'+formatShoppingQuantity(high):'')+' '+parsed[0].unit+parsed[0].suffix;
 }
 return unique.join(' + ');
}
function shoppingAggregates(list){
 const groups=new Map();
 for(const [index,row] of list.entries()){
  if(!row||typeof row!=='object')continue;
  const parts=shoppingParts(row),name=parts.name||'Продукт',key=catalogKey(name);
  if(!groups.has(key))groups.set(key,{name,quantities:[],checked:true,indices:[],recipes:[],manual:true});
  const item=groups.get(key);item.quantities.push(parts.quantity);item.checked=item.checked&&!!row.checked;item.indices.push(index);if(row.recipe)item.recipes.push(row.recipe);if(!row.manual&&!row.recipeContribution&&!row.recipeId&&!row.source)item.manual=true;
 }
 return [...groups.values()].map(item=>({...item,quantities:item.quantities.filter(Boolean),quantity:mergeShoppingQuantities(item.quantities),recipes:[...new Set(item.recipes)]}));
}
async function addShopping(r,portions=null){
 if(ChefStore.publicId(String(r.id))){try{ChefBook.validateRecipe(r)}catch{toast('Не удалось открыть рецепт. Обновите книгу и повторите.');return}}
 const updating=hasRecipeShopping(r),rid=String(r.id);
 if(Object.hasOwn(r,'ingredientChoices')){
  if(await save('shopping',ChefBook.replaceContribution(read('shopping',[]),r,recipeProductState(r).wire,portions))){toast(updating?'Продукты в покупках обновлены':'Продукты добавлены в покупки');if(activeRecipe?.id===r.id){const y=window.scrollY;detail(r);window.scrollTo(0,y)}}
  return;
 }
 const old=read('shopping',[]),prior=old.filter(x=>x.recipeContribution===rid||x.recipeId===rid),others=old.filter(x=>x.recipeContribution!==rid&&x.recipeId!==rid);
 const next=[...others];
 for(const [index,row] of recipeRows(r).entries()){
  const {name,quantity}=row;
  const scaled=portions&&r.basePortions>0?ChefBook.scale(quantity,portions/r.basePortions):quantity,title=[name,scaled].filter(Boolean).join(' — ');
  const contributionKey=row.choiceGroupId?'choice:'+row.choiceGroupId+':'+row.id:row.id?'ingredient:'+row.id:'legacy:'+index;
  const previous=prior.find(x=>x.contributionKey===contributionKey)||prior.find(x=>x.title===title),existing=next.find(x=>x.title===title);
  if(existing){existing.checked=previous?.checked??existing.checked;continue}
  next.push({title,name,quantity:scaled,checked:!!previous?.checked,recipeContribution:rid,recipeId:rid,recipe:r.title||'',contributionKey});
 }
 if(await save('shopping',next)){toast(updating?'Продукты в покупках обновлены':'Продукты добавлены в покупки');if(activeRecipe?.id===r.id){const y=window.scrollY;detail(r);window.scrollTo(0,y)}}
}
function shoppingRecipeManager(){
 const list=read('shopping',[]),items=new Map();
 for(const row of list)if(row.recipeId||row.recipeContribution){const id=String(row.recipeId||row.recipeContribution),label=row.recipe||('Рецепт '+id);if(!items.has(id))items.set(id,{id,label,count:0});items.get(id).count++}
 const box=el('div','','shopping-recipes');
 if(!items.size)box.append(el('p','В списке пока нет продуктов из рецептов.','muted'));
 for(const item of items.values()){
  const line=add(el('div','','line'),add(el('div'),el('strong',item.label),el('small','Позиций: '+item.count)),btn('Убрать',async()=>{const latest=read('shopping',[]).filter(row=>String(row.recipeId||row.recipeContribution||'')!==item.id);if(await save('shopping',latest)){closeDialog();afterCookDialog(shopping)}},'small'));
  box.append(line)
 }
 dialog('Выбранные рецепты',box);
}
function shopping(){
 const list=read('shopping',[]),aggregates=shoppingAggregates(list),settings=appSettings(),showBought=!!settings.showBought,bought=aggregates.filter(x=>x.checked).length;
 main.replaceChildren(heading('Список покупок'),el('p','— На неделю —','muted'));
 main.append(add(el('div','','actions'),btn('Добавить рецепт',()=>show('catalog'),'primary'),btn('Поделиться',()=>shareShopping(list),'secondary')));
 const recipeIds=new Set(list.map(x=>x.recipeId||x.recipeContribution).filter(Boolean));
 if(recipeIds.size)main.append(panel(btn('Рецептов выбрано: '+recipeIds.size,shoppingRecipeManager,'shopping-recipes-manager')));
 const toggle=el('label','','shopping-toggle'),check=el('input');check.type='checkbox';check.checked=showBought;check.onchange=async()=>{await saveSettings({showBought:check.checked});shopping()};toggle.append(check,el('span','Куплено · '+bought));main.append(toggle);
 const visible=aggregates.filter(row=>!!row.checked===showBought);
 const groups=new Map([['Овощи',[]],['Мясо и рыба',[]],['Молочное',[]],['Бакалея',[]],['Другое',[]]]);
 for(const entry of visible)groups.get(shoppingCategory(entry.name)).push(entry);
 for(const [title,entries] of groups){
  if(!entries.length)continue;
  const section=el('section','','panel shopping-group');section.append(el('h3',title+' ('+entries.length+')'));
  for(const entry of entries){
   const line=el('div','','line shopping-line'),tick=el('input');tick.type='checkbox';tick.checked=!!entry.checked;tick.setAttribute('aria-label','Куплено: '+entry.name);
   tick.onchange=async()=>{const latest=read('shopping',[]);for(const index of entry.indices)if(latest[index])latest[index]={...latest[index],checked:tick.checked};if(await save('shopping',latest))shopping()};
   const copy=el('span','','shopping-copy');copy.append(el('strong',entry.name),entry.quantity?el('small',entry.quantity):el('small',''),entry.recipes.length?el('small','Рецепт: '+entry.recipes.join(', '),'shopping-source'):el('small','','shopping-source'));
   const remove=btn('×',async()=>{const drop=new Set(entry.indices),latest=read('shopping',[]).filter((_,i)=>!drop.has(i));if(await save('shopping',latest))shopping()},'small');remove.setAttribute('aria-label','Удалить '+entry.name);
   line.append(tick,copy,remove);section.append(line)
  }
  main.append(section)
 }
 if(!visible.length)main.append(panel(el('p',showBought?'Купленных продуктов пока нет.':'Список покупок пуст. Добавьте продукты из рецепта.')));
 const bottom=el('div','','actions');bottom.append(btn('Добавить продукт',manualShopping,'secondary'));if(bought)bottom.append(btn('Убрать купленное',async()=>{const latest=read('shopping',[]).filter(x=>!x.checked);if(await save('shopping',latest))shopping()},'secondary'));main.append(bottom);
 if(list.length)main.append(btn('Очистить весь список покупок',()=>dialog('Очистить весь список покупок?',el('p','Все продукты будут удалены из списка. Рецепты и книга останутся без изменений.'),btn('Отмена',closeDialog,'secondary'),btn('Очистить',async()=>{if(await saveMany({shopping:[],settings:{...appSettings(),showBought:false}})){closeDialog();shopping()}},'primary')),'secondary'));
}
async function request(path,{method='GET',body,token,prefer}={}){
 const config=localFamilyConfig();if(!config)throw Object.assign(Error('Вход временно недоступен.'),{kind:'configuration'});
 if(path.startsWith('/rest/v1/'))return ChefFamilyV2.transport({...config,access:async()=>token}).request(path,body,{method,prefer});
 if(!/^\/auth\/v1\/[a-z_]+(?:\?[a-z_]+=[a-z_]+)?$/.test(path))throw Error('Не удалось выполнить действие.');
 const headers={apikey:config.apikey,Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;
 let r;try{r=await fetch(new URL(path,config.origin),{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error'})}catch{throw Object.assign(Error('Нет связи. Проверьте интернет и попробуйте ещё раз.'),{kind:'network'})}
 const raw=await r.text();let data=null;try{data=raw?JSON.parse(raw):null}catch{if(r.ok)throw Error('Не удалось обработать ответ. Попробуйте ещё раз.')}
 if(!r.ok)throw ChefFamilyV2.httpFailure(r.status,data);return data
}
async function access(){if(!session)throw Object.assign(Error('Войдите в аккаунт'),{kind:'session'});const old=session;if(old.expires_at>Date.now()/1000+90)return old.access_token;const next=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:old.refresh_token}});if(session!==old)throw Object.assign(Error('Данные семьи изменились. Обновите экран.'),{kind:'stale'});if(next.user?.id!==old.user?.id){await dropSession();throw Object.assign(Error('Войдите снова'),{kind:'session'})}session={...next,user:old.user};return session.access_token}
async function cloud(fn){if(busy)return;busy=true;try{await fn()}catch(e){logDiagnostic('action',e);toast(humanError(e))}finally{busy=false}}
function field(form,label,type='text'){const i=el('input');i.type=type;i.autocomplete=type==='password'?'current-password':type==='email'?'email':'off';add(form,add(el('label',label),i));return i}
async function loadInbox(){const owner=session?.user?.id,ticket=familyState.snapshot().selectionEpoch,epoch=cookAccountEpoch;if(!owner||familyState.snapshot().status!=='ready')return;try{const item=await familyUI.inbox();if(session?.user?.id!==owner||epoch!==cookAccountEpoch||ticket!==familyState.snapshot().selectionEpoch||familyState.snapshot().status!=='ready')return;homeInbox=item?{owner,title:item.title||'Входящее',text:[item.name,item.family_name].filter(Boolean).join(' · '),delivery:item.delivery}:null;if(page==='home')redraw()}catch(e){if(session?.user?.id===owner&&epoch===cookAccountEpoch&&ticket===familyState.snapshot().selectionEpoch){homeInbox=null;if(page==='home')redraw()}}}
async function loadFamily(){const owner=session?.user?.id,epoch=cookAccountEpoch;if(!owner)return;try{if(familyState.snapshot().account!==owner)familyState.bind(owner);await familyState.refresh();await loadInbox()}catch(e){if(e.kind==='stale'||session?.user?.id!==owner||epoch!==cookAccountEpoch)return;if(e.kind==='session'){await dropSession();return}if(page==='family')familyPage();throw e}}
function profileShortcuts(){
 const box=el('section','','panel profile-shortcuts');box.append(el('h3','Разделы'));
 const grid=el('div','','profile-shortcut-grid');
 grid.append(btn('Избранные рецепты',()=>show('favorites'),'secondary'),btn('Список покупок',()=>show('shopping'),'secondary'),btn('План питания',()=>show('plan'),'secondary'),btn('Продукты дома',()=>show('pantry'),'secondary'),btn('Кулинарный калькулятор',()=>show('calculator'),'secondary'));
 box.append(grid);return box;
}
function profileSettings(){
 const settings=appSettings(),box=el('details','','panel profile-settings');
 box.append(el('summary','Настройки приложения'));
 const supported=typeof Notification==='function'&&typeof Notification.requestPermission==='function';
 const notifyLabel=el('label','','profile-setting'),notifyText=el('span','','profile-setting-copy'),notifyTitle=el('strong','Уведомления о таймерах'),notifyHint=el('small',!supported?'Недоступны в этом браузере':Notification.permission==='denied'?'Разрешите уведомления в настройках устройства':'Сообщим, когда таймер завершится'),notify=el('input');
 notify.type='checkbox';notify.checked=!!settings.notifications&&supported&&Notification.permission==='granted';notify.disabled=!supported;
 notify.onchange=async()=>{
  let allowed=notify.checked;
  if(allowed){if(Notification.permission==='denied'){allowed=false;toast('Разрешите уведомления в настройках устройства.')}else if(Notification.permission!=='granted'){allowed=(await Notification.requestPermission().catch(()=> 'denied'))==='granted';if(!allowed)toast('Уведомления не разрешены.')}}
  await saveSettings({notifications:allowed});applySettings();redraw()
 };
 notifyText.append(notifyTitle,notifyHint);notifyLabel.append(notifyText,notify);box.append(notifyLabel);
 const scaleLabel=el('label','','profile-setting'),scaleCopy=el('span','','profile-setting-copy'),scale=el('select');scaleCopy.append(el('strong','Размер текста'),el('small','Удобный размер надписей в книге'));
 for(const [value,label] of [[90,'Мельче'],[100,'Обычный'],[110,'Крупнее'],[120,'Самый крупный']]){const option=el('option',label);option.value=String(value);scale.append(option)}
 scale.value=String([90,100,110,120].includes(settings.fontScale)?settings.fontScale:100);
 scale.onchange=async()=>{await saveSettings({fontScale:Number(scale.value)});applySettings();redraw()};scaleLabel.append(scaleCopy,scale);box.append(scaleLabel);
 const boughtLabel=el('label','','profile-setting'),boughtCopy=el('span','','profile-setting-copy'),bought=el('input');boughtCopy.append(el('strong','Купленные продукты'),el('small','Показывать отдельно в списке покупок'));bought.type='checkbox';bought.checked=!!settings.showBought;bought.onchange=async()=>{await saveSettings({showBought:bought.checked});redraw()};boughtLabel.append(boughtCopy,bought);box.append(boughtLabel);
 box.append(el('p','Кулинарная книга Гнома · версия '+APP_VERSION,'profile-version'));
 return box;
}
function familyPage(){
 if(page!=='family')return;main.replaceChildren(el('h2','Профиль'));
 const familyAvailable=!!localFamilyConfig();
 if(!session){
  const banner=el('section','','invite-banner'),art=el('img');art.src='../download/family-cooking.webp';art.alt='Семья гномов готовит вместе';art.onerror=()=>art.remove();banner.append(art,el('h3','Семейная кулинарная книга'),el('p','Готовим вместе. С любовью к семье.'));main.append(banner);
  if(!familyAvailable){main.append(panel(el('h3','Гостевой режим'),el('p','Книга рецептов, таймеры, план и список покупок доступны без входа. Семейная книга открывается после подключения.')));main.append(profileShortcuts(),profileSettings());return}
  if(!familyAuthMode){main.append(panel(el('h3','Вход в семейную книгу'),el('p','Войдите, чтобы хранить избранное и готовить вместе с семьёй.'),add(el('div','','actions'),btn('Вход',()=>{familyAuthMode='login';familyPage()},'primary'),btn('Регистрация',()=>{familyAuthMode='signup';familyPage()},'secondary'))));main.append(profileShortcuts(),profileSettings());return}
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
  form.append(btn('Назад',()=>{familyAuthMode='';familyPage()},'secondary'));main.append(panel(form));main.append(profileShortcuts(),profileSettings());return
 }
 familyAuthMode='';familyUI.profile(main);
 main.append(profileShortcuts(),profileSettings());
 const account=el('details','','panel profile-account');account.append(el('summary','Настройки аккаунта'),btn('Выйти',()=>cloud(async()=>{try{await request('/auth/v1/logout?scope=local',{method:'POST',token:await access()})}finally{await dropSession();familyPage()}}),'secondary'));main.append(account);
}
function passwordRecovery(initial=''){
 const form=el('div','','form'),mail=field(form,'Электронная почта','email');mail.value=initial;
 form.append(btn('Отправить код',()=>cloud(async()=>{const email=mail.value.trim();if(!email)throw Error('Введите почту');await request('/auth/v1/recover',{method:'POST',body:{email}});const reset=el('div','','form'),otp=field(reset,'Код из письма'),pass=field(reset,'Новый пароль','password');otp.inputMode='numeric';otp.autocomplete='one-time-code';pass.autocomplete='new-password';reset.append(btn('Сохранить пароль',()=>cloud(async()=>{if(!/^[0-9]{6,10}$/.test(otp.value.trim())||pass.value.length<8)throw Error('Проверьте код и пароль (не менее 8 символов)');const verified=await request('/auth/v1/verify',{method:'POST',body:{email,token:otp.value.trim(),type:'recovery'}});if(!verified?.access_token)throw Error('Не удалось подтвердить код');try{await request('/auth/v1/user',{method:'PUT',body:{password:pass.value},token:verified.access_token})}finally{try{await request('/auth/v1/logout?scope=local',{method:'POST',token:verified.access_token})}catch{}}closeDialog();toast('Пароль изменён. Войдите с новым паролем.')}),'primary'));dialog('Новый пароль',reset)}),'primary'));dialog('Восстановление пароля',form);
}
async function rpc(name,body){return request('/rest/v1/rpc/'+name,{method:'POST',body,token:await access()})}
function shareRecipe(r){if(!session||!ChefStore.publicId(String(r.id)))return;familyUI.share({kind:'public',id:String(r.id)})}
function render(){delete main.dataset.home;delete main.dataset.cooking;delete main.dataset.catalog;delete main.dataset.recipe;if(page==='cookRun'){cookScreen();return}if(page==='cooking'){cookingChooser();return}if(privateRecipe){detail(privateRecipe);return}if(page==='recipe'){const rid=router?.state?.route.id,pinned=pendingRecipe&&String(pendingRecipe.id)===rid?pendingRecipe:null;pendingRecipe=null;const r=pinned||(activeRecipe&&String(activeRecipe.id)===rid?activeRecipe:null)||activeTimerList().find(([,v])=>v.rid===rid)?.[1]?.snapshot?.recipe||recipes.find(x=>String(x.id)===rid);if(r){detail(r);return}main.replaceChildren(btn('← К списку',backRecipe,'secondary'),el('p','Рецепт пока недоступен. Проверьте подключение.'));return}if(page==='home')homeBridge();else if(page==='timers')timerBridge();else if(page==='catalog')catalog();else if(page==='favorites')catalog(true);else if(page==='plan')plan();else if(page==='shopping')shopping();else if(page==='pantry')pantryPage();else if(page==='calculator')calculatorPage(router?.state?.route.id);else familyPage()}
function updateBookStatus(){
  const target=$('#book-status'),retry=$('#book-retry');if(!target)return;
  target.textContent=bookState==='loading'?'Обновляем книгу…':bookState==='fresh'?'Книга обновлена.':bookState==='failed'?(recipes.length?'Не удалось обновить книгу. Показаны сохранённые рецепты.':'Книга недоступна. Проверьте интернет и повторите.'):'Книга открыта.';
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
async function loadPhotos(){
  if(document.visibilityState!=='visible'||navigator.onLine===false||photoLoaded||photoLoading)return;
  photoLoading=true;
  try{
    const r=await fetch('../index.html',{credentials:'omit'});
    if(!r.ok)return;
    const next=ChefBook.legacyPhotos(await r.text(),recipes);
    for(const [id,p] of next)photos.set(id,p);
    photoLoaded=photos.size>0;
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
    const ticket=await store.beginBook(),candidate=await ChefBook.fetchBook(fetch,location.href);
    if(ticket===null){
      if(!recipes.length){recipes=candidate.rows;bookPaintPending=true}
      bookState='failed';bookMessage='Не удалось сохранить обновление. Книга останется доступной в текущем виде.';
    }else{
      const result=await store.commitBook(ticket,candidate);
      if(result==='failed'||result==='invalid')throw Error('Не удалось сохранить обновление.');
      recipes=read('catalog-cache',recipes);bookState='fresh';
      if(result==='updated'||previousVersion!==store.book?.version)bookPaintPending=true;
      if(result==='stale')bookMessage='На экране уже более свежие данные.';
    }
    paintBook();
    if(store.book?.source==='manifest-verified')await warmPublicIcons(store.book.iconFiles);
  }catch(e){bookState='failed';bookMessage='';if(!recipes.length)toast('Не удалось загрузить книгу. Проверьте интернет.')}
  finally{syncing=false;updateBookStatus()}
  loadPhotos();
}
function warmPublicIcons(keys){
 if(!navigator.serviceWorker?.controller||!Array.isArray(keys)||!keys.length)return Promise.resolve();
 const urls=keys.map(key=>asset('recipes/product-icons/'+key+'.webp')).filter(Boolean);
 if(!urls.length)return Promise.resolve();
 return new Promise(resolve=>{
  const channel=new MessageChannel(),timer=setTimeout(resolve,5000);
  channel.port1.onmessage=()=>{clearTimeout(timer);resolve()};
  try{navigator.serviceWorker.controller.postMessage({type:'CHEF_PUBLIC_ASSETS',urls},[channel.port2])}catch{clearTimeout(timer);resolve()}
 });
}
let scrollTimer;
async function boot(){
  const oldController=await ChefUpdate.legacyController();
  try{store=ChefStore.createStore(oldController?{idb:null}:{});await store.init()}catch{store=ChefStore.createStore({idb:null,local:null});await store.init()}
  recipes=read('catalog-cache',[]);bookState='cached';
  cookStore=ChefCooking.createStore(oldController?{idb:null}:{});await cookStore.init();if(oldController)cookStorageWarning='Открыта прежняя версия приложения. Приготовление сохранится только до закрытия.';applyCookingState();cookSignature=cookStamp();
  router=ChefRouter.createRouter({render:applyRoute,readView:stateView,notice:toast,closeWindows:()=>restoreWindows(0),restoreWindows});
  ready=true;
  router.start(null);
  if(oldController)toast('Открыта прежняя версия приложения. Завершите работу и закройте все окна «Кулинарная книга Гнома», чтобы обновиться. Пока данные доступны только для просмотра.');
  else if(store.mode!=='ready')toast('Сохранение на этом устройстве временно недоступно. Данные не удалены.');
  else if(store.report?.legacyChanged)toast('Данные сохранены в новом виде. Старые записи также сохранены.');
  window.addEventListener('scroll',()=>{updateCookFooter();clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>router.record(),120)},{passive:true});
  window.addEventListener('resize',updateCookFooter,{passive:true});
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
  window.addEventListener('pageshow',()=>{if(session)familyUI.protect();resume().then(()=>{if(session)return loadFamily()}).catch(()=>{})});
  window.addEventListener('popstate',()=>familyUI.suspend());
  window.addEventListener('online',()=>{sync();if(session)loadFamily().catch(()=>{})});
  window.addEventListener('offline',()=>{familyUI.protect();if(session)loadFamily().catch(()=>{})});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){resume().then(()=>{if(session)return loadFamily()}).catch(()=>{})}else{familyUI.protect();router.record()}});
  document.addEventListener('focusout',()=>requestAnimationFrame(paintBook));
  dlg.addEventListener('close',()=>requestAnimationFrame(paintBook));
  setInterval(sync,BOOK_CHECK_INTERVAL_MS);
  setInterval(()=>{if(session&&document.visibilityState==='visible'&&!busy)loadFamily().catch(()=>{})},45000);
  ChefUpdate.init({safe:()=>ChefUpdate.canOfferUpdate({modal:dlg.open||familyUI.isOpen(),busy:busy||syncing,timers:[...timers.values()].filter(t=>t.end>Date.now()).length,editing:['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName),cooking:cookState.sessions.length>0}),notice:toast,installHost:$('#pwa-install')});
  sync();
}
boot();
