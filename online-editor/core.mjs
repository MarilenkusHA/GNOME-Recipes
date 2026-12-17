function normalize(s){return String(s).toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ").trim()}

function rows(r){let group="",table=false;return r.markdown.split("\n").flatMap((line,index)=>{if(/^#{1,6}\s/.test(line)){group=line.replace(/^#+\s+/,"");table=false}const b=line.match(/^-\s+(.+?)\s+—\s+(.+)$/);if(b&&/^ингредиент/i.test(group))return [{index,group,name:b[1],quantity:b[2],type:"bullet"}];const m=line.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/);if(!m){if(line.trim())table=false;return []}const [,name,quantity]=m;if(/^(продукт|ингредиент|название)$/i.test(name)&&/количество/i.test(quantity)){table=true;return []}if(!table||/^:?-+:?$/.test(name))return [];return [{index,group,name,quantity,type:"table"}]})}

function search(book,q){const t=normalize(q);return book.flatMap(r=>{const hits=rows(r).filter(x=>normalize(x.name).includes(t));return !t||normalize(r.title).includes(t)||String(r.id)===t||String(r.id).padStart(3,"0")===t||hits.length?[{id:r.id,title:r.title,category:r.category,dishImage:r.dishImage??null,hits}]:[]})}

export const bareName=name=>name.replace(/\s*\(по желанию\)$/iu,'').trim();
export function mappedChoiceRows(source){
 const groups=source?.ingredientChoices?.groups;
 if(!groups?.length)return null;
 const list=rows(source),map=new Map();
 for(const g of groups)for(const o of g.options){
  const matches=list.filter(r=>bareName(r.name)===o.name&&r.group===o.group&&r.quantity===o.quantity);
  if(matches.length!==1||map.has(matches[0].index))return null;
  map.set(matches[0].index,{optionId:o.id,...(g.mode==='one'?{choiceGroup:g.id}:{})});
 }
 return map;
}

function stepList(r){
 const lines=r.markdown.split("\n");
 return (r.stepGroups??[]).flatMap(g=>g.steps.map(s=>({
  id:s.id,text:s.text,title:s.title,group:g.title,
  mirrors:lines.flatMap((line,i)=>{
   if(!/^\d+\.\s+/.test(line))return [];
   const body=line.replace(/^\d+\.\s+/,"");
   return body===s.text||(s.title&&body==='**'+s.title+'.** '+s.text)?[i]:[];
  })
 })));
}

function syncRow(source,result,row,name,quantity,draftOnly,options){
 // Resolve against the immutable source, never against earlier edits.
 const indices=source.ingredients.flatMap((x,i)=>x.name===row.name&&x.quantity===row.quantity&&x.group===row.group?[i]:[]);
 const ref=options?.get(row.index);
 if(ref&&!indices.length){
  const option=result.ingredientChoices.groups.flatMap(g=>g.options).find(o=>o.id===ref.optionId);
  if(bareName(name)!==option.name){
   if(!draftOnly)throw Error('Для замены варианта «'+option.name+'» используйте полный редактор');
   return;
  }
  option.quantity=quantity;
  return;
 }
 if(indices.length===1&&!ref){
  Object.assign(result.ingredients[indices[0]],{name,quantity});
 }else if(!draftOnly)throw Error('Не удалось однозначно определить продукт «'+row.name+'» в группе «'+row.group+'»');
}

function safeText(s,max=500){if(typeof s!=="string"||!s.trim()||s.length>max||/[\r\n|<>\\\x00-\x1f]/.test(s))throw Error("Недопустимый текст поля");return s.trim()}

function apply(r,patch,{draftOnly=false}={}){if(!Array.isArray(patch)||patch.length>100)throw Error("Неверный список изменений");const result=JSON.parse(JSON.stringify(r)),lines=result.markdown.split("\n"),used=new Set(),options=mappedChoiceRows(r);for(const p of patch){if(!p||typeof p!=="object")throw Error("Неверная правка");if(p.kind==="row"){const row=rows(r).find(x=>x.index===p.index);if(!row||row.name!==p.oldName||row.quantity!==p.oldQuantity||used.has("r"+p.index))throw Error("Конфликт строки");used.add("r"+p.index);const name=safeText(p.name),quantity=safeText(p.quantity);if(Array.isArray(r.ingredients))syncRow(r,result,row,name,quantity,draftOnly,options);lines[p.index]=row.type==="bullet"?"- "+name+" — "+quantity:lines[p.index].replace(/^(\|\s*)([^|]+?)(\s*\|\s*)([^|]+?)(\s*\|\s*)$/,(_,a,b,c,d,e)=>a+name+c+quantity+e)}else if(p.kind==="step"){const s=stepList(r).find(x=>x.id===p.id);if(!s||s.text!==p.oldText||used.has("s"+p.id))throw Error("Конфликт шага");used.add("s"+p.id);const v=safeText(p.text,3000);const other=stepList(r).filter(x=>x.id!==s.id&&x.text===s.text);const selected=p.mirrorIndices??(s.mirrors.length===1&&other.length===0?s.mirrors:[]);if(!Array.isArray(selected)||selected.some(i=>!s.mirrors.includes(i))||new Set(selected).size!==selected.length||selected.length>1)throw Error("Неверная копия шага");if(!draftOnly&&(s.mirrors.length!==1||selected.length!==1||other.length))throw Error("Неоднозначная синхронная копия шага — только черновик");for(const g of result.stepGroups)for(const step of g.steps)if(step.id===p.id)step.text=v;for(const i of selected){if(used.has("m"+i))throw Error("Одна копия выбрана для двух шагов");used.add("m"+i);lines[i]=lines[i].slice(0,-s.text.length)+v}}else throw Error("Неизвестный тип правки")}result.markdown=lines.join("\n");return result}

function preview(r,groups=[],selected={},portions=r.basePortions){
  const list=rows(r),excluded=new Set(),added=[];
  for(const g of groups){
    if(!["optional","one"].includes(g.mode)||!Array.isArray(g.indices)||(g.mode==="optional"?g.indices.length!==1:g.indices.length<2||g.indices.length>20)||new Set(g.indices).size!==g.indices.length)throw Error("Неверная группа выбора");
    for(const i of g.indices){if(excluded.has(i)||!list.some(x=>x.index===i))throw Error("Пересечение групп");excluded.add(i)}
    const choice=Object.hasOwn(selected,g.id)?selected[g.id]:(g.mode==="one"?g.indices[0]:null);
    if(choice!==null&&!g.indices.includes(choice)||g.mode==="one"&&choice===null)throw Error("Недопустимый выбор");
    if(choice!==null)added.push(list.find(x=>x.index===choice));
  }
  const factor=r.basePortions>0&&Number.isFinite(portions)&&portions>0?portions/r.basePortions:1;
  return [...list.filter(x=>!excluded.has(x.index)),...added].flatMap(x=>{
    const taste=normalize(x.quantity).includes("по вкусу");
    const name=normalize(x.name);
    const names=taste&&name==="соль, перец"?["Соль","Перец"]:taste&&name==="соль, черный перец"?["Соль","Чёрный перец"]:[x.name];
    const quantity=taste||factor===1?x.quantity:x.quantity.replace(/^(\d+(?:[,.]\d+)?)(?:([–-])(\d+(?:[,.]\d+)?))?(\s+(?:г|кг|мл|л|шт\.?|ч\. л\.|ст\. л\.|зубчик(?:а|ов)?))$/i,(_,a,sep,b,unit)=>[a,b].filter(Boolean).map(n=>String(Math.round(Number(n.replace(",","."))*factor*100)/100).replace(".",",")).join(sep??"")+unit);
    return names.map(n=>({...x,name:n,quantity}));
  });
}

function replaceRecord(raw,id,record){const book=JSON.parse(raw);if(!Array.isArray(book)||book.filter(r=>r.id===id).length!==1||record.id!==id)throw Error("Неверный каталог");let depth=0,start=-1,quoted=false,escaped=false;for(let i=0;i<raw.length;i++){const ch=raw[i];if(quoted){if(escaped)escaped=false;else if(ch==="\\")escaped=true;else if(ch==='"')quoted=false;continue}if(ch==='"'){quoted=true;continue}if(ch==="{"||ch==="["){if(depth===1&&ch==="{")start=i;depth++}else if(ch==="}"||ch==="]"){depth--;if(depth===1&&ch==="}"&&start>=0){const old=JSON.parse(raw.slice(start,i+1));if(old.id===id){if(JSON.stringify(old)===JSON.stringify(record))return raw;const prefix=raw.slice(raw.lastIndexOf("\n",start)+1,start),indent=/^\s*$/.test(prefix)?prefix:"";const replacement=JSON.stringify(record,null,2).split("\n").map((l,j)=>j?indent+l:l).join("\n");const output=raw.slice(0,start)+replacement+raw.slice(i+1);const after=JSON.parse(output);if(after.length!==book.length||after.some((x,j)=>x.id!==id&&JSON.stringify(x)!==JSON.stringify(book[j])))throw Error("Изменены посторонние рецепты");return output}start=-1}}}throw Error("Запись не найдена")}
export {normalize,rows,search,stepList,apply,preview,replaceRecord};


// Editor-only view model. Raw legacy quantities remain unchanged unless explicitly edited.
export const quantityUnits=['зубчика','зубчиков','зубчик','ст. л.','ч. л.','щепотка','щепотки','стакана','стакан','стаканов','кг','мл','шт.','шт','г','л'];
export function quantityParts(raw){
  const text=String(raw),taste=/по вкусу/i.test(text);
  if(/^по вкусу$/i.test(text.trim()))return {amount:'',unit:'',taste:true,raw:text,complex:false};
  const match=text.match(/^([\d.,½¼¾]+(?:\s*[–-]\s*[\d.,½¼¾]+)?)\s+(зубчика|зубчиков|зубчик|ст\. л\.|ч\. л\.|щепотка|щепотки|стакана|стакан|стаканов|кг|мл|шт\.?|г|л)(?:\s+(или по вкусу))?$/i);
  if(!match)return {amount:text,unit:'',taste,raw:text,complex:true};
  return {amount:match[1],unit:match[2],taste,raw:text,complex:false};
}
export function quantityText(parts){
  if(parts.complex)return safeText(parts.amount);
  const a=String(parts.amount??'').trim(),u=String(parts.unit??'').trim();
  if(!a&&!u&&parts.taste)return 'по вкусу';
  if(!/^(?:\d+(?:[,.]\d+)?|[½¼¾])(?:\s*[–-]\s*(?:\d+(?:[,.]\d+)?|[½¼¾]))?$/.test(a)||!quantityUnits.includes(u))throw Error('Введите количество или диапазон и выберите единицу');
  const range=a.split(/[–-]/).map(s=>s.trim());const number=s=>({'½':.5,'¼':.25,'¾':.75}[s]??Number(s.replace(',','.')));
  if(range.some(s=>!(number(s)>0))||range.length===2&&number(range[0])>number(range[1]))throw Error('Некорректный диапазон');
  return a+' '+u+(parts.taste?' или по вкусу':'');
}
const clone=x=>JSON.parse(JSON.stringify(x));
export function moveChoice(groups,index,target){
  const next=clone(groups);let destination=target?.id?next.find(g=>g.id===target.id):null;
  if(target?.id&&!destination)throw Error('Группа не найдена');
  if(destination?.indices.includes(index))return next;
  for(const g of next)g.indices=g.indices.filter(i=>i!==index);
  if(!target)return next.filter(g=>g.mode==='optional'?g.indices.length===1:g.indices.length>=2);
  if(destination){
    if(destination.mode!=='one')throw Error('Необязательная добавка — самостоятельная отметка');
    destination.indices.push(index);
  }else if(target.mode==='optional')next.push({id:'optional-'+index,mode:'optional',indices:[index]});
  else if(target.mode==='one'&&Number.isInteger(target.other)&&target.other!==index){
    for(const g of next)g.indices=g.indices.filter(i=>i!==target.other);
    next.push({id:'one-'+index+'-'+target.other,mode:'one',indices:[index,target.other]});
  }else throw Error('Выберите второй продукт для новой группы');
  return next.filter(g=>g.mode==='optional'?g.indices.length===1:g.indices.length>=2);
}
// Read existing legacy one-of markers generically, never infer optionality from display text.
export function existingGroups(recipe){
  const list=rows(recipe),groups=[];
  for(const [j,p] of (recipe.ingredients??[]).entries()){
    if(!/\(один вариант\)/i.test(p.quantity))continue;
    const names=p.name.split(/\s+или\s+/i).map(normalize);
    if(names.length<2||new Set(names).size!==names.length)continue;
    const matches=names.map(n=>list.filter(x=>normalize(x.name)===n&&x.group===p.group));
    if(matches.every(a=>a.length===1))groups.push({id:typeof p.choiceGroupId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(p.choiceGroupId)?p.choiceGroupId:'legacy-'+j,mode:'one',indices:matches.map(a=>a[0].index)});
  }
  return groups;
}
const groupSignature=groups=>JSON.stringify(groups.map(g=>[g.mode,[...g.indices]]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
export function choiceBlock(original,next,patch=[]){
  if(groupSignature(original)!==groupSignature(next))return 'Изменение состава или режима выбора не поддержано текущими Android/PWA. Сохраните приватный черновик.';
  const indices=new Set(original.flatMap(g=>g.indices));
  if(patch.some(p=>p.kind==='row'&&indices.has(p.index)))return 'Редактирование отдельных вариантов существующей группы требует согласованного формата клиентов. Только черновик.';
  return null;
}
// Conservative lexical candidates, not an automatic rewrite or a linguistic guarantee.
const words=s=>normalize(s).match(/[а-яa-z0-9]+/g)||[];
const stop=new Set(['по','желанию','вкусу','или','для','без','с','и','на','в','шт','г','мл','измельченный','свежий']);
const stem=s=>{
  if(s.length<4)return s;
  return s.replace(/(?:иями|ами|ями|ого|ему|ому|ыми|ими|ая|яя|ое|ее|ые|ие|ую|юю|ов|ев|ам|ям|ах|ях|ой|ей|ом|ем|ы|и|а|я|у|ю|е|о)$/,'');
};
function phraseTokens(s){return words(s.replace(/\([^)]*\)/g,'')).filter(w=>!stop.has(w)).map(stem).filter(w=>w.length>=3)}
export function linkedSteps(recipe,row,{aliases=[],newName=''}={}){
  const structured=(recipe.ingredients??[]).filter(p=>normalize(p.name)===normalize(row.name)&&p.group===row.group);
  const detail=(recipe.ingredientDetails??[]).filter(p=>normalize(p.name)===normalize(row.name)&&(!p.group||p.group===row.group));
  const ids=new Set([...structured,...detail].flatMap(p=>[p.id,p.productId].filter(Boolean)));
  const phrases=[row.name,newName,...aliases].filter(Boolean).map(phraseTokens).filter(x=>x.length);
  const source=(recipe.stepGroups??[]).flatMap(g=>g.steps??[]);
  return stepList(recipe).map(step=>{
    const real=source.find(x=>x.id===step.id),refs=[...(real?.ingredientIds??[]),...(real?.productIds??[])];
    const structural=refs.some(id=>ids.has(id));
    const tokens=new Set(words(step.text).map(stem));
    const lexical=phrases.some(p=>p.every(w=>tokens.has(w)));
    const partial=!lexical&&phrases.some(p=>p.some(w=>tokens.has(w)));
    return {...step,match:structural?'structure':lexical?'name':partial?'partial':'manual'};
  }).sort((a,b)=>['structure','name','partial','manual'].indexOf(a.match)-['structure','name','partial','manual'].indexOf(b.match));
}
export function draftRecipe(recipe,patch){return apply(recipe,patch,{draftOnly:true})}
// Proposed versioned client contract, for preview only until separately implemented.
export const choiceContractVersion=1;
export function choiceContract(recipe,groups,{iconFor=()=>null}={}){
  const list=rows(recipe);preview(recipe,groups);
  const optionId=i=>'ingredient-'+recipe.id+'-'+i;
  return {version:choiceContractVersion,recipeId:recipe.id,groups:groups.map(g=>({
    id:g.id,mode:g.mode,default:g.mode==='optional'?null:optionId(g.indices[0]),
    options:g.indices.map(i=>{const row=list.find(x=>x.index===i),p=(recipe.ingredients??[]).find(x=>x.name===row.name&&x.group===row.group&&x.quantity===row.quantity);return {id:p?.id||optionId(i),sourceLine:i,productId:p?.productId||null,iconKey:iconFor(row.name),name:row.name,quantity:row.quantity,group:row.group,shopping:true}})
  })).map(g=>({...g,default:g.mode==='optional'?null:g.options[0].id}))};
}
