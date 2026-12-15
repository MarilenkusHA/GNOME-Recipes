// Private authoring workspace. Never a publication or canonical-client contract.
import {rows} from './core.mjs';
export const categories='Блины и оладьи|Чай и напитки|Домашняя выпечка|Выпечка|Основные блюда|Супы|Салаты|Мясные блюда|Рыба и морепродукты|Паста и лапша|Десерты|Аэрогриль|Хлебопечка|Пароварка|Тестомес|Духовка|Сковорода'.split('|');
export const icons='leaf heart bread bolt star pot pastry oven pasta catalog'.split(' ');
export const metaFields=['title','category','cookingTime','catalogLabel','catalogIcon','yieldLabel','basePortions','difficulty','recipeTip'];
const clone=x=>JSON.parse(JSON.stringify(x));
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const check=(v,m)=>{if(!v)throw Error(m)};
const line=(v,max=500)=>typeof v==='string'&&v.length<=max&&!/[\r\n|<>\x00-\x1f]/.test(v);
const prose=(v,max=4000)=>typeof v==='string'&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f<>]/.test(v);
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
export function makeAuthor(recipe,legacyGroups=[]){
 const meta=Object.fromEntries(metaFields.map(k=>[k,recipe[k]??(k==='basePortions'?0:'')]));
 return {id:recipe.id,meta,ingredients:rows(recipe).map(r=>({name:r.name,quantity:r.quantity,group:r.group||'Ингредиенты',...((recipe.ingredients??[]).find(x=>x.name===r.name&&x.quantity===r.quantity&&x.group===r.group&&x.image)?{image:'canonical:'+(recipe.ingredients??[]).find(x=>x.name===r.name&&x.quantity===r.quantity&&x.group===r.group&&x.image).image}:{})})),stepGroups:clone(recipe.stepGroups??[]),notes:'',artwork:{},legacyLocked:!!(legacyGroups.length||recipe.ingredientChoices||recipe.conditionalInstructions||recipe.methodGroups)};
}
export function emptyAuthor(id){
 return {id,meta:{title:'Новый рецепт',category:'Основные блюда',cookingTime:'',catalogLabel:'',catalogIcon:'pot',yieldLabel:'',basePortions:1,difficulty:'Легко',recipeTip:''},ingredients:[{name:'',quantity:'',group:'Ингредиенты'}],stepGroups:[{title:'Приготовление',alternative:false,steps:[{id:id+'-1-1',title:'',text:'',timers:[]}]}],notes:'',artwork:{},legacyLocked:false};
}
export function validateAuthor(d,original){
 check(obj(d)&&Object.keys(d).sort().join()===Object.keys(original).sort().join()&&d.id===original.id&&d.legacyLocked===original.legacyLocked,'Неверный авторский черновик');
 const m=d.meta;check(obj(m)&&Object.keys(m).sort().join()===metaFields.slice().sort().join(),'Неверные поля рецепта');
 check(line(m.title,200)&&categories.includes(m.category)&&line(m.cookingTime,80)&&line(m.catalogLabel,22)&&icons.includes(m.catalogIcon)&&line(m.yieldLabel,100)&&integer(m.basePortions,0,60)&&['Легко','Средне','Сложно'].includes(m.difficulty)&&prose(m.recipeTip,2000),'Проверьте основные данные рецепта');
 check(Array.isArray(d.ingredients)&&d.ingredients.length<=150,'Слишком много ингредиентов');
 for(const r of d.ingredients)check(obj(r)&&Object.keys(r).every(k=>['group','name','quantity','image'].includes(k))&&line(r.name,200)&&line(r.quantity,120)&&line(r.group,120)&&(r.image===undefined||typeof r.image==='string'&&/^(?:library:(?:ingredients|product_icons)\/[a-z0-9_]+|asset:[0-9a-f]{32}|canonical:recipes\/images\/[0-9]{3}\/ingredient-[a-f0-9]{64}\.webp)$/.test(r.image)),'Проверьте ингредиент или ссылку на его фотографию');
 check(Array.isArray(d.stepGroups)&&d.stepGroups.length<=20,'Слишком много групп шагов');
 const oldSteps=new Map(original.stepGroups.flatMap(g=>g.steps).map(s=>[s.id,s])),seen=new Set();let count=0;
 for(const g of d.stepGroups){
  check(obj(g)&&line(g.title,200)&&typeof g.alternative==='boolean'&&Array.isArray(g.steps),'Неверная группа шагов');
  for(const s of g.steps){
   check(++count<=100&&obj(s)&&typeof s.id==='string'&&s.id.startsWith(d.id+'-')&&/^[0-9A-Za-z-]{1,80}$/.test(s.id)&&!seen.has(s.id)&&line(s.title,200)&&prose(s.text,4000)&&Array.isArray(s.timers)&&s.timers.length<=12,'Проверьте шаг приготовления');seen.add(s.id);
   const previous=oldSteps.get(s.id);
   for(const [k,v] of Object.entries(s))if(!['id','title','text','timers','advice'].includes(k))check(previous&&same(v,previous[k]),'Неподдерживаемое поле шага: '+k);
   if(previous)for(const [k,v] of Object.entries(previous))if(!['id','title','text','timers','advice'].includes(k))check(same(s[k],v),'Потеря поля шага: '+k);
   for(const t of s.timers){check(obj(t)&&integer(t.minSeconds,1,604800)&&integer(t.maxSeconds,t.minSeconds,604800)&&(t.label===undefined||line(t.label,200)),'Проверьте диапазон таймера');for(const k of Object.keys(t))if(!['minSeconds','maxSeconds','label'].includes(k))check(previous?.timers?.some(o=>same(o[k],t[k])),'Неподдерживаемое поле таймера')}
   if(s.advice!==undefined){check(Array.isArray(s.advice)&&s.advice.length<=20,'Неверные советы');for(const a of s.advice){check(obj(a)&&prose(a.text,2000)&&(['tip','warning'].includes(a.type)||previous?.advice?.some(x=>same(x,a))),'Неверный совет');for(const k of Object.keys(a))if(!['type','text'].includes(k))check(previous?.advice?.some(o=>same(o[k],a[k])),'Неподдерживаемое поле совета')}}
  }
 }
 check(prose(d.notes,12000)&&obj(d.artwork)&&Object.keys(d.artwork).length<=102,'Неверные заметки или изображения');
 for(const [k,v] of Object.entries(d.artwork))check((k==='dish'||k==='ingredients'||seen.has(k))&&typeof v==='string'&&/^[0-9a-f]{32}$/.test(v),'Неверная ссылка на изображение');
 if(original.legacyLocked){
  // Advice belongs to an existing stable step ID; all other fields and ordering remain protected.
  const withoutAdvice=groups=>groups.map(g=>({...g,steps:g.steps.map(({advice,...step})=>step)}));
  check(same(d.ingredients.map(({image,...row})=>row),original.ingredients.map(({image,...row})=>row))&&same(withoutAdvice(d.stepGroups),withoutAdvice(original.stepGroups)),'Рецепт имеет условные группы: редактируйте их в прежней форме; структура и инструкции защищены от потери связей')
 }
 return d;
}
// Preserve the existing published ingredient format; no new schema or step links.
export function isOptionalIngredient(row){
 return /\(\s*по\s+желанию\s*\)/iu.test(row.name)||/^\s*по\s+желанию\s*$/iu.test(row.quantity);
}
export function setOptionalIngredient(row,enabled){
 if(enabled===isOptionalIngredient(row))return row;
 if(enabled){if(row.name.trim())row.name=row.name.trim()+' (по желанию)'}
 else {row.name=row.name.replace(/\s*\(\s*по\s+желанию\s*\)/giu,'').trim();if(/^\s*по\s+желанию\s*$/iu.test(row.quantity))row.quantity=''}
 return row;
}
export function authorReadiness(d){
 const missing=[];if(!d.meta.title.trim()||d.meta.title==='Новый рецепт')missing.push('Название');
 for(const [k,label] of [['cookingTime','Время'],['catalogLabel','Подпись каталога'],['yieldLabel','Выход блюда']])if(!d.meta[k].trim())missing.push(label);
 if(!d.ingredients.length||d.ingredients.some(r=>!r.name.trim()||!r.quantity.trim()||!r.group.trim()))missing.push('Заполненные ингредиенты');
 if(!d.stepGroups.length||d.stepGroups.some(g=>!g.title.trim()||!g.steps.length||g.steps.some(s=>!s.title.trim()||!s.text.trim()||s.timers.some(t=>!t.label?.trim())||s.advice?.some(a=>!a.text.trim()))))missing.push('Заполненные шаги, таймеры и советы');
 return missing;
}
export function authorMarkdown(d){
 const parts=['# '+d.meta.title];
 let group=null;for(const r of d.ingredients){if(group!==r.group){group=r.group;parts.push('','## '+group,'','| Ингредиент | Количество |','| --- | --- |')}parts.push('| '+r.name+' | '+r.quantity+' |')}
 for(const g of d.stepGroups){parts.push('','## '+g.title,'');for(const [i,s] of g.steps.entries()){parts.push((i+1)+'. '+s.text.replace(/\r?\n/g,' '));for(const a of s.advice??[])if(a.text.trim())parts.push('   - '+(a.type==='warning'?'Предупреждение: ':'Совет Гнома: ')+a.text.replace(/\r?\n/g,' '))}}
 if(d.meta.recipeTip.trim())parts.push('','## Совет Гнома','',d.meta.recipeTip);
 if(d.notes.trim())parts.push('','## Заметки','',d.notes);
 return parts.join('\n')+'\n';
}
