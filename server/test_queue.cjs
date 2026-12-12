// Only run against a disposable migrated loopback database. Always roll back fixtures.
const {Client}=require('pg');
const {randomUUID:uuid}=require('node:crypto');
const assert=require('node:assert/strict');
const port=Number(process.argv[2]);
assert([54322,55439].includes(port));
const opts={host:'127.0.0.1',port,user:'postgres',password:'postgres',database:'postgres'};
const first=new Client(opts),second=new Client(opts);
async function test(){
 await first.connect();await second.connect();
 const q=async(sql,...values)=>(await first.query(sql,values)).rows[0]?.v;
 await q('begin');
 assert(await q('select pg_try_advisory_lock(871209001) v'));
 assert.equal((await second.query('select pg_try_advisory_lock(871209001) v')).rows[0].v,false);
 await q('select pg_advisory_unlock(871209001)');
 const family=uuid(),sender=uuid(),recipient=uuid(),outsider=uuid();
 const session=uuid(),device=uuid(),token=uuid();
 for(const user of [sender,recipient,outsider])
  await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',user,user+'@example.invalid');
 await q("insert into chef_families(id,owner_id,name) values($1,$2,'test')",family,sender);
 await q("insert into chef_members values($1,$2,'owner'),($1,$3,'member')",family,sender,recipient);
 await q('insert into auth.sessions(id,user_id) values($1,$2)',session,recipient);
 await q("insert into chef_private.devices values($1,$2,$3,$4,now()-interval '31 days')",device,recipient,token,session);
 const send=()=>q("insert into chef_private.deliveries(request_id,sender_id,recipient_id,family_id,kind,catalog_id) values(gen_random_uuid(),$1,$2,$3,'public',1) returning id v",sender,recipient,family);
 const claim=()=>q("select delivery_id v from chef_private.claim_push()");
 const id=await send();
 assert.equal(await claim(),undefined);
 await q('update chef_private.devices set refreshed=now() where device=$1',device);
 for(let i=1;i<=6;i++){
  assert.equal(await claim(),id);
  assert.equal(await claim(),undefined);
  assert.equal(await q('select attempts v from chef_private.push_attempts where delivery=$1',id),i);
  await q("update chef_private.push_attempts set retry_at=now()-interval '1 minute' where delivery=$1",id);
 }
 assert.equal(await claim(),undefined);
 await q('update chef_private.deliveries set read_at=now() where id=$1',id);
 const next=await send();
 assert.equal(await claim(),next);
 await q('select chef_private.finish_push($1,$2,$3,false)',next,device,token);
 assert.equal(await q('select retry_at v from chef_private.push_attempts where delivery=$1',next),null);
 assert.equal(await claim(),undefined);
 await q('update chef_private.deliveries set read_at=now() where id=$1',next);
 const last=await send();
 await q('delete from auth.sessions where id=$1',session);
 assert.equal(await claim(),undefined);
 assert.equal(await q('select count(*)::int v from chef_private.devices where device=$1',device),0);
 await q('delete from chef_members where user_id=$1',recipient);
 assert.equal(await q('select count(*)::int v from chef_private.deliveries where id=$1',last),0);
 await q('rollback');
 console.log('PASS concurrent session exclusion, stale device, 6 attempts, receipt, session and membership revocation');
}
test().catch(e=>{console.error(e.code||e.name);process.exitCode=1}).finally(()=>Promise.all([first.end(),second.end()]));
