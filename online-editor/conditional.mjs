// Android e292920 contract, private drafts only. Never infer safeBase from prose.
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const check=(v,m)=>{if(!v)throw Error(m)};
const text=(v,n)=>typeof v==='string'&&v.trim().length>0&&[...v].length<=n;
const clone=x=>JSON.parse(JSON.stringify(x));
export function combinations(choices,refs){
 check(Array.isArray(refs)&&refs.length>=1&&refs.length<=4&&new Set(refs).size===refs.length,'Выберите 1–4 разные группы');
 check(Array.isArray(choices?.groups),'Требуются группы ingredientChoices');
 const states=refs.map(id=>{const g=choices.groups.find(x=>x.id===id);check(g,'Удалённая или неизвестная группа: '+id);check(Array.isArray(g.options),'Нет вариантов');return g.mode==='optional'?[null,...g.options.map(o=>o.id)]:g.options.map(o=>o.id)});
 let count=1;for(const s of states){count*=s.length;check(count<=400&&s.length>0,'Лимит 400 комбинаций превышен')}
 let result=[{}];for(let i=0;i<refs.length;i++)result=result.flatMap(w=>states[i].map(v=>({...w,[refs[i]]:v})));return result;
}
const key=(when,refs)=>JSON.stringify(refs.map(id=>when[id]));
export function validateConditional(recipe){
 if(!Object.hasOwn(recipe,'conditionalInstructions'))return;
 const ext=recipe.conditionalInstructions,choices=recipe.ingredientChoices;
 check(exact(ext,['version','recipeId','safeBase','steps'])&&ext.version===1&&ext.recipeId===recipe.id&&ext.safeBase===true,'Нужна явная проверка безопасной базы (safeBase)');
 check(Array.isArray(choices?.groups),'Требуются ingredientChoices');
 const steps=new Map();for(const g of recipe.stepGroups??[])for(const s of g.steps){check(!steps.has(s.id),'Повтор ID шага');steps.set(s.id,s)}
 check(Array.isArray(ext.steps)&&ext.steps.length>=1&&ext.steps.length<=steps.size,'Неверное количество условных шагов');
 const seen=new Set();for(const rule of ext.steps){
  check(exact(rule,['stepId','groups','branches'])&&typeof rule.stepId==='string'&&steps.has(rule.stepId)&&!seen.has(rule.stepId),'Неизвестный или повторный шаг');seen.add(rule.stepId);
  const base=steps.get(rule.stepId);check(text(base.title,200)&&text(base.text,4000),'Базовая инструкция обязательна');
  const expected=new Set(combinations(choices,rule.groups).map(w=>key(w,rule.groups)));
  check(Array.isArray(rule.branches)&&rule.branches.length===expected.size,'Не все комбинации заполнены');
  for(const branch of rule.branches){
   check(exact(branch,['when','overview','text','tip'])&&exact(branch.when,rule.groups),'Некорректная комбинация');
   check(expected.delete(key(branch.when,rule.groups)),'Неизвестная или повторная комбинация');
   check(text(branch.overview,200)&&text(branch.text,4000)&&(branch.tip===null||text(branch.tip,2000)),'Заполните краткий текст, инструкцию и совет либо явно оставьте совет отсутствующим');
  }
 }
}
export function projectConditional(recipe,step,selection={}){
 validateConditional(recipe);
 const rule=recipe.conditionalInstructions?.steps.find(s=>s.stepId===step.id);
 if(!rule)return {overview:step.title,step:clone(step),tip:null};
 const when=Object.fromEntries(rule.groups.map(id=>{const g=recipe.ingredientChoices.groups.find(x=>x.id===id);const v=Object.hasOwn(selection,id)?selection[id]:g.default;check(v===null&&g.mode==='optional'||g.options.some(o=>o.id===v),'Неразрешённый выбор');return [id,v]}));
 const b=rule.branches.find(b=>key(b.when,rule.groups)===key(when,rule.groups));check(b,'Нет выбранной комбинации');
 return {overview:b.overview,step:{...clone(step),text:step.text+'\n\n'+b.text},tip:b.tip};
}
// Preserve exact choice identity/default for an existing conditional draft; reordering is harmless.
export function choiceIdentity(choices){
 return JSON.stringify((choices?.groups??[]).map(g=>[g.id,g.mode,g.default,g.options.map(o=>[o.id,o.productId]).sort((a,b)=>a[0].localeCompare(b[0]))]).sort((a,b)=>a[0].localeCompare(b[0])));
}
