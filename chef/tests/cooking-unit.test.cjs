'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('../cooking.js'),B=require('../book.js'),{randomUUID}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const book=JSON.parse(fs.readFileSync(path.join(__dirname,'../../data.json'))),r=book.find(x=>x.id===3),other=book.find(x=>x.id===11),now=1000000,hash='a'.repeat(64),clone=x=>JSON.parse(JSON.stringify(x));
const make=(recipe=r,settings={})=>C.newSession(recipe,settings,hash,randomUUID(),now);
const start=(state,s)=>C.reduce(state,{type:'start',value:s},now).state;
const timer=(s,slot='a')=>({run:randomUUID(),session:s?.run??null,stepId:s?.stepId??null,slot,title:'QA',duration:10000,end:now+10000,remaining:10000,status:'running',notified:false,rev:0});
const put=(state,t)=>C.reduce(state,{type:'timer',session:t.session,value:t},now).state;
test('05 public immutable recipe version, selected products, portions, method and equipment',()=>{
 const x=clone(r),s=make(x,{portions:8,equipment:['Тестомес QA']});x.title='changed';
 assert.equal(s.recipe.title,r.title);assert.equal(s.version,hash);assert.equal(s.settings.portions,8);assert.ok(s.products.length);assert.deepEqual(s.settings.equipment,['Тестомес QA']);assert.equal(s.stepId,'3-1-1');
 const f={id:903,title:'QA',basePortions:4,ingredients:[{name:'Соль',quantity:'2 г'}],stepGroups:[{id:'prep',title:'Приготовление',steps:[{id:'903-1',text:'Смешать',timers:[]},{id:'903-2',text:'Замесить',timers:[]}]}],methods:[{id:'manual',title:'Ручной',routeStepIds:['903-1']},{id:'mixer',title:'Тестомес',routeStepIds:['903-2']}]};
 const chosen=make(f,{methods:{'legacy-method':'mixer'},portions:8,equipment:['Тестомес']});assert.equal(chosen.stepId,'903-2');assert.equal(chosen.settings.methods['legacy-method'],'mixer');assert.equal(chosen.products[0].quantity,'4 г');
 assert.throws(()=>make({...r,id:'family-00000000-0000-0000-0000-000000000001'}));
});
test('05 step transition requires explicit decision and keeps other cooking/timers',()=>{
 const a=make(),b=make(other),ta=timer(a),tb=timer(b),t2=timer(a,'b');let state=put(put(put(start(start(C.fresh(),a),b),ta),tb),t2);
 const to=C.steps(a.recipe,a.settings.methods)[1].id,cmd={type:'step',session:a.run,from:a.stepId,to};
 assert.equal(C.reduce(state,cmd,now).result.reason,'timer-decision');
 const kept=C.reduce(state,{...cmd,decision:'keep'},now+1);assert.equal(kept.state.timers.length,3);assert.equal(kept.state.sessions[0].stepId,to);
 assert.equal(C.reduce(kept.state,{...cmd,decision:'stop'},now+2).result.reason,'stale-step');
 const stopped=C.reduce(state,{...cmd,decision:'stop'},now+1);assert.deepEqual(stopped.state.timers.map(t=>t.run),[tb.run]);
 const end=C.reduce(kept.state,{type:'finish',session:a.run},now+2);assert.deepEqual(end.state.sessions.map(s=>s.run),[b.run]);assert.deepEqual(end.state.timers.map(t=>t.run),[tb.run]);
});
test('05 absolute deadline, pause/resume, exactly one claim and stale confirmation',()=>{
 const a=make(),t=timer(a);let state=put(start(C.fresh(),a),t);
 state=C.reduce(state,{type:'pause',run:t.run,rev:0},now+3000).state;assert.equal(state.timers[0].remaining,7000);assert.equal(C.left(state.timers[0],now+900000),7000);
 state=C.reduce(state,{type:'resume',run:t.run,rev:1},now+900000).state;assert.equal(state.timers[0].end,now+907000);
 assert.equal(C.reduce(state,{type:'ack',run:t.run,rev:2},now+900100).result.reason,'not-done');
 const done=C.reduce(state,{type:'claim'},now+907000);assert.equal(done.result.claimed.length,1);assert.equal(C.reduce(done.state,{type:'claim'},now+907001).result.claimed.length,0);
 const ack=C.reduce(done.state,{type:'ack',run:t.run,rev:2},now+907001);assert.equal(ack.state.timers.length,0);
 const replacement={...timer(a),end:now+917000};state=C.reduce(ack.state,{type:'timer',session:a.run,value:replacement},now+907000).state;
 assert.equal(C.reduce(state,{type:'ack',run:t.run,rev:2},now+917000).result.reason,'stale-timer');assert.equal(state.timers[0].run,replacement.run);
});
test('05 duplicate launch and corruption quarantine preserve other rows',()=>{
 const a=make(),b=make(other),t=timer(a),tb=timer(b);let state=put(put(start(start(C.fresh(),a),b),t),tb);
 const dup=C.reduce(state,{type:'start',value:make()},now);assert.equal(dup.result.run,a.run);assert.equal(dup.state.sessions.length,2);
 assert.equal(C.reduce(state,{type:'timer',session:a.run,value:timer(a)},now).result.run,t.run);
 state.sessions.push({...make(),version:'bad'},null);state.timers.push({run:'invalid'},null);
 const recovered=C.recover(state);assert.equal(recovered.sessions.length,2);assert.equal(recovered.timers.length,2);assert.equal(recovered.quarantine.length,4);assert.throws(()=>C.recover({...state,schema:2}));
});
test('05 temporary mode and isolated owner transitions',async()=>{
 const account='11111111-1111-4111-8111-111111111111',s=C.createStore({idb:null,now:()=>now});assert.equal(await s.init(),'temporary');
 const a=make(),b=make(other);assert.equal((await s.change({type:'start',value:a})).ok,true);
 await s.switchOwner(account);assert.equal(s.snapshot().sessions.length,0);assert.equal((await s.change({type:'start',value:b},'guest')).reason,'owner-changed');
 await s.change({type:'start',value:b});await s.switchOwner(null);assert.deepEqual(s.snapshot().sessions.map(s=>s.run),[a.run]);await s.switchOwner(account);assert.deepEqual(s.snapshot().sessions.map(s=>s.run),[b.run]);
});

test('05 legacy method/device alternatives never execute mutually exclusive branches',()=>{
 const mantou=book.find(x=>x.id===2),alt=make(mantou,{legacyRoute:'2-2-1'});
 assert.equal(alt.stepId,'2-2-1');assert.ok(C.steps(alt.recipe,alt.settings.methods,alt.settings.legacyRoute).every(x=>x.id.startsWith('2-2-')));
 const chicken=make(r,{legacyRoute:'3-oven'}),ids=C.steps(chicken.recipe,chicken.settings.methods,chicken.settings.legacyRoute).map(s=>s.id);
 assert.ok(ids.includes('3-1-1')&&ids.includes('3-oven')&&ids.includes('3-rest'));assert.ok(!ids.includes('3-air-1'));
 assert.throws(()=>make(r,{legacyRoute:'nonexistent'}));
});
