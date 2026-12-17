'use strict';
const B=require('../book.js'),C=require('../cooking.js');
function product(groups,values){
 let out=[{}];
 for(const g of groups){
  out=out.flatMap(s=>values(g).map(v=>({...s,[g.id]:v})));
  if(out.length>10000)throw Error('Acceptance matrix exceeds 10000 combinations');
 }return out;
}
function scenarios(r){
 const methods=product(B.methodGroups(r),g=>[...g.options.map(o=>o.id),...(!g.required?[null]:[])])
  .filter(s=>{try{B.methodSelection(r,s);return true}catch{return false}});
 const choices=product(B.choiceGroups(r),g=>[...g.options.map(o=>o.id),...(g.mode==='optional'?[null]:[])]);
 const legacy=product(C.legacyIngredientGroups(r),g=>[...g.options.map(o=>o.id),...(g.mode==='optional'?[null]:[])]);
 const routes=C.legacyRoutes(r).map(x=>x.id);if(!routes.length)routes.push(null);
 return methods.flatMap(m=>choices.flatMap(c=>legacy.flatMap(l=>routes.map(route=>({methods:m,choices:c,legacyProducts:l,legacyRoute:route})))));
}
function conditionalFixture(source){
 const r=JSON.parse(JSON.stringify(source)),gs=B.choiceGroups(r).slice(0,2);
 if(gs.length!==2||gs.some(g=>g.mode!=='optional'))throw Error('Expected two optional groups');
 const branches=[];
 for(const a of [null,gs[0].options[0].id])for(const b of [null,gs[1].options[0].id]){
  const label=String(a||'без перца')+' / '+String(b||'без уксуса');
  branches.push({when:{[gs[0].id]:a,[gs[1].id]:b},overview:'Условный шаг '+label,text:'Добавьте выбранные продукты '+label,tip:'Совет '+label});
 }
 const step=B.groups(r)[0].steps[0];
 r.conditionalInstructions={version:1,recipeId:r.id,safeBase:true,steps:[{stepId:step.id,groups:gs.map(g=>g.id),branches}]};
 return r;
}
module.exports={scenarios,conditionalFixture};
