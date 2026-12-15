// Immutable, CI-checked agent drafts. Publishing always builds on current main.
import {createHash} from 'node:crypto';
const need=(ok,message)=>{if(!ok)throw Error(message)};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const copy=x=>JSON.parse(JSON.stringify(x));
export const agentBranch=/^recipe\/agent-\d{3}-[a-z0-9][a-z0-9-]{0,80}$/;
const iconPath=/^recipes\/product-icons\/[a-z][a-z0-9_]{0,63}\.webp$/;
const registry='recipes/product-icons/index.json';
const titleKey=s=>s.trim().toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ');
const filled=x=>typeof x==='string'&&x.trim().length>0;
export function inspectAgentDraft(base,draft){
 need(Array.isArray(base.catalog)&&Array.isArray(draft.catalog)&&draft.catalog.length===base.catalog.length+1&&eq(draft.catalog.slice(0,-1),base.catalog),'Черновик должен добавлять ровно один рецепт');
 const recipe=draft.catalog.at(-1),id=recipe.id,n=String(id).padStart(3,'0');
 need(Number.isInteger(id)&&id===Math.max(0,...base.catalog.map(r=>r.id))+1,'Неверный номер черновика');
 for(const k of ['title','category','markdown','cookingTime','catalogLabel','catalogIcon','yieldLabel','difficulty','recipeTip'])need(filled(recipe[k]),'Не заполнено: '+k);
 need(Array.isArray(recipe.ingredients)&&recipe.ingredients.length&&Array.isArray(recipe.notes)&&Array.isArray(recipe.stepGroups)&&recipe.stepGroups.length,'Неполный рецепт');
 const paths=new Set(),steps=new Set();
 const add=(actual,expected)=>{need(actual===expected&&draft.entries.has(actual)&&!base.entries.has(actual),'Нет нового изображения: '+expected);paths.add(actual)};
 add(recipe.dishImage,'recipes/photos/'+n+'.webp');add(recipe.ingredientImage,'recipes/ingredients/'+n+'.webp');
 for(const row of recipe.ingredients){
  need(['name','group','quantity'].every(k=>filled(row[k])),'Неполный ингредиент');
  if(row.image){need(new RegExp('^recipes/images/'+n+'/ingredient-[a-f0-9]{64}\\.webp$').test(row.image),'Неверное изображение ингредиента');add(row.image,row.image)}
 }
 for(const g of recipe.stepGroups){
  need(filled(g.title)&&typeof g.alternative==='boolean'&&Array.isArray(g.steps)&&g.steps.length,'Неполная группа');
  for(const st of g.steps){
   need(typeof st.id==='string'&&new RegExp('^'+id+'-[A-Za-z0-9-]+$').test(st.id)&&!steps.has(st.id),'Неверный ID шага');steps.add(st.id);
   need(filled(st.title)&&filled(st.text)&&Array.isArray(st.timers)&&Array.isArray(st.advice)&&st.advice.some(a=>a.type==='tip'&&filled(a.text))&&st.advice.every(a=>['tip','warning'].includes(a.type)&&filled(a.text)),'Нет полного шага или совета');
   add(st.image,'recipes/images/'+n+'/'+st.id+'.webp');
  }
 }
 const changed=new Set([...base.entries.keys(),...draft.entries.keys()].filter(k=>base.entries.get(k)!==draft.entries.get(k)));
 const icons=new Set();
 for(const path of changed){
  if(path==='data.json'||path===registry||paths.has(path))continue;
  need(iconPath.test(path)&&draft.entries.has(path)&&!base.entries.has(path),'Лишнее изменение в черновике: '+path);icons.add(path);
 }
 need(changed.has('data.json')&&[...paths].every(k=>changed.has(k)),'Комплект изображений не внесён в черновик');
 return {recipe,paths,icons,registryChanged:changed.has(registry)};
}
function mergeRegistry(base,edited,latest,icons){
 const result=copy(latest);
 for(const [key,aliases] of Object.entries(base))need(Array.isArray(edited[key])&&aliases.every(x=>edited[key].includes(x)),'Удаление существующих синонимов запрещено');
 for(const [key,aliases] of Object.entries(edited)){
  need(/^[a-z][a-z0-9_]{0,63}$/.test(key)&&Array.isArray(aliases)&&aliases.length&&aliases.every(filled),'Неверная запись библиотеки');
  if(!Object.hasOwn(base,key))need(icons.has('recipes/product-icons/'+key+'.webp'),'Нет нового оригинала иконки');
  result[key]=[...new Set([...(result[key]??[]),...aliases.filter(a=>!(base[key]??[]).includes(a))])];
 }
 for(const path of icons)need(Object.hasOwn(edited,path.split('/').at(-1).slice(0,-5)),'Незарегистрированная иконка');
 return result;
}
export async function buildAgentCandidate(current,base,draft,read){
 const checked=inspectAgentDraft(base,draft),recipe=copy(checked.recipe),old=recipe.id,id=Math.max(0,...current.catalog.map(r=>r.id))+1;
 need(!current.catalog.some(r=>titleKey(r.title)===titleKey(recipe.title)),'Рецепт с таким названием уже опубликован');
 need(id<=999,'Закончились ID, поддерживаемые клиентами');
 const oldN=String(old).padStart(3,'0'),n=String(id).padStart(3,'0');
 if(id!==old)need(!recipe.ingredientChoices&&!recipe.conditionalInstructions&&!recipe.methodGroups,'Для черновика с условными связями нужен новый ID; черновик сохранён');
 const assets=new Map(),textFiles=new Map();
 const remap=path=>path.replace('recipes/photos/'+oldN+'.webp','recipes/photos/'+n+'.webp').replace('recipes/ingredients/'+oldN+'.webp','recipes/ingredients/'+n+'.webp').replace('recipes/images/'+oldN+'/','recipes/images/'+n+'/').replace(new RegExp('/'+old+'-([^/]+)\\.webp$'),'/'+id+'-$1.webp');
 for(const path of checked.paths){
  const dest=remap(path);need(!current.entries.has(dest),'Новый путь уже существует: '+dest);
  const bytes=await read(draft,path);
  if(path.includes('/ingredient-'))need(createHash('sha256').update(bytes).digest('hex')===path.split('ingredient-').at(-1).slice(0,-5),'Неверный хеш картинки');
  assets.set(dest,bytes);
 }
 recipe.id=id;recipe.dishImage=remap(recipe.dishImage);recipe.ingredientImage=remap(recipe.ingredientImage);
 for(const row of recipe.ingredients)if(row.image)row.image=remap(row.image);
 for(const g of recipe.stepGroups)for(const st of g.steps){st.id=id+st.id.slice(String(old).length);st.image=remap(st.image)}
 if(checked.registryChanged||checked.icons.size){
  const parse=async snap=>JSON.parse((await read(snap,registry)).toString('utf8'));
  const [before,edited,latest]=await Promise.all([parse(base),parse(draft),parse(current)]);
  const merged=mergeRegistry(before,edited,latest,checked.icons);
  for(const path of checked.icons){
   if(current.entries.has(path)){need(current.entries.get(path)===draft.entries.get(path),'В книге появилась другая версия иконки: '+path);continue}
   assets.set(path,await read(draft,path));
  }
  for(const key of Object.keys(merged))need(current.entries.has('recipes/product-icons/'+key+'.webp')||assets.has('recipes/product-icons/'+key+'.webp'),'Нет иконки из справочника: '+key);
  if(!eq(merged,latest))textFiles.set(registry,JSON.stringify(merged,null,2)+'\n');
 }
 const end=current.raw.lastIndexOf(']');need(end>=0,'Неверный каталог');
 const raw=current.raw.slice(0,end).trimEnd()+(current.catalog.length?',':'')+'\n  '+JSON.stringify(recipe,null,2).split('\n').join('\n  ')+'\n]\n';
 need(eq(JSON.parse(raw).slice(0,-1),current.catalog),'Посторонние рецепты изменены');
 return {id,recipe,raw,assets,textFiles};
}
