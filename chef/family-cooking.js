'use strict';
// Private recipe bytes never enter the cookbook, service worker cache or cooking database.
(function(root){
 const B=typeof module!=='undefined'?require('./book.js'):root.ChefBook;
 const C=typeof module!=='undefined'?require('./cooking.js'):root.ChefCooking;
 const P=typeof module!=='undefined'?require('./personal-recipe.js'):root.ChefPersonal;
 const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
 const ref=x=>!!x&&uuid(x.family)&&uuid(x.id);
 const key=x=>x.family+':'+x.id;
 const numeric=x=>281474976710656+parseInt(x.id.replaceAll('-','').slice(0,12),16);
 const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
 const copy=x=>JSON.parse(JSON.stringify(x));
 function normalize(row,family){
  if(!ref({family,id:row?.id})||!object(row.recipe))throw Error('Рецепт недоступен.');
  const r={...copy(row.recipe),id:numeric({id:row.id}),personal:true,familyRef:{family,id:row.id}};
  if(r.ingredientChoices)r.ingredientChoices.recipeId=r.id;
  if(!P.valid(r))throw Error('Фотографии рецепта несовместимы.');
  B.validateRecipe(r);return r
 }
 function validSettings(s){return object(s)&&object(s.methods)&&object(s.choices)&&object(s.legacyProducts)&&
  (s.portions===null||Number.isInteger(s.portions)&&s.portions>0&&s.portions<=10000)&&
  (s.legacyRoute===null||typeof s.legacyRoute==='string')&&Array.isArray(s.equipment)&&s.equipment.length<=20&&s.equipment.every(x=>typeof x==='string'&&x.length<=200)}
 const time=n=>Number.isFinite(n)&&n>=0;
 function validProgress(p){return object(p)&&uuid(p.run)&&ref(p.ref)&&/^[a-f0-9]{64}$/.test(p.version)&&
  typeof p.stepId==='string'&&p.stepId.length<=128&&time(p.created)&&time(p.updated)&&validSettings(p.settings)&&
  object(p.checked)&&Object.entries(p.checked).every(([k,v])=>/^\d+$/.test(k)&&typeof v==='boolean')&&
  Array.isArray(p.timers)&&p.timers.length<=200&&p.timers.every(t=>object(t)&&uuid(t.run)&&t.session===p.run&&
   typeof t.stepId==='string'&&typeof t.slot==='string'&&t.slot.length<=200&&time(t.duration)&&t.duration>0&&time(t.end)&&time(t.remaining)&&t.remaining<=t.duration&&
   ['running','paused','done'].includes(t.status)&&typeof t.notified==='boolean'&&Number.isSafeInteger(t.rev)&&t.rev>=0)}
 function validData(d){return object(d)&&Array.isArray(d.progress)&&d.progress.length<=200&&d.progress.every(validProgress)&&
  new Set(d.progress.map(p=>p.run)).size===d.progress.length&&['plan','shopping'].every(k=>Array.isArray(d[k])&&d[k].length<=500&&d[k].every(x=>
   object(x)&&uuid(x.uid)&&ref(x.ref)&&Number.isInteger(x.portions)&&x.portions>0&&x.portions<=10000&&object(x.products)&&object(x.products.wire)&&object(x.products.legacy)&&
   (k==='shopping'?typeof x.source==='string'&&x.source.length<=200&&object(x.checked)&&Object.values(x.checked).every(v=>typeof v==='boolean'):true)&&
   (k==='plan'?/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&Number.isInteger(x.meal)&&x.meal>=0&&x.meal<10:true)))}
 function pack(s,timers){
  const r=s.recipe.familyRef;if(!ref(r))throw Error('Нет ссылки на семейный рецепт.');
  const p={run:s.run,ref:copy(r),version:s.version,created:s.created,updated:s.updated,stepId:s.stepId,settings:copy(s.settings),checked:copy(s.checked),
   timers:timers.filter(t=>t.session===s.run).map(({title,...t})=>copy(t))};
  if(!validProgress(p))throw Error('Некорректный прогресс.');return p
 }
 function restore(p,r,version){
  if(!validProgress(p)||key(p.ref)!==key(r.familyRef)||p.version!==version)throw Error('Рецепт изменился. Начните приготовление заново.');
  const s=C.newSession(r,p.settings,p.version,p.run,p.created);s.stepId=p.stepId;s.updated=p.updated;s.checked=copy(p.checked);
  const timers=p.timers.map(t=>{
   const step=C.steps(r,s.settings.methods,s.settings.legacyRoute).find(x=>x.id===t.stepId);
   const index=Number(t.slot.slice(t.slot.lastIndexOf(':')+1)),definition=step?.timers?.[index];
   return {...t,title:definition?.label||step?.title||'Таймер'}
  });
  if(!C.validSession(s)||!timers.every(t=>C.validTimer(t,[s])))throw Error('Прогресс несовместим с рецептом.');
  return {s,timers}
 }
 root.ChefFamilyCooking={uuid,ref,key,numeric,normalize,validData,validProgress,pack,restore};
 if(typeof module!=='undefined')module.exports=root.ChefFamilyCooking;
})(globalThis);
