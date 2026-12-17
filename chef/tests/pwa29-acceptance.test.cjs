'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const B=require('../book.js'),C=require('../cooking.js'),{scenarios,conditionalFixture}=require('./pwa29-matrix.cjs');
const dir=path.resolve(process.env.CHEF_BOOK_DIR||path.join(__dirname,'../..'));
const rows=JSON.parse(fs.readFileSync(path.join(dir,'data.json'))),manifest=JSON.parse(fs.readFileSync(path.join(dir,'recipes/sync-manifest.json')));
const uuid=()=>crypto.randomUUID(),now=1800000000000;
const matches=(x,methods)=>!x.conditions?.length||x.conditions.some(c=>Object.entries(c).every(([k,v])=>v.includes(methods[k])));
test('PWA-29 published catalog and required control recipes',()=>{
 B.validate(rows);for(const id of [1,2,5,11,13,14])assert.ok(rows.some(r=>r.id===id));
 assert.equal(manifest.files['data.json'].sha,crypto.createHash('sha1').update('blob '+fs.statSync(path.join(dir,'data.json')).size+'\0').update(fs.readFileSync(path.join(dir,'data.json'))).digest('hex'));
});
for(const r of rows)test('PWA-29 all valid routes and full lifecycle №'+r.id,()=>{
 const matrix=scenarios(r);assert.ok(matrix.length);
 for(const [caseIndex,settings] of matrix.entries()){
  const label='recipe '+r.id+' case '+caseIndex,route=C.steps(r,settings.methods,settings.legacyRoute);
  assert.ok(route.length,label);assert.equal(new Set(route.map(s=>s.id)).size,route.length,label);
  const initial=C.newSession(r,settings,'a'.repeat(64),uuid(),now);assert.ok(C.validSession(initial),label);
  assert.deepEqual(C.quickIngredients(initial).map(p=>[p.name,p.quantity]),initial.products.map(p=>[p.name,p.quantity]),label);
  let state=C.reduce(C.fresh(),{type:'start',value:initial},now).state;
  const command=(cmd,time=now)=>{const result=C.reduce(state,cmd,time);assert.equal(result.result.ok,true,label+' '+cmd.type);state=result.state;return result.result};
  for(const [i,step] of route.entries()){
   assert.ok(B.instruction(step),label+' '+step.id);assert.equal(state.sessions[0].stepId,step.id,label);
   if(step.image){assert.ok(B.assetPath(step.image,'https://chef.invalid/GNOME-Recipes/chef/'),label);assert.ok(manifest.files[step.image],label+' missing '+step.image)}
   const projected=B.projectStep(r,step,settings.methods,settings.choices);
   assert.ok(B.instruction(projected),label);for(const tip of B.adviceFor(r,projected,settings.methods))assert.ok(tip.text,label);
   for(const [j,t] of (step.timers||[]).entries()){
    if(!matches(t,settings.methods))continue;
    assert.ok(t.minSeconds>0&&(!t.maxSeconds||t.maxSeconds>=t.minSeconds),label);
    const run=uuid(),duration=t.minSeconds*1000;
    command({type:'timer',session:initial.run,value:{run,session:initial.run,stepId:step.id,slot:step.id+':'+j,title:t.label||'Таймер',duration,end:now+duration,remaining:duration,status:'running',notified:false,rev:0}});
    command({type:'pause',run,rev:0},now+1);command({type:'resume',run,rev:1},now+2);
    const claim=command({type:'claim'},now+duration+3);assert.equal(claim.claimed.length,1,label);
    assert.equal(command({type:'claim'},now+duration+4).claimed.length,0,label);
    command({type:'ack',run,rev:2},now+duration+4);
   }
   const recovered=C.recover(JSON.parse(JSON.stringify(state)));assert.deepEqual(recovered,state,label+' restore');state=recovered;
   if(i+1<route.length){
    command({type:'step',session:initial.run,from:step.id,to:route[i+1].id});
    command({type:'step',session:initial.run,from:route[i+1].id,to:step.id});
    command({type:'step',session:initial.run,from:step.id,to:route[i+1].id});
   }
  }
  command({type:'finish',session:initial.run});assert.equal(state.sessions.length,0,label);assert.equal(state.timers.length,0,label);
 }
});
test('PWA-29 Android conditional instruction contract, all branches and invalid edits',()=>{
 const r=conditionalFixture(rows.find(x=>x.id===14)),before=JSON.stringify(r);B.validateRecipe(r);
 const step=B.groups(r)[0].steps[0],groups=B.choiceGroups(r).slice(0,2);
 for(const a of [null,groups[0].options[0].id])for(const b of [null,groups[1].options[0].id]){
  const choices={[groups[0].id]:a,[groups[1].id]:b},p=B.projectStep(r,step,{},choices);
  assert.ok(p.text.startsWith(step.text+'\n\n'));assert.ok(p.title.startsWith('Условный шаг'));
  assert.ok(B.adviceFor(r,p).some(t=>t.text.startsWith('Совет ')));assert.deepEqual(p.timers,step.timers);assert.equal(p.image,step.image);
 }
 assert.equal(JSON.stringify(r),before);
 for(const mutate of [
  x=>x.conditionalInstructions.safeBase=false,
  x=>x.conditionalInstructions.steps[0].branches.pop(),
  x=>x.conditionalInstructions.steps[0].branches[1]=x.conditionalInstructions.steps[0].branches[0],
  x=>x.conditionalInstructions.steps[0].stepId='missing',
  x=>x.conditionalInstructions.steps[0].branches[0].when.unknown='x',
  x=>x.conditionalInstructions.steps[0].branches[0].text='',
  x=>x.conditionalInstructions.steps[0].groups.push('missing')
 ]){const bad=structuredClone(r);mutate(bad);assert.throws(()=>B.validateRecipe(bad))}
});
test('PWA-29 editor additions and changes are validated without altering published data',async()=>{
 const changed=structuredClone(rows);changed[0].title+=' — проверка';changed[0].ingredients[0].quantity='250 мл';
 const image=changed[0].stepGroups[0].steps[0].image;
 const fresh={id:900,title:'Новый рецепт редактора',basePortions:2,ingredients:[{name:'Молоко',quantity:'200 мл'}],stepGroups:[{steps:[{id:'900-1-1',title:'Нагреть',text:'Нагрейте молоко',timers:[{label:'Нагрев',minSeconds:60}]}]}]};
 changed.push(fresh);B.validate(changed);assert.equal(C.steps(fresh,{}).length,1);
 const bytes=Buffer.from(JSON.stringify(changed)),sha=crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 const m={...manifest,files:{...manifest.files,'data.json':{sha,size:bytes.length},[image]:{...manifest.files[image],sha:'c'.repeat(40)}}};
 const fetcher=async url=>new Response(url.endsWith('data.json')?bytes:JSON.stringify(m));
 const result=await B.fetchBook(fetcher,'https://chef.invalid/GNOME-Recipes/chef/');assert.equal(result.rows.at(-1).id,900);assert.equal(result.source,'manifest-verified');
 assert.equal(result.rows[0].ingredients[0].quantity,'250 мл');assert.ok(result.offlineAssets.some(a=>a.path===image&&a.sha==='c'.repeat(40)));
 m.files['data.json']={sha:'0'.repeat(40),size:bytes.length};await assert.rejects(B.fetchBook(fetcher,'https://chef.invalid/GNOME-Recipes/chef/'),/mismatch/);
 assert.equal(rows[0].title,JSON.parse(fs.readFileSync(path.join(dir,'data.json')))[0].title);
});
test('PWA-29 combined Android method and ingredient contract rejects unsafe identities',()=>{
 const r=conditionalFixture(rows.find(x=>x.id===14));
 r.ingredients.forEach((x,i)=>x.id='ingredient-'+i);
 const steps=B.groups(r).flatMap(g=>g.steps);r.methods=[{id:'oven',routeStepIds:steps.map(s=>s.id)}];r.overview=[];
 for(const s of r.stepGroups.flatMap(g=>g.steps))for(const [i,t] of (s.timers||[]).entries())t.id=s.id+'-timer-'+i;
 B.validateRecipe(r);
 const step=B.groups(r)[0].steps[0],choices=B.choiceSelection(r);
 assert.ok(B.projectStep(r,step,{ 'legacy-method':'oven' },choices).text.includes('Добавьте'));
 for(const change of [
  x=>delete x.conditionalInstructions,
  x=>delete x.ingredients[0].id,
  x=>x.stepGroups[0].steps[0].timers=[{minSeconds:30}],
  x=>x.conditionalInstructions.steps[0].stepId='missing'
 ]){const bad=structuredClone(r);change(bad);assert.throws(()=>B.validateRecipe(bad))}
});
