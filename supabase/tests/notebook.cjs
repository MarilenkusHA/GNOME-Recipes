const assert=require('node:assert/strict');
const key=process.env.ANON_KEY;assert(key);
const db=new (require('pg').Client)('postgres://postgres:postgres@127.0.0.1:54322/postgres');
async function req(path,token,body){return fetch('http://127.0.0.1:54321/'+path,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});}
async function account(){const r=await req('auth/v1/signup',key,{email:crypto.randomUUID()+'@example.com',password:crypto.randomUUID()});assert.equal(r.status,200);const a=await r.json();assert(a.access_token);return a;}
async function rpc(a,name,data={},status=200){const r=await req('rest/v1/rpc/chef_'+name,a.access_token,data);assert.equal(r.status,status,name+' '+(await r.clone().text()).slice(0,200));return r.json();}
(async()=>{const owner=await account(),author=await account(),stranger=await account();await db.connect();try{
 await db.query('set role authenticated');
 await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:owner.user.id})]);
 const family=(await db.query("select public.chef_create_family('Notebook test') as id")).rows[0].id;
 const invite=(await db.query("select public.chef_invite($1,$2) as token",[family,author.user.email])).rows[0].token;
 await db.query('reset role');assert.equal(await rpc(author,'join',{p_token:invite}),family);
 const legacy=await rpc(owner,'write_note',{p_family:family,p_title:'Legacy',p_body:'Unchanged free text'});
 const id=crypto.randomUUID(),data={p_family:family,p_id:id,p_expected_updated:null,p_title:'Notebook dish',p_ingredients:'Flour 100 g',p_preparation:'Mix',p_photo:''};
 assert.equal(await rpc(author,'notebook_save',data),true);
 assert.equal(await rpc(author,'notebook_save',data),true);
 await rpc(stranger,'notebook_page',{p_family:family},403);
 await rpc(stranger,'notebook_contents',{p_family:family},403);
 await rpc(stranger,'notebook_save',{...data,p_id:crypto.randomUUID()},403);
 let r=await rpc(owner,'notebook_page',{p_family:family,p_id:id,p_kind:'note'});assert.equal(r.total,2);assert.equal(r.item.mine,false);assert.equal(r.item.ingredients,'Flour 100 g');
 assert.equal((await rpc(owner,'notebook_page',{p_family:family,p_id:legacy,p_kind:'note'})).item.body,'Unchanged free text');
 assert.equal((await rpc(owner,'notebook_contents',{p_family:family,p_search:'flour'})).total,1);
 assert.equal((await rpc(owner,'notebook_contents',{p_family:family})).items.length,2);
 assert.equal(await rpc(owner,'notebook_save',{...data,p_expected_updated:r.item.updated_at,p_title:'Forbidden edit'}),false);
 assert.equal(await rpc(author,'notebook_save',{...data,p_expected_updated:r.item.updated_at,p_title:'Updated dish'}),true);
 assert.equal(await rpc(author,'notebook_save',{...data,p_expected_updated:r.item.updated_at,p_title:'Stale edit'}),false);
 r=await rpc(author,'notebook_page',{p_family:family,p_id:id,p_kind:'note'});assert.equal(r.item.mine,true);assert.equal(r.item.title,'Updated dish');
 await rpc(author,'notebook_save',{...data,p_id:crypto.randomUUID(),p_photo:'notjpeg'},400);
 assert.equal((await rpc(author,'own_notes',{p_family:family,p_id:id}))[0].ingredients,'Flour 100 g');
 assert.equal(await rpc(owner,'delete_own_note',{p_family:family,p_id:id}),false);
 assert.equal(await rpc(author,'delete_own_note',{p_family:family,p_id:id}),true);
 assert.equal((await rpc(owner,'notebook_page',{p_family:family,p_index:200})).item.id,legacy);
 for(const name of ['notebook_page','notebook_contents','notebook_save']){
 const p=name==='notebook_save'?data:{p_family:family};const res=await req('rest/v1/rpc/chef_'+name,key,p);assert([401,403].includes(res.status));}
 const removed=await req('rest/v1/rpc/chef_remove_member',owner.access_token,{p_family:family,p_user:author.user.id});
 assert.equal(removed.status,204,'remove_member returns void');
 assert.equal(await removed.text(),'');
 await rpc(author,'notebook_page',{p_family:family},403);
 await rpc(author,'notebook_contents',{p_family:family},403);
 await rpc(author,'notebook_save',{...data,p_id:crypto.randomUUID()},403);
 console.log('PASS family notebook: membership, legacy text, search, one-page reads, idempotent creation, author-only edit/delete, stale writes and revocation');
 }finally{await db.end();}})().catch(e=>{console.error(e);process.exit(1);});
