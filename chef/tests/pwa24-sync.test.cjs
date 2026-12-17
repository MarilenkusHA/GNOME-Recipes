'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const X=require('../personal-sync.js'),A=require('../personal-sync-adapter.js'),P=require('../personal-recipe.js'),C=require('../cooking.js');
const clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
function server(){
 const rows={},receipts={};let fail=false;
 return {rows,failOnce(){fail=true},async pull(after){return Object.values(rows).filter(r=>r.key>after).sort((a,b)=>a.key.localeCompare(b.key,'en',{caseFirst:'upper'})).slice(0,8).map(clone)},
  async push(op){
   if(receipts[op.id])return clone(receipts[op.id]);
   const old=rows[op.key],result=old?.rev!==undefined&&old.rev!==op.expected||!old&&op.expected!==0?
    {status:'conflict',record:old||null}:{status:'ok',record:X.record(op.key,op.deleted?undefined:op.value,op.expected+1)};
   if(result.status==='ok')rows[op.key]=clone(result.record);
   receipts[op.id]=clone(result);if(fail){fail=false;throw Error('response lost')}return clone(result)
  }}
}
function device(remote,initial={}){
 let local=clone(initial),state;
 const journal={get:async()=>clone(state),put:async v=>{state=clone(v)}};
 const sync=X.create({journal,transport:remote,capture:async()=>clone(local),apply:async(k,v,old)=>{
  if(!X.equal(local[k],old))return false;if(v===undefined)delete local[k];else local[k]=clone(v);return true
 },random:()=>crypto.randomUUID()});
 return {sync,get:()=>clone(local),set:(k,v)=>{if(v===undefined)delete local[k];else local[k]=clone(v)}}
}
test('two devices, offline edits, deletion, idempotent retry and explicit conflicts',async()=>{
 const srv=server(),a=device(srv),b=device(srv);
 a.set('favorites',['1']);a.set('note:1','Первая заметка');await a.sync.sync();await b.sync.sync();
 assert.deepEqual(b.get(),a.get());
 b.set('note:1','С телефона');await b.sync.sync();await a.sync.sync();assert.equal(a.get()['note:1'],'С телефона');
 a.set('note:1','Без сети');srv.failOnce();await assert.rejects(a.sync.sync());await a.sync.sync();
 assert.equal(srv.rows['note:1'].rev,3);await b.sync.sync();assert.equal(b.get()['note:1'],'Без сети');
 a.set('note:1','Изменение A');b.set('note:1','Изменение B');await a.sync.sync();
 const conflict=await b.sync.sync();assert.ok(conflict.conflicts['note:1']);
 assert.equal(b.get()['note:1'],'Изменение B');assert.ok(await b.sync.resolve('note:1','local'));
 await b.sync.sync();await a.sync.sync();assert.equal(a.get()['note:1'],'Изменение B');
 a.set('note:1',undefined);await a.sync.sync();await b.sync.sync();assert.equal(b.get()['note:1'],undefined);assert.equal(srv.rows['note:1'].deleted,true)
});
test('offline journal and guest import retain both versions',async()=>{
 const srv=server(),a=device(srv,{favorites:['1']});await a.sync.importGuest({favorites:['2'],'note:1':'Гость'});
 assert.deepEqual(a.get().favorites,['1']);assert.equal(a.get()['note:1'],'Гость');
 assert.ok((await a.sync.status()).imports.favorites);
 assert.ok(await a.sync.resolveImport('favorites','guest'));await a.sync.sync();
 assert.deepEqual(srv.rows.favorites.value,['2']);assert.equal((await a.sync.status()).archive.length,1)
});
test('adapter excludes family recipe content and round-trips personal photos and progress',()=>{
 const photo='data:image/png;base64,AAAA',r=P.build(null,1000000001,{title:'Суп',category:'Супы',difficulty:'Легко',portions:'2',minutes:'5',cover:photo,note:'',ingredients:[{name:'Вода',quantity:'1 л'}],steps:[{title:'Шаг',text:'Варить',minutes:'5',photo}]});
 const session=C.newSession(r,{},'a'.repeat(64),crypto.randomUUID(),100);
 const data=A.encode({'personal-recipes':[r],favorites:['1'],'recipe-note:1':'Заметка'},{sessions:[session,{...session,run:crypto.randomUUID(),recipe:{...r,familyRef:{family:crypto.randomUUID(),id:crypto.randomUUID()}}}],timers:[]});
 assert.ok(data['recipe:1000000001']);assert.equal(Object.keys(data).filter(k=>k.startsWith('cook:')).length,1);
 assert.equal(A.changeData({},'recipe:1000000001',data['recipe:1000000001'])['personal-recipes'][0].userPhoto,photo);
 assert.throws(()=>A.changeData({},'recipe:1000000002',r));
 assert.throws(()=>A.changeCook(C.fresh(),'cook:'+session.run,{session:{...session,recipe:{...r,familyRef:{}}},timers:[]}));
});
