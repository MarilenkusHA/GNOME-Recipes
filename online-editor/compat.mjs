// Adapter pinned to audited Android bundled snapshot; no guessing or client changes.
import {readFileSync} from 'node:fs';
import {apply,choiceBlock} from './core.mjs';
import {iconFor} from './icons.mjs';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/android-baseline.json',import.meta.url),'utf8'));
const clone=x=>JSON.parse(JSON.stringify(x));
export function androidFields(recipe){
  if(Array.isArray(recipe.ingredients)&&Array.isArray(recipe.notes))return clone(recipe);
  const old=fixture.recipes.find(x=>x.id===recipe.id&&x.sourceMarkdown===recipe.markdown);
  if(!old)throw Error('Для этой версии не подтверждены структурированные ингредиенты и заметки Android');
  const next=clone(recipe);
  if(!Array.isArray(next.ingredients))next.ingredients=clone(old.ingredients);
  if(!Array.isArray(next.notes))next.notes=clone(old.notes);
  return next;
}
export function candidate(recipe,patch,restore=null){
  if(restore)return androidFields(restore);
  const edited=apply(recipe,patch);
  if(edited.markdown===recipe.markdown)return edited;
  return apply(androidFields(recipe),patch);
}
// Audited field-level contract; not a device test.
export function checkAndroidFields(old,next){
  if(next.markdown!==old.markdown&&(!Array.isArray(next.ingredients)||!next.ingredients.length||!Array.isArray(next.notes)))throw Error('Несовместимый изменённый рецепт Android');
  if(Array.isArray(next.ingredients))for(const p of next.ingredients)if(typeof p.name!=='string'||!p.name.trim()||typeof p.quantity!=='string'||typeof p.group!=='string')throw Error('Некорректный ингредиент Android');
  return true;
}

export function publicationBlock(recipe,originalGroups,patch,groups,restore=null){
  const reason=choiceBlock(originalGroups,groups,patch);
  if(reason)return reason;
  for(const p of patch){
    if(p.kind==='row'&&p.name!==p.oldName){
      const old=iconFor(p.oldName),next=iconFor(p.name);
      if(old&&old!==next)return 'Новое название не сопоставлено прежней иконке Android. Только черновик до подтверждения справочника.';
    }
  }
  try{const next=candidate(recipe,patch,restore);checkAndroidFields(recipe,next);return null}
  catch(e){return e.message+' — сохранено только в черновике.'}
}
