'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const C=require('../cooking.js'),S=require('../storage.js');
const run='123e4567-e89b-12d3-a456-426614174000',now=1000000;
function timer(){return {run,session:null,stepId:null,slot:'manual',title:'Чай',duration:60000,end:now+60000,remaining:60000,status:'running',notified:false,rev:0}}
function start(){return C.reduce(C.fresh(),{type:'timer',value:timer(),session:null},now).state}
function cmd(state,mode,ms,at=now){return C.reduce(state,{type:'timer-time',run,rev:state.timers[0].rev,mode,ms},at)}
test('edit, extend, pause, reset and restart preserve initial duration',()=>{
 let s=start();s=cmd(s,'set',120000,now+10000).state;
 assert.equal(s.timers[0].end,now+130000);assert.equal(s.timers[0].initialDuration,60000);
 s=cmd(s,'add',30000,now+20000).state;assert.equal(C.left(s.timers[0],now+20000),140000);
 s=C.reduce(s,{type:'pause',run,rev:s.timers[0].rev},now+20000).state;
 s=cmd(s,'set',10000,now+30000).state;assert.equal(s.timers[0].status,'paused');assert.equal(s.timers[0].remaining,10000);
 s=cmd(s,'reset',null,now+40000).state;assert.equal(s.timers[0].remaining,60000);assert.equal(s.timers[0].status,'paused');
 s=cmd(s,'restart',null,now+50000).state;assert.equal(s.timers[0].status,'running');assert.equal(s.timers[0].end,now+110000);
 assert.ok(C.validTimer(s.timers[0],s.sessions))
});
test('completion is claimed once and explicit restart permits exactly one new claim',()=>{
 let s=start(),r=C.reduce(s,{type:'claim'},now+60001);assert.equal(r.result.claimed.length,1);s=r.state;
 assert.equal(C.reduce(s,{type:'claim'},now+70000).result.claimed.length,0);
 s=cmd(s,'restart',null,now+70000).state;
 assert.equal(C.reduce(s,{type:'claim'},now+130001).result.claimed.length,1)
});
test('stale, invalid and excessive edits do not mutate saved timers',()=>{
 const s=start();
 for(const ms of [0,-1,999,604800001,NaN,1.5])assert.equal(cmd(s,'set',ms).result.ok,false);
 assert.equal(cmd(s,'add',604800000).result.ok,false);
 assert.equal(C.reduce(s,{type:'timer-time',run,rev:9,mode:'reset'},now).result.ok,false);
 assert.equal(cmd(s,'unknown',1000).result.ok,false);
 assert.equal(s.timers[0].rev,0);assert.equal(S.valid('timer-sound',false),true);assert.equal(S.valid('timer-sound','false'),false)
});
