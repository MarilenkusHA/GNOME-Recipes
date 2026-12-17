'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const F=require('../family-cooking.js'),P=require('../personal-recipe.js'),C=require('../cooking.js'),S=require('../storage.js');
const uuid=()=>crypto.randomUUID(),family=uuid(),id=uuid();
const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1cAAAAASUVORK5CYII=';
function recipe(){
 return P.build(null,1000000001,{title:'Закрытый суп',category:'Супы',difficulty:'Легко',portions:'4',minutes:'45',cover:photo,note:'Семейный совет',
 ingredients:Array.from({length:5},(_,i)=>({name:'Продукт '+i,quantity:(i+1)+' г'})),
 steps:Array.from({length:3},(_,i)=>({title:'Шаг '+i,text:'Описание '+i,minutes:i<2?'5':'',photo}))})
}
test('family recipe follows the full cooking engine without persisting recipe bytes',()=>{
 const raw=recipe(),r=F.normalize({id,recipe:raw},family);
 assert.equal(r.userPhoto,photo);assert.equal(r.stepGroups[0].steps[1].userPhoto,photo);
 const version='a'.repeat(64),s=C.newSession(r,{portions:8,methods:{},choices:{},legacyProducts:{},equipment:[]},version,uuid(),1000);
 assert.equal(C.steps(r,{},null).length,3);assert.equal(s.settings.portions,8);
 const step=C.steps(r,{},null)[0],timer={run:uuid(),session:s.run,stepId:step.id,slot:step.id+':0',title:'Закрытый таймер',duration:300000,end:301000,remaining:300000,status:'running',notified:false,rev:0};
 assert.ok(C.validTimer(timer,[s]));
 const packed=F.pack(s,[timer]);assert.ok(F.validProgress(packed));
 const data={progress:[packed],plan:[],shopping:[]};assert.ok(S.valid('family-data',data));
 const serialized=JSON.stringify(data);for(const secret of ['Закрытый суп','Продукт','base64','Семейный совет','Закрытый таймер'])assert.ok(!serialized.includes(secret));
 const restored=F.restore(packed,r,version);assert.equal(restored.s.stepId,s.stepId);assert.equal(restored.timers[0].run,timer.run);
 assert.throws(()=>F.restore(packed,r,'b'.repeat(64)));
 assert.throws(()=>F.normalize({id,recipe:{...raw,userPhoto:'https://example.com/private.png'}},family));
 assert.equal(S.valid('family-data',{...data,progress:[{...packed,version:'broken'}]}),false);
});
test('private data cannot be written to guest scope and malformed references fail closed',()=>{
 assert.equal(F.ref({family,id:'../secret'}),false);
 assert.equal(S.valid('family-data',{progress:[],plan:[{uid:uuid(),ref:{family,id:'bad'}}],shopping:[]}),false);
});
