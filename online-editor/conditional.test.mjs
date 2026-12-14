import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {combinations,validateConditional,projectConditional,choiceIdentity} from './conditional.mjs';
import {validateIngredientChoices} from './choice-validator.mjs';
const f=JSON.parse(readFileSync(new URL('./fixtures/conditional-v1/examples.json',import.meta.url)));
const clone=x=>JSON.parse(JSON.stringify(x));
test('exact Android e292920 examples 903/904/905, base metadata preserved',()=>{
 for(const r of [...f.recipes,f.matrix.recipe]){validateIngredientChoices(r);validateConditional(r)}
 for(const c of f.cases){const r=f.recipes.find(x=>x.id===c.recipeId),s=r.stepGroups[0].steps[0],p=projectConditional(r,s,c.selection);assert.equal(p.overview,c.overview);assert.equal(p.step.text,c.text);assert.equal(p.tip,c.tip);assert.deepEqual({...p.step,text:s.text},s)}
 for(const c of f.matrix.cases){const r=f.matrix.recipe,s=r.stepGroups[0].steps[0],p=projectConditional(r,s,c.selection);assert.equal(p.overview,c.overview);assert.equal(p.step.text,c.text);assert.equal(p.tip,c.tip);assert.deepEqual({...p.step,text:s.text},s)}
});
test('reject incomplete, duplicate, dangling, unsafe and empty conditional branches; order preserves identity',()=>{
 const r=f.recipes[0];for(const change of [x=>x.conditionalInstructions.safeBase=false,x=>x.conditionalInstructions.steps[0].branches.pop(),x=>x.conditionalInstructions.steps[0].branches[1]=clone(x.conditionalInstructions.steps[0].branches[0]),x=>x.conditionalInstructions.steps[0].groups=['gone'],x=>x.conditionalInstructions.steps[0].stepId='missing',x=>x.conditionalInstructions.steps[0].branches[0].text=' ',x=>x.conditionalInstructions.steps[0].branches[0].tip='',x=>x.conditionalInstructions.steps[0].branches[0].when.extras='',x=>delete x.ingredientChoices,x=>x.stepGroups[0].steps[0].text='']){const a=clone(r);change(a);assert.throws(()=>validateConditional(a))}
 const m=clone(f.matrix.recipe);m.ingredientChoices.groups.reverse();m.ingredientChoices.groups[0].options.reverse();assert.equal(choiceIdentity(m.ingredientChoices),choiceIdentity(f.matrix.recipe.ingredientChoices));validateConditional(m);
 const many={groups:Array.from({length:4},(_,i)=>({id:'g'+i,mode:'one',options:Array.from({length:20},(_,j)=>({id:'o'+j}))}))};assert.throws(()=>combinations(many,['g0','g1','g2','g3']),/400/);assert.equal(combinations(many,['g0','g1']).length,400);
});
