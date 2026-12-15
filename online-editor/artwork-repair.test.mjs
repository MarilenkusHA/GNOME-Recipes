import {test} from 'node:test';
import assert from 'node:assert/strict';
import {repairArtwork} from './artwork-repair.mjs';
import {preparePublication,validateProduction,gitBlobSha} from './production.mjs';
import {makeAuthor} from './authoring.mjs';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import nodePath from 'node:path';
const path='recipes/images/013/13-1-1.webp';
function recipe(){return {id:13,title:'Шарлотка',category:'Домашняя выпечка',markdown:'# Шарлотка\n\n## Ингредиенты\n\n| Ингредиент | Количество |\n| --- | --- |\n| Яблоки | 400 г |\n\n## Общие\n\n1. Приготовить\n',cookingTime:'20 мин',catalogLabel:'Яблоки',catalogIcon:'pastry',yieldLabel:'2 порции',difficulty:'Легко',basePortions:2,recipeTip:'Совет',ingredients:[{name:'Яблоки',quantity:'400 г',group:'Ингредиенты'}],notes:[],dishImage:null,ingredientImage:null,stepGroups:[{title:'Общие',alternative:false,steps:[{id:'13-1-1',title:'Шаг',text:'Приготовить',image:null,timers:[],advice:[{type:'tip',text:'Совет'}]}]}],artworkException:{version:1,reason:'image_generation_quota_exhausted',scope:'account_global',observedAt:'2026-12-15T08:00:00Z',missingPaths:['recipes/photos/013.webp','recipes/ingredients/013.webp',path]}}}
const fill=Buffer.from('test');
test('manual repair updates exact pending list and retains stable recipe',()=>{
 const old=recipe(),next=structuredClone(old);next.dishImage='recipes/photos/013.webp';const p=repairArtwork(old,next,new Map([[next.dishImage,fill]]));assert.equal(p.get(next.dishImage),'dish');assert.equal(next.artworkException.missingPaths.length,2);
 const done=structuredClone(next);done.ingredientImage='recipes/ingredients/013.webp';done.stepGroups[0].steps[0].image=path;const a=repairArtwork(next,done,new Map([[done.ingredientImage,fill],[path,fill]]));assert.equal(a.size,2);assert.ok(!Object.hasOwn(done,'artworkException'));assert.equal(done.id,13);
});
test('editor cannot create exception or delete already present image',()=>{
 const old=recipe(),next=structuredClone(old);assert.throws(()=>repairArtwork(null,next,new Map()),/запрещено/);
 old.dishImage='recipes/photos/013.webp';old.artworkException.missingPaths.shift();assert.throws(()=>repairArtwork(old,next,new Map()),/Нельзя удалить/);
});
test('real author publication preserves original data and resolves uploaded slots',()=>{
 const old=recipe(),d=makeAuthor(old);d.artwork.dish='a'.repeat(32);d.artwork['13-1-1']='b'.repeat(32);
 const c=preparePublication({raw:JSON.stringify([old]),source:old,doc:d,assetFor:()=>fill,productFor:()=>null,compose:()=>null});
 assert.deepEqual(c.recipe.artworkException.missingPaths,['recipes/ingredients/013.webp']);assert.equal(c.recipe.stepGroups[0].steps[0].advice[0].text,'Совет');assert.equal(c.quotaRepairs.size,2);
});
test('canonical ART-04 validator actually accepts zero photos in isolated editor snapshot',async()=>{
 const r=recipe(),v=readFileSync(new URL('./validate-art04.py',import.meta.url));
 await validateProduction({entries:new Map([['recipes/validate.py',gitBlobSha(v)]]),ref:'a'.repeat(40)},{raw:JSON.stringify([r]),assets:new Map()},{},'/tmp');
 const bad=structuredClone(r);bad.artworkException.missingPaths.pop();
 await assert.rejects(validateProduction({entries:new Map([['recipes/validate.py',gitBlobSha(v)]]),ref:'a'.repeat(40)},{raw:JSON.stringify([bad]),assets:new Map()},{},'/tmp'),/missingPaths/);
});

test('real WebP repairs from zero to complete pass the exact canonical validator in Docker',{skip:process.env.RED01_REQUIRE_PIL!=='1'},async()=>{
 const tmp=mkdtempSync(nodePath.join(tmpdir(),'art04-test-'));try{
  const make=(key,mode,w,h)=>{const file=nodePath.join(tmp,key+'.webp');execFileSync('python3',['-c','from PIL import Image; import sys; Image.new(sys.argv[1],(int(sys.argv[2]),int(sys.argv[3]))).save(sys.argv[4],"WEBP")',mode,String(w),String(h),file]);return readFileSync(file)};
  const pics=new Map([['a'.repeat(32),make('dish','RGB',1280,720)],['b'.repeat(32),make('still','RGBA',600,600)],['c'.repeat(32),make('step','RGB',1200,600)]]);
  const old=recipe(),d=makeAuthor(old);Object.assign(d.artwork,{dish:'a'.repeat(32),ingredients:'b'.repeat(32),'13-1-1':'c'.repeat(32)});
  const candidate=preparePublication({raw:JSON.stringify([old]),source:old,doc:d,assetFor:k=>pics.get(k),productFor:()=>null,compose:()=>null});
  assert.equal(candidate.quotaRepairs.size,3);assert.ok(!candidate.recipe.artworkException);
  const validator=readFileSync(new URL('./validate-art04.py',import.meta.url));
  const snapshot={entries:new Map([['recipes/validate.py',gitBlobSha(validator)]]),ref:'a'.repeat(40)};
  await validateProduction(snapshot,candidate,{},tmp);
  candidate.assets.set(path,pics.get('a'.repeat(32)));
  await assert.rejects(validateProduction(snapshot,candidate,{},tmp),/Проверка каталога или WebP/);
 }finally{rmSync(tmp,{recursive:true,force:true})}
});
