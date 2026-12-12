const assert=require('node:assert/strict');
const key=process.env.ANON_KEY;assert(key);
const db=new (require('pg').Client)('postgres://postgres:postgres@127.0.0.1:54322/postgres');
async function req(path,token,body){return fetch('http://127.0.0.1:54321/'+path,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});}
async function account(){const r=await req('auth/v1/signup',key,{email:crypto.randomUUID()+'@example.com',password:crypto.randomUUID()});assert.equal(r.status,200);const a=await r.json();assert(a.access_token);return a;}
async function rpc(a,name,data={},status=200){const r=await req('rest/v1/rpc/chef_workshop_'+name,a.access_token,data);assert.equal(r.status,status,name+' '+(await r.clone().text()).slice(0,160));return r.json();}
(async()=>{const author=await account(),editor=await account(),other=await account();await db.connect();try{
 await db.query('insert into chef_private.workshop_editors(user_id) values($1)',[editor.user.id]);
 const data={title:'Synthetic panel dish',ingredients:'Flour 100 g',preparation:'Mix',visibility:'public',editorial_consent:true,public_consent:true};
 const {id}=await rpc(author,'submit',{p_request:crypto.randomUUID(),p_data:data});
 await rpc(other,'panel',{},403);await rpc(author,'panel',{p_id:id},403);
 const anon=await req('rest/v1/rpc/chef_workshop_panel',key,{});assert([401,403].includes(anon.status));
 const queue=await rpc(editor,'panel');assert(queue.items.some(x=>x.id===id));assert.equal(queue.items.find(x=>x.id===id).ingredients,null);
 const detail=async()=> (await rpc(editor,'panel',{p_id:id})).items[0];
 let item=await detail();assert.equal(item.ingredients,'Flour 100 g');assert.equal(item.stage,'received');
 const action=(a,act,extra={},status=200)=>rpc(a,'panel_action',{p_id:id,p_expected_updated:item.updated_at,p_action:act,...extra},status);
 await action(other,'begin',{},403);assert.equal(await action(editor,'begin'),true);
 assert.equal(await action(editor,'save_draft',{p_draft:'stale'}),false);
 item=await detail();assert.equal(item.stage,'review');
 assert.equal(await action(editor,'save_draft',{p_draft:'Reviewed recipe'}),true);
 item=await detail();assert.equal(item.draft,'Reviewed recipe');assert.equal(item.preparation,'Mix');
 assert.equal(await action(editor,'mark_ready',{p_draft:item.draft}),true);
 item=await detail();assert.equal(item.stage,'ready');assert.equal(item.status,'review');
 assert((await rpc(editor,'panel',{p_stage:'ready'})).items.some(x=>x.id===id));
 assert.equal((await rpc(author,'mine')).active,1);
 await action(editor,'publish',{},400);
 assert.equal(await action(editor,'needs_info',{p_message:'Please clarify'}),true);
 item=await detail();assert.equal(item.stage,'needs_info');assert.equal((await rpc(author,'mine',{p_id:id})).items[0].editor_message,'Please clarify');
 assert.equal(await action(editor,'reject',{p_message:'Synthetic refusal'}),true);
 item=await detail();assert.equal(item.stage,'completed');assert.equal(item.events.length,5);assert.equal((await rpc(author,'mine')).active,0);
 assert((await rpc(editor,'panel',{p_stage:'completed'})).items.some(x=>x.id===id));
 assert.equal(await action(editor,'begin'),false);
 assert.deepEqual((await rpc(other,'mine',{p_id:id})).items,[]);
 console.log('PASS desktop stages, editor isolation, source preservation, draft and stale-write protection, completed history and publication denial');
}finally{await db.end();}})().catch(e=>{console.error(e);process.exit(1);});
