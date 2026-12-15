'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),B=require('../book.js'),C=require('../cooking.js');
const id=913,n='913',names=['Аэрогриль','Духовка','Сковорода','Мультиварка'];
function recipe(){
 const make=(key,title)=>({id:id+'-'+key,title,text:'Инструкция '+title,image:null,timers:[{label:'Таймер '+title,minSeconds:60,maxSeconds:60}],advice:[{type:'tip',text:'Совет '+title}]});
 const r={id,title:'ART-04 fixture',dishImage:null,ingredientImage:null,basePortions:4,ingredients:[{name:'Яблоки',quantity:'400 г'}],stepGroups:[{title:'Общее',alternative:false,steps:[make('prep','Подготовка')]},...names.map((title,i)=>({title,alternative:true,steps:[make('route-'+i,title)]})),{title:'Финал',alternative:false,steps:[make('finish','Завершение')]}]};
 r.artworkException={version:1,reason:'image_generation_quota_exhausted',scope:'account_global',observedAt:'2026-12-15T08:00:00Z',missingPaths:['recipes/photos/'+n+'.webp','recipes/ingredients/'+n+'.webp',...r.stepGroups.flatMap(g=>g.steps.map(s=>'recipes/images/'+n+'/'+s.id+'.webp'))]};
 return r;
}
test('zero artwork: all four routes, advice, timers, persisted session and no photo URL',()=>{
 const r=recipe();B.validateRecipe(r);
 for(const o of C.legacyRoutes(r)){const s=C.newSession(r,{legacyRoute:o.id,portions:4},'a'.repeat(64),randomUUID(),1000000);const steps=C.steps(r,s.settings.methods,s.settings.legacyRoute);assert.equal(steps.length,3);assert.equal(steps[1].image,null);assert.equal(steps[1].timers.length,1);assert.equal(C.advice(r,steps[1])[0].text,'Совет '+o.title);assert.ok(C.validSession(JSON.parse(JSON.stringify(s))));}
 assert.ok(!B.assetPath(null,'https://example.test/chef/'));
});
test('partial and completed artwork, rejects mismatched quota marker',()=>{
 const r=recipe();r.dishImage='recipes/photos/913.webp';r.artworkException.missingPaths.shift();B.validateRecipe(r);
 const bad=structuredClone(r);bad.artworkException.scope='batch';assert.throws(()=>B.validateRecipe(bad));
 const wrong=structuredClone(r);wrong.artworkException.missingPaths.pop();assert.throws(()=>B.validateRecipe(wrong));
 r.ingredientImage='recipes/ingredients/913.webp';for(const g of r.stepGroups)for(const s of g.steps)s.image='recipes/images/913/'+s.id+'.webp';delete r.artworkException;B.validateRecipe(r);
});
