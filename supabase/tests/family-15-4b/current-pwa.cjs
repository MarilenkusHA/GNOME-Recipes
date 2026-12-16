'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const old=require(path.resolve(process.argv[2]));
const current=require(path.resolve(process.argv[3]));
const never=()=>{throw new Error('test must never contact network')};
const good=origin=>({origin,access:async()=>null,apikey:'sb_publishable_synthetic_no_access',fetcher:never});
assert.throws(()=>old.transport(good('https://xekbzeeiohkuboxveezn.supabase.co')));
assert.ok(current.transport(good('https://xekbzeeiohkuboxveezn.supabase.co')));
assert.ok(current.transport(good('http://127.0.0.1:54330')));
for(const url of ['https://example.invalid','https://xekbzeeiohkuboxveezn.supabase.co/api','http://xekbzeeiohkuboxveezn.supabase.co']){
  assert.throws(()=>current.transport(good(url)));
}
const owner='11111111-1111-4111-8111-111111111111';
const member={id:'11111111-1111-4111-8111-111111111112',name:'Synthetic',owner_id:owner,
 role:'owner',member_count:1,name_version:1,alias:null,alias_version:null,alias_revision:23};
assert.equal(current.rows([member],owner)[0].alias,null);
assert.throws(()=>current.rows([{...member,alias_version:23}],owner));
console.log('PASS 8 deployment guard / projection assertions, zero remote requests');
