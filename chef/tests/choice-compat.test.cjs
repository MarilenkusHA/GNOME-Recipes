
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const book=require('../book.js'),fixture=require('./choice-v1/examples.json');
const clone=x=>JSON.parse(JSON.stringify(x));
test('04.0 compatibility: exact editor fixtures and boundary cases',()=>{
 const report=[],reg=Object.fromEntries(fixture.products.map(p=>[p.id,p]));
 const orig=fixture.recipes[0];
 function run(name,input,expected,fn){let actual;try{actual=fn(input)}catch(e){actual={error:e.message}}
 report.push({name,input,expected,actual,pass:JSON.stringify(actual)===JSON.stringify(expected)});
 }
 function gate(r,registry=reg){try{book.choiceGroups(r,registry);return true}catch{return false}}
 for(const r of fixture.recipes)run('original-'+r.id,r,true,gate);
 for(const c of fixture.cases){const r=fixture.recipes.find(x=>x.id===c.recipeId);run(c.id,{recipe:r,selection:c.selection,portions:c.portions},c.expected,x=>book.projectIngredients(x.recipe,x.selection,x.portions,reg).filter(i=>i.choiceGroupId).map(i=>[i.productId,i.quantity]));}
 for(const n of [0,1,40,41,100]){const r=clone(orig),rr={};r.ingredientChoices.groups=Array.from({length:n},(_,i)=>{const g=clone(orig.ingredientChoices.groups[0]),id='p'+i;g.id='g'+i;g.options[0].id='o'+i;g.options[0].productId=id;g.options[0].name='Продукт '+i;rr[id]={iconKey:'walnut'};return g});run('groups-'+n,r,n>=1&&n<=40,x=>gate(x,rr))}
 for(const [name,mutate,expected] of [
 ['missing',r=>delete r.ingredientChoices,true],['null',r=>r.ingredientChoices=null,false],['version',r=>r.ingredientChoices.version=2,false],['recipeId',r=>r.ingredientChoices.recipeId=1,false],['extra',r=>r.ingredientChoices.extra=1,false],
 ...['id','productId'].flatMap(k=>['a'.repeat(64),'a'.repeat(65),'a.b','a:b','a b','constructor','prototype','_a'].map(v=>[k+'-'+v,r=>r.ingredientChoices.groups[0].options[0][k]=v,k==='id'&&v==='a'.repeat(64)])),
 ...['name','quantity','group'].flatMap(k=>[' ','','🍎'.repeat(200),'🍎'.repeat(201)].map(v=>[k+'-'+Array.from(v).length+'-'+JSON.stringify(v.slice(0,2)),r=>r.ingredientChoices.groups[0].options[0][k]=v,Array.from(v).length===200])),
 ['icon-case',r=>r.ingredientChoices.groups[0].options[0].iconKey='Walnut',false],['icon-unknown',r=>r.ingredientChoices.groups[0].options[0].iconKey='unknown',false],['shopping-type',r=>r.ingredientChoices.groups[0].options[0].shopping='true',false],
 ['group-repeat',r=>r.ingredientChoices.groups.push(clone(r.ingredientChoices.groups[0])),false]
 ]){const r=clone(orig);mutate(r);run(name,r,expected,gate)}
 for(const k of ['id','productId'])for(const n of [64,65]){const r=clone(orig),v='a'.repeat(n);r.ingredientChoices.groups[0].options[0][k]=v;run('independent-'+k+'-'+n,r,n===64,x=>gate(x,{...reg,[v]:{iconKey:'walnut'}}))}
 const manual={title:'Ручная покупка',checked:true};
 let list=[manual];for(const portions of [4,8,4]){list=book.replaceContribution(list,orig,{extras:'walnut'},portions,reg);run('shopping-'+portions,list,[manual.title,'Соль — По вкусу','Перец — По вкусу','Грецкие орехи — '+(portions===8?'60–80':'30–40')+' г'],x=>x.map(i=>i.title))}
 list=book.replaceContribution(list,orig,{},4,reg);run('shopping-off',list,[manual.title,'Соль — По вкусу','Перец — По вкусу'],x=>x.map(i=>i.title));run('manual-row',list,manual,x=>x[0]);
 fs.mkdirSync(path.resolve(__dirname,'../../.chef-visual'),{recursive:true});fs.writeFileSync(path.resolve(__dirname,'../../.chef-visual/choice-v1-report.json'),JSON.stringify(report,null,2));
 assert.deepEqual(report.filter(x=>!x.pass).map(x=>({name:x.name,expected:x.expected,actual:x.actual})),[]);
});
