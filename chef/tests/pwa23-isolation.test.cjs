'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {execFileSync}=require('node:child_process');
const f=JSON.parse(fs.readFileSync(process.env.CHEF18_FIXTURE,'utf8'));
const {base,users,families}=f;
const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1cAAAAASUVORK5CYII=';
const P=require('../personal-recipe.js');
const recipe=P.build(null,1000000001,{title:'Семейный суп PWA23',category:'Супы',difficulty:'Легко',portions:'4',minutes:'45',cover:photo,note:'Совет автора',
 ingredients:Array.from({length:5},(_,i)=>({name:'Продукт '+i,quantity:'100 г'})),steps:Array.from({length:3},(_,i)=>({title:'Шаг '+i,text:'Описание '+i,minutes:i<2?'5':'',photo}))});
async function api(user,method,url,body){
 assert.equal(new URL(base).hostname,'127.0.0.1');
 const res=await fetch(base+url,{method,headers:{Authorization:'Bearer '+users[user].token,'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});
 const text=await res.text();return {status:res.status,data:text?JSON.parse(text):null}
}
test('isolated PostgreSQL/PostgREST family sharing, member access and revocation',{timeout:60000},async t=>{
 assert.equal(f.mode,'fixed');
 const created=await api('a','POST','/chef_shared_recipes',{family_id:families.a,title:recipe.title,recipe});
 assert.ok(created.status>=200&&created.status<300,JSON.stringify(created));
 const row=created.data[0];assert.ok(row.id);
 const query='/chef_shared_recipes?select=id,recipe&id=eq.'+row.id;
 for(const u of ['a','b']){const result=await api(u,'GET',query);assert.equal(result.status,200);assert.equal(result.data[0].recipe.userPhoto,photo);assert.equal(result.data[0].recipe.stepGroups[0].steps[1].timers.length,1)}
 const outsider=await api('outsider','GET',query);assert.equal(outsider.status,200);assert.deepEqual(outsider.data,[]);
 const denied=await api('outsider','POST','/chef_shared_recipes',{family_id:families.a,title:'Недоступно',recipe});assert.ok(denied.status>=400);
 assert.equal(process.env.PGHOST,'127.0.0.1');
 const sql=s=>execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-c',s],{stdio:'pipe'});
 const membership="delete from public.chef_members where family_id='"+families.a+"' and user_id='"+users.b.id+"'";
 sql(membership);
 try{
  const revoked=await api('b','GET',query);assert.equal(revoked.status,200);assert.deepEqual(revoked.data,[]);
  const owner=await api('a','GET',query);assert.equal(owner.data.length,1);
 }finally{sql("insert into public.chef_members(family_id,user_id,role) values ('"+families.a+"','"+users.b.id+"','member')")}
 const deleted=await api('a','DELETE','/chef_shared_recipes?id=eq.'+row.id);assert.ok(deleted.status<300);
 const gone=await api('b','GET',query);assert.deepEqual(gone.data,[]);
});
