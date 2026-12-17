'use strict';
// Converts local stores to independent sync records. Family content stays in the
// authenticated family API; only opaque family references and progress are copied.
(function(root){
 const S=typeof module!=='undefined'?require('./storage.js'):root.ChefStore;
 const C=typeof module!=='undefined'?require('./cooking.js'):root.ChefCooking;
 const F=typeof module!=='undefined'?require('./family-cooking.js'):root.ChefFamilyCooking;
 const X=typeof module!=='undefined'?require('./personal-sync.js'):root.ChefPersonalSync;
 const copy=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
 const simple=['favorites','plan','shopping','family-data'];
 const empty=k=>k==='family-data'?{progress:[],plan:[],shopping:[]}:k==='favorites'||k==='plan'||k==='shopping'?[]:k.startsWith('recipe-note:')?'':k.startsWith('recipe-products:')?{legacy:{},wire:{}}:{};
 function encode(data,cook){
  const out={};
  for(const k of simple)if(data[k]!==undefined&&!X.equal(data[k],empty(k)))out[k]=copy(data[k]);
  for(const r of data['personal-recipes']||[])out['recipe:'+r.id]=copy(r);
  for(const [k,v] of Object.entries(data)){
   if(k.startsWith('recipe-note:')&&v)out['note:'+k.slice(12)]=v;
   if(k.startsWith('recipe-products:')&&!X.equal(v,empty(k)))out['products:'+k.slice(16)]=copy(v);
   if(k.startsWith('ingredients:')&&Object.keys(v).length)out['ingredients:'+k.slice(12)]=copy(v);
   if(k.startsWith('steps:')&&Object.keys(v).length)out['steps:'+k.slice(6)]=copy(v);
  }
  for(const s of cook?.sessions||[])if(!s.recipe.familyRef){
   const timers=(cook.timers||[]).filter(t=>t.session===s.run);
   out['cook:'+s.run]={session:copy(s),timers:copy(timers)}
  }
  for(const t of cook?.timers||[])if(t.session===null)out['timer:'+t.run]=copy(t);
  return out
 }
 function localKey(k){
  if(simple.includes(k))return k;
  if(/^note:(?:[1-9]\d*|family-[0-9a-f-]{36})$/.test(k))return 'recipe-note:'+k.slice(5);
  if(/^products:[1-9]\d*$/.test(k))return 'recipe-products:'+k.slice(9);
  if(/^ingredients:[1-9]\d*$/.test(k)||/^steps:[1-9]\d*$/.test(k))return k;
  return null
 }
 function changeData(data,k,value){
  if(/^recipe:[1-9]\d*$/.test(k)){
   const id=Number(k.slice(7)),list=(data['personal-recipes']||[]).filter(r=>r.id!==id);
   if(value!==undefined){if(value.id!==id||!S.valid('personal-recipes',[value]))throw Error('Некорректный личный рецепт.');list.push(copy(value))}
   return {'personal-recipes':list}
  }
  const key=localKey(k);if(!key)throw Error('Неизвестный тип данных.');
  const v=value===undefined?empty(key):value;if(!S.valid(key,v))throw Error('Некорректные данные синхронизации.');
  return {[key]:copy(v)}
 }
 function changeCook(state,k,value){
  if(!/^(cook|timer):[0-9a-f-]{36}$/.test(k))throw Error('Некорректная готовка.');
  const next=copy(state),id=k.slice(k.indexOf(':')+1);
  if(k.startsWith('cook:')){
   next.sessions=next.sessions.filter(s=>s.run!==id);next.timers=next.timers.filter(t=>t.session!==id);
   if(value!==undefined){
    if(value.session?.run!==id||value.session?.recipe?.familyRef||!C.validSession(value.session)||!Array.isArray(value.timers)||!value.timers.every(t=>C.validTimer(t,[value.session])))throw Error('Некорректная готовка.');
    next.sessions.push(copy(value.session));next.timers.push(...copy(value.timers))
   }
  }else{
   next.timers=next.timers.filter(t=>t.run!==id);
   if(value!==undefined){if(value.run!==id||value.session!==null||!C.validTimer(value,[]))throw Error('Некорректный таймер.');next.timers.push(copy(value))}
  }
  return next
 }
 function create({store,cookStore,guard=()=>true,onApply=()=>{}}){
  async function capture(){if(!guard())throw Error('Аккаунт изменился.');return encode(store.exportData(),cookStore.snapshot())}
  async function apply(k,value,expected){
   if(!guard())return false;
   if(!await store.refresh()||!await cookStore.refresh()||!guard())return false;
   const data=store.exportData(),state=cookStore.snapshot(),current=encode(data,state)[k];
   if(!X.equal(current,expected))return false;
   try{
    let ok;
    if(k.startsWith('cook:')||k.startsWith('timer:')){
     const next=changeCook(state,k,value);ok=(await cookStore.replace(next,state.rev)).ok
    }else ok=await store.write(changeData(data,k,value));
    if(ok&&guard())onApply();return !!ok&&guard()
   }catch{return false}
  }
  async function guest(){
   if(!guard())throw Error('Аккаунт изменился.');
   const data=await store.readScope(null);
   // Guest cooking is deliberately kept on the device until separately exported.
   const guestCook=await cookStore.readOwner(null);const values=encode(data,guestCook);delete values['family-data'];return values
  }
  return {capture,apply,guest}
 }
 root.ChefPersonalSyncAdapter={encode,changeData,changeCook,create};
 if(typeof module!=='undefined')module.exports=root.ChefPersonalSyncAdapter;
})(globalThis);
