// RED-01.2C: shared v1 wire validation; no legacy row indices.
import {readFileSync} from 'node:fs';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/choice-v1/examples.json',import.meta.url),'utf8'));
export const testRegistry=fixture.products;
const own=(o,k)=>Object.hasOwn(o,k);
const object=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const exact=(o,keys)=>object(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));
const fail=(message,code='CHOICE_INVALID')=>{throw Object.assign(Error(message),{code})};
const check=(v,m)=>{if(!v)fail(m)};
export const validChoiceId=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(s)&&!/[^\w-]/.test(s)&&s!=='constructor'&&s!=='prototype';
const validIcon=s=>typeof s==='string'&&/^[a-z][a-z0-9_]{0,63}$/.test(s)&&! /[^a-z0-9_]/.test(s);
const validText=s=>typeof s==='string'&&s.trim().length>0&&[...s].length<=200;
const bare=s=>typeof s==='string'?s.trim().toLowerCase().replace(/ё/g,'е').replace(/\s*\([^)]*\)\s*$/u,'').replace(/\s+/g,' ').trim():'';
// Scope aliases so a recipe-specific picture never wins global product matching.
export const photoAlias=(id,name)=>[...('Рецепт №'+id+' · '+name)].slice(0,200).join('');
export function validateIngredientChoices(recipe,registry=testRegistry){
 check(object(recipe),'Некорректный рецепт');
 if(!own(recipe,'ingredientChoices'))return [];
 const c=recipe.ingredientChoices;
 check(exact(c,['version','recipeId','groups']),'Неверные поля ingredientChoices v1');
 check(Number.isSafeInteger(recipe.id)&&recipe.id>0&&c.version===1&&c.recipeId===recipe.id,'Неверная версия или recipeId');
 check(Number.isSafeInteger(recipe.basePortions)&&recipe.basePortions>0,'Неверные базовые порции');
 check(Array.isArray(c.groups)&&c.groups.length>=1&&c.groups.length<=40,'Требуется 1–40 групп');
 check(Array.isArray(registry)||registry instanceof Map,'Нет проверенного справочника');
 const gs=new Set(),os=new Set(),ps=new Set();
 for(const g of c.groups){
  check(exact(g,['id','mode','default','options'])&&validChoiceId(g.id)&&!gs.has(g.id),'Неверный или повторный ID группы');gs.add(g.id);
  check(Array.isArray(g.options),'Неверные варианты');
  check(g.mode==='optional'?g.options.length===1&&g.default===null:g.mode==='one'&&g.options.length>=2&&g.options.length<=20&&validChoiceId(g.default),'Неверный режим, default или число вариантов');
  for(const o of g.options){
   check(exact(o,['id','productId','iconKey','name','quantity','group','shopping']),'Неутверждённое или отсутствующее поле варианта');
   check(validChoiceId(o.id)&&validChoiceId(o.productId)&&!os.has(o.id)&&!ps.has(o.productId),'Неверный или повторный ID варианта/продукта');
   os.add(o.id);ps.add(o.productId);
   if(registry instanceof Map){
    check(validIcon(o.iconKey)&&validText(o.name)&&[...(registry.get(o.iconKey)??[])].some(n=>normalizeAlias(n)===normalizeAlias(o.name)||(o.iconKey.startsWith('photo_')&&n===photoAlias(recipe.id,o.name))),
     'Не найдена иконка для «'+String(o.name)+'» ('+String(o.iconKey)+'). Проверьте файл и название в справочнике книги.');
   }else check(validIcon(o.iconKey)&&registry.some(p=>p.id===o.productId&&p.iconKey===o.iconKey),'Неизвестный productId/iconKey');
   check([o.name,o.quantity,o.group].every(validText)&&typeof o.shopping==='boolean','Неверные текстовые поля или shopping');
  }
  check(g.mode==='optional'||g.options.some(o=>o.id===g.default),'default не входит в варианты группы');
 }
 check(Array.isArray(recipe.ingredients)&&recipe.ingredients.every(object),'Неверные обычные ингредиенты');
 const base=[...recipe.ingredients,...(Array.isArray(recipe.ingredientDetails)?recipe.ingredientDetails:[])];
 for(const o of c.groups.flatMap(g=>g.options)){
  if(base.some(x=>x.productId===o.productId||x.id===o.productId||bare(x.name)===bare(o.name)))fail('Конфликт со старой строкой: требуется однозначная привязка. Только черновик.','CHOICE_LEGACY_CONFLICT');
 }
 if(['methodGroups','methods'].some(k=>Array.isArray(recipe[k])&&recipe[k].length))fail('Связь выбора со способом приготовления не согласована. Только черновик.','CHOICE_LEGACY_CONFLICT');
 return c.groups;
}

// Product IDs are recipe-local. The book indexes icon keys by ingredient aliases.
export async function bookIcons(snapshot,github,candidate){
 const file='recipes/product-icons/index.json';
 const edited=candidate?.textFiles?.get(file);
 const sha=snapshot.entries.get(file);
 check(edited!==undefined||sha,'Нет справочника иконок книги');
 const raw=edited??(await github.readAt(snapshot.ref,file,sha)).toString('utf8');
 const index=JSON.parse(raw);
 check(object(index),'Некорректный справочник иконок');
 const keys=new Map();
 for(const [key,names] of Object.entries(index)){
  check(validIcon(key)&&Array.isArray(names)&&names.length&&names.every(validText),'Некорректная запись справочника иконок');
  const path='recipes/product-icons/'+key+'.webp';
  if(snapshot.entries.has(path)||candidate?.assets?.has(path))keys.set(key,new Set(names));
 }
 keys.indexRaw=raw;return {raw,keys};
}
const normalizeAlias=name=>name.trim().toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ');
