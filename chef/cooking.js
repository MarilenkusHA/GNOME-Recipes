'use strict';
/* Cooking v1: owner-scoped IndexedDB transactions; no private recipe cache.
   Commands are reapplied to the latest committed owner state, never a stale UI copy. */
(function(root){
 const B=typeof module!=='undefined'?require('./book.js'):root.ChefBook;
 const copy=x=>x===undefined?null:JSON.parse(JSON.stringify(x)),obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const id=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
 const owner=x=>x===null?'guest':id(x)?'user:'+x.toLowerCase():null;
 const fresh=()=>({schema:1,rev:0,sessions:[],timers:[],quarantine:[]});
 const text=x=>typeof x==='string'&&x.trim().length>0;
 const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 const finite=x=>Number.isFinite(x)&&x>=0;
 const unique=(arr,fn)=>new Set(arr.map(fn)).size===arr.length;
 // Legacy stepGroups: one alternative group per route, common groups in source order.
 // Keep the historical mantou full-replacement contract and stable first-step route IDs.
 function legacyRoutes(r){
  if(B.methodGroups(r).length)return [];
  const gs=B.groups(r),alts=gs.filter(g=>g.alternative===true&&g.steps.length);
  if(!alts.length)return [];
  if(r.id===2&&gs[0]?.steps[0]?.id==='2-1-1'&&alts.length===1&&alts[0].steps[0].id==='2-2-1')return [{id:'2-1-1',title:'Хлебопечка',ids:gs[0].steps.map(s=>s.id)},{id:'2-2-1',title:alts[0].title,ids:alts[0].steps.map(s=>s.id)}];
  return alts.map(g=>({id:g.steps[0].id,title:g.title||g.label||g.name||g.steps[0].title||g.steps[0].id,artworkKey:g.artworkKey??(Array.isArray(g.equipment)?g.equipment[0]:g.equipment),ids:gs.filter(x=>x.alternative!==true||x===g).flatMap(x=>x.steps.map(s=>s.id))}))
 }
 function steps(r,methods,legacyRoute=null){
  const options=legacyRoutes(r),chosen=options.find(x=>x.id===(legacyRoute??options[0]?.id));
  if(options.length&&!chosen||!options.length&&legacyRoute!=null)throw Error('Некорректный вариант приготовления');
  return B.methodSteps(r,methods).filter(s=>s.timing?.mode!=='included'&&(!chosen||chosen.ids.includes(s.id)))
 }
 // Only report a duration when the selected route supplies complete timing data.
 function routeTime(r,methods={},legacyRoute=null){
  if(B.methodGroups(r).length)return B.methodProjection(r,methods).time;
  const route=steps(r,methods,legacyRoute);
  if(route.length&&route.every(s=>s.timing?.mode==='sequential'&&finite(s.timing.elapsedSeconds?.min)&&finite(s.timing.elapsedSeconds?.max)&&s.timing.elapsedSeconds.max>=s.timing.elapsedSeconds.min))return {minMinutes:route.reduce((n,s)=>n+s.timing.elapsedSeconds.min,0)/60,maxMinutes:route.reduce((n,s)=>n+s.timing.elapsedSeconds.max,0)/60,estimated:true};
  return legacyRoutes(r).length?null:r.time??B.timeRange(r.cookingTime)
 }
 function advice(r,step,methods={}){
  const matches=o=>!Array.isArray(o.conditions)||!o.conditions.length||o.conditions.some(c=>Object.entries(c).every(([k,vs])=>Array.isArray(vs)&&vs.includes(methods[k])));
  function from(src,key){
   if(Object.hasOwn(src,'advice'))return (Array.isArray(src.advice)?src.advice:[src.advice]).filter(a=>a&&!a.disabled&&matches(a)&&['tip','warning','waiting'].includes(a.type)&&text(a.text));
   const value=src[key]||(src===r?src.tip:null);return text(value)?[{type:'tip',text:value}]:[]
  }
  const specific=from(step,'tip'),general=from(r,'recipeTip'),out=[];
  for(const a of [...specific,...general.filter(a=>a.type==='warning'||!specific.some(x=>x.type===a.type))])if(!out.some(x=>x.type===a.type&&x.text===a.text))out.push(a);
  return out.sort((a,b)=>['warning','tip','waiting'].indexOf(a.type)-['warning','tip','waiting'].indexOf(b.type))
 }
 function validSession(s){
  try{
   if(!obj(s)||!id(s.run)||!obj(s.recipe)||!Number.isSafeInteger(s.recipe.id)||s.recipe.id<=0||!hash(s.version)||!finite(s.created)||!finite(s.updated)||!obj(s.settings)||!obj(s.settings.methods)||!obj(s.settings.choices)||!Array.isArray(s.products)||!Array.isArray(s.settings.equipment)||!s.settings.equipment.every(text)||!obj(s.checked)||!Object.values(s.checked).every(v=>typeof v==='boolean')||!(s.settings.portions===null||Number.isFinite(s.settings.portions)&&s.settings.portions>0&&s.settings.portions<=10000))return false;
   B.validateRecipe(s.recipe);const route=steps(s.recipe,s.settings.methods,s.settings.legacyRoute);B.choiceSelection(s.recipe,s.settings.choices);legacyIngredientSelection(s.recipe,s.settings.legacyProducts||{});
   return route.length>0&&route.some(t=>t.id===s.stepId)&&s.products.every(p=>obj(p)&&text(p.name)&&typeof p.quantity==='string')&&Object.keys(s.checked).every(k=>/^\d+$/.test(k)&&Number(k)<s.products.length)
  }catch{return false}
 }
 function validTimer(t,ss){
  return obj(t)&&id(t.run)&&(t.session===null||id(t.session)&&ss.some(s=>s.run===t.session&&steps(s.recipe,s.settings.methods,s.settings.legacyRoute).some(x=>x.id===t.stepId)))&&(t.session!==null||t.stepId===null)&&text(t.slot)&&text(t.title)&&(t.initialDuration===undefined||finite(t.initialDuration)&&t.initialDuration>0&&t.initialDuration<=604800000)&&finite(t.duration)&&t.duration<=604800000&&t.duration>0&&finite(t.end)&&finite(t.remaining)&&t.remaining<=t.duration&&['running','paused','done'].includes(t.status)&&typeof t.notified==='boolean'&&Number.isSafeInteger(t.rev)&&t.rev>=0
 }
 function recover(raw){
  if(raw===undefined)return fresh();
  if(!obj(raw)||raw.schema!==1||!Number.isSafeInteger(raw.rev)||raw.rev<0||!Array.isArray(raw.sessions)||!Array.isArray(raw.timers)||!Array.isArray(raw.quarantine))throw Error('Unsupported cooking storage envelope');
  const next={schema:1,rev:raw.rev,sessions:[],timers:[],quarantine:copy(raw.quarantine)};
  for(const s of raw.sessions){if(validSession(s)&&!next.sessions.some(x=>x.run===s.run||x.recipe.id===s.recipe.id))next.sessions.push(copy(s));else next.quarantine.push({type:'session',raw:copy(s)})}
  for(const t of raw.timers){if(validTimer(t,next.sessions)&&!next.timers.some(x=>x.run===t.run||x.session===t.session&&x.slot===t.slot&&t.session!==null))next.timers.push(copy(t));else next.quarantine.push({type:'timer',raw:copy(t)})}
  return next
 }
 const left=(t,now=Date.now())=>t.status==='paused'?t.remaining:t.status==='done'?0:Math.max(0,Math.min(t.duration,t.end-now));
 const status=(t,now=Date.now())=>t.status==='running'&&left(t,now)===0?'done':t.status;


 // Android-compatible explicit legacy alternatives; do not infer options from prose.
 function legacyIngredientGroups(r){
  return B.ingredients(r).flatMap((p,i)=>{
   const name=String(p.name),q=String(p.quantity??'');
   if(Array.isArray(p.choiceOptions))return [{id:'authored-'+p.choiceGroupId,title:'На выбор',index:i,mode:'one',options:p.choiceOptions.map(o=>({...o,id:o.name}))}];
   if(/\(один вариант\)\s*$/iu.test(q)&&!/по вкусу/iu.test(q)){
    const parts=name.split(/\s+или\s+/iu).map(x=>x.trim()).filter(Boolean);
    if(parts.length>=2&&new Set(parts.map(x=>x.toLocaleLowerCase('ru'))).size===parts.length)return [{id:'legacy-'+i,title:'Выберите продукт',index:i,mode:'one',options:parts.map((n,j)=>({id:String(j),name:n[0].toLocaleUpperCase('ru')+n.slice(1)}))}]
   }
   if(B.optionalIngredient(p))return [{id:'legacy-'+i,title:'Дополнительный продукт',index:i,mode:'optional',options:[{id:'include',name:B.optionalName(name)}]}];
   return []
  })
 }
 function legacyIngredientSelection(r,saved={}){
  if(!obj(saved))throw Error('Некорректный выбор продукта');
  const groups=legacyIngredientGroups(r),out={};
  for(const [k,value] of Object.entries(saved)){const g=groups.find(g=>g.id===k);if(!g||!(value===null&&g.mode==='optional'||g.options.some(o=>o.id===value)))throw Error('Некорректный вариант продукта');out[k]=value}
  return out
 }
 function legacyRecipeSelection(r,saved={}){return Object.fromEntries(legacyIngredientGroups(r).map(g=>[g.id,g.options.some(o=>o.id===saved?.[g.id])?saved[g.id]:g.mode==='optional'?null:g.options[0].id]))}
 function legacyRecipeRows(r,saved={}){const sel=legacyRecipeSelection(r,saved),gs=legacyIngredientGroups(r);return B.ingredients(r).flatMap((p,i)=>{const g=gs.find(g=>g.index===i);if(!g)return [p];const o=g.options.find(o=>o.id===sel[g.id]);if(!o)return [];return [{...p,name:o.name,quantity:o.quantity??String(p.quantity).replace(/\s*\(один вариант\)\s*$/iu,''),image:o.image??(g.mode==='optional'?p.image:undefined),choiceGroupId:g.id}]})}
 function scaleSessionAmount(q,factor){if(typeof q!=='string')return String(q??'');if(/^≈\s*/u.test(q)){const raw=q.replace(/^≈\s*/u,'');return '≈ '+B.scale(raw,factor)}return B.scale(q,factor)}

 function ingredientSources(r,settings){
  const base=B.ingredients(r),sel=B.methodSelection(r,settings.methods||{}),choices=B.choiceSelection(r,settings.choices||{}),matches=e=>!e.conditions?.length||e.conditions.some(c=>Object.entries(c).every(([k,vs])=>Array.isArray(vs)&&vs.includes(sel[k])));
  const details=Array.isArray(r.ingredientDetails)&&r.ingredientDetails.length===base.length?r.ingredientDetails:null;
  const rows=[],legacy=legacyIngredientSelection(r,settings.legacyProducts||{}),legacyGroups=legacyIngredientGroups(r);
  for(const [i,p] of base.entries()){
   const d=details?.[i],detail=d?.name===p.name?d:null;
   if(!matches(p)||detail&&!matches(detail))continue;
   const q=detail?B.methodQuantity(detail,sel):null;
   let name=p.name,quantity=q?.raw??p.quantity,image=p.image;const g=legacyGroups.find(g=>g.index===i);if(g&&Object.hasOwn(legacy,g.id)){const chosen=legacy[g.id];if(chosen===null)continue;const option=g.options.find(o=>o.id===chosen);name=option.name;if(g.mode==='one'){quantity=option.quantity??String(quantity).replace(/\s*\(один вариант\)\s*$/iu,'').trim();image=option.image}}rows.push({...p,name,quantity,scalable:q?.scalable!==false,group:p.group||'Ингредиенты',image})
  }
  for(const g of B.choiceGroups(r)){const o=g.options.find(o=>o.id===choices[g.id]);if(o)rows.push({...o,scalable:true})}
  return rows
 }
 function sessionProducts(r,settings){
  const factor=r.basePortions>0&&settings.portions>0?settings.portions/r.basePortions:1;
  return ingredientSources(r,settings).map(p=>({name:p.name,quantity:String(p.scalable===false?p.quantity:scaleSessionAmount(p.quantity,factor)),group:p.group||'Ингредиенты',...(typeof p.iconKey==='string'?{iconKey:p.iconKey}:{}),...(B.productImagePath(r.id,p.image)?{image:p.image}:{})}))
 }
 // Legacy snapshots already hold final amounts. Recover labels only, never calculate quantities again.
 function quickIngredients(s){
  const rows=ingredientSources(s.recipe,s.settings),used=new Set();
  return s.products.map(p=>{
   const index=rows.findIndex((r,i)=>!used.has(i)&&r.name===p.name);
   if(index>=0)used.add(index);
   const meta=rows[index];
   return {name:p.name,quantity:p.quantity,group:p.group??meta?.group??'Ингредиенты',iconKey:p.iconKey??meta?.iconKey??null,...(B.productImagePath(s.recipe.id,p.image??meta?.image)?{image:p.image??meta.image}:{})}
  })
 }

 function newSession(recipe,settings,version,run,now){
  B.validateRecipe(recipe);
  const methods=B.methodSelection(recipe,settings.methods||{}),choices=B.choiceSelection(recipe,settings.choices||{}),legacyRoute=settings.legacyRoute??legacyRoutes(recipe)[0]?.id??null,route=steps(recipe,methods,legacyRoute);
  if(!route.length)throw Error('У рецепта нет доступных шагов');
  const portions=settings.portions??(recipe.basePortions>0?recipe.basePortions:null);
  const legacyProducts=legacyIngredientSelection(recipe,settings.legacyProducts||{}),products=sessionProducts(recipe,{methods,choices,portions,legacyProducts});
  const equipment=[...new Set([...B.methodProjection(recipe,methods).equipment,...(settings.equipment||[])])];
  const s={run,recipe:copy(recipe),version,created:now,updated:now,stepId:route.some(t=>t.id===settings.stepId)?settings.stepId:route[0].id,settings:{portions,methods:copy(methods),choices:copy(choices),legacyProducts:copy(legacyProducts),equipment,legacyRoute},products,checked:{}};
  if(!validSession(s))throw Error('Некорректная сессия приготовления');return s
 }
 function reduce(state,c,now){
  const n=copy(state),s=n.sessions.find(x=>x.run===c.session),t=n.timers.find(x=>x.run===c.run);let result=null,changed=false;
  const fail=reason=>({state,result:{ok:false,reason}});
  const touch=()=>{changed=true;if(s)s.updated=now};
  switch(c.type){
   case 'start': {
    if(!validSession(c.value))return fail('invalid-session');
    const old=n.sessions.find(x=>x.recipe.id===c.value.recipe.id);
    if(old)return {state,result:{ok:true,run:old.run}};
    n.sessions.push(copy(c.value));changed=true;result={run:c.value.run};break
   }
   case 'step': {
    if(!s||s.stepId!==c.from)return fail('stale-step');
    const route=steps(s.recipe,s.settings.methods,s.settings.legacyRoute),i=route.findIndex(x=>x.id===c.to);
    if(i<0||Math.abs(i-route.findIndex(x=>x.id===c.from))!==1)return fail('invalid-step');
    const active=n.timers.filter(t=>t.session===s.run&&t.stepId===s.stepId);
    if(active.length&&!['keep','stop'].includes(c.decision))return fail('timer-decision');
    if(c.decision==='stop')n.timers=n.timers.filter(t=>!active.some(x=>x.run===t.run));
    s.stepId=c.to;touch();break
   }
   case 'product':
    if(!s||!Number.isInteger(c.index)||c.index<0||c.index>=s.products.length||typeof c.checked!=='boolean')return fail('invalid-product');
    s.checked[c.index]=c.checked;touch();break;
   case 'finish':
    if(!s)return fail('stale-session');
    n.sessions=n.sessions.filter(x=>x.run!==s.run);n.timers=n.timers.filter(x=>x.session!==s.run);changed=true;break;
   case 'timer': {
    const v=c.value;
    if(!validTimer(v,n.sessions)||v.status!=='running'||v.rev!==0||v.notified)return fail('invalid-timer');
    if(v.session!==null&&(!s||s.run!==v.session||s.stepId!==v.stepId))return fail('stale-step');
    const old=n.timers.find(t=>t.run===v.run||v.session!==null&&t.session===v.session&&t.slot===v.slot);
    if(old)return {state,result:{ok:true,run:old.run}};
    n.timers.push(copy(v));touch();result={run:v.run};break
   }
   case 'timer-time': {
    if(!t||t.rev!==c.rev)return fail('stale-timer');
    const initial=t.initialDuration??t.duration,phase=status(t,now);
    if(!['set','add','reset','restart'].includes(c.mode))return fail('invalid-time');
    const amount=c.mode==='reset'||c.mode==='restart'?initial:c.ms;
    if(!Number.isSafeInteger(amount)||amount<1000||amount>604800000)return fail('invalid-time');
    const remaining=c.mode==='add'?left(t,now)+amount:amount;
    if(remaining>604800000)return fail('invalid-time');
    t.initialDuration=initial;t.duration=Math.max(initial,remaining);t.remaining=remaining;
    const paused=c.mode==='reset'||(c.mode==='set'||c.mode==='add')&&phase==='paused';
    t.status=paused?'paused':'running';t.end=now+remaining;t.notified=false;t.rev++;changed=true;break
   }
   case 'pause': case 'resume': case 'ack': case 'stop':
    if(!t||t.rev!==c.rev)return fail('stale-timer');
    if(c.type==='pause'){if(status(t,now)!=='running')return fail('not-running');t.remaining=left(t,now);t.status='paused';t.rev++}
    if(c.type==='resume'){if(t.status!=='paused')return fail('not-paused');t.end=now+t.remaining;t.status='running';t.rev++}
    if(c.type==='ack'&&status(t,now)!=='done')return fail('not-done');
    if(c.type==='stop'||c.type==='ack')n.timers=n.timers.filter(x=>x.run!==t.run);
    changed=true;break;
   case 'claim': {
    const claimed=n.timers.filter(t=>status(t,now)==='done'&&!t.notified);
    for(const t of claimed){t.status='done';t.remaining=0;t.notified=true;/* no rev change: acknowledgement remains valid */}
    changed=claimed.length>0;result={claimed:claimed.map(t=>({run:t.run,title:t.title}))};break
   }
   default:return fail('unknown-command')
  }
  if(changed)n.rev++;
  return {state:changed?n:state,result:{ok:true,...result}}
 }
 function createStore({idb=root.indexedDB,name='gnome-chef-cooking-v1',now=()=>Date.now(),fault=()=>{}}={}){
  let db=null,scope='guest',epoch=0,state=fresh(),mode='loading',queue=Promise.resolve(),problem=null;
  const temp=new Map();
  function open(){return new Promise((resolve,reject)=>{if(!idb)return reject(Error('IndexedDB unavailable'));const q=idb.open(name,1);q.onupgradeneeded=()=>q.result.createObjectStore('owners');q.onerror=()=>reject(q.error);q.onblocked=()=>reject(Error('Cooking DB blocked'));q.onsuccess=()=>{db=q.result;db.onversionchange=()=>{db.close();db=null;mode='readonly'};resolve()}})}
  function tx(who,command){
   return new Promise((resolve,reject)=>{
    let t,output,err;try{t=db.transaction('owners',command?'readwrite':'readonly')}catch(e){reject(e);return}
    const os=t.objectStore('owners'),q=os.get(who);
    t.oncomplete=()=>resolve(output);t.onabort=()=>reject(err||t.error||Error('transaction aborted'));t.onerror=()=>{};
    q.onsuccess=()=>{try{const old=recover(q.result);if(command?.type==='__replace'){
      if(old.rev!==command.expected)output={state:old,result:{ok:false,reason:'stale-revision'}};
      else {const next=recover({...command.state,rev:old.rev+1});if(next.quarantine.length!==old.quarantine.length)throw Error('Invalid replacement');output={state:next,result:{ok:true}}}
     }else output=command?reduce(old,command,now()):{state:old,result:{ok:true}};if(command&&output.state.rev!==old.rev){os.put(output.state,who);fault('before-commit')}}catch(e){err=e;try{t.abort()}catch{}}}
   })
  }
  function enqueue(fn){const p=queue.then(fn);queue=p.catch(()=>{});return p}
  async function init(){try{await open();mode='ready';state=(await tx(scope,null)).state}catch(e){problem=e;if(db){db.close();db=null;mode='readonly'}else mode='temporary'}return mode}
  function refresh(){const who=scope,g=epoch;return enqueue(async()=>{if(g!==epoch)return false;try{if(mode==='ready'){const n=await tx(who,null);if(g===epoch)state=n.state;return g===epoch}return mode==='temporary'}catch(e){problem=e;return false}})}
  function change(c,expected=scope){const who=scope,g=epoch,command=copy(c);return enqueue(async()=>{
   if(expected!==who||g!==epoch)return {ok:false,reason:'owner-changed'};
   try{
    let out;if(mode==='ready')out=await tx(who,command);else if(mode==='temporary'){out=reduce(temp.get(who)||fresh(),command,now());temp.set(who,out.state)}else return {ok:false,reason:'storage-readonly'};
    if(g!==epoch)return {ok:false,reason:'owner-changed'};state=out.state;return out.result
   }catch(e){problem=e;return {ok:false,reason:'storage-error'}}
  })}
  function switchOwner(account){const who=owner(account);if(!who)return Promise.resolve(false);epoch++;scope=who;state=fresh();const g=epoch;return enqueue(async()=>{if(g!==epoch)return false;try{if(mode==='ready'){const next=await tx(who,null);if(g===epoch)state=next.state}else if(mode==='temporary')state=copy(temp.get(who)||fresh());else return false;return g===epoch}catch(e){problem=e;return false}})}
  async function readOwner(account){const who=owner(account);if(!who||mode!=='ready')throw Error('Хранилище недоступно.');return enqueue(async()=>copy((await tx(who,null)).state))}
  return {init,refresh,change,readOwner,replace:(state,expected)=>change({type:'__replace',state,expected},scope),switchOwner,snapshot:()=>copy(state),get scope(){return scope},get mode(){return mode},get problem(){return problem},close(){db?.close();db=null;mode='readonly'}}
 }
 root.ChefCooking={createStore,reduce,recover,fresh,newSession,quickIngredients,legacyIngredientGroups,legacyIngredientSelection,legacyRecipeSelection,legacyRecipeRows,validSession,validTimer,steps,legacyRoutes,routeTime,advice,left,status,owner};
 if(typeof module!=='undefined')module.exports=root.ChefCooking;
})(globalThis);
