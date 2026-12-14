import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rows,existingGroups} from './core.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const f=read('./fixtures/choice-v1/examples.json'),schema=read('./fixtures/choice-v1/schema.json'),book=read('../data.json');
const byId=id=>structuredClone(f.recipes.find(r=>r.id===id));
// Reference oracle for shared fixtures ONLY. Not a client implementation or publication permission.
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(s);
function validate(r){
 const c=r.ingredientChoices;if(c===undefined)return;
 assert.equal(c.version,schema.properties.ingredientChoices.properties.version.const);
 assert.equal(c.recipeId,r.id);assert.ok(Array.isArray(c.groups)&&c.groups.length<=40);
 const groups=new Set(),options=new Set();
 for(const g of c.groups){
  assert.ok(validId(g.id)&&!groups.has(g.id));groups.add(g.id);
  assert.ok(Array.isArray(g.options));
  if(g.mode==='optional'){assert.equal(g.default,null);assert.equal(g.options.length,1)}
  else{assert.equal(g.mode,'one');assert.ok(g.options.length>=2&&g.options.length<=20);assert.ok(g.options.some(o=>o.id===g.default))}
  for(const o of g.options){
   assert.ok(validId(o.id)&&!options.has(o.id));options.add(o.id);
   assert.ok(f.products.some(p=>p.id===o.productId&&p.iconKey===o.iconKey));
   assert.ok([o.name,o.quantity,o.group].every(s=>typeof s==='string'&&s.length>0));assert.equal(typeof o.shopping,'boolean');
   assert.ok(!r.ingredients.some(x=>x.id===o.productId),'no duplicated canonical row');
  }
 }
}
function quantity(q,ratio){const m=/^(\d+)(?:–(\d+))? г$/.exec(q);return m?String(Number(m[1])*ratio)+(m[2]?'–'+Number(m[2])*ratio:'')+' г':q}
function contribution(r,selection={},portions=r.basePortions){
 validate(r);
 const c=r.ingredientChoices;if(!c)return [];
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
