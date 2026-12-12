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
 const {access_token:t}=await signed.json();assert(t);
 for(const table of ['devices','deliveries','notes','push_attempts','book']){
  assert.equal((await request('rest/v1/'+table,t)).status,404);
 }
 for(const name of ['chef_people','chef_inbox']){
  assert([401,403].includes((await request('rest/v1/rpc/'+name,key,{})).status));
  const result=await request('rest/v1/rpc/'+name,t,{});
  assert.equal(result.status,200);assert.equal(await result.json(),null);
 }
 assert.equal((await request('rest/v1/rpc/chef_send',t,{sender_id:crypto.randomUUID()})).status,404);
 console.log('PASS Auth + PostgREST isolation');
})();
