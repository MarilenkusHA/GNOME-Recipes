const assert=require('node:assert/strict');
const key=process.env.ANON_KEY;assert(key);
const db=new (require('pg').Client)('postgres://postgres:postgres@127.0.0.1:54322/postgres');
async function req(path,token,body){
 return fetch('http://127.0.0.1:54321/'+path,{method:body?'POST':'GET',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
}
async function account(){
 const r=await req('auth/v1/signup',key,{email:crypto.randomUUID()+'@example.com',password:crypto.randomUUID()});
 assert.equal(r.status,200);const a=await r.json();assert(a.access_token);return a;
}
async function rpc(a,name,body={},status=200){
 const r=await req('rest/v1/rpc/chef_workshop_'+name,a.access_token,body);
 assert.equal(r.status,status,name+' '+(await r.clone().text()).slice(0,200));return r.json();
}
(async()=>{
 const a=await account(),b=await account(),editor=await account();
 await db.connect();
 try{
  await db.query('insert into chef_private.workshop_editors(user_id) values($1)',[editor.user.id]);
  const data={title:'Synthetic dish',ingredients:'Flour 100 g',preparation:'Mix',visibility:'public',editorial_consent:true,public_consent:true};
  const id=crypto.randomUUID();
  await rpc(a,'submit',{p_request:id,p_data:{...data,public_consent:false}},400);
  await rpc(a,'submit',{p_request:id,p_data:{...data,editorial_consent:false}},400);
  await rpc(a,'submit',{p_request:id,p_data:{...data,visibility:'family',public_consent:false}},403);
  const x=await rpc(a,'submit',{p_request:id,p_data:data});assert.equal(x.status,'received');
  assert.equal((await rpc(a,'submit',{p_request:id,p_data:data})).id,x.id);
  await rpc(a,'submit',{p_request:id,p_data:{...data,title:'Changed'}},400);
  assert.equal((await rpc(a,'mine')).active,1);
  assert.equal((await rpc(a,'mine',{p_id:x.id})).items[0].ingredients,'Flour 100 g');
  assert.deepEqual((await rpc(b,'mine',{p_id:x.id})).items,[]);
  await rpc(b,'queue',{},403);await rpc(b,'review',{p_id:x.id,p_status:'review'},403);
  assert((await rpc(editor,'queue')).some(s=>s.id===x.id));
  assert.equal(await rpc(editor,'review',{p_id:x.id,p_status:'needs_info',p_message:'Please clarify'}),true);
  assert.equal((await rpc(a,'mine')).items[0].editor_message,'Please clarify');
  await rpc(editor,'review',{p_id:x.id,p_status:'published'},400);
  assert.equal(await rpc(editor,'review',{p_id:x.id,p_status:'rejected'}),true);
  assert.equal((await rpc(a,'mine')).active,0);
  await db.query('set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:a.user.id})]);
  const family=(await db.query("select public.chef_create_family('Workshop test') as id")).rows[0].id;
  await db.query('reset role');
  const y=await rpc(a,'submit',{p_request:crypto.randomUUID(),p_data:{...data,visibility:'family',public_consent:false}});
  assert.equal(y.status,'received');
  assert.equal((await db.query('select family_id from chef_private.workshop_submissions where id=$1',[y.id])).rows[0].family_id,family);
  assert.deepEqual((await rpc(b,'mine',{p_id:y.id})).items,[]);
  for(const name of ['mine','queue','review','submit']){
   const params=name==='review'?{p_id:x.id,p_status:'review'}:name==='submit'?{p_request:id,p_data:data}:{};
   const r=await req('rest/v1/rpc/chef_workshop_'+name,key,params);assert([401,403].includes(r.status));
  }
  for(const table of ['workshop_submissions','workshop_editors'])assert.equal((await req('rest/v1/'+table,a.access_token)).status,404);
  console.log('PASS workshop consent, family binding, idempotency, author isolation, editor roles, status count, publication denial');
 }finally{await db.end();}
})().catch(e=>{console.error(e);process.exit(1);});
