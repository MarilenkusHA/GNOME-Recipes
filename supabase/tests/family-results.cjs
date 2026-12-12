const assert=require('node:assert/strict');
const key=process.env.ANON_KEY;assert(key);
const db=new (require('pg').Client)('postgres://postgres:postgres@127.0.0.1:54322/postgres');
async function req(path,token,body){return fetch('http://127.0.0.1:54321/'+path,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});}
async function account(){const r=await req('auth/v1/signup',key,{email:crypto.randomUUID()+'@example.com',password:crypto.randomUUID()});assert.equal(r.status,200);const a=await r.json();assert(a.access_token);return a;}
async function rpc(a,name,data={},status=200){const r=await req('rest/v1/rpc/chef_'+name,a.access_token,data);assert.equal(r.status,status,name+' '+(await r.clone().text()).slice(0,200));return r.json();}
const jpg=Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9','hex').toString('base64'); // synthetic marker-only fixture; not a production image
const pack={recipe:{title:'Synthetic recipe',category:'Test',minutes:15,portions:2,difficulty:'Easy',tip:'',ingredients:[{name:'Flour',quantity:'100 g'}],steps:[{title:'Mix',text:'Mix ingredients',timers:[{label:'Rest',minSeconds:60,maxSeconds:90}]}]},media:{cover:jpg,ingredients:jpg,'step-1':jpg}};
(async()=>{const owner=await account(),author=await account(),editor=await account(),other=await account();await db.connect();try{
 await db.query('insert into chef_private.workshop_editors(user_id) values($1)',[editor.user.id]);
 await db.query('set role authenticated');
 await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:owner.user.id})]);
 const family=(await db.query("select public.chef_create_family('Result test') as id")).rows[0].id;
 const invite=(await db.query("select public.chef_invite($1,$2) as token",[family,author.user.email])).rows[0].token;
 await db.query('reset role');assert.equal(await rpc(author,'join',{p_token:invite}),family);
 const data={title:'Synthetic family submission',ingredients:'Flour 100 g',preparation:'Mix',visibility:'family',editorial_consent:true,public_consent:false,credit:'Synthetic author'};
 const {id}=await rpc(author,'workshop_submit',{p_request:crypto.randomUUID(),p_data:data});
 const detail=async id=>(await rpc(editor,'workshop_panel',{p_id:id})).items[0];
 const action=async(id,a,extra={})=>{const x=await detail(id);return rpc(editor,'workshop_panel_action',{p_id:id,p_expected_updated:x.updated_at,p_action:a,...extra});};
 let item=await detail(id);let params={p_id:id,p_expected_updated:item.updated_at,p_package:pack};
 assert.equal(await rpc(editor,'workshop_publish_family',params),false);
 await rpc(author,'workshop_publish_family',params,403);
 assert.equal(await action(id,'begin'),true);
 assert.equal(await action(id,'mark_ready',{p_draft:'Reviewed synthetic draft'}),true);
 assert.equal(await rpc(editor,'workshop_publish_family',params),false);
 item=await detail(id);params={...params,p_expected_updated:item.updated_at};
 await rpc(editor,'workshop_publish_family',{...params,p_package:{...pack,media:{cover:jpg}}},400);
 await rpc(editor,'workshop_publish_family',{...params,p_package:{...pack,recipe:{...pack.recipe,public_url:'https://example.com'}}},400);
 await rpc(editor,'workshop_publish_family',{...params,p_package:{...pack,media:{...pack.media,'step-1':'https://example.com'}}},400);
 assert.equal(await rpc(editor,'workshop_publish_family',params),true);
 assert.equal(await rpc(editor,'workshop_publish_family',params),false);
 assert.equal((await detail(id)).status,'published');assert.equal((await rpc(author,'workshop_mine')).active,0);
 assert.equal((await rpc(author,'workshop_result',{p_id:id})).family,family);
 assert.equal(await rpc(other,'workshop_result',{p_id:id}),null);
 const list=await rpc(owner,'family_results',{p_family:family});assert.equal(list.length,1);assert.equal(list[0].recipe,null);assert.equal(list[0].credit,'Synthetic author');
 const full=(await rpc(author,'family_results',{p_family:family,p_id:id}))[0];assert.deepEqual(full.recipe,pack.recipe);
 assert.equal((await rpc(owner,'family_result_media',{p_family:family,p_id:id,p_slot:'step-1'})).jpeg,jpg);
 await rpc(other,'family_results',{p_family:family,p_id:id},403);
 await rpc(editor,'family_result_media',{p_family:family,p_id:id,p_slot:'cover'},403);
 for(const name of ['family_results','family_result_media','workshop_result','workshop_publish_family']){
  const body=name==='workshop_publish_family'?params:name==='workshop_result'?{p_id:id}:name==='family_results'?{p_family:family}:{p_family:family,p_id:id,p_slot:'cover'};
  const r=await req('rest/v1/rpc/chef_'+name,key,body);assert([401,403].includes(r.status));}
 const pub=(await rpc(author,'workshop_submit',{p_request:crypto.randomUUID(),p_data:{...data,visibility:'public',public_consent:true}})).id;
 assert.equal(await action(pub,'begin'),true);assert.equal(await action(pub,'mark_ready',{p_draft:'Public draft'}),true);
 assert.equal(await rpc(editor,'workshop_publish_family',{...params,p_id:pub,p_expected_updated:(await detail(pub)).updated_at}),false);
 assert.equal((await detail(pub)).status,'review');
 const legacy=(await db.query("insert into public.chef_shared_recipes(family_id,author_id,title,recipe) values($1,$2,'Previously shared',$3) returning id",[family,author.user.id,JSON.stringify({sourceMarkdown:'Synthetic shared recipe'})])).rows[0].id;
 const ownerLegacy=(await db.query("insert into public.chef_shared_recipes(family_id,author_id,title,recipe) values($1,$2,'Owner shared',$3) returning id",[family,owner.user.id,JSON.stringify({sourceMarkdown:'Owner shared recipe'})])).rows[0].id;
 const memberList=await rpc(owner,'member_recipes',{p_family:family,p_member:author.user.id});
 assert.deepEqual(memberList.map(x=>x.id).sort(),[id,legacy].sort());
 assert(memberList.some(x=>x.id===id&&x.kind==='family'));
 assert(memberList.some(x=>x.id===legacy&&x.kind==='shared'));
 assert(memberList.every(x=>!('recipe' in x)&&!('photo' in x)&&!('author_id' in x)));
 assert.deepEqual((await rpc(author,'member_recipes',{p_family:family,p_member:owner.user.id})).map(x=>x.id),[ownerLegacy]);
 assert.deepEqual(await rpc(owner,'member_recipes',{p_family:family,p_member:author.user.id,p_offset:40}),[]);
 await rpc(other,'member_recipes',{p_family:family,p_member:author.user.id},403);
 await rpc(editor,'member_recipes',{p_family:family,p_member:author.user.id},403);
 await rpc(owner,'member_recipes',{p_family:family,p_member:other.user.id},403);
 const guest=await req('rest/v1/rpc/chef_member_recipes',key,{p_family:family,p_member:author.user.id});assert([401,403].includes(guest.status));
 const removed=await req('rest/v1/rpc/chef_remove_member',owner.access_token,{p_family:family,p_user:author.user.id});assert.equal(removed.status,204);
 await rpc(author,'family_results',{p_family:family,p_id:id},403);await rpc(author,'family_result_media',{p_family:family,p_id:id,p_slot:'cover'},403);
 assert.equal(await rpc(author,'workshop_result',{p_id:id}),null);
 await rpc(author,'member_recipes',{p_family:family,p_member:owner.user.id},403);
 await rpc(owner,'member_recipes',{p_family:family,p_member:author.user.id},403);
 console.log('PASS member recipe catalog: author filtering, shared plus published only, no pending public results, outsider and removed member denial');
 assert.equal((await rpc(owner,'family_results',{p_family:family,p_id:id}))[0].id,id);
 const grants=await db.query("select relrowsecurity,has_table_privilege('authenticated',oid,'select') allowed,has_table_privilege('anon',oid,'select') anon from pg_class where oid in ('chef_private.workshop_family_results'::regclass,'chef_private.workshop_family_media'::regclass)");
 assert(grants.rows.every(x=>x.relrowsecurity&&!x.allowed&&!x.anon));
 console.log('PASS family result: atomic publication, ready and consent gates, validated media slots, author pointer, membership and media revocation, public separation');
 }finally{await db.end();}})().catch(e=>{console.error(e);process.exit(1);});
