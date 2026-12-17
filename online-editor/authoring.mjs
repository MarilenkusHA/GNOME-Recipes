// Private authoring workspace. Never a publication or canonical-client contract.
import {rows,existingGroups,bareName,mappedChoiceRows} from './core.mjs';
export const categories='Блины и оладьи|Чай и напитки|Выпечка|Основные блюда|Супы|Салаты|Мясные блюда|Рыба и морепродукты|Паста и лапша|Десерты|Аэрогриль|Хлебопечка|Пароварка|Тестомес|Духовка|Сковорода'.split('|');
export const icons='leaf heart bread bolt star pot pastry oven pasta catalog'.split(' ');
export const questionFields=['cookingQuestion','kneadingQuestion'];
export const metaFields=['title','category','cookingTime','catalogLabel','catalogIcon','yieldLabel','basePortions','difficulty','recipeTip'];
const clone=x=>JSON.parse(JSON.stringify(x));
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const check=(v,m)=>{if(!v)throw Error(m)};
const line=(v,max=500)=>typeof v==='string'&&v.length<=max&&!/[\r\n|<>\x00-\x1f]/.test(v);
const prose=(v,max=4000)=>typeof v==='string'&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f<>]/.test(v);
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
export function editableChoiceSource(recipe){
 return !recipe.ingredientChoices&&!recipe.conditionalInstructions&&!recipe.methodGroups&&!recipe.methods&&!recipe.ingredientDetails&&!recipe.artworkException&&!recipe.stepGroups?.some(g=>g.steps?.some(s=>s.ingredientIds?.length||s.productIds?.length));
}
export function canEditAuthorIngredients(original,source){
 if(!original.legacyLocked||(!source?.ingredientChoices&&original.ingredients.some(r=>typeof r.choiceGroup==='string')))return true;
 const mapped=mappedChoiceRows(source);
 if(!mapped||source.methodGroups||source.methods||source.ingredientDetails||source.artworkException)return false;
 if(source.stepGroups.some(g=>g.steps.some(s=>s.ingredientIds?.length||s.productIds?.length)))return false;
 const grouped=existingGroups(source).flatMap(g=>g.indices);
 const ordinary=rows(source).filter(r=>!mapped.has(r.index)&&!grouped.includes(r.index));
 const base=source.ingredients?.filter(r=>!r.choiceOptions);
 return ordinary.length===base?.length&&ordinary.every((r,i)=>['name','quantity','group'].every(k=>r[k]===base[i][k]));
}
export function linkedSteps(source,row){
 if(!row.optionId)return [];
 const group=source?.ingredientChoices?.groups.find(g=>g.options.some(o=>o.id===row.optionId));
 return (source?.conditionalInstructions?.steps??[]).filter(rule=>rule.groups.includes(group?.id)).map(rule=>source.stepGroups.flatMap(g=>g.steps).find(s=>s.id===rule.stepId)?.title||rule.stepId);
}
export function authorChoiceGroups(doc){
 const groups=new Map();for(const r of doc.ingredients)if(r.choiceGroup){if(!groups.has(r.choiceGroup))groups.set(r.choiceGroup,[]);groups.get(r.choiceGroup).push(r)}
 return groups
}
export function authorChoiceErrors(doc){
 const out=[],all=new Set();for(const [id,rs] of authorChoiceGroups(doc)){
  if(rs.length<2||rs.length>20)out.push('Группа «На выбор»: нужно от 2 до 20 продуктов');
  if(new Set(rs.map(r=>r.group)).size!==1)out.push('Альтернативы должны находиться в одной группе ингредиентов');
  for(const r of rs){const key=r.name.trim().toLocaleLowerCase('ru').replace(/ё/g,'е');if(!key||all.has(key)||doc.ingredients.some(other=>other!==r&&other.name.trim().toLocaleLowerCase('ru').replace(/ё/g,'е')===key)||/\s+или\s+/iu.test(r.name)||isOptionalIngredient(r)||/\(один вариант\)/iu.test(r.quantity))out.push('Проверьте название и режим альтернативы: '+r.name);all.add(key)}
  if(rs.map(r=>r.name).join(' или ').length>200)out.push('Слишком длинное название группы «На выбор»');
 }
 return [...new Set(out)]
}
export function migrateAuthorChoices(doc,source){
 if(source?.ingredientChoices&&mappedChoiceRows(source)){
  const initial=makeAuthor(source);
  for(const row of doc.ingredients){
   if(Object.hasOwn(row,'optionId'))continue;
   const match=initial.ingredients.find(r=>r.optionId&&r.name===bareName(row.name)&&r.quantity===row.quantity&&r.group===row.group);
   if(match){row.name=match.name;row.optionId=match.optionId;if(match.choiceGroup)row.choiceGroup=match.choiceGroup}
  }
 }
 if(!source||!editableChoiceSource(source))return doc;
 const original=makeAuthor(source,existingGroups(source));
 for(const row of doc.ingredients){if(Object.hasOwn(row,'choiceGroup'))continue;const match=original.ingredients.find(r=>r.choiceGroup&&r.name===row.name&&r.quantity===row.quantity&&r.group===row.group);if(match)row.choiceGroup=match.choiceGroup}
 return doc
}
export function makeAuthor(recipe,legacyGroups=[]){
 const meta=Object.fromEntries(metaFields.map(k=>[k,recipe[k]??(k==='basePortions'?0:'')]));
 if(meta.category==='Домашняя выпечка')meta.category='Выпечка';
 for(const key of questionFields)if(recipe[key])meta[key]=recipe[key];
 const canonicalGroups=(editableChoiceSource(recipe)||mappedChoiceRows(recipe))?existingGroups(recipe):[];
 const optional=mappedChoiceRows(recipe);
 const ingredients=rows(recipe).map(r=>{
  const g=canonicalGroups.find(g=>g.indices.includes(r.index));
  const canonical=(recipe.ingredients??[]).find(x=>x.name===r.name&&x.quantity===r.quantity&&x.group===r.group);
  const option=g?(recipe.ingredients??[]).flatMap(x=>x.choiceOptions??[]).find(x=>x.name===r.name&&x.quantity===r.quantity):null;
  const image=option?.image??canonical?.image;
  return {...optional?.get(r.index),name:optional?.has(r.index)?bareName(r.name):r.name,quantity:r.quantity,group:r.group||'Ингредиенты',...(image?{image:'canonical:'+image}:{}),...(g?{choiceGroup:g.id}:{})}
 });
 return {id:recipe.id,meta,ingredients,stepGroups:clone(recipe.stepGroups??[]),notes:'',artwork:{},legacyLocked:!!(legacyGroups.length||canonicalGroups.length||recipe.ingredientChoices||recipe.conditionalInstructions||recipe.methodGroups)};
}
export function emptyAuthor(id){
 return {id,meta:{title:'Новый рецепт',category:'Основные блюда',cookingTime:'',catalogLabel:'',catalogIcon:'pot',yieldLabel:'',basePortions:1,difficulty:'Легко',recipeTip:''},ingredients:[{name:'',quantity:'',group:'Ингредиенты'}],stepGroups:[{title:'Приготовление',alternative:false,steps:[{id:id+'-1-1',title:'',text:'',timers:[]}]}],notes:'',artwork:{},legacyLocked:false};
}
export function validateAuthor(d,original,source){
 check(obj(d)&&Object.keys(d).sort().join()===Object.keys(original).sort().join()&&d.id===original.id&&d.legacyLocked===original.legacyLocked,'Неверный авторский черновик');
 const m=d.meta;check(obj(m)&&Object.keys(m).filter(k=>!questionFields.includes(k)).sort().join()===metaFields.slice().sort().join(),'Неверные поля рецепта');
 for(const key of questionFields)check(!Object.hasOwn(m,key)||line(m[key],100),'Вопрос для выбора способа должен быть одной строкой до 100 символов');
 check(line(m.title,200)&&(categories.includes(m.category)||m.category==='Домашняя выпечка')&&line(m.cookingTime,80)&&line(m.catalogLabel,22)&&icons.includes(m.catalogIcon)&&line(m.yieldLabel,100)&&integer(m.basePortions,0,60)&&['Легко','Средне','Сложно'].includes(m.difficulty)&&prose(m.recipeTip,2000),'Проверьте основные данные рецепта');
 check(Array.isArray(d.ingredients)&&d.ingredients.length<=150,'Слишком много ингредиентов');
 for(const r of d.ingredients)check(obj(r)&&Object.keys(r).every(k=>['group','name','quantity','image','choiceGroup','optionId','optional'].includes(k))&&(r.choiceGroup===undefined||r.choiceGroup===null||typeof r.choiceGroup==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(r.choiceGroup))&&line(r.name,200)&&line(r.quantity,120)&&line(r.group,120)&&(r.image===undefined||typeof r.image==='string'&&/^(?:library:(?:ingredients|product_icons)\/[a-z0-9_]+|asset:[0-9a-f]{32}|canonical:recipes\/product-icons\/[a-z][a-z0-9_]{0,63}\.webp|canonical:recipes\/images\/[0-9]{3}\/ingredient-[a-f0-9]{64}\.webp)$/.test(r.image)),'Проверьте ингредиент или ссылку на его фотографию');
 for(const row of d.ingredients)if(Object.hasOwn(row,'optional'))check(source?.ingredientChoices&&row.optional===true&&!row.choiceGroup&&!row.optionId,'Неверный режим продукта');
 const ids=new Set();
 for(const row of d.ingredients)if(row.optionId!==undefined&&row.optionId!==null){
  const before=original.ingredients.find(r=>r.optionId===row.optionId);
  check(before&&!ids.has(row.optionId)&&row.name===before.name,'Вариант связан со справочником. Сначала переведите продукт в обязательные.');
  ids.add(row.optionId);
 }
 for(const row of original.ingredients){
  const steps=linkedSteps(source,row);
  if(steps.length){
   const members=list=>list.filter(r=>r.optionId===row.optionId||(row.choiceGroup&&r.choiceGroup===row.choiceGroup)).map(({image,...rest})=>rest);
   check(same(members(d.ingredients),members(original.ingredients)),'Сначала измените условие шага «'+steps.join('», «')+'»');
  }
 }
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
  check((canEditAuthorIngredients(original,source)||same(d.ingredients.map(({image,...row})=>row),original.ingredients.map(({image,...row})=>row)))&&same(withoutAdvice(d.stepGroups),withoutAdvice(original.stepGroups)),'Рецепт имеет условные группы: редактируйте их в прежней форме; структура и инструкции защищены от потери связей')
 }
 return d;
}
// Preserve the existing published ingredient format; no new schema or step links.
export function isOptionalIngredient(row){
 return row.optional===true|| (!!row.optionId&&!row.choiceGroup)||/\(\s*по\s+желанию\s*\)/iu.test(row.name)||/^\s*по\s+желанию\s*$/iu.test(row.quantity);
}
export function setOptionalIngredient(row,enabled,structured=false){
 if(!enabled)delete row.optional;
 if(enabled&&structured){
  row.name=bareName(row.name);
  if(!row.optionId)row.optional=true;
  return row;
 }
 if(row.optionId&&!enabled)row.optionId=null;
 if(enabled===isOptionalIngredient(row))return row;
 if(enabled){if(row.name.trim())row.name=row.name.trim()+' (по желанию)'}
 else {row.name=row.name.replace(/\s*\(\s*по\s+желанию\s*\)/giu,'').trim();if(/^\s*по\s+желанию\s*$/iu.test(row.quantity))row.quantity=''}
 return row;
}
export function authorReadiness(d){
 const missing=authorChoiceErrors(d);if(!d.meta.title.trim()||d.meta.title==='Новый рецепт')missing.push('Название');
 for(const [k,label] of [['cookingTime','Время'],['catalogLabel','Подпись каталога'],['yieldLabel','Выход блюда']])if(!d.meta[k].trim())missing.push(label);
 if(!d.ingredients.length||d.ingredients.some(r=>!r.name.trim()||!r.quantity.trim()||!r.group.trim()))missing.push('Заполненные ингредиенты');
 if(!d.stepGroups.length||d.stepGroups.some(g=>!g.title.trim()||!g.steps.length||g.steps.some(s=>!s.title.trim()||!s.text.trim()||s.timers.some(t=>!t.label?.trim())||s.advice?.some(a=>!a.text.trim()))))missing.push('Заполненные шаги, таймеры и советы');
 return missing;
}
// Keep the dry-run and author form aligned with the actual publication prerequisites.
export function authorPublicationReadiness(doc,published){
 const missing=authorReadiness(doc);
 if(doc.meta.cookingTime.trim()&&!/[\d].*(мин|ч)/.test(doc.meta.cookingTime))missing.push('Время с числом и единицей (мин или ч)');
 if(!published&&!doc.artwork.dish)missing.push('Фото блюда');
 const priorSteps=new Set((published?.stepGroups??[]).flatMap(g=>g.steps.map(s=>s.id)));
 for(const group of doc.stepGroups)for(const step of group.steps)if(!priorSteps.has(step.id)&&!doc.artwork[step.id]){
  missing.push('Иллюстрация шага: '+(step.title||'без названия'));
 }
 return missing;
}
export function authorIngredientMarkdown(d){
 const parts=[];let group=null;for(const r of d.ingredients){if(group!==r.group){group=r.group;parts.push('','## '+group,'','| Ингредиент | Количество |','| --- | --- |')}parts.push('| '+r.name+' | '+r.quantity+' |')}return parts.join('\n').trim()+'\n'
}
export function authorMarkdown(d){
 const parts=['# '+d.meta.title,'',authorIngredientMarkdown(d).trim()];
 for(const g of d.stepGroups){parts.push('','## '+g.title,'');for(const [i,s] of g.steps.entries()){parts.push((i+1)+'. '+s.text.replace(/\r?\n/g,' '));for(const a of s.advice??[])if(a.text.trim())parts.push('   - '+(a.type==='warning'?'Предупреждение: ':'Совет Гнома: ')+a.text.replace(/\r?\n/g,' '))}}
 if(d.meta.recipeTip.trim())parts.push('','## Совет Гнома','',d.meta.recipeTip);
 if(d.notes.trim())parts.push('','## Заметки','',d.notes);
 return parts.join('\n')+'\n';
}

const photoKey=name=>name.toLowerCase().replace(/ё/g,'е').trim().replace(/\s+/g,' ').replace(/ *\(по желанию\)$/,'');
export function bookProductRef(row,products,choices){
 if(row.image)return row.image;
 const bound=choices?.groups?.flatMap(g=>g.options).find(o=>row.optionId&&o.id===row.optionId);
 if(bound)return products.find(p=>p.ref==='canonical:recipes/product-icons/'+bound.iconKey+'.webp')?.ref;
 const name=photoKey(row.name);
 if(!name)return;
 const first=name.split(' или ')[0];
 const group=choices?.groups?.find(g=>g.options.some(o=>photoKey(o.name)===first));
 const key=group?.options.find(o=>photoKey(o.name)===first)?.iconKey;
 const matches=products.filter(p=>p.ref.startsWith('canonical:recipes/product-icons/')&&
  (!key||p.ref==='canonical:recipes/product-icons/'+key+'.webp')&&
  p.names.some(n=>photoKey(n)===(key?first:name)));
 if(matches.length===1)return matches[0].ref;
}
