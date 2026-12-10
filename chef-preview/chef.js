'use strict';
const $=s=>document.querySelector(s), main=$('#main'), dlg=$('#dialog'), dc=$('#dialog-content');
const BASE='https://xekbzeeiohkuboxveezn.supabase.co', KEY='sb_publishable_35ANz4qnpr5UTEhANCrF8A_gy8_hOTs';
let recipes=[],photos=new Map(),page='catalog',session=null,family=null,activeRecipe=null,query='',category='',busy=false,toastTimer,photoLoaded=false,photoLoading=false;
const timers=new Map();
function read(k,d){try{return JSON.parse(localStorage.getItem('gnome-chef-preview:'+k))??d}catch{return d}}
function save(k,v){try{localStorage.setItem('gnome-chef-preview:'+k,JSON.stringify(v));return true}catch{toast('Не удалось сохранить данные на устройстве.');return false}}
function el(tag,txt='',cls=''){const e=document.createElement(tag);if(txt!=='')e.textContent=String(txt);if(cls)e.className=cls;return e}
function btn(txt,fn,cls=''){const b=el('button',txt,cls);b.type='button';b.addEventListener('click',fn);return b}
function add(parent,...children){parent.append(...children);return parent}
function toast(t){const s=$('#status');s.textContent=t;s.className='visible';clearTimeout(toastTimer);toastTimer=setTimeout(()=>s.className='',4000)}
function panel(...c){return add(el('section','','panel'),...c)}
function actions(...c){return add(el('div','','actions'),...c)}
function dialog(title,...c){dc.replaceChildren(el('h2',title),...c);if(!dlg.open)dlg.showModal()}
$('#dialog-close').onclick=()=>dlg.close();
function show(p){page=p;activeRecipe=null;document.querySelectorAll('nav button').forEach(b=>b.dataset.page===p?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));render();window.scrollTo(0,0)}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>show(b.dataset.page));
function favorites(){return read('favorites',[])}
function isFavorite(r){return favorites().includes(String(r.id))}
function favorite(r){const k=String(r.id),a=favorites();save('favorites',a.includes(k)?a.filter(x=>x!==k):[...a,k]);if(activeRecipe)detail(r);else refreshCatalog()}
function asset(path){return typeof path==='string'&&/^recipes\/(photos|ingredients|images)\/[a-zA-Z0-9_/-]+\.(webp|png|jpe?g)$/.test(path)&&!path.includes('..')?'../'+path:null}
function cover(r,cls){const path=asset(r.dishImage)||photos.get(r.title);if(!path)return el('div','❦','placeholder');const i=el('img','',''+cls);i.src=path;i.alt=r.title;i.loading='lazy';i.decoding='async';i.onerror=()=>i.replaceWith(el('div','❦','placeholder'));return i}
function openRecipe(r){activeRecipe=r;detail(r);window.scrollTo(0,0)}
function icon(name){const paths={heart:'M20.8 8.6c0 4.1-8.8 10-8.8 10s-8.8-5.9-8.8-10a4.8 4.8 0 0 1 8.8-2.7 4.8 4.8 0 0 1 8.8 2.7Z',clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 4v5l3 2',leaf:'M20 4C8 3 3 9 6 16c7 3 13-2 14-12ZM4 20 15 9',bolt:'m13 2-8 12h6l-1 8 9-12h-6z',search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14m5 12 6 6'};const n='http://www.w3.org/2000/svg',s=document.createElementNS(n,'svg'),p=document.createElementNS(n,'path');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.setAttribute('class','line-icon');p.setAttribute('d',paths[name]||paths.leaf);s.append(p);return s}
function card(r){const a=el('article','','card'),f=btn('',()=>favorite(r),'heart');f.append(icon('heart'));f.classList.toggle('selected',isFavorite(r));f.setAttribute('aria-pressed',String(isFavorite(r)));f.setAttribute('aria-label',isFavorite(r)?'Убрать из избранного':'В избранное');const image=add(el('div','','card-image'),cover(r,'cover'),el('span',r.category||'Рецепт','category-tag'));const t=btn(r.title,()=>openRecipe(r),'card-title');const dur=add(el('span','','duration'),icon('clock'),el('span',r.cookingTime||'Скоро'));const note=add(el('span','','catalog-note'),icon(r.catalogIcon==='bolt'?'bolt':'leaf'),el('span',r.catalogLabel||'Домашний рецепт'));a.append(image,f,add(el('div','','card-content'),t,add(el('div','','card-meta'),dur,note)));a.addEventListener('click',e=>{if(!e.target.closest('button'))openRecipe(r)});return a}
const CATEGORIES=[['Блины и оладьи'],['Чай и напитки'],['Домашняя выпечка','Выпечка'],['Основные блюда'],['Супы'],['Салаты'],['Мясные блюда'],['Рыба и морепродукты'],['Паста и лапша'],['Десерты'],['Аэрогриль'],['Хлебопечка'],['Пароварка'],['Тестомес'],['Духовка'],['Сковорода']];
function normalize(v){return String(v||'').toLocaleLowerCase('ru').replace(/ё/g,'е')}
function matchesCategory(r,c){if(!c||r.category===c)return true;const title=normalize(r.title),ings=normalize(JSON.stringify(r.ingredients||[])),groups=normalize(JSON.stringify(groupList(r).map(g=>g.title)));if(c==='Блины и оладьи')return /блин|олад|панкейк/.test(title);if(c==='Чай и напитки')return r.category==='Напитки'||/чай|лимонад|компот|морс/.test(title);if(c==='Мясные блюда')return /говядин|свинин|куриц|курин|фарш/.test(ings);if(c==='Рыба и морепродукты')return /рыб|кревет|лосос|треск|морепродукт/.test(ings);const equipment={1:'Хлебопечка',8:'Хлебопечка',2:'Пароварка',5:'Сковорода',7:'Аэрогриль',6:'Духовка',10:'Духовка'};if(equipment[r.id]===c)return true;const stems={'Сковорода':'сковород','Пароварка':'паровар','Духовка':'духовк','Аэрогриль':'аэрогрил','Хлебопечка':'хлебопеч','Тестомес':'тестомес'};return !!stems[c]&&(title.includes(stems[c])||groups.includes(stems[c]))}
function catalog(fav=false){
  main.replaceChildren();
  const grid=el('div','','grid');
  if(fav){
    main.append(el('h2','Любимые рецепты'),grid);
    fill(grid,recipes.filter(isFavorite));
    return;
  }

  const searchInput=el('input');
  searchInput.type='search';
  searchInput.placeholder='Найти рецепт или ингредиент…';
  searchInput.value=query;
  searchInput.setAttribute('aria-label','Поиск рецептов');
  const search=add(el('div','','catalog-search'),icon('search'),searchInput);
  const filters=el('div','','catalog-filters');
  filters.setAttribute('role','group');
  filters.setAttribute('aria-label','Категории рецептов');
  const sort=el('select');
  sort.setAttribute('aria-label','Сортировка');
  for(const [value,label] of [['book','Порядок книги'],['alpha','По алфавиту']]){
    const option=el('option',label);
    option.value=value;
    sort.append(option);
  }
  sort.value=read('catalog-order','book');

  const count=el('p','','catalog-count');
  count.setAttribute('role','status');
  const filterButtons=[];
  function filter(){
    query=searchInput.value;
    const term=normalize(query).trim();
    const list=recipes.filter(r=>matchesCategory(r,category)&&
      normalize([r.title,r.category,...ingredients(r).flat()].join(' ')).includes(term));
    if(sort.value==='alpha')list.sort((a,b)=>a.title.localeCompare(b.title,'ru'));
    count.textContent='Найдено: '+list.length;
    filterButtons.forEach(([button,value])=>button.setAttribute('aria-pressed',String(value===category)));
    fill(grid,list);
  }
  for(const [label,value=label] of [['Все',''],...CATEGORIES]){
    const button=btn(label,()=>{category=value;filter()},'filter-chip');
    filterButtons.push([button,value]);
    filters.append(button);
  }
  searchInput.addEventListener('input',filter);
  sort.addEventListener('change',()=>{save('catalog-order',sort.value);filter()});
  grid.addEventListener('catalog-update',filter);

  const divider=el('img','','catalog-divider');
  divider.src='./art/divider_heart.webp';
  divider.alt='';
  main.append(search,filters,divider,add(el('div','','catalog-tools'),count,sort),grid);
  filter();
}
function fill(grid,list){
  grid.replaceChildren(...list.map(card));
  if(!list.length)grid.append(el('p','Рецептов пока нет.','muted'));
}
function refreshCatalog(){
  if(activeRecipe)return;
  if(page==='catalog'){
    const grid=main.querySelector('.grid');
    if(grid)grid.dispatchEvent(new Event('catalog-update'));
    else render();
  }else if(page==='favorites'){
    catalog(true);
  }
}
function ingredients(r){if(Array.isArray(r.ingredients))return r.ingredients.map(i=>[i.name||i.product||i.title||'',i.quantity||i.amount||'']).filter(a=>a[0]);const md=r.markdown||r.sourceMarkdown||'',out=[];let section=false;for(const raw of md.split('\n')){const line=raw.trim();if(/^#{1,3}\s/.test(line)){if(/ингредиент|продукт/i.test(line))section=true;else if(section)break;continue}if(!section)continue;if(line.startsWith('|')){const cells=line.split('|').slice(1,-1).map(x=>x.trim());if(cells.length>=2&&!/^(ингредиент|продукт|[-: ]+)$/i.test(cells[0]))out.push(cells.slice(0,2))}else if(/^[-*]\s+/.test(line)){const t=line.replace(/^[-*]\s+/,'').replace(/\*\*/g,'');const parts=t.split(/\s+[—–]\s+/);out.push([parts[0],parts.slice(1).join(' — ')])}}return out}
function groupList(r){return r.stepGroups||r.groups||[]}
function detail(r){activeRecipe=r;main.replaceChildren(btn('← К списку',()=>show(page==='family'?'family':page),'secondary'),el('h2',r.title),cover(r,'detail-cover'),el('p',[r.category,r.cookingTime,r.yieldLabel,r.difficulty].filter(Boolean).join(' · '),'muted'));const a=actions(btn(isFavorite(r)?'♥ В избранном':'♡ В избранное',()=>favorite(r)),btn('В план',()=>addPlan(r)),btn('В покупки',()=>addShopping(r)));if(family&&session)a.append(btn('Поделиться с семьёй',()=>shareRecipe(r)));main.append(a);
 const ing=ingredients(r),ip=panel(el('h3','Ингредиенты'));const state=read('ingredients:'+r.id,{});ing.forEach(([n,q],i)=>{const label=el('label','','ingredient'),check=el('input');check.type='checkbox';check.checked=!!state[i];check.onchange=()=>{state[i]=check.checked;save('ingredients:'+r.id,state)};label.append(check,el('span',n),el('strong',q));ip.append(label)});if(!ing.length)ip.append(el('p','Смотрите исходный рецепт ниже.','muted'));main.append(ip);
 const key='steps:'+r.id,done=read(key,{}),sp=panel(el('h3','Приготовление'));for(const group of groupList(r)){const groupTitle=el('h3',group.title+(group.alternative?' (вариант)':''));sp.append(groupTitle);(group.steps||[]).forEach((s,i)=>{const sid=String(s.id||group.title+'-'+i),block=el('section','','step'+(done[sid]?' done':'')),ch=el('input');ch.type='checkbox';ch.checked=!!done[sid];ch.setAttribute('aria-label','Отметить шаг');ch.onchange=()=>{done[sid]=ch.checked;save(key,done);block.classList.toggle('done',ch.checked)};block.append(add(el('div','','step-heading'),ch,el('h3',s.title||'Шаг '+(i+1),'step-text')));const img=asset(s.image);if(img){const im=el('img','','step-img');im.src=img;im.alt=s.title||'Шаг приготовления';im.loading='lazy';im.onerror=()=>im.remove();block.append(im)}block.append(el('p',s.text||s.instruction||'','step-text'));(s.timers||[]).forEach((t,j)=>{if(Number(t.minSeconds)>0)block.append(btn('◷ '+(t.label||'Таймер')+' · '+Math.ceil(t.minSeconds/60)+' мин',()=>startTimer(r,sid+'-'+j,t))) });sp.append(block)})}sp.append(btn('Сбросить прогресс',()=>dialog('Сбросить отметки?',el('p','Отметки шагов и ингредиентов этого рецепта будут очищены.'),btn('Сбросить',()=>{save(key,{});save('ingredients:'+r.id,{});for(const [k,v] of timers)if(v.rid===String(r.id))timers.delete(k);dlg.close();detail(r)},'primary')),'secondary'));main.append(sp);if(r.recipeTip||r.tip)main.append(add(el('aside','','tip'),el('h3','Совет Гнома'),el('p',r.recipeTip||r.tip)));const original=el('details');original.append(el('summary','Исходный рецепт'),el('div',r.markdown||r.sourceMarkdown||'','original'));main.append(panel(original))}
function startTimer(r,key,t){const id=String(r.id)+':'+key,end=Date.now()+Number(t.minSeconds)*1000;timers.set(id,{rid:String(r.id),end,title:t.label||'Таймер'});const label=el('p','','timer');function tick(){if(!label.isConnected)return;const v=timers.get(id);if(!v){label.textContent='Таймер остановлен';return}const left=Math.max(0,Math.ceil((v.end-Date.now())/1000));label.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');if(left)setTimeout(tick,250);else{timers.delete(id);label.textContent='Готово!';toast('Время вышло: '+v.title)}}dialog(t.label||'Таймер',label,btn('Остановить',()=>{timers.delete(id);dlg.close()}));tick()}
function addPlan(r){const d=el('input');d.type='date';d.value=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);dialog('Добавить в план',d,btn('Сохранить',()=>{if(!d.value)return;const p=read('plan',[]);if(!p.some(i=>i.date===d.value&&i.id===String(r.id)))p.push({date:d.value,id:String(r.id),title:r.title});save('plan',p);dlg.close();toast('Добавлено в план')},'primary'))}
function plan(){main.replaceChildren(el('h2','План питания'),el('p','Локальный план на этом устройстве.','muted'),btn('Выбрать рецепт',()=>show('catalog'),'primary'));const p=read('plan',[]).sort((a,b)=>a.date.localeCompare(b.date));if(!p.length)main.append(panel(el('p','План пока пуст.')));for(const item of p)main.append(panel(el('div',item.date,'meta'),el('h3',item.title),actions(btn('Открыть',()=>{const r=recipes.find(r=>String(r.id)===item.id);if(r)detail(r);else toast('Рецепт недоступен')}),btn('Убрать',()=>{save('plan',p.filter(x=>x!==item));plan()},'secondary'))))}
function addShopping(r){const p=read('shopping',[]);for(const [name,quantity] of ingredients(r)){const title=[name,quantity].filter(Boolean).join(' — ');if(!p.some(i=>i.title===title))p.push({title,checked:false})}save('shopping',p);toast('Список покупок обновлён')}
function shopping(){main.replaceChildren(el('h2','Покупки'));const p=read('shopping',[]),i=el('input');i.placeholder='Добавить продукт';main.append(add(el('div','','toolbar'),i,btn('Добавить',()=>{if(i.value.trim()){p.push({title:i.value.trim(),checked:false});save('shopping',p);shopping()}},'primary')));const list=panel();if(!p.length)list.append(el('p','Список пока пуст. Добавьте продукты из рецепта.'));p.forEach((v,n)=>{const ch=el('input');ch.type='checkbox';ch.checked=v.checked;ch.setAttribute('aria-label',v.title);ch.onchange=()=>{v.checked=ch.checked;save('shopping',p)};list.append(add(el('div','','line'),ch,el('span',v.title),btn('×',()=>{p.splice(n,1);save('shopping',p);shopping()},'small')))});main.append(list,btn('Удалить купленное',()=>{save('shopping',p.filter(v=>!v.checked));shopping()},'secondary'))}
async function request(path,{method='GET',body,token,prefer}={}){throw Error('Семейный аккаунт отключён в тестовой версии.');const headers={apikey:KEY,Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(token)headers.Authorization='Bearer '+token;if(prefer)headers.Prefer=prefer;const r=await fetch(BASE+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',redirect:'error'});if(!r.ok)throw Error(r.status===429?'Слишком много запросов. Попробуйте позже.':r.status===401||r.status===403?'Проверьте вход и права доступа.':'Сервер отклонил запрос. Проверьте данные или приглашение.');const text=await r.text();return text?JSON.parse(text):null}
async function access(){if(!session)throw Error('Войдите в аккаунт');if(session.expires_at>Date.now()/1000+90)return session.access_token;const next=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}});if(next.user?.id!==session.user?.id){session=null;family=null;throw Error('Войдите снова')}session=next;return session.access_token}
async function cloud(fn){if(busy)return;busy=true;try{await fn()}catch(e){toast(e instanceof TypeError?'Нет связи с сервером.':e.message||'Ошибка сервера')}finally{busy=false}}
function field(form,label,type='text'){const i=el('input');i.type=type;i.autocomplete=type==='password'?'current-password':type==='email'?'email':'off';add(form,add(el('label',label),i));return i}
async function loadFamily(){const arr=await request('/rest/v1/chef_families?select=id,name,owner_id',{token:await access()});family=arr[0]||null}
function familyPage(){main.replaceChildren(el('h2','Моя семья'));if(!session){const form=el('div','','form'),mail=field(form,'Электронная почта','email'),pass=field(form,'Пароль','password');form.append(btn('Войти',()=>cloud(async()=>{if(!mail.value.trim()||!pass.value){toast('Введите почту и пароль');return}const s=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email:mail.value.trim(),password:pass.value}});const u=await request('/auth/v1/user',{token:s.access_token});if(!u.email_confirmed_at)throw Error('Подтвердите электронную почту');session=s;pass.value='';await loadFamily();familyPage()}),'primary'));main.append(panel(el('p','Войдите под тем же аккаунтом, что и в Android. В этой первой версии веб-сессия хранится только до закрытия страницы. Пароль не сохраняется.','muted'),form));return}
 main.append(panel(el('h3',session.user?.email||'Ваш аккаунт'),el('p',family?.name||'Вы пока не в семье'),btn('Обновить',()=>cloud(async()=>{await loadFamily();familyPage()})),btn('Выйти',()=>cloud(async()=>{try{await request('/auth/v1/logout?scope=local',{method:'POST',token:await access()})}finally{session=null;family=null;familyPage()}}),'secondary')));
 if(!family){const f=el('div','','form'),name=field(f,'Название семьи'),code=field(f,'Код приглашения');f.append(btn('Создать семью',()=>cloud(async()=>{await rpc('chef_create_family',{p_name:name.value.trim()});await loadFamily();familyPage()}),'primary'),btn('Вступить по приглашению',()=>cloud(async()=>{await rpc('chef_join',{p_token:code.value.trim()});await loadFamily();familyPage()})));main.append(panel(f));return}
 const id=family.id,owner=family.owner_id===session.user?.id;const tools=panel(el('h3','Семейная книга'),btn('Общие рецепты',()=>cloud(async()=>{const rows=await request('/rest/v1/chef_shared_recipes?select=id,title,recipe&order=created_at.desc&limit=100&family_id=eq.'+encodeURIComponent(id),{token:await access()});const list=panel(el('h3','Общие рецепты семьи'));if(!rows.length)list.append(el('p','Пока нет общих рецептов.'));for(const row of rows)list.append(btn(row.title,()=>{detail({...row.recipe,id:'family-'+row.id});window.scrollTo(0,0)}));main.append(list)}),'primary'),btn('Участники семьи',()=>cloud(async()=>{const rows=await request('/rest/v1/chef_members?select=user_id,role&family_id=eq.'+encodeURIComponent(id),{token:await access()});dialog('Участники семьи',...rows.map(r=>el('p',(r.user_id===session.user?.id?'Вы · ':'')+(r.role==='owner'?'Владелец':'Участник'))),el('p','Имена участников пока не синхронизируются.','muted'))})));if(owner){const f=el('div','','form'),mail=field(f,'Почта родственника','email');f.append(btn('Пригласить',()=>cloud(async()=>{const token=await rpc('chef_invite',{p_family:id,p_email:mail.value.trim()});const v=el('input');v.value=String(token);v.readOnly=true;dialog('Код приглашения',el('p','Передайте родственнику. Действует 48 часов.'),v,btn('Копировать',async()=>{try{await navigator.clipboard.writeText(v.value);toast('Код скопирован')}catch{v.select();toast('Скопируйте выделенный код')}}))})));tools.append(f)}main.append(tools)}
async function rpc(name,body){return request('/rest/v1/rpc/'+name,{method:'POST',body,token:await access()})}
function shareRecipe(r){if(!family||!session)return;dialog('Поделиться рецептом?',el('p','Рецепт будет доступен участникам вашей семьи.'),btn('Поделиться',()=>cloud(async()=>{await request('/rest/v1/chef_shared_recipes',{method:'POST',token:await access(),prefer:'return=minimal',body:{family_id:family.id,title:r.title,recipe:{...r,groups:groupList(r),sourceMarkdown:r.markdown||r.sourceMarkdown||''}}});dlg.close();toast('Рецепт добавлен в семейную книгу')}),'primary'))}
function render(){const title=$('#page-title'),sub=$('#page-subtitle');if(title){title.textContent=({catalog:'Рецепты',favorites:'Избранное',plan:'План',shopping:'Покупки',family:'Профиль'})[page]||'GNOME CHEF';sub.textContent=page==='catalog'?'— Каталог —':'— Кулинарная книга —';document.body.dataset.page=page}if(page==='catalog')catalog();else if(page==='favorites')catalog(true);else if(page==='plan')plan();else if(page==='shopping')shopping();else familyPage()}
async function loadPhotos(){if(photoLoaded||photoLoading)return;photoLoading=true;try{const r=await fetch('../index.html');if(!r.ok)return;const text=await r.text(),data=text.match(/\bDATA\s*=\s*(\[.*?\])\s*,META\s*=/s),images=text.match(/\bPHOTOS\s*=\s*(\{[^}]+\})\s*,ICONS\s*=/);if(!data||!images)return;const list=JSON.parse(data[1]),p=JSON.parse(images[1]);list.forEach((r,i)=>{if(typeof p[i]==='string'&&/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(p[i]))photos.set(r.title,p[i])});photoLoaded=photos.size>0;refreshCatalog()}catch{}finally{photoLoading=false}}
async function sync(){try{const r=await fetch('../data.json',{cache:'no-cache'});if(!r.ok)throw Error();const v=await r.json();if(!Array.isArray(v)||!v.length||!v.every(r=>r&&Number.isInteger(r.id)&&typeof r.title==='string'&&Array.isArray(r.stepGroups)))throw Error();recipes=v;save('catalog-cache',v);refreshCatalog()}catch{recipes=read('catalog-cache',recipes);refreshCatalog();if(!recipes.length)toast('Не удалось загрузить книгу. Проверьте интернет.')}loadPhotos()}
recipes=read('catalog-cache',[]);if(recipes.length)render();sync();
window.addEventListener('online',sync);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')sync()});
if('serviceWorker' in navigator&&isSecureContext)navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>toast('Офлайн-режим пока недоступен.'));
