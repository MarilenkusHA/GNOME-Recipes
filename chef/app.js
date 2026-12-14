'use strict';
const $=s=>document.querySelector(s), main=$('#main'), dlg=$('#dialog'), dc=$('#dialog-content');
const BASE='disabled', KEY='disabled';
let recipes=[],photos=new Map(),page='home',session=null,family=null,activeRecipe=null,query='',category='',busy=false,toastTimer,photoLoaded=false,photoLoading=false;
const timers=new Map();
let homePage=0,homeDate=0,homeOrderDay=0,homeOrder=[],homeInbox=null,familyGeneration=0,homeTimerSignature='';
let bookState='cached',pendingRecipe=null,bookMessage='';
let store,router,ready=false,syncing=false,privateRecipe=null,privateReturn=null;
const windows=[];
// Local stand only: the server supplies a synthetic key in the HTML response.
// Neither the checked-in source nor any preview package configures an API.
function localFamilyConfig(){
 const key=document.querySelector('meta[name="chef-family-qa-key"]')?.content;
 return key&&['127.0.0.1','localhost','[::1]'].includes(location.hostname)?{origin:location.origin,apikey:key}:null;
}
let familyUI=null;
const familyApi={
 async rpc(name,body={}){const owner=session?.user?.id,token=await access();if(!owner||session?.user?.id!==owner)throw Object.assign(Error('Семейный контекст изменился.'),{kind:'stale'});return request('/rest/v1/rpc/'+name,{method:'POST',body,token})},
 async request(path){const owner=session?.user?.id,token=await access();if(!owner||session?.user?.id!==owner)throw Object.assign(Error('Семейный контекст изменился.'),{kind:'stale'});return request(path,{token})}
};
const familyState=ChefFamilyV2.state({api:familyApi,storage:{getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)},onChange:s=>{
 family=s.selected?{...s.selected,name:ChefFamilyV2.display(s.selected),verifiedOwner:s.account}:null;
 homeInbox=null;privateRecipe=null;privateReturn=null;
 familyUI?.reconcile(s);
 if(ready&&['home','family'].includes(page))redraw();
}});
familyUI=ChefFamilyUI.create({state:familyState,api:familyApi,notify:toast,redraw:()=>{if(ready)redraw()},inviteUrl:inviteLink,onInviteConsumed:clearInvite,openPublic:r=>{const recipe=recipes.find(x=>String(x.id)===String(r));if(!recipe)return false;openRecipe(recipe);return true}});

const stateView=()=>({query,category,scroll:window.scrollY,homePage});
const INVITE_KEY='gnome-chef-pending-invite';
function validInvite(v){return typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)}
function pendingInvite(){try{return sessionStorage.getItem(INVITE_KEY)||''}catch{return ''}}
function storeInvite(v){sessionStorage.setItem(INVITE_KEY,v)}
function clearInvite(){sessionStorage.removeItem(INVITE_KEY)}
function inviteLink(token){const u=new URL('./',location.href);u.hash='';u.searchParams.set('invite',token);return u.href}
const incomingInvite=new URL(location.href).searchParams.get('invite')||new URLSearchParams(location.hash.slice(1)).get('invite');
if(incomingInvite||location.search){try{if(validInvite(incomingInvite)){storeInvite(incomingInvite);page='family'}const u=new URL(location.href);u.search='';if(incomingInvite)u.hash='';history.replaceState(null,'',u.href)}catch{}}
function showConfirm(email){const form=el('div','','form'),otp=field(form,'Код из письма');otp.inputMode='numeric';otp.autocomplete='one-time-code';form.append(btn('Подтвердить почту',()=>cloud(async()=>{if(!/^[0-9]{6,10}$/.test(otp.value.trim()))throw Error('Введите код из письма');const result=await request('/auth/v1/verify',{method:'POST',body:{email,token:otp.value.trim(),type:'email'}});if(!result?.access_token)throw Error('Не удалось подтвердить почту');await bindSession(result);closeDialog();await loadFamily();try{await acceptPending()}finally{familyPage()}}),'primary'),btn('Отправить код снова',()=>cloud(async()=>{await request('/auth/v1/resend',{method:'POST',body:{email,type:'signup'}});toast('Код отправлен')})));dialog('Подтверждение почты',form)}
function inviteAndroidLink(token){const a=el('a','Открыть приглашение в Android','invite-app-link');a.href='gnomechef://invite/join?token='+encodeURIComponent(token);return a}
async function acceptPending(){/* Explicit confirmation only; profile shows the pending code. */if(validInvite(pendingInvite())&&page==='family')familyPage()}

function read(k,d){return store?store.get(k,d):d}
async function saveMany(entries){const ok=await store.write(entries);if(!ok)toast('Не удалось сохранить данные. Исходные записи сохранены; откройте приложение снова.');return ok}
function save(k,v){return saveMany({[k]:v})}
async function bindSession(next){
  const verified=await request('/auth/v1/user',{token:next.access_token});
  if(!ChefStore.uuid(verified?.id)||!verified.email_confirmed_at||next.user?.id&&next.user.id!==verified.id)throw Error('Подтвердите электронную почту и войдите снова');
  // Existing public timers are independent of family membership.
  if(!await store.switchOwner(verified.id))throw Error('Не удалось открыть хранилище аккаунта');
  session={...next,user:verified};familyGeneration++;family=null;homeInbox=null;privateRecipe=null;privateReturn=null;query='';category='';router?.clearView();familyState.bind(verified.id);
}
const familyLogoutKey=id=>'gnome-chef-family-v2:logout:'+id;
async function dropSession(broadcast=true){
  const previous=session?.user?.id;
  if(broadcast&&previous)try{localStorage.setItem(familyLogoutKey(previous),crypto.randomUUID())}catch{}
  session=null;familyGeneration++;family=null;homeInbox=null;privateRecipe=null;privateReturn=null;activeRecipe=null;pendingRecipe=null;familyState.bind(null);familyUI.suspend();restoreWindows(0);clearInvite();for(const t of timers.values())if(t.rid&&!ChefStore.publicId(String(t.rid))){t.rid=null;t.snapshot=null;t.title='Семейный таймер'}
  if(page==='home')redraw();await store.switchOwner(null);query='';category='';router?.clearView();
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
  else if(dlg.open)dlg.close();
}
function closeDialog(){if(router?.state?.modal)router.back();else restoreWindows(0)}
$('#dialog-close').onclick=closeDialog;
dlg.addEventListener('cancel',e=>{e.preventDefault();closeDialog()});
function show(p){if(ready&&!busy){familyUI.suspend();router.go({page:p})}}
function openRecipe(r){
  if(!ready)return;
  if(ChefStore.publicId(String(r.id))){privateRecipe=null;pendingRecipe=r;const moved=router.go({page:'recipe',id:String(r.id)});if(!moved)pendingRecipe=null}
  else if(session&&String(r.id).startsWith('family-')&&router.openTransient()){privateRecipe=r;privateReturn=window.scrollY;detail(r);window.scrollTo(0,0)}
}
function backRecipe(){
  router.back();
}
function applyRoute(route,view,source){
  familyUI.suspend();
  privateRecipe=null;activeRecipe=null;page=route.page;query=view?.query||'';category=view?.category||'';if(page==='home')homePage=view?.homePage||0;
  const selected=page==='recipe'||page==='favorites'?'catalog':page==='shopping'?(source==='plan'?'plan':source==='catalog'||source==='favorites'||source==='recipe'?'catalog':source==='family'?'family':source==='timers'?'timers':'home'):page;
  document.querySelectorAll('nav button').forEach(b=>b.dataset.page===selected?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  $('#masthead-art').src=page==='family'?'./art/header-profile.webp':'./art/header-home.webp';
  $('#masthead-back').hidden=page==='home';$('#masthead-settings').hidden=page!=='home';updateLiveNav();
  render();
  requestAnimationFrame(()=>window.scrollTo(0,view?.scroll||0));
}
function redraw(){const y=window.scrollY;render();window.scrollTo(0,y)}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{if(privateRecipe&&b.dataset.page===page){router.back();return}show(b.dataset.page)});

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
function homeTile(label,icon,fn,available=true){const b=btn('',fn,'home-tile');b.append(stageArt(icon),el('span',label));if(!available){b.append(el('small','Позже'));b.disabled=true;b.setAttribute('aria-describedby','home-deferred-note')}return b}
function openHomeCategory(key){if(!ready||busy)return;router.go({page:'catalog'},{query:'',category:key,scroll:0});if(!key)requestAnimationFrame(()=>main.querySelector('select')?.focus())}
function homeInboxCard(inbox,owner){if(!inbox||!owner||inbox.owner!==owner)return null;const p=panel(heading('Входящее','h3'),el('strong',inbox.title),el('p',inbox.text||''));p.classList.add('home-inbox');if(inbox.delivery)p.append(btn('Открыть',()=>cloud(async()=>{await familyUI.openInbox(inbox.delivery);await loadInbox()}),'primary'));return p}
function timerCount(n){const k=n%10,h=n%100;return n+' '+(h>=11&&h<=14?'активных таймеров':k===1?'активный таймер':k>=2&&k<=4?'активных таймера':'активных таймеров')}
function timerRecipe(v){return v.rid==null?null:v.snapshot?.recipe??recipes.find(r=>String(r.id)===String(v.rid))}
function homeResume(v){const r=timerRecipe(v);if(!r){show('timers');return}openRecipe(r);const id=v.snapshot?.stepId;if(id)requestAnimationFrame(()=>{if(page!=='recipe'||String(activeRecipe?.id)!==String(r.id))return;for(const x of main.querySelectorAll('.step'))if(x.dataset.stepId===id){x.scrollIntoView({block:'start'});break}})}
function homeCookingCard(){
  const entry=activeTimerList().filter(([,v])=>timerRecipe(v)).at(-1);if(!entry)return null;
  const [id,v]=entry,r=timerRecipe(v),steps=groupList(r).flatMap(g=>g.steps||[]),pos=steps.findIndex(s=>String(s.id)===v.snapshot?.stepId),cancel=btn('×',()=>{dialog('Отменить приготовление?',el('p','Будут остановлены таймеры только этого блюда.'),btn('Отменить приготовление',()=>{for(const [k,t] of timers)if(t.rid===v.rid)timers.delete(k);closeDialog();redraw()},'primary'))},'small');cancel.setAttribute('aria-label','Отменить приготовление');
  return add(el('section','','panel home-resume'),add(el('div','','home-resume-head'),el('h3','Продолжить готовить'),btn('К рецепту',()=>openRecipe(r),'small'),cancel),add(el('div','','home-resume-row'),homeCover(r),add(el('div'),el('strong',homeTitle(r)),el('p',pos>=0?'Шаг '+(pos+1)+' из '+steps.length+' · '+(steps[pos].title||''):'Активный таймер','muted'),el('p',r.cookingTime||'','muted')),btn(pos>=0?'К шагу':'К таймерам',()=>pos>=0?homeResume(v):show('timers'),'primary')))
}
function homeTimers(){
  const active=activeTimerList();homeTimerSignature=active.map(([id])=>id).join('|');if(!active.length)return null;
  const sec=el('section','','panel home-timers'),pic=stageArt('home-timer-main');pic.className='home-timer-art';
  const content=el('div','','home-timer-content'),title=heading('Таймеры','h3');title.classList.add('home-timer-heading');content.append(title,el('p',timerCount(active.length),'home-ribbon'));
  for(const [id,v] of active.slice(0,2)){const r=timerRecipe(v),clock=el('strong',timerText(v.end),'home-clock');clock.dataset.homeEnd=String(v.end);const progress=el('progress');progress.setAttribute('aria-label','Оставшееся время: '+v.title);progress.max=Math.max(1,v.duration||v.end-Date.now());progress.value=Math.min(progress.max,Math.max(0,v.end-Date.now()));progress.dataset.homeEnd=String(v.end);
    const b=btn('',()=>homeResume(v),'home-timer-row');b.setAttribute('aria-label',(r?r.title+', ':'')+v.title+', '+(r?'открыть рецепт':'открыть таймеры'));b.append(r?homeCover(r):stageArt('home-timer'),add(el('div'),add(el('div','','home-timer-line'),el('strong',r?homeTitle(r):v.title),add(el('span','','home-clock-face'),stageArt('home-timer-small'),clock)),progress));content.append(b)}
  if(active.length>2){const more=btn('Ещё '+(active.length-2)+' · Все таймеры',()=>show('timers'),'small');more.setAttribute('aria-label','Все таймеры');content.append(more)}
  sec.append(pic,content);return sec
}
function homeFamilyCard(){if(!session?.user?.id||!family||family.verifiedOwner!==session.user.id)return null;const s=familyState.snapshot(),b=btn('',()=>s.status==='ready'&&s.selected?cloud(()=>familyUI.notebook(s.selected.id)):show('family'),'home-family panel');b.append(stageArt('home-family'),add(el('div'),el('h3','Семейные секреты'),el('p','Записки с домашней кухни'),el('small',family.name)),add(el('span','','home-family-side'),stageArt('home-family-olive'),stageArt('home-next')));if(s.rows.length>1){const group=el('section','','family-v2-home');group.append(b,btn(family.name+' ▾',()=>familyUI.picker(),'family-v2-home-switch'));return group}return b}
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
  const resume=homeCookingCard();if(resume)main.append(resume);const timer=homeTimers();if(timer)main.append(timer);
  main.append(heading('Категории рецептов'));
  const categories=el('div','','home-categories');for(const [label,key,icon] of [['Первые блюда','Супы','soups'],['Основные блюда','Основные блюда','main-dishes'],['Салаты','Салаты','salads'],['Выпечка','Выпечка','baking'],['Десерты','Десерты','desserts'],['Все категории','','cookbook']])categories.append(homeTile(label,'home-'+icon,()=>openHomeCategory(key)));main.append(categories);
  const familyCard=homeFamilyCard();if(familyCard)main.append(familyCard);else if(session&&familyState.snapshot().status==='ready'&&familyState.snapshot().rows.length>1)main.append(panel(heading('Семейные секреты','h3'),btn('Выберите семью ▾',()=>familyUI.picker(id=>familyUI.notebook(id)),'primary')));const suggestions=homeSuggestions(list);if(suggestions)main.append(suggestions);
  const quick=el('div','','home-actions');quick.append(homeTile('Таймеры','home-timer',()=>show('timers')),homeTile('Список покупок','nav-shopping',()=>show('shopping')),homeTile('Продукты дома','home-pantry',()=>{},false),homeTile('Калькулятор рецептов','home-calculator',()=>{},false));main.append(quick);
  const note=el('p','Продукты дома и калькулятор будут доступны на следующих этапах.','muted home-deferred-note');note.id='home-deferred-note';main.append(note);
  const status=el('p','','muted');status.id='book-status';status.setAttribute('role','status');const retry=btn('Обновить книгу',sync,'small');retry.id='book-retry';main.append(add(el('div','','home-book-status'),status,retry));const divider=stageArt('home-footer');divider.className='divider-art home-footer';main.append(divider);updateBookStatus()
}
function activeTimerList(){return [...timers.entries()].filter(([,v])=>v.end>Date.now())}
function updateLiveNav(){const n=activeTimerList().length,live=$('#nav-live'),label=n?n+' тайм.':'',bell=$('#masthead-bell'),name=n?'Таймеры, активных: '+n:'Таймеры';if(live.textContent!==label)live.textContent=label;live.hidden=!n;$('#masthead-bell .timer-dot').hidden=!n;if(bell.getAttribute('aria-label')!==name)bell.setAttribute('aria-label',name)}
function timerText(end){const sec=Math.max(0,Math.ceil((end-Date.now())/1000));return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')}
function timerBridge(){
  main.replaceChildren(heading('Готовим'));
  const active=activeTimerList();
  if(!active.length)main.append(panel(el('p','Нет активных таймеров.'),btn('Выбрать рецепт',()=>show('catalog'),'primary')));
  for(const [id,v] of active){const clock=el('p',timerText(v.end),'timer');clock.dataset.end=String(v.end);const r=timerRecipe(v);
    const row=add(el('div','','timer-row'),el('strong',v.title,'timer-name'),clock,btn('Остановить',()=>{timers.delete(id);updateLiveNav();timerBridge()},'secondary'));
    if(r)row.append(btn('Открыть рецепт',()=>openRecipe(r)));
    main.append(panel(row))
  }
}
const navSize=()=>document.documentElement.style.setProperty('--nav-space',document.querySelector('nav').getBoundingClientRect().height+'px');if(typeof ResizeObserver==='function')new ResizeObserver(navSize).observe(document.querySelector('nav'));navSize();
setInterval(()=>{if(!ready)return;if(!dlg.open){for(const [id,v] of timers)if(v.end<=Date.now()){timers.delete(id);toast('Время вышло: '+v.title)}}updateLiveNav();if(page==='home'&&!dlg.open){const sig=activeTimerList().map(([id])=>id).join('|');if(homeDate!==localDay()||sig!==homeTimerSignature)redraw();else for(const x of main.querySelectorAll('[data-home-end]')){const end=Number(x.dataset.homeEnd);if(x.tagName==='PROGRESS')x.value=Math.min(x.max,Math.max(0,end-Date.now()));else{const t=timerText(end);if(x.textContent!==t)x.textContent=t}}}if(page==='timers'&&!dlg.open){const old=main.querySelectorAll('[data-end]');if(old.length!==activeTimerList().length)timerBridge();else old.forEach(x=>x.textContent=timerText(Number(x.dataset.end)))}},1000);
function favorites(){return read('favorites',[])}
function isFavorite(r){return favorites().includes(String(r.id))}
async function favorite(r){const k=String(r.id),a=favorites();if(await save('favorites',a.includes(k)?a.filter(x=>x!==k):[...a,k])){if(activeRecipe)detail(r);else redraw()}}
function asset(path){return ChefBook.assetPath(path,location.href)}
function cover(r,cls){const fallback=photos.get(String(r.id)),path=asset(r.dishImage)||fallback;if(!path)return el('div','','placeholder');const i=el('img','',cls);i.alt=r.title;i.loading='lazy';i.decoding='async';i.onerror=()=>{if(fallback&&i.src!==fallback){i.src=fallback;return}i.replaceWith(el('div','','placeholder'))};i.src=path;return i}
function card(r){const a=el('article','','card'),f=btn('',()=>favorite(r),'heart');f.append(glyph('heart'));f.setAttribute('aria-pressed',String(isFavorite(r)));f.setAttribute('aria-label',isFavorite(r)?'Убрать из избранного':'В избранное');a.append(cover(r,'cover'),f);a.append(add(el('div','','card-content'),el('div',r.category||'Рецепт','meta'),el('h3',r.title),el('div',[r.cookingTime,r.catalogLabel].filter(Boolean).join(' · '),'muted'),btn('Открыть рецепт',()=>openRecipe(r),'primary')));return a}
function catalog(fav=false){main.replaceChildren(heading(fav?'Любимые рецепты':'Рецепты'));if(!fav){const status=el('p','','muted');status.id='book-status';status.setAttribute('role','status');const retry=btn('Обновить книгу',sync,'small');retry.id='book-retry';main.append(add(el('div','','actions'),status,retry));updateBookStatus()}if(!fav){const links=actions(btn('Избранное',()=>show('favorites'),'secondary'),btn('Покупки',()=>show('shopping'),'secondary'));main.append(links)}if(!fav){const s=el('input');s.type='search';s.placeholder='Найти рецепт';s.value=query;s.setAttribute('aria-label','Поиск рецептов');const c=el('select');c.setAttribute('aria-label','Категория');for(const name of ['',...new Set([...recipes.map(r=>r.category).filter(Boolean),...category?[category]:[]])]){const o=el('option',name||'Все категории');o.value=name;c.append(o)}c.value=category;const grid=el('div','','grid');function filter(){query=s.value;category=c.value;fill(grid,recipes.filter(r=>(!category||r.category===category)&&r.title.toLowerCase().includes(query.toLowerCase().trim())))}s.oninput=()=>{filter();router?.record()};c.onchange=()=>{filter();router?.record()};main.append(add(el('div','','toolbar'),s,c),grid);filter()}else{const grid=el('div','','grid');main.append(grid);fill(grid,recipes.filter(isFavorite))}}
function fill(grid,list){grid.replaceChildren(...list.map(card));if(!list.length)grid.append(el('p','Рецептов пока нет.','muted'))}
function ingredients(r){let rows;try{rows=Object.hasOwn(r,'ingredientChoices')?ChefBook.projectIngredients(r):ChefBook.ingredients(r)}catch{rows=ChefBook.ingredients(r)}return rows.filter(i=>typeof i.name==='string').map(i=>[i.name,typeof i.quantity==='string'?i.quantity:''])}
function groupList(r){return ChefBook.groups(r)}
function detail(r){activeRecipe=r;let usable=true;try{ChefBook.validateRecipe(r)}catch{usable=false}main.replaceChildren(btn('← К списку',backRecipe,'secondary'),heading(r.title),cover(r,'detail-cover'),recipeMeta(r));const a=actions(btn(isFavorite(r)?'♥ В избранном':'♡ В избранное',()=>favorite(r)),btn('В план',()=>addPlan(r)),btn('В покупки',()=>addShopping(r)));if(session&&familyState.snapshot().status==='ready'&&familyState.snapshot().rows.length&&ChefStore.publicId(String(r.id)))a.append(btn('Поделиться с семьёй',()=>shareRecipe(r)));if(!usable&&ChefStore.publicId(String(r.id))){a.querySelectorAll('button').forEach((b,i)=>{if(i>1)b.disabled=true});main.append(el('p','Сохранённая запись неполная или несовместима. Обновите книгу; исходные данные сохранены.','muted'))}main.append(a);
 const ing=ingredients(r),ip=panel(heading('Ингредиенты','h3'));const state=read('ingredients:'+r.id,{});ing.forEach(([n,q],i)=>{const label=el('label','','ingredient'),check=el('input');check.type='checkbox';check.checked=!!state[i];check.onchange=async()=>{const before=!!state[i];state[i]=check.checked;if(!await save('ingredients:'+r.id,state)){state[i]=before;check.checked=before}};label.append(check,el('span',n),el('strong',q));ip.append(label)});if(!ing.length)ip.append(el('p','Смотрите исходный рецепт ниже.','muted'));main.append(ip);
 const key='steps:'+r.id,done=read(key,{}),sp=panel(heading('Приготовление','h3'));for(const group of groupList(r)){const groupTitle=el('h3',(group.title||'Приготовление')+(group.alternative?' (вариант)':''));sp.append(groupTitle);(group.steps||[]).forEach((s,i)=>{const sid=String(s.id||group.title+'-'+i),block=el('section','','step'+(done[sid]?' done':'')),ch=el('input');block.dataset.stepId=sid;ch.type='checkbox';ch.checked=!!done[sid];ch.setAttribute('aria-label','Отметить шаг');ch.onchange=async()=>{const before=!!done[sid];done[sid]=ch.checked;if(!await save(key,done)){done[sid]=before;ch.checked=before}block.classList.toggle('done',ch.checked)};block.append(add(el('div','','step-heading'),ch,el('h3',s.title||'Шаг '+(i+1),'step-text')));const img=asset(s.image);if(img){const im=el('img','','step-img');im.src=img;im.alt=s.title||'Шаг приготовления';im.loading='lazy';im.onerror=()=>im.remove();block.append(im)}block.append(el('p',ChefBook.instruction(s),'step-text'));(Array.isArray(s.timers)?s.timers:[]).filter(t=>t&&typeof t==='object').forEach((t,j)=>{if((usable||!ChefStore.publicId(String(r.id)))&&ChefBook.instruction(s)&&Number(t.minSeconds)>0)block.append(btn('◷ '+(t.label||'Таймер')+' · '+Math.ceil(t.minSeconds/60)+' мин',()=>startTimer(r,sid+'-'+j,t,sid))) });sp.append(block)})}sp.append(btn('Сбросить прогресс',()=>dialog('Сбросить отметки?',el('p','Отметки шагов и ингредиентов этого рецепта будут очищены.'),btn('Сбросить',async()=>{if(!await saveMany({[key]:{},['ingredients:'+r.id]:{}}))return;for(const [k,v] of timers)if(v.rid===String(r.id))timers.delete(k);closeDialog();detail(r)},'primary')),'secondary'));main.append(sp);if(r.recipeTip||r.tip)main.append(add(el('aside','','tip'),el('h3','Совет Гнома'),el('p',r.recipeTip||r.tip)));const original=el('details');if(!groupList(r).some(g=>(g.steps||[]).some(s=>ChefBook.instruction(s)))){original.open=true;main.append(el('p',ChefBook.markdownRoute(r)?'Используйте исходную инструкцию ниже.':'Инструкция неполная; дождитесь обновления книги.','muted'))}original.append(el('summary','Исходный рецепт'),el('div',r.markdown||r.sourceMarkdown||'','original'));main.append(panel(original))}
function startTimer(r,key,t,stepId=key){if(router?.state?.modal)return;const id=String(r.id)+':'+key,end=Date.now()+Number(t.minSeconds)*1000;if(!timers.has(id))timers.set(id,{rid:String(r.id),end,duration:Number(t.minSeconds)*1000,title:t.label||'Таймер',snapshot:ChefBook.pinRecipe(r,{stepId})});updateLiveNav();const label=el('p','','timer');function tick(){if(!label.isConnected)return;const v=timers.get(id);if(!v){label.textContent='Таймер остановлен';return}const left=Math.max(0,Math.ceil((v.end-Date.now())/1000));label.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');if(left)setTimeout(tick,250);else{timers.delete(id);label.textContent='Готово!';toast('Время вышло: '+v.title)}}dialog(t.label||'Таймер',label,btn('Остановить',()=>{timers.delete(id);closeDialog()}));tick()}
function addPlan(r){const d=el('input');d.type='date';d.value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);dialog('Добавить в план',d,btn('Сохранить',async()=>{if(!d.value)return;const p=read('plan',[]);if(!p.some(i=>i.date===d.value&&i.id===String(r.id)))p.push({date:d.value,id:String(r.id),title:r.title});if(await save('plan',p)){closeDialog();toast('Добавлено в план')}},'primary'))}
function plan(){main.replaceChildren(heading('План питания'),el('p','Локальный план на этом устройстве.','muted'),btn('Выбрать рецепт',()=>show('catalog'),'primary'));const p=read('plan',[]).sort((a,b)=>a.date.localeCompare(b.date));if(!p.length)main.append(panel(el('p','План пока пуст.')));for(const item of p)main.append(panel(el('div',item.date,'meta'),el('h3',item.title),actions(btn('Открыть',()=>{const r=recipes.find(r=>String(r.id)===item.id);if(r)openRecipe(r);else toast('Рецепт недоступен')}),btn('Убрать',async()=>{if(await save('plan',p.filter(x=>x!==item)))plan()},'secondary'))))}
async function addShopping(r){if(ChefStore.publicId(String(r.id))){try{ChefBook.validateRecipe(r)}catch{toast('Рецепт несовместим; обновите книгу.');return}}if(Object.hasOwn(r,'ingredientChoices')){if(await save('shopping',ChefBook.replaceContribution(read('shopping',[]),r)))toast('Список покупок обновлён');return}const p=read('shopping',[]);for(const [name,quantity] of ingredients(r)){const title=[name,quantity].filter(Boolean).join(' — ');if(!p.some(i=>i.title===title))p.push({title,checked:false})}if(await save('shopping',p))toast('Список покупок обновлён')}
function shopping(){main.replaceChildren(heading('Покупки'));const p=read('shopping',[]),i=el('input');i.placeholder='Добавить продукт';main.append(add(el('div','','toolbar'),i,btn('Добавить',async()=>{if(i.value.trim()){const next=[...p,{title:i.value.trim(),checked:false}];if(await save('shopping',next))shopping()}},'primary')));const list=panel();if(!p.length)list.append(el('p','Список пока пуст. Добавьте продукты из рецепта.'));p.forEach((v,n)=>{const ch=el('input');ch.type='checkbox';ch.checked=v.checked;ch.setAttribute('aria-label',v.title);ch.onchange=async()=>{const before=v.checked;v.checked=ch.checked;if(!await save('shopping',p)){v.checked=before;ch.checked=before}};list.append(add(el('div','','line'),ch,el('span',v.title),btn('×',async()=>{if(await save('shopping',p.filter((_,idx)=>idx!==n)))shopping()},'small')))});main.append(list,btn('Удалить купленное',async()=>{if(await save('shopping',p.filter(v=>!v.checked)))shopping()},'secondary'))}
async function request(path,{method='GET',body,token,prefer}={}){
 const config=localFamilyConfig();if(!config)throw Object.assign(Error('Семейный сервер отключён вне локального стенда.'),{kind:'configuration'});
 if(path.startsWith('/rest/v1/'))return ChefFamilyV2.transport({...config,access:async()=>token}).request(path,body,{method,prefer});
 if(!/^\/auth\/v1\/[a-z_]+(?:\?[a-z_]+=[a-z_]+)?$/.test(path))throw Error('Недопустимый путь авторизации.');
 const headers={apikey:config.apikey,Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;
 let r;try{r=await fetch(new URL(path,config.origin),{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error'})}catch{throw Object.assign(Error('Нет связи с сервером.'),{kind:'network'})}
 const raw=await r.text();let data=null;try{data=raw?JSON.parse(raw):null}catch{if(r.ok)throw Error('Некорректный ответ авторизации.')}
 if(!r.ok)throw ChefFamilyV2.httpFailure(r.status,data);return data
}
async function access(){if(!session)throw Object.assign(Error('Войдите в аккаунт'),{kind:'session'});const old=session;if(old.expires_at>Date.now()/1000+90)return old.access_token;const next=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:old.refresh_token}});if(session!==old)throw Object.assign(Error('Семейный контекст изменился.'),{kind:'stale'});if(next.user?.id!==old.user?.id){await dropSession();throw Object.assign(Error('Войдите снова'),{kind:'session'})}session={...next,user:old.user};return session.access_token}
async function cloud(fn){if(busy)return;busy=true;try{await fn()}catch(e){toast(e instanceof TypeError?'Нет связи с сервером.':e.message||'Ошибка сервера')}finally{busy=false}}
function field(form,label,type='text'){const i=el('input');i.type=type;i.autocomplete=type==='password'?'current-password':type==='email'?'email':'off';add(form,add(el('label',label),i));return i}
async function loadInbox(){const owner=session?.user?.id;if(!owner||familyState.snapshot().status!=='ready')return;try{const item=await familyUI.inbox();if(session?.user?.id!==owner||familyState.snapshot().status!=='ready')return;homeInbox=item?{owner,title:item.title||'Входящее',text:[item.name,item.family_name].filter(Boolean).join(' · '),delivery:item.delivery}:null;if(page==='home')redraw()}catch(e){if(session?.user?.id===owner){homeInbox=null;if(page==='home')redraw()}}}
async function loadFamily(){const owner=session?.user?.id;if(!owner)return;try{if(familyState.snapshot().account!==owner)familyState.bind(owner);await familyState.refresh();await loadInbox()}catch(e){if(e.kind==='stale'||session?.user?.id!==owner)return;if(e.kind==='session'){await dropSession();return}if(page==='family')familyPage();throw e}}
function familyPage(){if(page!=='family')return;main.replaceChildren(el('h2','Профиль'));const invite=pendingInvite();if(!localFamilyConfig()){main.append(panel(el('p','Рабочий аккаунт отключён. Семейный сервер доступен только на локальном стенде.')));return}if(!session){const form=el('div','','form'),name=field(form,'Ваше имя'),mail=field(form,'Электронная почта','email'),pass=field(form,'Пароль','password');name.autocomplete='name';pass.autocomplete='current-password';
 const login=async()=>{if(!mail.value.trim()||!pass.value)throw Error('Введите почту и пароль');const s=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email:mail.value.trim(),password:pass.value}});const u=await request('/auth/v1/user',{token:s.access_token});if(!u.email_confirmed_at)throw Error('Подтвердите электронную почту');await bindSession(s);pass.value='';await loadFamily();try{await acceptPending()}finally{familyPage()}};
 form.append(btn(invite?'Войти':'Войти',()=>cloud(login),'primary'),btn(invite?'Создать аккаунт':'Создать аккаунт',()=>cloud(async()=>{if(!name.value.trim()||!mail.value.trim()||pass.value.length<8)throw Error('Введите имя, почту и пароль не короче 8 символов');const result=await request('/auth/v1/signup',{method:'POST',body:{email:mail.value.trim(),password:pass.value,data:{display_name:name.value.trim()}}});if(result?.access_token){await bindSession(result);await loadFamily();try{await acceptPending()}finally{familyPage()}}else{pass.value='';showConfirm(mail.value.trim())}})));
 const banner=el('section','','invite-banner'),art=el('img');art.src=invite?'./family-dinner.webp':'../download/family-cooking.webp';art.alt=invite?'Семья гномов за обеденным столом':'Семья гномов готовит вместе';art.onerror=()=>art.remove();banner.append(art,el('h3',invite?'Вас пригласили в семью!':'Семейная кулинарная книга'),el('p','Готовим вместе. С любовью к семье.'));main.append(banner);main.append(panel(el('p',invite?'Используйте почту, на которую оформлено приглашение. После входа проверьте приглашение и подтвердите вступление.':'Создайте свою семью или войдите в существующий аккаунт.','muted'),form));if(invite){const download=el('a','Скачать GNOME CHEF для Android','invite-app-link');download.href='../download/';main.append(panel(inviteAndroidLink(invite),download,el('p','Если приложение ещё не установлено, скачайте его, затем вернитесь к исходной ссылке и откройте приглашение. Можно также зарегистрироваться здесь и войти в приложении.','muted')))}if(invite)main.append(btn('Отменить приглашение',()=>{clearInvite();familyPage()},'secondary'));return}
 main.append(panel(el('h3','Ваш аккаунт'),btn('Обновить',()=>cloud(async()=>{await loadFamily();familyPage()})),btn('Выйти',()=>cloud(async()=>{try{await request('/auth/v1/logout?scope=local',{method:'POST',token:await access()})}finally{await dropSession();familyPage()}}),'secondary')));
 familyUI.profile(main,invite);
}
async function rpc(name,body){return request('/rest/v1/rpc/'+name,{method:'POST',body,token:await access()})}
function shareRecipe(r){if(!session||!ChefStore.publicId(String(r.id)))return;familyUI.share({kind:'public',id:String(r.id)})}
function render(){delete main.dataset.home;if(privateRecipe){detail(privateRecipe);return}if(page==='recipe'){const rid=router?.state?.route.id,pinned=pendingRecipe&&String(pendingRecipe.id)===rid?pendingRecipe:null;pendingRecipe=null;const r=pinned||(activeRecipe&&String(activeRecipe.id)===rid?activeRecipe:null)||activeTimerList().find(([,v])=>v.rid===rid)?.[1]?.snapshot?.recipe||recipes.find(x=>String(x.id)===rid);if(r){detail(r);return}main.replaceChildren(btn('← К списку',backRecipe,'secondary'),el('p','Рецепт пока недоступен. Проверьте подключение.'));return}if(page==='home')homeBridge();else if(page==='timers')timerBridge();else if(page==='catalog')catalog();else if(page==='favorites')catalog(true);else if(page==='plan')plan();else if(page==='shopping')shopping();else familyPage()}
function updateBookStatus(){
  const target=$('#book-status'),retry=$('#book-retry');if(!target)return;
  const meta=store?.book,when=meta?.checkedAt?new Date(meta.checkedAt).toLocaleString('ru-RU'):'не подтверждена';
  target.textContent=(bookState==='loading'?'Проверяем обновления…':bookState==='fresh'?'Книга проверена: '+when:bookState==='failed'?(recipes.length?'Сохранённая книга. Не удалось обновить. Последняя проверка: '+when:'Книга недоступна. Проверьте интернет и повторите.'):'Сохранённая книга. Последняя проверка: '+when)+(meta?.version?' · '+(meta.source==='manifest-verified'?'манифест':'структура')+' · '+meta.version.slice(0,12):'')+(bookMessage?' · '+bookMessage:'');
  if(retry)retry.disabled=syncing;
}
async function loadPhotos(){if(navigator.onLine===false||photoLoaded||photoLoading)return;photoLoading=true;try{const r=await fetch('../index.html',{credentials:'omit'});if(!r.ok)return;const next=ChefBook.legacyPhotos(await r.text(),recipes);for(const [id,p] of next)photos.set(id,p);photoLoaded=photos.size>0;if(!activeRecipe&&!dlg.open&&(['home','catalog','favorites'].includes(page))&&document.activeElement?.type!=='search')redraw()}catch{}finally{photoLoading=false}}
async function sync(){
  if(!ready||syncing)return;if(navigator.onLine===false){bookState='failed';bookMessage='';updateBookStatus();return}syncing=true;bookState='loading';bookMessage='';updateBookStatus();
  try{
    const ticket=await store.beginBook(),candidate=await ChefBook.fetchBook(fetch,location.href);
    if(ticket===null){if(!recipes.length)recipes=candidate.rows;bookState='failed';bookMessage='Хранилище недоступно; обновление не сохранено'}
    else{
      const result=await store.commitBook(ticket,candidate);
      if(result==='failed'||result==='invalid')throw Error('Не удалось сохранить снимок');
      recipes=read('catalog-cache',recipes);bookState='fresh';
      if(result==='stale')bookMessage='Используется более свежий снимок';
    }
    if(!activeRecipe&&!dlg.open&&['home','catalog','favorites','recipe'].includes(page)&&document.activeElement?.type!=='search')redraw();
  }catch(e){bookState='failed';bookMessage='';if(!recipes.length)toast('Не удалось загрузить книгу. Проверьте интернет.')}
  finally{syncing=false;updateBookStatus()}
  loadPhotos();
}
let scrollTimer;
async function boot(){
  const oldController=await ChefUpdate.legacyController();
  try{store=ChefStore.createStore(oldController?{idb:null}:{});await store.init()}catch{store=ChefStore.createStore({idb:null,local:null});await store.init()}
  recipes=read('catalog-cache',[]);bookState='cached';
  router=ChefRouter.createRouter({render:applyRoute,readView:stateView,notice:toast,closeWindows:()=>restoreWindows(0),restoreWindows});
  ready=true;
  const testMarker=document.querySelector('.test-marker small');if(testMarker)testMarker.textContent=testMarker.textContent.replace(/этап 0[23]/,'этап 04.1');
  router.start(pendingInvite()?{page:'family'}:null);
  if(oldController)toast('Открыта старая версия. Завершите работу и закройте все окна GNOME CHEF для обновления. Данные пока доступны только для чтения.');
  else if(store.mode!=='ready')toast('Хранилище недоступно. Данные не очищены; открыт режим чтения.');
  else if(store.report?.legacyChanged)toast('Старое хранилище изменилось после переноса. Обе копии сохранены.');
  window.addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>router.record(),120)},{passive:true});
  window.addEventListener('pagehide',()=>router.record());
  async function resume(){
    router.resume();
    if(!dlg.open&&!busy&&!activeRecipe&&document.activeElement?.tagName!=='INPUT'){
      if(await store.refresh()){recipes=read('catalog-cache',recipes);if(['home','catalog','favorites','shopping','plan'].includes(page))redraw()}
    }
    sync();
  }
  window.addEventListener('storage',e=>{if(session&&e.key===familyLogoutKey(session.user.id)&&e.newValue){dropSession(false).then(()=>{if(page==='family')familyPage()}).catch(()=>{})}});
  window.addEventListener('pageshow',()=>{resume();if(session)loadFamily().catch(()=>{})});
  window.addEventListener('popstate',()=>familyUI.suspend());
  window.addEventListener('online',()=>{sync();if(session)loadFamily().catch(()=>{})});
  window.addEventListener('offline',()=>{familyUI.suspend();if(session)loadFamily().catch(()=>{})});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){resume();if(session)loadFamily().catch(()=>{})}else{familyUI.suspend();router.record()}});
  setInterval(()=>{if(session&&document.visibilityState==='visible'&&!busy)loadFamily().catch(()=>{})},45000);
  ChefUpdate.init({safe:()=>ChefUpdate.canOfferUpdate({modal:dlg.open,busy:busy||syncing,timers:[...timers.values()].filter(t=>t.end>Date.now()).length,editing:['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName),cooking:false}),notice:toast,installHost:$('#pwa-install')});
  sync();
}
boot();
