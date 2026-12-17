'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const fixture=JSON.parse(fs.readFileSync(process.env.CHEF18_FIXTURE,'utf8'));
const {mode,base,users,families}=fixture;
const engine=process.env.CHEF_BROWSER;
const driver={chromium,webkit}[engine];
const oldSource=Object.fromEntries(['family-v2.js','family-ui.js'].map(name=>[name,execFileSync('git',['show','274c4f32daf881a739e78c307007b26d77d65674:chef/'+name])]));
const html=`<!doctype html><meta charset="utf-8"><main></main><output role="status"></output><script src="/family-v2.js"></script><script src="/family-ui.js"></script><script>
 let token, api, state, ui;
 async function boot(id,bearer){
   if(!state){
     api=ChefFamilyV2.transport({origin:location.origin,apikey:'synthetic-local',access:async()=>token});
     state=ChefFamilyV2.state({api,storage:localStorage,onChange:s=>{ui.reconcile(s);draw()}});
     ui=ChefFamilyUI.create({state,api,redraw:draw,notify:s=>document.querySelector('output').textContent=s});
   }
   token=bearer; state.bind(id); if(id)await state.refresh();
 }
 function draw(){const area=document.querySelector('main'); area.replaceChildren();ui.profile(area)}
</script>`;
test(engine+' PWA '+mode+' browser and real loopback PostgREST',{timeout:90000},async t=>{
  assert.ok(driver);assert.equal(new URL(base).hostname,'127.0.0.1');
  let offline=false;const writes=[];
  const server=http.createServer(async(req,res)=>{
    const files=['/family-v2.js','/family-ui.js'];
    if(req.url==='/legacy')return res.setHeader('content-type','text/html').end(html.replaceAll('src="/family-', 'src="/legacy/family-'));
    if(req.url==='/')return res.setHeader('content-type','text/html').end(html);
    if(req.url.startsWith('/legacy/')&&Object.hasOwn(oldSource,req.url.slice(8)))return res.setHeader('content-type','text/javascript').end(oldSource[req.url.slice(8)]);
    if(files.includes(req.url))return res.setHeader('content-type','text/javascript').end(fs.readFileSync(path.join(__dirname,'..',req.url.slice(1))));
    if(!/^\/rest\/v1\/rpc\/[a-z_0-9]+$/.test(req.url))return res.writeHead(404).end();
    const rpc=req.url.substring('/rest/v1'.length);
    try{
      const data=await new Promise((resolve,reject)=>{const a=[];req.on('data',d=>a.push(d));req.on('error',reject);req.on('end',()=>resolve(Buffer.concat(a).toString()));});
      const write=/alias_v2$/.test(rpc)||rpc.endsWith('chef_rename_family_v2');
      if(offline&&write)return res.destroy();
      if(write)writes.push({rpc,args:JSON.parse(data)});
      const r=await fetch(base+rpc,{method:'POST',headers:{Authorization:req.headers.authorization,'Content-Type':'application/json'},body:data||'{}'});
      res.writeHead(r.status,{'content-type':'application/json','cache-control':'private, no-store'}).end(await r.text());
    }catch{res.writeHead(502).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close()});
  const browser=await driver.launch();t.after(()=>browser.close());
  const title='Семья QA',a=users.a,b=users.b,o=users.outsider,A=families.a,B=families.b;
  const launch='http://127.0.0.1:'+server.address().port;
  const p=await browser.newPage(),q=await browser.newPage(),other=await browser.newPage();
  const start=async(page,u,second=false)=>{await page.goto(launch);await page.evaluate(([id,token])=>boot(id,token),[u.id,second?u.secondToken:u.token]);};
  const get=(page,id)=>page.evaluate(id=>state.item(id),id);
  const rename=(page,id,value,options)=>page.evaluate(([id,value,options])=>state.rename(id,value,options),[id,value,options]);
  const saves=()=>writes.length;
  const edit=async(page,id,value)=>{await page.evaluate(id=>ui.manage(id),id);await page.getByRole('button',{name:'Назвать для себя',exact:true}).click();await page.getByLabel('Название семьи').fill(value);};
  const clickSave=page=>page.getByRole('button',{name:'Сохранить',exact:true}).click();
  const manageReady=page=>page.getByRole('heading',{name:'Управление семьёй',exact:true}).waitFor();
  await start(p,a);await start(q,a,true);await start(other,b);
  assert.notEqual(A,B);assert.equal((await get(p,A)).name,title);assert.equal((await get(p,B)).name,title);
  assert.equal((await get(p,A)).role,'owner');assert.equal((await get(p,B)).role,'member');
  const rowIds=await p.evaluate(()=>state.snapshot().rows.map(row=>row.id)),indexA=rowIds.indexOf(A),indexB=rowIds.indexOf(B);
  assert.ok(indexA>=0&&indexB>=0);
  await p.evaluate(()=>ui.picker());assert.equal(await p.locator('.family-v2-choose small').filter({hasText:'Другая семья'}).count(),2);
  await p.locator('.family-v2-choose').nth(indexB).click();
  assert.equal(await p.evaluate(()=>state.snapshot().selected.id),B);
  await p.getByRole('button',{name:'Сменить семью',exact:true}).click();
  await p.locator('.family-v2-choose').nth(indexA).click();
  assert.equal(await p.evaluate(()=>state.snapshot().selected.id),A);
  await assert.rejects(rename(p,B,'Не владелец',{}),/владелец/);
  assert.equal((await rename(other,B,'Общее после правки QA',{})).result,'ok');
  await p.evaluate(()=>state.refresh());
  assert.equal((await get(p,B)).name,'Общее после правки QA');
  assert.equal((await get(p,A)).name,title);
  const initial=saves();
  await edit(p,B,'Черновик QA');await rename(q,B,'Конкурирующее QA',{alias:true});
  await clickSave(p);await p.getByText(/Сейчас: Конкурирующее QA/).waitFor();
  assert.equal(await p.getByLabel('Название семьи').inputValue(),'Черновик QA');
  assert.equal(saves(),initial+2);assert.equal(writes.at(-1).args.p_version,null);
  assert.equal((await get(p,B)).alias,'Конкурирующее QA');assert.equal((await get(other,B)).alias,null);
  await clickSave(p);await manageReady(p);
  assert.equal((await get(p,B)).alias,'Черновик QA');await q.evaluate(()=>state.refresh());
  await edit(p,B,'После сброса QA');await rename(q,B,'',{alias:true,reset:true});
  const reset=await get(q,B);assert.equal(reset.alias,null);assert.equal(reset.alias_version,null);
  assert.equal(mode==='fixed'?Number.isSafeInteger(reset.alias_revision):Object.hasOwn(reset,'alias_revision')===false,true);
  await clickSave(p);await p.getByText(/Сейчас: Общее после правки QA/).waitFor();
  assert.equal(await p.getByLabel('Название семьи').inputValue(),'После сброса QA');
  const before=saves();offline=true;await clickSave(p);
  await p.getByRole('status').filter({hasText:'Нет связи'}).waitFor();
  assert.equal(await p.getByLabel('Название семьи').inputValue(),'После сброса QA');assert.equal(saves(),before);
  offline=false;await clickSave(p);await manageReady(p);
  assert.equal(writes.at(-1).args.p_version,reset.alias_revision??null);
  assert.equal((await get(p,B)).alias,'После сброса QA');
  assert.equal((await get(p,A)).alias,null);
  await p.evaluate(async fresh=>{token=fresh;await state.refresh()},a.secondToken);
  assert.equal((await get(p,B)).alias,'После сброса QA');
  await edit(p,B,'Не раскрывать QA');
  await other.evaluate(([id,user])=>state.scoped(id,'chef_remove_member',{p_user:user}),[B,a.id]);
  await clickSave(p);await p.getByRole('heading',{name:'Моя семья',exact:true}).waitFor();
  assert.equal(await p.getByLabel('Название семьи').count(),0);
  assert.equal(await p.evaluate(id=>state.snapshot().rows.some(r=>r.id===id),B),false);
  const code=await other.evaluate(id=>state.familyCode(id),B);
  await p.evaluate(code=>state.joinCode(code),code);
  assert.equal((await get(p,B)).alias,null);
  await rename(p,B,'Новое после вступления QA',{alias:true});
  assert.equal((await get(p,B)).alias,'Новое после вступления QA');
  await p.evaluate(()=>boot(null,null));await p.evaluate(([id,token])=>boot(id,token),[o.id,o.token]);
  assert.equal(await p.evaluate(()=>state.snapshot().rows.length),0);
  await assert.rejects(rename(p,B,'Недоступно',{alias:true}),/Нет доступа/);
  assert.equal(await p.getByText('Новое после вступления QA').count(),0);
  assert.ok(writes.every(x=>x.args.p_family===B));
  const prev=await browser.newPage();await prev.goto(launch+'/legacy');
  await prev.evaluate(([id,token])=>boot(id,token),[a.id,a.token]);
  assert.equal((await get(prev,A)).alias,null);
  assert.equal((await rename(prev,A,'Старый клиент QA',{alias:true})).result,'ok');
  assert.equal((await rename(prev,A,'',{alias:true,reset:true})).result,'ok');
  assert.equal((await get(prev,A)).alias_version,null);
  assert.equal((await rename(prev,A,'Следующее имя старого клиента',{alias:true})).result,mode==='fixed'?'conflict':'ok');
  if(mode==='fixed'){
    // A second device captured "never set" before the history above.
    await q.evaluate(()=>state.refresh());
    assert.equal((await rename(q,A,'Устаревший черновик QA',{alias:true,version:null})).result,'conflict');
    assert.equal((await get(q,A)).alias,null);
    assert.equal((await rename(q,A,'Подтверждённое новое QA',{alias:true})).result,'ok');
  }
  console.log('PASS '+engine+' '+mode+' duplicate labels, member isolation, conflict draft, reset, offline, reauth, revoke, rejoin, account switch');
});
