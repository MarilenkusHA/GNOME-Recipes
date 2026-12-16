import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {bookIcons,validateIngredientChoices} from './choice-validator.mjs';
import {rows,existingGroups} from './core.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const f=read('./fixtures/choice-v1/examples.json'),schema=read('./fixtures/choice-v1/schema.json'),book=read('../data.json');
const byId=id=>structuredClone(f.recipes.find(r=>r.id===id));
// Reference oracle for shared fixtures ONLY. Not a client implementation or publication permission.
const validate=r=>validateIngredientChoices(r);
function quantity(q,ratio){const m=/^(\d+)(?:–(\d+))? г$/.exec(q);return m?String(Number(m[1])*ratio)+(m[2]?'–'+Number(m[2])*ratio:'')+' г':q}
function contribution(r,selection={},portions=r.basePortions){
 validate(r);
 const c=r.ingredientChoices;if(!c)return [];
 assert.ok(Object.keys(selection).every(k=>c.groups.some(g=>g.id===k)),'unknown selected group');
 return c.groups.flatMap(g=>{
  const selected=Object.hasOwn(selection,g.id)?selection[g.id]:g.default;
  if(selected===null){assert.equal(g.mode,'optional');return []}
  const o=g.options.find(x=>x.id===selected);assert.ok(o,'unknown selected option');
  return o.shopping?[[o.productId,quantity(o.quantity,portions/r.basePortions)]]:[];
 });
}
test('shared exact 903 fixture, optional off/on/scale/return and independent taste rows',()=>{
 const r=byId(903);assert.deepEqual(r.ingredientChoices,{version:1,recipeId:903,groups:[{id:'extras',mode:'optional',default:null,options:[{id:'walnut',productId:'walnut',iconKey:'walnut',name:'Грецкие орехи',quantity:'30–40 г',group:'Начинка',shopping:true}]}]});
 for(const c of f.cases.filter(c=>c.recipeId===903))assert.deepEqual(contribution(r,c.selection,c.portions),c.expected,c.id);
 assert.deepEqual(r.ingredients.map(x=>[x.name,x.quantity]),[['Соль','По вкусу'],['Перец','По вкусу']]);
});
test('one choice replaces recipe contribution, manual purchases untouched; 3 choices and shopping false',()=>{
 const r=byId(904),manual=[['manual','2 шт']];
 for(const c of f.cases.filter(c=>c.recipeId===904))assert.deepEqual(contribution(r,c.selection,c.portions),c.expected,c.id);
 assert.deepEqual([...manual,...contribution(r,{filling:'crab'})],[['manual','2 шт'],['crab','80 г']]);
 r.ingredientChoices.groups[0].options.push({id:'cheese',productId:'cheese',iconKey:'cheese',name:'Сыр',quantity:'50 г',group:'Начинка',shopping:true});
 assert.deepEqual(contribution(r,{filling:'cheese'}),[['cheese','50 г']]);
 r.ingredientChoices.groups[0].options[2].shopping=false;assert.deepEqual(contribution(r,{filling:'cheese'}),[]);
});
test('invalid choices rejected, no guessing, previous snapshot and active cooking retained by reference oracle',()=>{
 const mutations=[r=>r.ingredientChoices.groups[0].options=[],r=>r.ingredientChoices.groups[0].default='missing',r=>r.ingredientChoices.groups.push(structuredClone(r.ingredientChoices.groups[0])),r=>r.ingredientChoices.groups[0].options[1].id=r.ingredientChoices.groups[0].options[0].id,r=>r.ingredientChoices.recipeId=999,r=>r.ingredientChoices.version=2];
 const last=byId(904),cooking=structuredClone(last),before=JSON.stringify(last);
 for(const mutate of mutations){const candidate=structuredClone(last);mutate(candidate);assert.throws(()=>validate(candidate));assert.equal(JSON.stringify(last),before);assert.deepEqual(cooking,last)}
 assert.throws(()=>contribution(last,{filling:'missing'}));assert.throws(()=>contribution(last,{filling:null}));
});
test('legacy catalog #011 remains unchanged; no implicit groups by product names',()=>{
 const r=book.find(x=>x.id===11),before=JSON.stringify(r);assert.equal(r.ingredientChoices,undefined);assert.equal(existingGroups(r)[0].mode,'one');assert.ok(rows(r).length);assert.equal(JSON.stringify(r),before);
 const synthetic={id:999,basePortions:4,ingredients:[{name:'Орехи по желанию',quantity:'30 г'}]};assert.deepEqual(contribution(synthetic),[]);
});

test('machine-readable variant vectors and local product images',()=>{
 for(const c of f.variants){if(!c.expected.valid){assert.throws(()=>validate(c.recipe),c.id);continue}validate(c.recipe);assert.deepEqual(contribution(c.recipe,c.expected.selection),c.expected.purchases,c.id)}
 for(const p of f.products)assert.match(readFileSync(new URL('./fixtures/choice-v1/'+p.image,import.meta.url),'utf8'),/<svg/);
 const s=f.stateCases.manualPurchases;assert.deepEqual([...s.manual,...contribution(byId(s.recipeId),s.after)],s.expected);
});

test('RED-01.2C shared boundary vectors with real validator and machine-readable report',()=>{
 const vectors=read('./fixtures/choice-v1/boundaries.json'), report=[];
 const base=byId(903),previous=JSON.stringify(base);
 for(const c of vectors.cases){
  let actual=true,error=null;try{validateIngredientChoices(c.recipe,vectors.products)}catch(e){actual=false;error=e.message}
  report.push({id:c.id,input:c.recipe,expected:c.valid,result:actual,error});
  assert.equal(actual,c.valid,c.id);assert.equal(JSON.stringify(base),previous);
 }
 for(const c of f.cases)report.push({id:c.id,input:{recipe:byId(c.recipeId),selection:c.selection,portions:c.portions},expected:c.expected,result:contribution(byId(c.recipeId),c.selection,c.portions)});
 const manual=f.stateCases.manualPurchases;
 report.push({id:'manual-purchases',input:manual,expected:manual.expected,result:[...manual.manual,...contribution(byId(manual.recipeId),manual.after)]});
 for(const c of report)assert.deepEqual(c.result,c.expected,c.id);
 if(process.env.RED01_CHOICE_REPORT)writeFileSync(process.env.RED01_CHOICE_REPORT,JSON.stringify(report,null,2)+'\n');
});

test('Draft choices use the merged book index, including shared icons and local product IDs',async()=>{
 const r=byId(903),g=r.ingredientChoices.groups[0],option=g.options[0];
 r.ingredients=[];r.ingredientDetails=[];
 Object.assign(option,{productId:'pepper',iconKey:'bell_pepper',name:'Красный сладкий перец'});
 const key='recipes/product-icons/index.json',file=k=>'recipes/product-icons/'+k+'.webp';
 const index={bell_pepper:[option.name],chicken:['Куриная грудка','Филе куриного бедра']};
 const raw=JSON.stringify(index),snapshot={entries:new Map([[file('chicken'),'id']])};
 const candidate={textFiles:new Map([[key,raw]]),assets:new Map([[file('bell_pepper'),Buffer.from('test')]])};
 const icons=await bookIcons(snapshot,null,candidate);
 assert.equal(validateIngredientChoices(r,icons.keys).length,1);
 candidate.assets.clear();
 const incomplete=await bookIcons(snapshot,null,candidate);
 assert.throws(()=>validateIngredientChoices(r,incomplete.keys),/bell_pepper/);
 option.iconKey='chicken';
 assert.throws(()=>validateIngredientChoices(r,icons.keys),/перец/);
 Object.assign(option,{productId:'chicken_breast',name:index.chicken[0]});
 g.mode='one';g.default=option.id;
 g.options.push({...option,id:'second',productId:'chicken_thigh',name:index.chicken[1]});
 snapshot.entries.set(key,'verified');
 const live=await bookIcons(snapshot,{readAt:async(ref,path,sha)=>{
  assert.equal(path,key);assert.equal(sha,'verified');return Buffer.from(raw);
 }});
 assert.equal(validateIngredientChoices(r,live.keys)[0].options.length,2);
 g.options[1].productId=option.productId;
 assert.throws(()=>validateIngredientChoices(r,live.keys),/повторный/);
});
