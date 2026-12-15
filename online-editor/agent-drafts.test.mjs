import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectAgentDraft,buildAgentCandidate} from './agent-drafts.mjs';
function fixture(){
 const old={id:12,title:'Existing'},recipe={id:13,title:'New',category:'Основные блюда',markdown:'# New',cookingTime:'20 мин',catalogLabel:'New',catalogIcon:'pot',yieldLabel:'1 порция',difficulty:'Легко',basePortions:1,recipeTip:'Tip',ingredients:[{name:'Мука',group:'Ингредиенты',quantity:'100 г'}],notes:[],dishImage:'recipes/photos/013.webp',ingredientImage:'recipes/ingredients/013.webp',stepGroups:[{title:'Подготовка',alternative:false,steps:[{id:'13-1-1',title:'Замес',text:'Замесите',image:'recipes/images/013/13-1-1.webp',timers:[],advice:[{type:'tip',text:'Совет'}]}]}]};
 const base={catalog:[old],entries:new Map([['data.json','old']])},draft={catalog:[old,recipe],entries:new Map([['data.json','new'],[recipe.dishImage,'a'],[recipe.ingredientImage,'b'],[recipe.stepGroups[0].steps[0].image,'c']])};
 return {base,draft,recipe};
}
test('complete immutable draft; never allow unrelated changes',()=>{
 const {base,draft}=fixture();assert.equal(inspectAgentDraft(base,draft).recipe.id,13);
 draft.entries.set('unrelated.txt','x');assert.throws(()=>inspectAgentDraft(base,draft),/Лишнее/);
});
test('publish on latest catalog; assign fresh ID and remap all artwork',async()=>{
 const {base,draft}=fixture(),catalog=[...base.catalog,{id:13,title:'Other'}],current={catalog,raw:JSON.stringify(catalog),entries:new Map([['data.json','latest']])};
 const c=await buildAgentCandidate(current,base,draft,async()=>Buffer.from('test'));
 assert.equal(c.id,14);assert.deepEqual(JSON.parse(c.raw).slice(0,-1),catalog);assert.equal(c.recipe.stepGroups[0].steps[0].id,'14-1-1');assert.ok(c.assets.has('recipes/images/014/14-1-1.webp'));assert.ok(c.assets.has('recipes/photos/014.webp'));
 await assert.rejects(buildAgentCandidate({...current,catalog:[...catalog,{id:14,title:'New'}]},base,draft,async()=>Buffer.from('test')),/уже опубликован/);
});
test('unverified incomplete advice cannot be previewed as complete',()=>{const {base,draft,recipe}=fixture();recipe.stepGroups[0].steps[0].advice=[];assert.throws(()=>inspectAgentDraft(base,draft),/совета/)});
