'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const f=JSON.parse(fs.readFileSync(process.env.CHEF18_FIXTURE,'utf8'));
assert.equal(new URL(f.base).hostname,'127.0.0.1');
async function rpc(user,name,body){
 const res=await fetch(f.base+'/rpc/chef_personal_sync_'+name,{method:'POST',headers:{Authorization:'Bearer '+f.users[user].token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 return {status:res.status,data:await res.json()}
}
test('real isolated RPC enforces owner, CAS, idempotency and tombstones',{timeout:30000},async()=>{
 let ready=false;for(let i=0;i<30;i++){const r=await rpc('a','pull',{p_after:''});if(r.status===200){ready=true;break}await new Promise(r=>setTimeout(r,500))}assert.ok(ready);
 const op={p_id:crypto.randomUUID(),p_key:'note:99',p_expected:0,p_deleted:false,p_value:'Личная заметка'};
 const first=await rpc('a','push',op);assert.equal(first.data.status,'ok');assert.equal(first.data.record.rev,1);
 assert.deepEqual((await rpc('a','push',op)).data,first.data);
 assert.ok((await rpc('a','push',{...op,p_value:'Другое'})).status>=400);
 assert.deepEqual((await rpc('outsider','pull',{p_after:''})).data,[]);
 const conflict=await rpc('a','push',{...op,p_id:crypto.randomUUID(),p_value:'Конфликт'});assert.equal(conflict.data.status,'conflict');
 const deleted=await rpc('a','push',{...op,p_id:crypto.randomUUID(),p_expected:1,p_deleted:true,p_value:null});assert.equal(deleted.data.record.rev,2);
 assert.equal((await rpc('a','pull',{p_after:''})).data[0].deleted,true);
 const anonymous=await fetch(f.base+'/rpc/chef_personal_sync_pull',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.ok(anonymous.status>=400);
});

test('production gate rejects unknown keys, invalid envelopes and embedded family content',async()=>{
 const push=(p_key,p_value)=>rpc('b','push',{p_id:crypto.randomUUID(),p_key,p_expected:0,p_deleted:false,p_value});
 for(const [key,value] of [
  ['arbitrary','value'],['note:3',{text:'not a note'}],['note:3','x'.repeat(10001)],
  ['ingredients:3',{0:'truthy'}],['favorites',[3]],['plan',[{id:'3',title:'Soup'}]],
  ['shopping',[{title:'Milk',checked:0}]],['products:3',{legacy:{},wire:{constructor:'x'}}],
  ['recipe:1000000002',{id:1000000001,personal:true,title:'wrong ID'}],
  ['recipe:1000000002',{id:1000000002,personal:true,title:'Family',familyRef:{id:'shared'}}],
  ['family-data',{plan:[],shopping:[],progress:[{ref:{family:f.users.a.id,id:f.users.b.id},settings:{wrapper:{recipe:{title:'not a reference'}}}}]}],
 ]) assert.ok((await push(key,value)).status>=400,key);
 assert.deepEqual((await rpc('b','pull',{p_after:''})).data,[]);
 const ref={family:f.users.a.id,id:f.users.b.id};
 const accepted=await push('family-data',{plan:[{uid:crypto.randomUUID(),ref,portions:1,products:{legacy:{},wire:{}},date:'2026-12-17',meal:0}],progress:[],shopping:[]});
 assert.equal(accepted.data.status,'ok');
 assert.equal((await push('ingredients:3',{0:true})).data.status,'ok');
});

test('expired receipt cannot roll back a newer edit, and oversized writes are atomic',async()=>{
 const {execFileSync}=require('node:child_process');
 const op={p_id:crypto.randomUUID(),p_key:'note:711',p_expected:0,p_deleted:false,p_value:'old'};
 assert.equal((await rpc('b','push',op)).data.status,'ok');
 const newer={...op,p_id:crypto.randomUUID(),p_expected:1,p_value:'new'};
 assert.equal((await rpc('b','push',newer)).data.status,'ok');
 // Only the disposable PostgreSQL fixture is accepted by the shell runner.
 assert.equal(process.env.PGHOST,'127.0.0.1');
 execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-c',"UPDATE chef_sync_private.receipts SET created_at=now()-interval '31 days' WHERE operation_id='"+op.p_id+"'"]);
 const old=await rpc('b','push',op);
 assert.equal(old.data.status,'conflict');assert.equal(old.data.record.value,'new');
 assert.ok((await rpc('b','push',{...op,p_key:'recipe:1000000002',p_id:crypto.randomUUID(),p_value:{id:1000000002,personal:true,title:'large',notes:'x'.repeat(2000000)}})).status>=400);
 assert.ok(!(await rpc('b','pull',{p_after:''})).data.some(r=>r.key==='recipe:1000000002'));
});

test('revoked session is refused while a second session of the same owner remains valid',async()=>{
 const user=f.users.outsider,{execFileSync}=require('node:child_process');
 assert.equal(process.env.PGHOST,'127.0.0.1');
 assert.equal((await rpc('outsider','pull',{p_after:''})).status,200);
 execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-c',"DELETE FROM auth.sessions WHERE id='"+user.session+"'"]);
 assert.equal((await rpc('outsider','pull',{p_after:''})).status,403);
 const ok=await fetch(f.base+'/rpc/chef_personal_sync_pull',{method:'POST',headers:{Authorization:'Bearer '+user.secondToken,'Content-Type':'application/json'},body:'{}'});
 assert.equal(ok.status,200);assert.deepEqual(await ok.json(),[]);
});
