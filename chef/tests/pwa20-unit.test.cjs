'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),book=require('../book.js');
const clone=value=>JSON.parse(JSON.stringify(value));
const recipe=()=>({
 id:9042,title:'Проверка условного рецепта',basePortions:2,
 ingredients:[{name:'Соль',quantity:'2 г',group:'Основное'}],
 ingredientChoices:{version:1,recipeId:9042,groups:[
  {id:'herbs',mode:'optional',default:null,options:[{id:'dill',productId:'dill',iconKey:'dill',name:'Укроп',quantity:'5 г',group:'Основное',shopping:true}]},
  {id:'sauce',mode:'one',default:'sour',options:[{id:'sour',productId:'sour_cream',iconKey:'sour_cream',name:'Сметана',quantity:'50 г',group:'Основное',shopping:true},{id:'tomato',productId:'tomato_paste',iconKey:'tomato_paste',name:'Томатная паста',quantity:'30 г',group:'Основное',shopping:true}]}
 ]},
 conditionalInstructions:{version:1,recipeId:9042,safeBase:true,steps:[{stepId:'9042-1',groups:['herbs','sauce'],branches:[
  {when:{herbs:null,sauce:'sour'},overview:'Смешать со сметаной',text:'Добавьте сметану.',tip:null},
  {when:{herbs:null,sauce:'tomato'},overview:'Смешать с томатом',text:'Добавьте томатную пасту.',tip:'Следите за густотой.'},
  {when:{herbs:'dill',sauce:'sour'},overview:'Укроп и сметана',text:'Добавьте укроп и сметану.',tip:'Порвите укроп руками.'},
  {when:{herbs:'dill',sauce:'tomato'},overview:'Укроп и томат',text:'Добавьте укроп и томатную пасту.',tip:null}
 ]}]},
 stepGroups:[{title:'Приготовление',alternative:false,steps:[{id:'9042-1',title:'Смешать',text:'Смешайте основу.',timers:[]}]}]
});

test('verified manifest icons prefer explicit key, then the longest alias, and never unverified files',()=>{
 const rules={salt:['соль'],sea_salt:['морская соль'],beef:['говядина']};
 assert.equal(book.productIcon('Морская соль','beef',rules,['beef','sea_salt']),'recipes/product-icons/beef.webp');
 assert.equal(book.productIcon('Морская соль',null,rules,['beef','sea_salt']),'recipes/product-icons/sea_salt.webp');
 assert.equal(book.productIcon('Соль',null,rules,['beef']),null);
 assert.equal(book.productIcon('Крупа',null,rules,['beef']),null);
});

test('conditional instructions require the complete choice combination and project text and advice',()=>{
 const r=recipe();
 assert.equal(book.catalogValid([r]),true);
 const step=r.stepGroups[0].steps[0];
 assert.equal(book.conditionalOverview(r,step,{}),'Смешать со сметаной');
 assert.equal(book.conditionalInstruction(r,step,{}),'Смешайте основу.\n\nДобавьте сметану.');
 assert.equal(book.conditionalOverview(r,step,{herbs:'dill',sauce:'tomato'}),'Укроп и томат');
 assert.deepEqual(book.adviceFor(r,step,{},{herbs:'dill',sauce:'sour'}).map(x=>x.text),['Порвите укроп руками.']);
 assert.deepEqual(book.projectIngredients(r,{herbs:null,sauce:'tomato'},4).map(x=>[x.name,x.quantity]),[['Соль','4 г'],['Томатная паста','60 г']]);
});

test('conditional instruction validation rejects incomplete, duplicate, unknown and malformed branches',()=>{
 const mutations=[
  r=>r.conditionalInstructions.steps[0].branches.pop(),
  r=>r.conditionalInstructions.steps[0].branches.push(clone(r.conditionalInstructions.steps[0].branches[0])),
  r=>r.conditionalInstructions.steps[0].groups.push('unknown'),
  r=>r.conditionalInstructions.steps[0].branches[0].when.herbs='unknown',
  r=>r.conditionalInstructions.steps[0].branches[0].text='',
  r=>r.conditionalInstructions.steps[0].branches[0].extra=true,
  r=>r.conditionalInstructions.steps[0].stepId='missing',
  r=>delete r.ingredientChoices
 ];
 for(const mutate of mutations){const r=recipe();mutate(r);assert.equal(book.catalogValid([r]),false)}
});

test('iOS shell declares safe-area support and contains no visible TEST or diagnostic markers',()=>{
 const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),css=fs.readFileSync(path.join(root,'chef.css'),'utf8');
 assert.match(html,/name="viewport"[^>]*viewport-fit=cover/);
 assert.match(css,/env\(safe-area-inset-(?:top|bottom|left|right)\)/);
 assert.doesNotMatch(html,/test-marker|GNOME CHEF TEST|TEST ·|DEBUG|DEV ·/);
});
