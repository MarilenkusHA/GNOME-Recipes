import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeAuthor,emptyAuthor} from './authoring.mjs';
import {existingGroups} from './core.mjs';
import {describeAuthorChanges,resolveAuthorStatus} from './status.mjs';

const book=JSON.parse(readFileSync(new URL('../data.json',import.meta.url)));
const recipe=book.find(row=>row.id===4);
const baseline=makeAuthor(recipe,existingGroups(recipe));
const baking=book.find(row=>row.category==='Домашняя выпечка');
const copy=()=>structuredClone(baseline);

test('published recipe opens with no semantic changes; 40 → 41 → 40 g clears the change state',()=>{
  const unchanged=copy();assert.deepEqual(describeAuthorChanges(baseline,unchanged),{changed:false,changes:[]});
  const index=unchanged.ingredients.findIndex(row=>row.name==='Грецкие орехи');assert.ok(index>=0);
  unchanged.ingredients[index].quantity='41 г';
  const changed=describeAuthorChanges(baseline,unchanged);assert.equal(changed.changed,true);assert.ok(changed.changes.includes('Ингредиенты, количества и варианты'));
  unchanged.ingredients[index].quantity='40 г';
  assert.deepEqual(describeAuthorChanges(baseline,unchanged),{changed:false,changes:[]});
});

test('all semantic fields contribute, formatting-only differences and legacy category do not',()=>{
  const legacy=makeAuthor(baking,existingGroups(baking));legacy.meta.category='Выпечка';
  const originalLegacy=makeAuthor(baking,existingGroups(baking));
  assert.equal(describeAuthorChanges(originalLegacy,legacy).changed,false);
  const trimmed=copy();trimmed.meta.title='  '+trimmed.meta.title+'  ';
  assert.equal(describeAuthorChanges(baseline,trimmed).changed,false);
  const title=copy();title.meta.title+='!';
  assert.deepEqual(describeAuthorChanges(baseline,title).changes,['Основные данные рецепта']);
  const quantity=copy();quantity.ingredients[0].quantity+='  ';
  assert.equal(describeAuthorChanges(baseline,quantity).changed,false);
  const ingredient=copy();ingredient.ingredients[0].quantity+=' +';
  assert.ok(describeAuthorChanges(baseline,ingredient).changes.includes('Ингредиенты, количества и варианты'));
  const step=copy();step.stepGroups[0].steps[0].text+=' Изменение.';
  assert.ok(describeAuthorChanges(baseline,step).changes.includes('Шаги и порядок приготовления'));
  const timer=copy();timer.stepGroups[0].steps[0].timers.push({label:'QA',minSeconds:40,maxSeconds:40});
  assert.ok(describeAuthorChanges(baseline,timer).changes.includes('Таймеры'));
  const advice=copy();advice.stepGroups[0].steps[0].advice=[{type:'tip',text:'Совет'}];
  assert.ok(describeAuthorChanges(baseline,advice).changes.includes('Советы Гнома'));
  const recipeTip=copy();recipeTip.meta.recipeTip+=' совет';
  assert.ok(describeAuthorChanges(baseline,recipeTip).changes.includes('Советы Гнома'));
  const notes=copy();notes.notes='Проверить';
  assert.ok(describeAuthorChanges(baseline,notes).changes.includes('Заметки редактора'));
  const image=copy();image.artwork.dish='a'.repeat(32);
  assert.ok(describeAuthorChanges(baseline,image).changes.includes('Фотографии и иллюстрации'));
  const product=copy();product.ingredients[0].image='asset:'+'b'.repeat(32);
  assert.ok(describeAuthorChanges(baseline,product).changes.includes('Фотографии и иллюстрации'));
});

test('status model does not confuse drafts, PR creation, server confirmation or unavailable status',()=>{
  const same={changed:false,changes:[]},changed={changed:true,changes:['Советы Гнома']};
  assert.equal(resolveAuthorStatus({existing:true,changes:same}).state,'published');
  assert.equal(resolveAuthorStatus({existing:false,changes:same,missing:['Название']}).state,'new-draft');
  assert.deepEqual(resolveAuthorStatus({existing:false,missing:['Название']}).missing,['Название']);
  assert.equal(resolveAuthorStatus({existing:true,changes:changed}).state,'waiting');
  assert.equal(resolveAuthorStatus({existing:true,changes:changed,sourceChanged:true}).state,'conflict');
  assert.equal(resolveAuthorStatus({existing:true,changes:changed,operation:{status:'submitting'}}).state,'publishing');
  assert.equal(resolveAuthorStatus({existing:true,changes:changed,operation:{status:'unknown'}}).state,'unknown');
  assert.equal(resolveAuthorStatus({existing:true,changes:changed,review:{state:'open',merged:false}}).state,'review');
  assert.equal(resolveAuthorStatus({existing:true,changes:changed,review:{state:'closed',merged:false}}).state,'review-closed');
  assert.equal(resolveAuthorStatus({existing:true,changes:changed,review:{state:'unknown',merged:false}}).state,'unknown');
  assert.equal(resolveAuthorStatus({existing:true,changes:changed,review:{state:'closed',remoteMerged:true,merged:false}}).state,'merge-pending');
  assert.equal(resolveAuthorStatus({existing:true,changes:changed,review:{state:'closed',merged:true}}).state,'published');
});
