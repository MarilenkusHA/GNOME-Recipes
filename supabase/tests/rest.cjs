const assert = require('node:assert/strict');
const key = process.env.ANON_KEY;
assert(key);
async function request(path,token,body){
 return fetch('http://127.0.0.1:54321/'+path,{method:body?'POST':'GET',
 headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},
 body:JSON.stringify(body)});
}
(async()=>{
 const signed=await request('auth/v1/signup',key,{email:crypto.randomUUID()+'@example.com',password:crypto.randomUUID()});
 assert.equal(signed.status,200);
 const {access_token:t,user}=await signed.json();assert(t);
 for(const table of ['devices','deliveries','notes','push_attempts','book']){
  assert.equal((await request('rest/v1/'+table,t)).status,404);
 }
 for(const name of ['chef_people','chef_inbox']){
  assert([401,403].includes((await request('rest/v1/rpc/'+name,key,{})).status));
  const result=await request('rest/v1/rpc/'+name,t,{});
  assert.equal(result.status,200);assert.equal(await result.json(),null);
 }
 assert.equal((await request('rest/v1/rpc/chef_send',t,{sender_id:crypto.randomUUID()})).status,404);
 const db=new (require('pg').Client)('postgres://postgres:postgres@127.0.0.1:54322/postgres');
 await db.connect();
 try {
  const owner=crypto.randomUUID();
  await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[owner,owner+'@example.invalid']);
  await db.query('set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:owner})]);
  const sql=async(q,...args)=>(await db.query('select '+q+' as v',args)).rows[0].v;
  const rpc=async(name,body={})=>{
   const r=await request('rest/v1/rpc/chef_'+name,t,body);
   assert.equal(r.status,200,name);return r.json();
  };
  const f=await sql("chef_create_family('isolated')");
  const invite=await sql('chef_invite($1,$2)',f,user.email);
  assert.equal(await rpc('join',{p_token:invite}),f);
  assert.equal((await rpc('people')).people[0].id,owner);
  assert.deepEqual(await rpc('book',{p_family:f}),[]);
  const dev=crypto.randomUUID();
  assert(await rpc('device',{p_device:dev,p_token:crypto.randomUUID()}));
  const send=()=>sql("chef_send($1,$2,'public','12',$3)",f,user.id,crypto.randomUUID());
  assert.equal(await send(),'sent');
  const item=await rpc('inbox',{p_delivery:null});
  assert.equal(item.id,'12');assert.equal(item.title,'Домашний батон на кефире');
  assert.equal((await rpc('inbox',{p_delivery:item.delivery})).delivery,item.delivery);
  assert.equal(await send(),'busy');
  assert(await rpc('ack',{p_delivery:item.delivery}));
  assert.equal(await rpc('inbox'),null);
  const note=await rpc('write_note',{p_family:f,p_title:'Test',p_body:'Synthetic'});
  assert.equal((await rpc('book',{p_family:f,p_kind:'note',p_id:note}))[0].body,'Synthetic');
  assert.equal((await sql("chef_book($1,'note',$2)",f,note))[0].body,'Synthetic');
  assert.equal(await rpc('send',{p_family:f,p_to:owner,p_kind:'note',p_id:note,p_request:crypto.randomUUID()}),'sent');
  assert.equal((await sql('chef_inbox()')).id,note);
  // Profile notes are personal even though the family notebook is shared.
  const ownerNote=await sql("chef_write_note($1,'Owner note','Owner body')",f);
  assert.deepEqual((await rpc('own_notes',{p_family:f})).map(n=>n.id),[note]);
  assert.deepEqual(await rpc('own_notes',{p_family:f,p_id:ownerNote}),[]);
  assert.equal((await rpc('own_notes',{p_family:f,p_id:note}))[0].body,'Synthetic');
  assert.equal(await rpc('delete_own_note',{p_family:f,p_id:ownerNote}),false);
  assert.equal(await sql('chef_delete_own_note($1,$2)',f,note),false);
  assert.equal(await rpc('delete_own_note',{p_family:crypto.randomUUID(),p_id:note}),false);
  for(const name of ['chef_own_notes','chef_delete_own_note']){
    assert([401,403].includes((await request('rest/v1/rpc/'+name,key,{p_family:f,p_id:note})).status));
  }
  assert.equal(await rpc('delete_own_note',{p_family:f,p_id:note}),true);
  assert.equal(await rpc('delete_own_note',{p_family:f,p_id:note}),false);
  assert.deepEqual(await rpc('own_notes',{p_family:f}),[]);
  assert.deepEqual(await rpc('book',{p_family:f,p_kind:'note',p_id:note}),[]);
  assert.equal(await sql('chef_inbox()'),null);
  const leavingNote=await rpc('write_note',{p_family:f,p_title:'Leave test',p_body:'Synthetic'});
  await sql('chef_remove_member($1,$2)',f,user.id);
  assert.equal(await rpc('delete_own_note',{p_family:f,p_id:leavingNote}),false);
  assert.deepEqual(await rpc('own_notes',{p_family:f}),[]);
  console.log('PASS own notes, foreign author denial, deletion cascade and membership revoke');
  assert.deepEqual(await rpc('book',{p_family:f}),[]);
  assert.equal(await sql('chef_inbox()'),null);
  assert(await rpc('device',{p_device:dev,p_token:null}));
  console.log('PASS Auth + PostgREST join, device, recipe 12, note, read and removal');
 } finally {await db.end();}
})();
