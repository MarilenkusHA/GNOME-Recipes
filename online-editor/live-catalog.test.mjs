import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {makeGitHub} from './production.mjs';
import {validateIngredientChoices} from './choice-validator.mjs';

const ref='e843c32ba1c9389003e234e9b0ec2d1db0a582e2';
const git=(...args)=>execFileSync('git',args,{maxBuffer:32*1024*1024});
function fixture(missingIcon=''){
 const tree=git('rev-parse',ref+'^{tree}').toString().trim();
 const parents=git('show','-s','--format=%P',ref).toString().trim().split(' ').filter(Boolean).map(sha=>({sha}));
 const entries=git('ls-tree','-r',ref).toString().trim().split('\n').map(line=>{
  const [meta,path]=line.split('\t');const [,type,sha]=meta.split(' ');return {path,type,sha};
 }).filter(x=>x.path!==missingIcon);
 const fetcher=async url=>{
  const u=new URL(url);
  if(u.hostname==='raw.githubusercontent.com'){
   const prefix='/MarilenkusHA/GNOME-Recipes/'+ref+'/';
   assert.ok(u.pathname.startsWith(prefix));
   return new Response(git('show',ref+':'+u.pathname.slice(prefix.length)));
  }
  const p=u.pathname.replace('/repos/MarilenkusHA/GNOME-Recipes','');
  if(p==='/git/ref/heads/main')return Response.json({object:{sha:ref}});
  if(p==='/git/commits/'+ref)return Response.json({tree:{sha:tree},parents});
  if(p==='/git/trees/'+tree)return Response.json({tree:entries,truncated:false});
  throw Error('Unexpected request '+p);
 };
 return makeGitHub({fetcher});
}
test('load and validate the entire published book using its own icon registry',async()=>{
 const snapshot=await fixture().snapshot();
 assert.ok(snapshot.catalog.some(r=>r.id===14));
 for(const recipe of snapshot.catalog)validateIngredientChoices(recipe,snapshot.iconKeys);
});
test('reject a published choice with a missing icon file',async()=>{
 const snapshot=await fixture('recipes/product-icons/bell_pepper.webp').snapshot();
 const recipe=snapshot.catalog.find(r=>r.id===14);
 assert.throws(()=>validateIngredientChoices(recipe,snapshot.iconKeys),/Неизвестный productId\/iconKey/);
});
test('fixture registry stays strict for isolated tests',async()=>{
 const snapshot=await fixture().snapshot();
 assert.throws(()=>validateIngredientChoices(snapshot.catalog.find(r=>r.id===14)),/Неизвестный productId\/iconKey/);
});
