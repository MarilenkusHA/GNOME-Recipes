// Only disposable local databases. Each participant uses a separate connection.
const {Client}=require('pg'), assert=require('node:assert/strict'), uuid=require('node:crypto').randomUUID;
const port=Number(process.argv[2]);
assert([54322,55439].includes(port));
const clients=[];
async function connect(){
 const c=new Client({host:'127.0.0.1',port,user:'postgres',password:'postgres',database:'postgres'});
 await c.connect();clients.push(c);
 return async(sql,...params)=>(await c.query(sql,params)).rows[0]?.v;
}
async function run(){
 const admin=await connect();
 const ids=[uuid(),uuid(),uuid(),uuid()], sessions=ids.map(()=>uuid()), users=[];
 for(const [i,id] of ids.entries()){
  await admin('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',id,id+'@example.invalid');
  await admin('insert into auth.sessions(id,user_id) values($1,$2)',sessions[i],id);
  const c=await connect();users.push(c);
  await c('set role authenticated');
  await c("select set_config('request.jwt.claims',$1,false)",JSON.stringify({sub:id,session_id:sessions[i]}));
  await c("insert into chef_profiles(user_id,display_name) values(auth.uid(),$1)",'Tester '+i);
 }
 const [a,b,c,x]=users,[A,B,C,X]=ids;
 const f=await a("select chef_create_family('test') v"),g=await x("select chef_create_family('other') v");
 const join=async(i)=>users[i]('select chef_join($1) v',await a('select chef_invite($1,$2) v',f,ids[i]+'@example.invalid'));
 await join(1);await join(2);
 await a("select chef_invite($1,'pending@example.invalid')",f);
 const roster=await b('select chef_people() v');
 assert.equal(roster.people.length,2);assert(!JSON.stringify(roster).includes('@'));
 assert(!roster.people.some(p=>p.id===B));assert.equal(roster.family,f);
 await assert.rejects(b('select chef_admin_roster($1)',f),{code:'42501'});
 for(const table of ['devices','deliveries','notes','catalog','book'])
  await assert.rejects(b('select * from chef_private.'+table),{code:'42501'});
 await assert.rejects(b("select chef_send($1,$2,'public','1',$3,$4)",f,B,uuid(),A),{code:'42883'});
 const send=(q,to,k='public',id='1',r=uuid())=>q('select chef_send($1,$2,$3,$4,$5) v',f,to,k,id,r);
 const inbox=(q,d=null)=>q('select chef_inbox($1) v',d);
 const ack=(q,d)=>q('select chef_ack($1) v',d);
 assert.equal(await send(a,A),'membership');assert.equal(await send(a,X),'membership');
 assert.equal(await send(x,B),'membership');assert.equal(await send(a,B,'public','999999'),'missing');
 const r=uuid();
 assert.equal(await send(a,B,'public','1',r),'sent');assert.equal(await send(a,B,'public','1',r),'sent');
 const first=await inbox(b);assert.equal(first.id,'1');assert.equal(first.name,'Tester 0');
 assert.equal(await inbox(a,first.delivery),null);assert.equal(await inbox(x,first.delivery),null);
 assert.equal(await ack(c,first.delivery),false);assert.equal(await send(c,B),'busy');
 assert.deepEqual(await inbox(b),first);
 assert(await ack(b,first.delivery));assert(await ack(b,first.delivery));
 assert.equal(await send(a,B,'public','1',r),'sent');assert.equal(await inbox(b),null);
 assert.equal(await send(b,A),'sent');assert(await ack(a,(await inbox(a)).delivery));
 const note=await b("select chef_write_note($1,'Test','Content') v",f);
 assert.equal(await x("select chef_write_note($1,'Test','Content') v",f),null);
 assert.deepEqual(await x('select chef_book($1) v',f),[]);
 const other=await x("select chef_write_note($1,'Test','Content') v",g);
 assert.equal(await send(a,B,'note',other),'missing');
 assert.equal(await send(b,A,'note',note),'sent');
 const d=(await inbox(a)).delivery;assert.equal((await inbox(a,d)).body,'Content');assert(await ack(a,d));
 const rid=await a(`insert into chef_shared_recipes(family_id,title,recipe) values($1,'Dish','{"sourceMarkdown":"Method"}') returning id v`,f);
 assert.equal(await send(a,B,'recipe',rid),'sent');assert.equal((await inbox(b,(await inbox(b)).delivery)).body,'Method');
 await a('delete from chef_shared_recipes where id=$1',rid);assert.equal(await inbox(b),null);
 for(let i=0;i<20;i++){
  assert.deepEqual((await Promise.all([send(a,B),send(c,B)])).sort(),['busy','sent']);
  assert(await ack(b,(await inbox(b)).delivery));
 }
 assert.equal(await send(c,B),'sent');await a('select chef_remove_member($1,$2)',f,C);
 assert.equal(await inbox(b),null);assert.equal(await send(c,B),'membership');
 assert.equal(await send(a,B),'sent');await b('select chef_leave_family()');
 assert.equal(await inbox(b),null);assert.deepEqual(await b('select chef_book($1) v',f),[]);
 await join(1);assert.equal(await inbox(b),null);assert.equal(await send(a,B),'sent');
 const another=uuid();
 assert(await x('select chef_device($1,$2) v',another,uuid()));
 const dev=uuid();assert(await b('select chef_device($1,$2) v',dev,uuid()));
 await assert.rejects(b("select * from chef_private.claim_push()"),{code:"42501"});
 assert.equal(await admin("select device_id v from chef_private.claim_push()"),dev);
 assert.equal(await admin("select device_id v from chef_private.claim_push()"),undefined);
 assert.equal(await x('select chef_device($1,$2) v',dev,uuid()),false);
 const rotated=uuid();
 assert(await b('select chef_device($1,$2) v',dev,rotated));
 assert.equal(await admin('select token v from chef_private.devices where device=$1',dev),rotated);
 await admin('select chef_private.finish_push($1,$2,$3,true)',(await inbox(b)).delivery,dev,uuid());
 assert.equal(await admin('select token v from chef_private.devices where device=$1',dev),rotated);
 await b('select chef_device($1,null)',dev);
 assert.equal(await admin('select count(*)::int v from chef_private.devices where device=$1',dev),0);
 console.log('PASS roster, RLS, RPC, objects, replay, 20 concurrent pairs, revocation, devices');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>clients.forEach(c=>c.end()));
