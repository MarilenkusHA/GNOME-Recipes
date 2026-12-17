import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync,spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../',import.meta.url));
test('RED-02: isolated Git and SQLite author lifecycle, retry, confirmation and two-tab conflict',{timeout:150000},async()=>{
 const dir=fs.mkdtempSync(path.join(tmpdir(),'red02-lifecycle-')),repo=path.join(dir,'git'),state=path.join(dir,'state');
 const origin='https://ha-fixture.invalid',port=18796,url='http://127.0.0.1:'+port,pass='fixture only, never production';
 const tokenFile=path.join(dir,'test-token'),command=path.join(source,'online-editor/server.mjs'),fixture=path.join(source,'online-editor/ci/red02-remote-fixture.mjs');
 const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const remote=()=>JSON.parse(fs.readFileSync(path.join(dir,'remote.json'),'utf8'));
 const modify=(patch)=>fs.writeFileSync(path.join(dir,'remote.json'),JSON.stringify({...remote(),...patch}));
 const row=(doc)=>doc.ingredients.find(i=>i.name.startsWith('Грецкие орехи'));
 const env={PATH:process.env.PATH,HOME:dir,RED01_STATE:state,RED01_OWNER:'fixture',RED01_PASSWORD:pass,RED01_ORIGIN:origin,RED01_PORT:String(port),RED01_HA_INGRESS:'1',RED01_LIVE_CATALOG:'1',RED01_GITHUB_TOKEN_FILE:tokenFile,RED02_FIXTURE_DIR:dir,RED02_FIXTURE_REPO:repo};
 const headers={origin,'x-ingress-path':'/api/hassio_ingress/fixture-test-012345/','x-hass-source':'core.ingress','x-forwarded-proto':'https','x-forwarded-host':'ha-fixture.invalid'};
 let child,cookie;
 const payload=(view,doc=view.doc)=>({revision:view.revision,sourceBase:view.sourceBase,legacyRevision:view.legacyRevision,doc});
 async function call(route,body,status=200){
  const res=await fetch(url+'/api/'+route,{headers:{...headers,...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
  const data=await res.json();assert.equal(res.status,status,route+': '+JSON.stringify(data).slice(0,600));if(route==='login')cookie=res.headers.get('set-cookie').split(';')[0];return data;
 }
 async function start(){
  child=spawn(process.execPath,['--import',fixture,command],{env,stdio:'inherit'});
  for(let i=0;i<200;i++){try{await call('profile',undefined,cookie?200:401);return}catch{}await delay(60)}throw Error('No fixture server')
 }
 async function stop(){if(child&&child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill();await exited}}
 try{
  fs.writeFileSync(tokenFile,'fixture-token-not-a-credential');fs.writeFileSync(path.join(dir,'remote.json'),JSON.stringify({commits:0,pulls:[]}));
  execFileSync('git',['clone','--shared','--no-checkout',source,repo],{stdio:'pipe'});
  git('remote','remove','origin');git('checkout','-B','main','e043f75d83c0e9ac119c6325b717a68287bf4815');
  git('config','user.name','RED02 fixture');git('config','user.email','red02@example.invalid');
  fs.writeFileSync(path.join(repo,'recipes/editor-contract.json'),JSON.stringify({version:2,publicationEnabled:true}));
  git('add','recipes/editor-contract.json');git('commit','--allow-empty','-m','Fixture: contract enabled');
  execFileSync(process.execPath,[command,'init',source],{env,stdio:'pipe'});await start();
  await call('login',{owner:'fixture',password:pass});
  assert.equal((await call('profile')).testOnly,false); // live behavior routed entirely to the fixture via preload
  const head=git('rev-parse','main'),base=await call('author/4');assert.equal(base.status.state,'published');assert.equal(row(base.doc).quantity,'40 г');
  const same=structuredClone(base.doc);row(same).quantity='41 г';row(same).quantity='40 г';
  assert.equal((await call('author/4',payload(base,same))).revision,0);await call('author/4/submit',payload(base),409);
  assert.equal(remote().commits,0);assert.equal(git('rev-parse','main'),head);assert.deepEqual(await call('operations'),[]);
  const legacy=await call('author/12');
  const db=new DatabaseSync(path.join(state,'private.sqlite'));
  db.prepare('INSERT INTO author_drafts VALUES(?,?,?,?,?,?,?,NULL)').run(12,1,legacy.sourceBase,0,JSON.stringify(legacy.original),JSON.stringify(legacy.doc),new Date().toISOString());
  db.close();assert.equal((await call('author/12')).status.state,'published');
  await call('author/12/submit',payload({...legacy,revision:1}),409);assert.equal(remote().commits,0);
  const updated=structuredClone(base.doc);row(updated).quantity='41 г';
  const saved=await call('author/4',payload(base,updated));assert.equal(saved.status.state,'waiting');
  assert.match((await call('author/4',payload(base,updated),409)).error,/другой вкладке/);
  assert.equal((await call('catalog')).find(r=>r.id===4).status.state,'waiting');
  modify({offline:true});assert.equal((await call('author/4')).status.state,'unknown');await call('author/4',payload(saved),503);modify({offline:false,timeoutAfterPull:true,beforePullDelay:500});
  const timeout=call('author/4/submit',payload(saved),503);
  // Observe the actual checking/submitting step before injecting a concurrent request.
  for(let i=0;i<40;i++){const active=await call('author/4');if(active.status.state==='publishing')break;await delay(15)}
  await call('author/4/submit',payload(saved),409);await timeout;
  assert.equal(remote().pulls.length,1);assert.equal(remote().commits,1);assert.equal(git('rev-parse','main'),head);
  await stop();await start(); // Recover the operation from SQLite, not process memory.
  assert.equal((await call('author/4')).status.state,'review');
  assert.equal((await call('author/4/submit',payload(saved))).review.number,1);assert.equal(remote().commits,1);
  const [pr]=remote().pulls;
  pr.head.sha=git('commit-tree',git('rev-parse',pr.head.sha+'^{tree}'),'-p',pr.head.sha,'-m','Follow-up CI fix');
  pr.state='closed';pr.merged=true;modify({pulls:[pr]});
  assert.equal((await call('author/4')).status.state,'merge-pending');
  git('update-ref','refs/heads/main',pr.head.sha,head);
  const confirmed=await call('author/4');assert.equal(confirmed.status.state,'published');assert.equal(confirmed.revision,0);assert.equal(row(confirmed.doc).quantity,'41 г');
  assert.equal((await call('operations'))[0].status,'published');assert.equal((await call('catalog')).find(r=>r.id===4).authorDraft,undefined);
  await stop();await start();assert.equal(row((await call('author/4')).doc).quantity,'41 г');
  const advisory=await call('author/4');const adviceDoc=structuredClone(advisory.doc);adviceDoc.meta.recipeTip+=' Проверка совета.';
  const advice=await call('author/4',payload(advisory,adviceDoc));assert.ok(advice.status.changes.includes('Советы Гнома'));assert.ok(advice.revision>saved.revision);
  const photo=await call('author/1'),asset=fs.readFileSync(path.join(source,'online-editor/product-images/ingredients-flour.webp'));
  const uploaded=await call('author/1/asset',{...payload(photo),data:asset.toString('base64')},201);
  photo.doc.artwork.dish=uploaded.asset;const photoSaved=await call('author/1',payload(photo));assert.deepEqual(photoSaved.status.changes,['Фотографии и иллюстрации']);
  const photoReview=await call('author/1/submit',payload(photoSaved));assert.equal(photoReview.status.state,'review');
  assert.equal(remote().commits,2);
  const created=await call('author/new',{key:randomUUID()},201);assert.equal(created.status.state,'new-draft');assert.ok(created.status.missing.includes('Фото блюда'));
  await call('author/'+created.doc.id+'/submit',payload(created),422);
  const draftNew=created.doc;
  Object.assign(draftNew.meta,{title:'Новый рецепт RED-02',catalogLabel:'QA-рецепт',cookingTime:'20 мин',yieldLabel:'2 порции'});
  Object.assign(draftNew.ingredients[0],{name:'Мука',quantity:'80 г'});
  Object.assign(draftNew.stepGroups[0].steps[0],{title:'Испечь',text:'Приготовить пробный рецепт на стенде.'});
  for(const key of ['dish',draftNew.stepGroups[0].steps[0].id]){
   const img=await call('author/'+draftNew.id+'/asset',{...payload(created),data:asset.toString('base64')},201);
   draftNew.artwork[key]=img.asset;
  }
  const newSaved=await call('author/'+draftNew.id,payload(created,draftNew));
  assert.equal(newSaved.status.missing.length,0);
  const newSent=await call('author/'+draftNew.id+'/submit',payload(newSaved));assert.equal(newSent.status.state,'review');
  const newPr=remote().pulls.at(-1),newId=JSON.parse(git('show',newPr.head.sha+':data.json')).at(-1).id;
  assert.ok(newId<1000&&newId>13);
  assert.equal((await call('author/'+draftNew.id)).status.state,'review');
  newPr.state='closed';newPr.merged=true;modify({pulls:remote().pulls.map(p=>p.number===newPr.number?newPr:p)});
  git('update-ref','refs/heads/main',newPr.head.sha,pr.head.sha);
  const newPublished=await call('author/'+draftNew.id);
  assert.equal(newPublished.confirmedId,newId);assert.equal(newPublished.status.state,'published');
  assert.equal((await call('author/'+draftNew.id)).doc.id,newId);
  assert.equal((await call('catalog')).find(r=>r.id===newId).title,'Новый рецепт RED-02');
  const dbView=new DatabaseSync(path.join(state,'private.sqlite'),{readOnly:true});assert.equal(dbView.prepare('SELECT COUNT(*) AS n FROM author_archive_v2').get().n,2);dbView.close();
  const external=JSON.parse(git('show','main:data.json'));external.find(r=>r.id===4).recipeTip+=' Внешний совет.';
  fs.writeFileSync(path.join(repo,'data.json'),JSON.stringify(external));git('add','data.json');git('commit','-m','Fixture: external publication');
  await call('author/4/submit',payload(advice),409);assert.equal((await call('author/4')).status.state,'conflict');assert.equal(remote().commits,3);
  // The earlier variants/editor draft is a real saved change, not the
  // published baseline. Promote it once and preserve that change in the PR.
  // Use a recipe not currently carrying a full editor draft or a review.
  const prior=await call('recipe/2'),first=prior.rows[0];
  const patched=await call('recipe/2/draft',{base:prior.base,revision:0,groups:prior.groups,patch:[{kind:'row',index:first.index,oldName:first.name,oldQuantity:first.quantity,name:first.name,quantity:'501 г'}]});
  assert.equal(patched.revision,1);
  const oldDraft=await call('author/2');assert.equal(oldDraft.status.state,'waiting');assert.equal(oldDraft.revision,0);
  assert.equal((await call('catalog')).find(r=>r.id===2).status.state,'waiting');
  const promoted=await call('author/2',payload(oldDraft));assert.equal(promoted.revision,1);
  const promotedReview=await call('author/2/submit',payload(promoted));assert.equal(promotedReview.status.state,'review');
  const promotedPull=remote().pulls.at(-1),promotedRecord=JSON.parse(git('show',promotedPull.head.sha+':data.json')).find(r=>r.id===2);
  assert.equal(promotedRecord.ingredients[0].quantity,'501 г');
  assert.ok(!JSON.stringify(await call('author/1')).includes('fixture-token-not-a-credential'));
 }finally{await stop();fs.rmSync(dir,{recursive:true,force:true})}
});
