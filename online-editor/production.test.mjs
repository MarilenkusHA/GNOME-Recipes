import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeAuthor,emptyAuthor} from './authoring.mjs';
import {preparePublication,makeGitHub,gitBlobSha} from './production.mjs';
const raw=readFileSync(new URL('../data.json',import.meta.url),'utf8'),book=JSON.parse(raw),recipe=book[0];
const opts={raw,source:recipe,assetFor:()=>null,productFor:()=>null,compose:()=>null};
test('publication preserves all other records, original notes and legacy markdown, and binds advice',()=>{
 const d=makeAuthor(recipe);d.meta.recipeTip='Совет после правки';d.stepGroups[0].steps[0].advice=[{type:'tip',text:'Отдельный совет'}];
 const c=preparePublication({...opts,doc:d});assert.equal(c.recipe.markdown,recipe.markdown);assert.equal(c.recipe.stepGroups[0].steps[0].advice[0].text,'Отдельный совет');assert.ok(c.recipe.notes.length);assert.deepEqual(JSON.parse(c.raw).slice(1),book.slice(1));
 const other=structuredClone(recipe);other.title+=' updated';assert.throws(()=>preparePublication({...opts,source:other,doc:d}),/отличается/);
 d.meta.recipeTip='';assert.throws(()=>preparePublication({...opts,doc:d}),/общий совет/);
});
test('new recipe gets real ID and remaps step image, rejects missing photos and custom unsupported choices',()=>{
 const d=emptyAuthor(1000);Object.assign(d.meta,{title:'Тестовый хлеб',recipeTip:'Проверьте тесто',cookingTime:'30 мин',catalogLabel:'Хлеб',yieldLabel:'1 шт'});
 d.ingredients[0]={name:'Мука',quantity:'100 г',group:'Ингредиенты'};Object.assign(d.stepGroups[0].steps[0],{title:'Замес',text:'Замесить тесто'});
 assert.throws(()=>preparePublication({...opts,source:null,doc:d}),/фотографию блюда/);
 d.artwork.dish='a'.repeat(32);d.artwork['1000-1-1']='b'.repeat(32);const fake=Buffer.from('fixture');
 const c=preparePublication({...opts,source:null,doc:d,assetFor:()=>fake,productFor:()=>fake,compose:()=>fake});
 assert.equal(c.id,Math.max(...book.map(r=>r.id))+1);assert.equal(c.recipe.stepGroups[0].steps[0].id,c.id+'-1-1');assert.equal(c.assets.size,3);assert.deepEqual(JSON.parse(c.raw).slice(0,-1),book);
 d.ingredients[0].image='asset:'+'c'.repeat(32);assert.throws(()=>preparePublication({...opts,source:null,doc:d,assetFor:()=>fake,productFor:()=>fake,compose:()=>fake}),/требуется поддержка/);
});
test('GitHub writes only a new review ref and PR, never main; stale head fails before write',async()=>{
 const sha='a'.repeat(40),tree='b'.repeat(40),commit='c'.repeat(40),calls=[];
 const response=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}});
 const fetcher=async(url,o)=>{const p=new URL(url).pathname.split('/GNOME-Recipes')[1],b=o.body?JSON.parse(o.body):null;calls.push([p,o.method,b]);
  if(p==='/pulls'&&o.method==='GET')return response([]);
  if(p==='/git/ref/heads/main')return response({object:{sha}});
  if(p==='/git/trees')return response({sha:tree});
  if(p.startsWith('/git/ref/heads/editor-review/'))return response({},404);
  if(p==='/git/commits')return response({sha:commit});
  if(p==='/git/refs')return response({});
  if(p==='/pulls'&&o.method==='POST')return response({number:7,html_url:'https://github.com/MarilenkusHA/GNOME-Recipes/pull/7',head:{sha:commit}});
  throw Error(p)
 };
 const github=makeGitHub({token:'test',fetcher}),candidate={id:1,recipe,raw,assets:new Map()};
 const r=await github.submit({ref:sha,tree},candidate,'editor-review/recipe-1-'+'d'.repeat(24));assert.equal(r.number,7);
 assert.deepEqual(calls.filter(c=>c[1]==='POST').map(c=>c[0]),['/git/trees','/git/commits','/git/refs','/pulls']);assert.equal(calls.find(c=>c[0]==='/git/refs')[2].ref,'refs/heads/editor-review/recipe-1-'+'d'.repeat(24));
 calls.length=0;await assert.rejects(github.submit({ref:'f'.repeat(40),tree},candidate,'editor-review/recipe-1-'+'d'.repeat(24)),/изменилась/);assert.ok(calls.every(c=>c[1]==='GET'));
 assert.match(gitBlobSha(Buffer.from('x')),/^[a-f0-9]{40}$/)
});
