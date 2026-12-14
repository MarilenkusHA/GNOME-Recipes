import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {rows,search,apply,stepList,preview,replaceRecord,quantityParts,quantityText,moveChoice,linkedSteps,choiceContract,choiceBlock,existingGroups,draftRecipe} from './core.mjs';
import {candidate,androidFields,checkAndroidFields,publicationBlock} from './compat.mjs';
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const raw=readFileSync(path.join(source,'data.json'),'utf8'),book=JSON.parse(raw);
const r=book.find(x=>x.id===3),nut=rows(r).find(x=>x.name.includes('Грецкие')),s=stepList(r).find(x=>x.id==='3-1-3');
const patch=[{kind:'row',index:nut.index,oldName:nut.name,oldQuantity:nut.quantity,name:'Грецкие орехи',quantity:nut.quantity},{kind:'step',id:s.id,oldText:s.text,text:'Сыр крупно натереть, смешать с черносливом. Если выбраны орехи, добавить их измельчёнными.'}];
const groups=[{id:'nuts',mode:'optional',indices:[nut.index]}];
test('all catalog records round-trip without changing bytes',()=>{for(const r of book){assert.ok(rows(r).length);assert.equal(replaceRecord(raw,r.id,apply(r,[])),raw)}});
test('nuts search, exact row and step mirrors, portions, unaffected records',()=>{assert.deepEqual(search(book,'грецкие орехи').map(x=>x.id),[3,4]);const next=apply(r,patch);assert.equal(rows(next).find(x=>x.index===nut.index).quantity,'30–40 г');assert.ok(next.markdown.includes(next.stepGroups[0].steps[2].text));assert.equal(preview(next,groups).filter(x=>x.index===nut.index).length,0);assert.equal(preview(next,groups,{nuts:nut.index},8).find(x=>x.index===nut.index).quantity,'60–80 г');const changed=JSON.parse(replaceRecord(raw,3,next));for(const rec of book.filter(x=>x.id!==3))assert.deepEqual(changed.find(x=>x.id===rec.id),rec);assert.throws(()=>apply(r,[{...patch[0],oldName:'wrong'}]));assert.throws(()=>apply(r,[{...patch[0],name:'x|y'}]));});
test('recipe 011 pair and all existing taste rows preserved',()=>{const rec=book.find(x=>x.id===11),indices=rows(rec).filter(x=>/^(Крабовые палочки|Красная рыба)$/.test(x.name)).map(x=>x.index);assert.equal(indices.length,2);const group=[{id:'filling',mode:'one',indices}];for(const i of indices){const p=preview(rec,group,{filling:i});assert.equal(p.filter(x=>indices.includes(x.index)).length,1);assert.equal(p.find(x=>indices.includes(x.index)).index,i)}for(const r of book)assert.deepEqual(rows(apply(r,[])).filter(x=>/по вкусу/i.test(x.quantity)),rows(r).filter(x=>/по вкусу/i.test(x.quantity)));});
test('Android audited baseline, note preservation and taste rules',()=>{
 const next=candidate(r,patch);assert.equal(next.ingredients.find(x=>x.name==='Грецкие орехи').quantity,'30–40 г');
 assert.deepEqual(next.notes,androidFields(r).notes);assert.ok(checkAndroidFields(r,next));assert.throws(()=>checkAndroidFields(r,apply(r,patch)));
 const p=preview(next,groups,{},8);assert.ok(p.some(x=>x.name==='Соль'&&x.quantity==='По вкусу'));assert.ok(p.some(x=>x.name==='Чёрный перец'&&x.quantity==='По вкусу'));
 assert.equal(preview(book.find(x=>x.id===11),[],{},8).find(x=>x.name==='Соль').quantity,'1 ч. л. или по вкусу');
 for(const rec of book.filter(x=>x.id<=11))assert.ok(androidFields(rec).notes.length);
});
test('isolated HTTP API, private draft, restart, publication, manifest and restoration',{timeout:240000},async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'red01-')),state=path.join(dir,'state'),origin='http://127.0.0.1:18789',password=randomBytes(24).toString('hex');
 const env={...process.env,RED01_STATE:state,RED01_OWNER:'test-owner',RED01_PASSWORD:password,RED01_LOOPBACK_HTTP:'1',RED01_ORIGIN:origin,RED01_PORT:'18789',RED01_TEST_FAULTS:'1'};
 const command=path.join(source,'online-editor/server.mjs');let child,cookie='',logs='';
 const git=(...args)=>execFileSync('git',['-C',path.join(state,'repo'),...args],{encoding:'utf8'}).trim();
 async function req(p,data,auth=true){const headers={...(auth&&cookie?{cookie}:{}),...(data===undefined?{}:{origin,'content-type':'application/json'})};const res=await fetch(origin+'/api/'+p,{headers,...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});const value=await res.json();return {status:res.status,value,cookie:res.headers.get('set-cookie')}}
 async function start(){child=spawn(process.execPath,[command],{env,stdio:['ignore','pipe','pipe']});for(const stream of [child.stdout,child.stderr])stream.on('data',x=>{logs+=String(x)});for(let i=0;i<100;i++){try{const r=await req('profile');if([200,401].includes(r.status))return}catch{}await delay(100)}throw Error('server not ready')}
 async function stop(){if(!child||child.exitCode!==null)return;const exited=new Promise(resolve=>child.once('exit',resolve));child.kill();await exited}
 async function published(id,key){for(let i=0;i<100;i++){const r=await req('recipe/'+id+'/history');const o=r.value.find(x=>x.key===key);if(o&&['published','error','partial','conflict'].includes(o.status)){assert.equal(o.status,'published',JSON.stringify(o));return o}await delay(500)}throw Error('queue did not finish')}
 try{
 execFileSync(process.execPath,[command,'init',source],{env,stdio:'inherit'});
 const initial=git('rev-parse','HEAD');await start();
 assert.equal((await req('recipe/3',undefined,false)).status,401);
 assert.equal((await req('login',{owner:'family',password},false)).status,401);
 const login=await req('login',{owner:'test-owner',password},false);assert.equal(login.status,200);cookie=login.cookie.split(';')[0];
 const roll=(await req('recipe/11')).value;assert.equal(roll.groups[0].mode,'one');assert.equal(roll.groups[0].indices.length,2);
 const current=(await req('recipe/3')).value;
 const save=await req('recipe/3/draft',{base:current.base,revision:0,patch,groups});assert.equal(save.status,200);assert.match(save.value.blocked,/не поддержано/);assert.equal((await req('recipe/3/publish',{revision:1,key:randomUUID()})).status,422);assert.equal((await req('recipe/3/history')).value.length,0);
 assert.equal((await req('recipe/3/draft',{base:current.base,revision:0,patch,groups})).status,409);
 assert.equal(git('rev-parse','HEAD'),initial);
 await stop();await start();assert.equal((await req('recipe/3')).value.draft.revision,1);assert.match((await req('recipe/3')).value.draft.blocked,/не поддержано/);
 const ordinary=[{...patch[0],name:nut.name,quantity:'35–45 г'},patch[1]];const ready=await req('recipe/3/draft',{base:current.base,revision:1,patch:ordinary,groups:[]});assert.equal(ready.status,200);assert.equal(ready.value.blocked,null);
 writeFileSync(path.join(state,'fault'),'manifest');
 const key=randomUUID(),publish=await req('recipe/3/publish',{revision:2,key});assert.equal(publish.status,202);
 assert.equal((await req('recipe/3/publish',{revision:2,key})).status,202);
 await stop();await start();
 let partial;for(let i=0;i<100;i++){partial=(await req('recipe/3/history')).value.find(x=>x.key===key);if(partial?.status==='partial')break;await delay(200)}assert.equal(partial.status,'partial');const committed=git('rev-parse','HEAD');assert.equal((await req('recipe/3/retry',{key})).status,202);
 const op=await published(3,key);assert.notEqual(git('rev-parse','HEAD'),committed);assert.match(op.result.notification,/No new recipes/);
 const client=(await req('test-client')).value;assert.equal(client.manifest.ref,op.result.ref);assert.equal(client.catalog.find(x=>x.id===3).stepGroups[0].steps[2].text,patch[1].text);
 for(const rec of book.filter(x=>x.id!==3))assert.deepEqual(client.catalog.find(x=>x.id===rec.id),rec);assert.deepEqual(client.choices[3],[]);
 const bytes=execFileSync('git',['-C',path.join(state,'repo'),'show',client.manifest.ref+':data.json']);const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');assert.equal(sha,client.manifest.files['data.json'].sha);assert.equal(bytes.length,client.manifest.files['data.json'].size);const independent=JSON.parse(bytes);assert.equal(independent.find(x=>x.id===3).ingredients.find(x=>x.name===nut.name).quantity,'35–45 г');for(const rec of book.filter(x=>x.id!==3))assert.deepEqual(independent.find(x=>x.id===rec.id),rec);const download=await fetch(origin+'/api/test-client/catalog',{headers:{cookie}});assert.equal(download.headers.get('x-recipe-ref'),client.manifest.ref);assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes);
 assert.equal(git('log','--format=%s').split('\n').filter(x=>x==='RED01 test publication '+key).length,1);
 const latest=(await req('recipe/3')).value;
 const restore=await req('recipe/3/draft',{base:latest.base,revision:0,patch:[],groups:latest.groups,restoreKey:key});assert.equal(restore.status,200);
 const rk=randomUUID();assert.equal((await req('recipe/3/publish',{revision:restore.value.revision,key:rk})).status,202);await published(3,rk);
 const restored=(await req('test-client')).value.catalog;for(const rec of book)assert.deepEqual(restored.find(x=>x.id===rec.id),rec.id===3?androidFields(rec):rec);
 const fresh=(await req('recipe/4')).value, row=rows(fresh.recipe).find(x=>x.name==='Грецкие орехи');const p4=[{kind:'row',index:row.index,oldName:row.name,oldQuantity:row.quantity,name:row.name,quantity:'41 г'}];const d4=await req('recipe/4/draft',{base:fresh.base,revision:0,patch:p4,groups:[]});assert.equal(d4.status,200);const k4=randomUUID();writeFileSync(path.join(state,'fault'),'validation');const before=git('rev-parse','HEAD');assert.equal((await req('recipe/4/publish',{revision:d4.value.revision,key:k4})).status,202);let failed;for(let i=0;i<100;i++){failed=(await req('recipe/4/history')).value.find(x=>x.key===k4);if(failed?.status==='error')break;await delay(200)}assert.equal(failed.status,'error');assert.equal(git('rev-parse','HEAD'),before);writeFileSync(path.join(state,'fault'),'transport');assert.equal((await req('recipe/4/retry',{key:k4})).status,202);await delay(2500);assert.equal(git('rev-parse','HEAD'),before);assert.equal((await req('recipe/4/retry',{key:k4})).status,202);await published(4,k4);
 assert.equal(readFileSync(path.join(source,'data.json'),'utf8'),raw);
 // Actual API: retain conflicting wire draft, refuse publication, retain revision on malformed input.
  const wireCurrent=(await req('recipe/4')).value;
  const wire=structuredClone(JSON.parse(readFileSync(path.join(source,'online-editor/fixtures/choice-v1/examples.json'),'utf8')).recipes[0].ingredientChoices);wire.recipeId=4;
  const wirePayload={base:wireCurrent.base,revision:0,patch:[],groups:wireCurrent.groups,ingredientChoices:wire};
  const wireHead=git('rev-parse','HEAD'),wireDraft=await req('recipe/4/draft',wirePayload);
  assert.equal(wireDraft.status,200);assert.match(wireDraft.value.blocked,/Конфликт со старой строкой/);
  assert.equal((await req('recipe/4/publish',{revision:wireDraft.value.revision,key:randomUUID()})).status,422);
  assert.equal((await req('recipe/4/draft',{...wirePayload,revision:wireDraft.value.revision,ingredientChoices:null})).status,422);
  assert.deepEqual((await req('recipe/4')).value.draft.payload.ingredientChoices,wire);
  assert.equal(git('rev-parse','HEAD'),wireHead);
  await stop();await start();assert.deepEqual((await req('recipe/4')).value.draft.payload.ingredientChoices,wire);
  const oldCookie=cookie;assert.equal((await req('logout',{})).status,200);cookie=oldCookie;assert.equal((await req('recipe/3')).status,401);assert.equal((await req('recipe/3/draft',{base:current.base,revision:0,patch,groups})).status,401);
 const login2=await req('login',{owner:'test-owner',password},false);assert.equal(login2.status,200);cookie=login2.cookie.split(';')[0];const revoked=cookie;await stop();env.RED01_PASSWORD=randomBytes(24).toString('hex');await start();assert.equal((await req('recipe/3')).status,401);assert.equal((await req('login',{owner:'test-owner',password},false)).status,401);const freshLogin=await req('login',{owner:'test-owner',password:env.RED01_PASSWORD},false);assert.equal(freshLogin.status,200);
 // Exercise real server expiry and origin change on the same isolated state.
 cookie=freshLogin.cookie.split(';')[0];
 {const db=new DatabaseSync(path.join(state,'private.sqlite'));try{db.prepare('UPDATE sessions SET expires=?').run(Date.now()-1000)}finally{db.close()}}
 assert.equal((await req('profile')).status,401);
 const valid=await req('login',{owner:'test-owner',password:env.RED01_PASSWORD},false);assert.equal(valid.status,200);cookie=valid.cookie.split(';')[0];
 await stop();env.RED01_ORIGIN='http://127.0.0.1:18790';await start();
 assert.equal((await req('profile')).status,401);
 assert.equal((await req('login',{owner:'test-owner',password:env.RED01_PASSWORD},false)).status,403);
 const newOriginLogin=await fetch(origin+'/api/login',{method:'POST',headers:{origin:env.RED01_ORIGIN,'content-type':'application/json'},body:JSON.stringify({owner:'test-owner',password:env.RED01_PASSWORD})});assert.equal(newOriginLogin.status,200);
 cookie=newOriginLogin.headers.get('set-cookie').split(';')[0];assert.equal((await req('profile')).status,200);
assert.ok(!logs.includes(password)&&!logs.includes(env.RED01_PASSWORD)&&!logs.includes(revoked.split('=')[1]));
 }finally{await stop();rmSync(dir,{recursive:true,force:true})}
});

function synthetic(id,name,quantity,steps,extra={}){
 const lines=['# Test','## Ингредиенты','| Продукт | Количество |','|---|---|','| '+name+' | '+quantity+' |','| Сыр | 20 г |','| Яйцо | 1 шт. |','| Молоко | 50 мл |','## Приготовление',...steps.map((s,i)=>(i+1)+'. '+s.text)];
 return {id,title:'Synthetic '+id,basePortions:2,markdown:lines.join('\n'),ingredients:[{id:'p-main',productId:'main',group:'Ингредиенты',name,quantity},{group:'Ингредиенты',name:'Сыр',quantity:'20 г'},{group:'Ингредиенты',name:'Яйцо',quantity:'1 шт.'},{group:'Ингредиенты',name:'Молоко',quantity:'50 мл'}],notes:[],stepGroups:steps.map((s,i)=>({title:s.group||'Приготовление',alternative:!!s.group,steps:[{id:id+'-'+i,title:s.title||'Шаг '+i,text:s.text,ingredientIds:s.refs||[],timers:[],image:null}]})),...extra}
}
test('generic linked steps: inflection, two similar mentions, structure, devices, no matches',()=>{
 const a=synthetic(101,'Красные яблоки','30–40 г',[{text:'Добавьте красными яблоками начинку.',group:'Духовка'},{text:'Нарежьте красные яблоки.',group:'Аэрогриль'},{text:'Добавьте зелёные яблоки.'},{text:'Смешайте начинку.',refs:['p-main']},{text:'Подогрейте воду.'}]);
 const ar=rows(a)[0],links=linkedSteps(a,ar);
 assert.equal(links.find(x=>x.id==='101-3').match,'structure');
 assert.equal(links.find(x=>x.id==='101-0').match,'name');
 assert.equal(links.find(x=>x.id==='101-1').match,'name');
 assert.equal(links.find(x=>x.id==='101-2').match,'partial');
 assert.equal(links.find(x=>x.id==='101-4').match,'manual');
 const p={kind:'step',id:'101-0',oldText:a.stepGroups[0].steps[0].text,text:'Добавьте выбранные яблоки.'};
 const changed=apply(a,[p]);assert.equal(changed.stepGroups[1].steps[0].text,a.stepGroups[1].steps[0].text);assert.ok(changed.markdown.includes('Нарежьте красные яблоки.'));
 const b=synthetic(202,'Кедровые семена','10 г',[{text:'Подогрейте сковороду.'},{text:'Смешайте сыр.'}]);
 assert.ok(linkedSteps(b,rows(b)[0]).every(x=>x.match==='manual'));
 const dup=synthetic(203,'Молоко','10 мл',[{text:'Добавьте молоко.'},{text:'Добавьте молоко.'}]);
 const st=stepList(dup)[0],change={kind:'step',id:st.id,oldText:st.text,text:'Влейте молоко.',mirrorIndices:[st.mirrors[0]]};
 assert.throws(()=>apply(dup,[change]),/Неоднозначная/);
 const draft=draftRecipe(dup,[change]);assert.equal(draft.stepGroups[1].steps[0].text,'Добавьте молоко.');
});
test('generic quantities and groups, independent optional and one-of three options, draft contract',()=>{
 const a=synthetic(101,'Красные яблоки','30–40 г',[{text:'Нарежьте яблоки.'}]);
 const b=synthetic(202,'Кедровые семена','10 г',[{text:'Добавьте семена.'}]);
 for(const rec of [a,b]){const rr=rows(rec),i=rr[0].index,g=moveChoice([],i,{mode:'optional'});
  assert.equal(preview(rec,g).filter(x=>x.index===i).length,0);assert.equal(preview(rec,g,{[g[0].id]:i},4).filter(x=>x.index===i).length,1);assert.equal(choiceContract(rec,g).version,1);assert.equal(choiceContract(rec,g).groups[0].default,null);assert.ok(choiceBlock([],g));assert.deepEqual(moveChoice(g,i,null),[]);
  let one=moveChoice([],i,{mode:'one',other:rr[1].index});one=moveChoice(one,rr[2].index,{id:one[0].id});assert.equal(one[0].indices.length,3);for(const option of one[0].indices)assert.equal(preview(rec,one,{[one[0].id]:option}).filter(x=>one[0].indices.includes(x.index)).length,1);
 }
 assert.equal(quantityText(quantityParts('30–40 г')),'30–40 г');
 assert.equal(quantityText(quantityParts('1 ч. л. или по вкусу')),'1 ч. л. или по вкусу');
 assert.equal(quantityText(quantityParts('По вкусу')),'по вкусу');
 assert.equal(quantityText(quantityParts('1 упаковка (100 г)')),'1 упаковка (100 г)');
 assert.throws(()=>quantityText({amount:'40–30',unit:'г',taste:false}));
 const roll=book.find(x=>x.id===11),old=existingGroups(roll);assert.equal(old.length,1);assert.equal(old[0].indices.length,2);
 assert.equal(choiceBlock(old,old),null);
 assert.ok(choiceBlock(old,moveChoice(old,old[0].indices[0],null)));
 assert.ok(publicationBlock(r,[],patch,groups));assert.equal(publicationBlock(r,[],patch,[]),null);
 assert.ok(publicationBlock(r,[],[{...patch[0],name:'Неподтвержденное имя'}],[]));
});
test('fixed source history diagnostics before initialization (full and shallow)',()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'red01-history-')),command=path.join(source,'online-editor/server.mjs');
 try{
  const shallow=path.join(dir,'shallow');execFileSync('git',['clone','--depth','1','file://'+source,shallow],{stdio:'pipe'});
  assert.throws(()=>execFileSync(process.execPath,[command,'init',shallow],{env:{...process.env,RED01_STATE:path.join(dir,'blocked')},stdio:'pipe'}),e=>String(e.stderr).includes('RED01_HISTORY')&&String(e.stderr).includes('fetch-depth: 0'));
  assert.throws(()=>execFileSync(process.execPath,[command,'init',source,'0'.repeat(40)],{env:{...process.env,RED01_STATE:path.join(dir,'wrong')},stdio:'pipe'}),e=>String(e.stderr).includes('only the fixed base'));
  const shallowBase=path.join(dir,'shallow-base');execFileSync('git',['init',shallowBase],{stdio:'pipe'});execFileSync('git',['-C',shallowBase,'fetch','--depth','1','file://'+source,'5ba51a6a2fefc7072ac063ef32a089cb81bc48db'],{stdio:'pipe'});execFileSync('git',['-C',shallowBase,'checkout','--detach','FETCH_HEAD'],{stdio:'pipe'});
  assert.throws(()=>execFileSync(process.execPath,[command,'init',shallowBase],{env:{...process.env,RED01_STATE:path.join(dir,'blocked-base')},stdio:'pipe'}),e=>String(e.stderr).includes('ограниченная shallow-история'));
 }finally{rmSync(dir,{recursive:true,force:true})}
});
