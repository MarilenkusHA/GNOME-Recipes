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
