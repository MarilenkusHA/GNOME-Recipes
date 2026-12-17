const test=require('node:test'),assert=require('node:assert/strict'),B=require('../book.js'),C=require('../cooking.js'),{randomUUID}=require('node:crypto'),fs=require('node:fs');
const raw=JSON.parse(fs.readFileSync('data.json','utf8')),image='recipes/images/013/ingredient-'+'a'.repeat(64)+'.webp';
test('all fourteen real catalog records remain readable',()=>{assert.equal(B.validate(raw).length,14)});
test('custom ingredient image survives projection and quick session; optional advice and warnings',()=>{
 const r={id:13,title:'QA',basePortions:2,ingredients:[{name:'Мука',quantity:'100 г',group:'Ингредиенты',image}],recipeTip:'',stepGroups:[{title:'Приготовление',alternative:false,steps:[{id:'13-1',title:'Замес',text:'Замесить',timers:[],advice:[{type:'tip',text:'местный'}]}]}]};
 B.validateRecipe(r);const s=C.newSession(r,{portions:4},'a'.repeat(64),randomUUID(),1000);assert.equal(C.quickIngredients(s)[0].image,image);assert.equal(C.quickIngredients(s)[0].quantity,'200 г');assert.equal(B.projectIngredients(r)[0].image,image);
 assert.throws(()=>B.validateRecipe({...r,ingredients:[{...r.ingredients[0],image:'../escape.webp'}]}));assert.equal(B.productImagePath(14,image),null);
 assert.deepEqual(B.adviceFor({...r,recipeTip:'общий'},r.stepGroups[0].steps[0]).map(x=>x.text),['местный']);
 assert.deepEqual(B.adviceFor({...r,recipeTip:'общий'},{advice:[{type:'warning',text:'важно'}]}).map(x=>x.text),['важно','общий']);
 assert.deepEqual(B.adviceFor(r,{}),[]);
 assert.deepEqual(B.adviceFor({...r,recipeTip:'общий'},{}).map(x=>x.text),['общий'])
});
