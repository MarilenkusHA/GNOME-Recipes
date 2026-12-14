import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID,randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {rows,search,apply,stepList,preview,replaceRecord} from './core.mjs';
import {candidate,androidFields,checkAndroidFields} from './compat.mjs';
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
 const command=path.join(source,'online-editor/server.mjs');let child,cookie='';
 const git=(...args)=>execFileSync('git',['-C',path.join(state,'repo'),...args],{encoding:'utf8'}).trim();
 async function req(p,data,auth=true){const headers={...(auth&&cookie?{cookie}:{}),...(data===undefined?{}:{origin,'content-type':'application/json'})};const res=await fetch(origin+'/api/'+p,{headers,...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});const value=await res.json();return {status:res.status,value,cookie:res.headers.get('set-cookie')}}
 async function start(){child=spawn(process.execPath,[command],{env,stdio:'inherit'});for(let i=0;i<100;i++){try{const r=await req('profile');if([200,401].includes(r.status))return}catch{}await delay(100)}throw Error('server not ready')}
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
 const save=await req('recipe/3/draft',{base:current.base,revision:0,patch,groups});assert.equal(save.status,200);
 assert.equal((await req('recipe/3/draft',{base:current.base,revision:0,patch,groups})).status,409);
 assert.equal(git('rev-parse','HEAD'),initial);
 await stop();await start();assert.equal((await req('recipe/3')).value.draft.revision,1);
 writeFileSync(path.join(state,'fault'),'manifest');
 const key=randomUUID(),publish=await req('recipe/3/publish',{revision:1,key});assert.equal(publish.status,202);
 assert.equal((await req('recipe/3/publish',{revision:1,key})).status,202);
 await stop();await start();
 let partial;for(let i=0;i<100;i++){partial=(await req('recipe/3/history')).value.find(x=>x.key===key);if(partial?.status==='partial')break;await delay(200)}assert.equal(partial.status,'partial');const committed=git('rev-parse','HEAD');assert.equal((await req('recipe/3/retry',{key})).status,202);
 const op=await published(3,key);assert.notEqual(git('rev-parse','HEAD'),committed);assert.match(op.result.notification,/No new recipes/);
 const client=(await req('test-client')).value;assert.equal(client.manifest.ref,op.result.ref);assert.equal(client.catalog.find(x=>x.id===3).stepGroups[0].steps[2].text,patch[1].text);
 assert.deepEqual(client.catalog.find(x=>x.id===4),book.find(x=>x.id===4));assert.equal(preview(client.catalog.find(x=>x.id===3),client.choices[3]).some(x=>x.index===nut.index),false);
 assert.equal(git('log','--format=%s').split('\n').filter(x=>x==='RED01 test publication '+key).length,1);
 const latest=(await req('recipe/3')).value;
 const restore=await req('recipe/3/draft',{base:latest.base,revision:0,patch:[],groups:latest.groups,restoreKey:key});assert.equal(restore.status,200);
 const rk=randomUUID();assert.equal((await req('recipe/3/publish',{revision:restore.value.revision,key:rk})).status,202);await published(3,rk);
 const restored=(await req('test-client')).value.catalog;for(const rec of book)assert.deepEqual(restored.find(x=>x.id===rec.id),rec.id===3?androidFields(rec):rec);
 const fresh=(await req('recipe/4')).value, row=rows(fresh.recipe).find(x=>x.name==='Грецкие орехи');const p4=[{kind:'row',index:row.index,oldName:row.name,oldQuantity:row.quantity,name:row.name,quantity:'41 г'}];const d4=await req('recipe/4/draft',{base:fresh.base,revision:0,patch:p4,groups:[]});assert.equal(d4.status,200);const k4=randomUUID();writeFileSync(path.join(state,'fault'),'validation');const before=git('rev-parse','HEAD');assert.equal((await req('recipe/4/publish',{revision:d4.value.revision,key:k4})).status,202);let failed;for(let i=0;i<100;i++){failed=(await req('recipe/4/history')).value.find(x=>x.key===k4);if(failed?.status==='error')break;await delay(200)}assert.equal(failed.status,'error');assert.equal(git('rev-parse','HEAD'),before);writeFileSync(path.join(state,'fault'),'transport');assert.equal((await req('recipe/4/retry',{key:k4})).status,202);await delay(2500);assert.equal(git('rev-parse','HEAD'),before);assert.equal((await req('recipe/4/retry',{key:k4})).status,202);await published(4,k4);
 assert.equal(readFileSync(path.join(source,'data.json'),'utf8'),raw);
 }finally{await stop();rmSync(dir,{recursive:true,force:true})}
});
