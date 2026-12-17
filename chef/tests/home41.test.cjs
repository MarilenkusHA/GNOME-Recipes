'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const {chromium,webkit}=require('playwright');
const {cacheVersions}=require('../tools/shell-release.cjs');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','04.1',engine);
fs.mkdirSync(out,{recursive:true});
const base='82599b67b75182028117d53b27114f5596cc4fc5';
const files=['chef/index.html','chef/chef.js','chef/chef.css','chef/sw.js','chef/manifest.webmanifest'];
const before=new Map(files.map(p=>[p,execFileSync('git',['show',base+':'+p],{cwd:root})]));
const full=JSON.parse(fs.readFileSync(path.join(root,'data.json')));
const legacy=JSON.parse(execFileSync('git',['show',base+':data.json'],{cwd:root,encoding:'utf8'}));
const baseManifest=JSON.parse(fs.readFileSync(path.join(root,'recipes/sync-manifest.json'),'utf8'));
const blobSha=bytes=>crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const clone=x=>JSON.parse(JSON.stringify(x));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ttf':'font/ttf','.json':'application/json','.webmanifest':'application/manifest+json'};
async function listen(initial='after'){
 let mode=initial,rows=initial==='before'?legacy:full;
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';
  if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}
  let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';
  const headers={'Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"};
  if(rel==='data.json'){const body=rows===full?fs.readFileSync(path.join(root,'data.json')):Buffer.from(JSON.stringify(rows));res.writeHead(200,{...headers,'Content-Type':'application/json'}).end(body);return}
  if(rel==='recipes/sync-manifest.json'){
   if(mode==='before'){res.writeHead(404,headers).end();return}
   if(rows===full){res.writeHead(200,{...headers,'Content-Type':'application/json'}).end(fs.readFileSync(path.join(root,rel)));return}
   const body=Buffer.from(JSON.stringify(rows)),manifest={...baseManifest,files:{...baseManifest.files,'data.json':{sha:blobSha(body),size:body.length}}};
   res.writeHead(200,{...headers,'Content-Type':'application/json'}).end(JSON.stringify(manifest));return
  }
  if(rel==='outside/'){res.writeHead(200,headers).end('outside scope');return}
  const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404,headers).end();return}
  const buf=mode==='before'&&before.has(rel)?before.get(rel):fs.readFileSync(file);
  res.writeHead(200,{...headers,'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(buf);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 return {url:'http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/',setMode:v=>{mode=v;if(v==='after')rows=full},setRows:v=>rows=v,close:()=>new Promise(r=>server.close(r))};
}
const wait=(p,fn)=>p.waitForFunction(fn,{},{timeout:25000});
const ready=async p=>{await wait(p,()=>typeof store!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh');await p.locator('.home-featured').waitFor()};
const stable=async p=>{await p.evaluate(async()=>{for(const i of document.images)i.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})};
const capture=async(p,name)=>{await stable(p);await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:path.join(out,name+'.png'),fullPage:true,animations:'disabled'})};
const measure=p=>p.evaluate(()=>{
 const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};
 const img=document.querySelector('#masthead-art'),nav=document.querySelector('nav'),tools=document.querySelector('.masthead-tools'),visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0;
 return {inner:innerWidth,scrollWidth:document.documentElement.scrollWidth,header:box(img),headerNatural:[img.naturalWidth,img.naturalHeight],headerTools:box(tools),headerIcons:[...tools.querySelectorAll('button:not([hidden])')].map(b=>({button:box(b),icon:box(b.querySelector('img')),loaded:b.querySelector('img').naturalWidth>0})),nav:box(nav),navCount:document.querySelectorAll('nav').length,buttons:[...document.querySelectorAll('main button,nav button,.masthead button')].filter(visible).map(b=>({label:b.getAttribute('aria-label')||b.textContent,box:box(b),scroll:b.scrollWidth,client:b.clientWidth})),categories:[...document.querySelectorAll('.home-categories button')].map(box),quick:[...document.querySelectorAll('.home-actions button')].map(box),last:box(document.querySelector('main').lastElementChild)};
});
function gate(g,w,h,scale){
 assert.ok(g.scrollWidth<=g.inner+1,JSON.stringify({w,h,scale,g}));assert.equal(g.navCount,1);
 assert.ok(Math.abs(g.header.w/g.header.h-4)<.035,JSON.stringify(g.header));assert.deepEqual(g.headerNatural,[2508,627]);
 assert.ok(g.headerTools.x>=g.header.x+g.header.w*.67-1||w<=300,JSON.stringify(g));
 assert.ok(g.headerIcons.every(x=>x.loaded&&x.button.w>=44&&x.button.h>=44&&x.icon.x>=x.button.x&&x.icon.right<=x.button.right&&x.icon.y>=x.button.y&&x.icon.bottom<=x.button.bottom),JSON.stringify(g.headerIcons));
 assert.ok(Math.abs(g.nav.bottom-h)<=2,JSON.stringify(g.nav));
 assert.ok(g.buttons.every(x=>x.box.w>=43.9&&x.box.h>=43.9&&x.box.x>=-1&&x.box.right<=w+1&&x.scroll<=x.client+2),JSON.stringify(g.buttons.filter(x=>x.box.w<43.9||x.box.h<43.9||x.box.x< -1||x.box.right>w+1||x.scroll>x.client+2)));
 if(w===320&&scale===200){assert.ok(g.categories[2].y>g.categories[0].y,'expanded text should reflow categories');assert.ok(g.quick[2].y>g.quick[0].y,'expanded text should reflow tools')}
 if(scale===100){assert.equal(g.categories.length,6);assert.ok(Math.abs(g.categories[0].y-g.categories[2].y)<1&&Math.abs(g.categories[3].y-g.categories[5].y)<1&&g.categories[3].y>g.categories[0].y);assert.equal(g.quick.length,4);assert.ok(Math.abs(g.quick[0].y-g.quick[3].y)<1)}
}
test(engine+' 04.1 before/after home matrix, 14 original resources and dynamic variants',{timeout:240000},async()=>{
 const b=await driver.launch({headless:true}),evidence=[],assets=[];let server,ctx;
 try{
 for(const mode of ['before','after']){
  server=await listen(mode);ctx=await b.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',timezoneId:'Europe/Berlin'});
  const p=await ctx.newPage(),errors=[],external=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(new URL(server.url).origin))external.push(r.url())});
  await p.goto(server.url);await ready(p);
  for(const [w,h] of [[320,844],[375,667],[390,844],[430,932],[768,1024],[820,1180],[1024,768],[1180,820],[500,1024]]){
   for(const scale of [100,150,200]){
    if(mode==='before'&&scale===150)continue;
    await p.setViewportSize({width:w,height:h});await p.evaluate(s=>document.documentElement.style.fontSize=s+'%',scale);await stable(p);
    const g=await measure(p);evidence.push({mode,w,h,scale,...g});
    if(mode==='after'){gate(g,w,h,scale);await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));const [last,nav]=await Promise.all([p.locator('main > :last-child').boundingBox(),p.locator('nav').boundingBox()]);assert.ok(last.y+last.height<=nav.y+2,JSON.stringify({w,h,scale,last,nav}));}
    await capture(p,mode+'-'+w+'x'+h+'-'+scale);
   }
  }
  await p.setViewportSize({width:390,height:844});await p.evaluate(()=>document.documentElement.style.fontSize='100%');await stable(p);
  for(const [label,sel] of [['header','.masthead'],['day','.home-featured'],['categories','.home-categories'],['heading','.home-suggestions .section-heading'],['menu','nav']])await p.locator(sel).screenshot({path:path.join(out,mode+'-'+label+'.png')});
  await p.evaluate(()=>{const a=recipes[0],b=recipes[1],t=Date.now();timers.set('qa-a',{rid:String(a.id),end:t+240000,duration:240000,title:'QA A',snapshot:ChefBook.pinRecipe(a)});timers.set('qa-b',{rid:String(b.id),end:t+240000,duration:240000,title:'QA B',snapshot:ChefBook.pinRecipe(b)});session={user:{id:'qa-only'}};family={name:'Тестовая семья',verifiedOwner:'qa-only'};homeInbox={owner:'qa-only',title:'Тестовое входящее',text:'Изолированный пример'};redraw()});
  await capture(p,mode+'-dynamic-fixture');await p.locator('.home-timers').screenshot({path:path.join(out,mode+'-timers.png')});
  if(mode==='after'){
   const csv=fs.readFileSync(path.join(root,'docs/pwa/ASSETS-02.csv'),'utf8').split(/\r?\n/).filter(l=>l.includes(';Главная 04.0;'));
   assert.equal(csv.length,14);
   for(const line of csv){const cols=line.split(';'),file=cols[4],name=file.slice('chef/'.length),sha=cols[5],size=cols[6].split('x').map(Number);
    const disk=fs.readFileSync(path.join(root,file)),hash=crypto.createHash('sha256').update(disk).digest('hex');
    assert.equal(hash,sha,file);const response=await p.request.get(new URL(name,server.url).href);assert.equal(response.status(),200,file);assert.equal(crypto.createHash('sha256').update(await response.body()).digest('hex'),sha,file);
    const applied=await p.evaluate(name=>[...document.images].filter(i=>new URL(i.src).pathname.endsWith('/'+name)).map(i=>({width:i.naturalWidth,height:i.naturalHeight,visible:i.getBoundingClientRect().width>0&&i.getBoundingClientRect().height>0})),name);
    assert.ok(applied.some(a=>a.visible&&a.width===size[0]&&a.height===size[1]),JSON.stringify({file,applied,size}));
    assets.push({file,sha,size,applied});
   }
   for(const name of ['home-timer-small','home-family-olive'])assert.ok(await p.locator('img[src="./art/'+name+'.png"]').first().evaluate(i=>i.naturalWidth>0));
   await p.setViewportSize({width:320,height:667});await p.evaluate(()=>document.documentElement.style.fontSize='200%');await stable(p);gate(await measure(p),320,667,200);await capture(p,'after-dynamic-320x667-200');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await ctx.close();ctx=null;await server.close();server=null;
 }
 }finally{fs.writeFileSync(path.join(out,'geometry-and-assets.json'),JSON.stringify({evidence,assets},null,2));await ctx?.close();await b.close();await server?.close()}
});
test(engine+' 04.1 day, empty/one/changed catalog, long title, missing art, return, actions and owner isolation',{timeout:120000},async()=>{
 const server=await listen(),b=await driver.launch({headless:true});let ctx,other;
 try{
 ctx=await b.newContext({viewport:{width:390,height:844},timezoneId:'Europe/Berlin',hasTouch:true});
 const p=await ctx.newPage(),errors=[],external=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(new URL(server.url).origin))external.push(r.url())});
 await p.addInitScript(()=>{window.__catalogFlash=false;new MutationObserver(()=>{if(document.querySelector('main input[type=search]'))window.__catalogFlash=true}).observe(document,{subtree:true,childList:true})});
 await p.goto(server.url);await ready(p);assert.equal(await p.evaluate(()=>window.__catalogFlash),false);assert.equal(new URL(p.url()).hash,'#/home');
 const day=await p.evaluate(()=>localDay(new Date('2026-12-14T00:30:00Z')));
 other=await b.newContext({timezoneId:'America/Los_Angeles'});const q=await other.newPage();await q.goto(server.url);await ready(q);const west=await q.evaluate(()=>localDay(new Date('2026-12-14T00:30:00Z')));assert.equal(day-west,1);await other.close();other=null;
 // Real empty cold book: new isolated context, network rejects empty candidate.
 server.setRows([]);other=await b.newContext({viewport:{width:390,height:844}});const cold=await other.newPage();await cold.goto(server.url);await wait(cold,()=>typeof store!=='undefined'&&bookState==='failed'&&!syncing);assert.equal(await cold.locator('.home-featured,.home-suggestions').count(),0);assert.equal(await cold.locator('.home-empty').count(),1);await other.close();other=null;
 server.setRows(full);const original=await p.locator('.home-featured').getAttribute('data-recipe-id');
 await p.evaluate(()=>redraw());assert.equal(await p.locator('.home-featured').getAttribute('data-recipe-id'),original);
 // Simulate calendar day crossing with a previously persisted order while the catalog is empty.
 const d=await p.evaluate(()=>{const old=localDay()-1,ids=recipes.map(r=>String(r.id)),backup=recipes;homeDate=0;homeOrderDay=0;homeOrder=[];localStorage.setItem('gnome-chef-home-order-v1',JSON.stringify({day:old,ids}));recipes=[];redraw();const preserved=homeOrderDay===old&&homeDate!==old;recipes=backup;const expected=dailyOrder(backup,localDay(),{day:old,ids});redraw();return {preserved,expected,actual:homeOrder,distinct:homeOrder[0]!==ids[0]}});
 assert.equal(d.preserved,true);assert.deepEqual(d.actual,d.expected);assert.equal(d.distinct,true);
 const one={...clone(full[0]),id:901,title:'Очень длинное название блюда '.repeat(7),dishImage:'recipes/photos/04-1-missing.webp'};server.setRows([one]);await p.evaluate(()=>sync());await wait(p,()=>recipes.length===1&&!syncing);await p.locator('.home-featured').waitFor();assert.equal(await p.locator('.home-suggestions').count(),0);await p.locator('.home-featured .placeholder').waitFor();await p.setViewportSize({width:375,height:667});await p.evaluate(()=>document.documentElement.style.fontSize='200%');await stable(p);gate(await measure(p),375,667,200);await capture(p,'after-one-long-missing-375-200');
 await p.evaluate(()=>document.documentElement.style.fontSize='100%');server.setRows(full);await p.evaluate(()=>sync());await wait(p,()=>recipes.length===14&&!syncing);const first=await p.locator('.home-featured').getAttribute('data-recipe-id');
 const removed=full.filter(r=>String(r.id)!==first);server.setRows(removed);await p.evaluate(()=>sync());await wait(p,()=>recipes.length===13&&!syncing);assert.notEqual(await p.locator('.home-featured').getAttribute('data-recipe-id'),first);
 server.setRows(full);await p.evaluate(()=>sync());await wait(p,()=>recipes.length===14&&!syncing);
 await p.locator('.home-dots button').last().click();const selected=await p.locator('.home-dots button[aria-pressed=true]').getAttribute('aria-label');const ids=await p.locator('.home-suggestion-open').evaluateAll(xs=>xs.map(x=>x.dataset.recipeId));assert.equal(ids.length,3);assert.equal(new Set(ids).size,3);
 await p.evaluate(()=>window.scrollTo(0,document.querySelector('.home-suggestions').offsetTop-80));await p.locator('.home-suggestion-open').first().scrollIntoViewIfNeeded();const y=await p.evaluate(()=>scrollY);await p.locator('.home-suggestion-open').first().click();await p.getByRole('button',{name:'← К списку'}).click();await wait(p,()=>page==='home');await wait(p,()=>Math.abs(scrollY-router.state.view.scroll)<=3);assert.equal(await p.locator('.home-dots button[aria-pressed=true]').getAttribute('aria-label'),selected);assert.ok(Math.abs(await p.evaluate(()=>scrollY)-y)<=5);
 // Touch gesture dispatched locally: vertical must not change page; horizontal must.
 const gesture=async(dx,dy)=>p.locator('.home-suggestions-row').evaluate((row,{dx,dy})=>{function emit(type,x,y){const e=new Event(type,{bubbles:true});Object.defineProperties(e,{touches:{value:type==='touchstart'?[{clientX:x,clientY:y}]:[]},changedTouches:{value:[{clientX:x,clientY:y}]}});row.dispatchEvent(e)}emit('touchstart',100,100);emit('touchend',100+dx,100+dy)},{dx,dy});
 await gesture(12,100);assert.equal(await p.locator('.home-dots button[aria-pressed=true]').getAttribute('aria-label'),selected);await gesture(-90,8);assert.notEqual(await p.locator('.home-dots button[aria-pressed=true]').getAttribute('aria-label'),selected);
 for(const [name,key] of [['Первые блюда','Супы'],['Основные блюда','Основные блюда'],['Салаты','Салаты'],['Выпечка','Выпечка'],['Десерты','Десерты'],['Все категории','']]){await p.getByRole('button',{name,exact:true}).click();await wait(p,()=>page==='catalog');assert.equal(await p.evaluate(()=>category),key);assert.equal(await p.locator('.catalog-selector').first().innerText(),key||'Все категории');if(!key){await p.locator('.catalog-sheet').waitFor();await p.locator('.catalog-close').click();await p.locator('#dialog').waitFor({state:'hidden'})}await p.goBack();await wait(p,()=>page==='home')}
 for(const [sel,dest] of [['#masthead-bell','timers'],['#masthead-settings','family'],['.home-actions button:nth-child(1)','timers'],['.home-actions button:nth-child(2)','shopping']]){await p.locator(sel).click();await wait(p,()=>page!=='home');assert.equal(await p.evaluate(()=>page),dest);await p.goBack();await wait(p,()=>page==='home')}
 assert.equal(await p.locator('.home-actions button:disabled').count(),0);
 // Existing runtime timer state only; two different dishes and two timers for one dish.
 await p.evaluate(()=>{const a=recipes[0],b=recipes[1],now=Date.now();for(const [id,r] of [['a1',a],['a2',a],['b1',b]])timers.set(id,{rid:String(r.id),end:now+120000,duration:120000,title:id,snapshot:ChefBook.pinRecipe(r)});redraw()});
 assert.equal(await p.locator('.home-ribbon').innerText(),'3 активных таймера');assert.equal(await p.locator('.home-timer-row').count(),2);
 const state=await p.evaluate(()=>{window.__timerNode=document.querySelector('.home-timer-row');return {y:scrollY,ends:[...timers.values()].map(v=>v.end)}});
 await p.waitForTimeout(1250);assert.equal(await p.evaluate(()=>window.__timerNode===document.querySelector('.home-timer-row')),true);assert.deepEqual(await p.evaluate(()=>[...timers.values()].map(v=>v.end)),state.ends);
 await p.getByRole('button',{name:'Отменить приготовление',exact:true}).click();await p.locator('dialog[open]').getByRole('button',{name:'Отменить приготовление',exact:true}).click();await wait(p,()=>!dlg.open);assert.equal(await p.evaluate(()=>page),'home');assert.deepEqual(await p.evaluate(()=>[...timers.keys()]),['a1','a2']);
 await p.evaluate(()=>{timers.clear();const r=recipes.find(r=>groupList(r).some(g=>g.steps?.some(s=>s.id)));const step=groupList(r).flatMap(g=>g.steps||[]).find(s=>s.id);timers.set('step-qa',{rid:String(r.id),end:Date.now()+60000,duration:60000,title:'Шаг QA',snapshot:ChefBook.pinRecipe(r,{stepId:String(step.id)})});redraw()});
 const dest=await p.evaluate(()=>{const v=timers.get('step-qa');return {id:String(v.rid),step:v.snapshot.stepId}});await p.locator('.home-timer-row').click();await wait(p,()=>page==='recipe');assert.equal(await p.evaluate(()=>String(activeRecipe.id)),dest.id);await p.waitForFunction(id=>[...document.querySelectorAll('.step')].some(x=>x.dataset.stepId===id&&x.getBoundingClientRect().top>=-3&&x.getBoundingClientRect().top<innerHeight),dest.step);await p.getByRole('button',{name:'← К списку'}).click();await wait(p,()=>page==='home');
 await p.evaluate(()=>{timers.clear();timers.set('manual',{rid:null,end:Date.now()+60000,duration:60000,title:'Ручной QA'});redraw()});assert.equal(await p.locator('.home-resume').count(),0);await p.locator('.home-timer-row').click();await wait(p,()=>page==='timers');await p.goBack();await wait(p,()=>page==='home');
 await p.evaluate(()=>{timers.get('manual').end=Date.now()-1});await wait(p,()=>!timers.size);assert.equal(await p.evaluate(()=>page),'home');assert.equal(await p.locator('.home-timers').count(),0);
 const owner=await p.evaluate(async()=>{const req=request,ac=access;let release;try{request=()=>new Promise(r=>{release=r});access=async()=> 'qa';session={user:{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'}};family={name:'A',verifiedOwner:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'};homeInbox={owner:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',title:'Только А'};redraw();const visible=!!document.querySelector('.home-inbox')&&!!document.querySelector('.home-family');const late=loadFamily();while(!release)await Promise.resolve();await dropSession();release([{id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',name:'Late',owner_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',role:'owner',name_version:1,alias:null,alias_version:null,member_count:1}]);await late;return {visible,cleared:!document.querySelector('.home-inbox')&&!document.querySelector('.home-family'),family,session}}finally{request=req;access=ac}});
 assert.deepEqual(owner,{visible:true,cleared:true,family:null,session:null});
 await wait(p,()=>!syncing&&!photoLoading);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{await other?.close();await ctx?.close();await b.close();await server.close()}
});
// Playwright waitForFunction may return a truthy Promise handle before its
// resolved boolean is true. Poll evaluated, awaited results in Node instead.
async function pollResult(page,predicate,arg,timeout=30000){
 const until=Date.now()+timeout;let result;
 do{result=await page.evaluate(predicate,arg);if(result)return result;await new Promise(r=>setTimeout(r,150))}while(Date.now()<until);
 throw Error('Timed out waiting for actual worker state: '+JSON.stringify(result));
}
test(engine+' 04.1 actual v18 to current SW, cold and offline reopen without mixing shell',{timeout:120000},async()=>{
 const server=await listen('before'),b=await driver.launch({headless:true});let ctx;
 try{
 ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});const p=await ctx.newPage();await p.goto(server.url);await ready(p);await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await ready(p);await wait(p,()=>!!navigator.serviceWorker.controller);
 const old=await p.evaluate(()=>caches.keys());assert.ok(old.includes('gnome-chef-pwa-shell-v18'));const id=await p.locator('.home-featured').getAttribute('data-recipe-id');
 const exact=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'chef/chef.js'))).digest('hex');
 const version=cacheVersions(fs.readFileSync(path.join(root,'chef/sw.js'),'utf8'));
 const target={scope:new URL(server.url).pathname,js:new URL('chef.js',server.url).href,cache:'gnome-chef-pwa-shell-v'+version,old:'gnome-chef-pwa-shell-v18',hash:exact};
 server.setMode('after');await p.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update()});
 const staged=await pollResult(p,async v=>{const r=await navigator.serviceWorker.getRegistration(v.scope),keys=await caches.keys();if(r?.waiting?.state!=='installed'||!keys.includes(v.cache)||!keys.includes(v.old))return false;const res=await (await caches.open(v.cache)).match(v.js);if(!res)return false;const d=await crypto.subtle.digest('SHA-256',await res.arrayBuffer());return [...new Uint8Array(d)].map(n=>n.toString(16).padStart(2,'0')).join('')},target);
 assert.equal(staged,exact,'waiting worker must have complete new bundle');
 assert.equal(await p.locator('.home-deferred-note').count(),0);await p.close();
 const q=await ctx.newPage();await q.goto(new URL('../outside/',server.url).href);
 const installed=await pollResult(q,async v=>{const r=await navigator.serviceWorker.getRegistration(v.scope),keys=await caches.keys();if(r?.active?.state!=='activated'||r.waiting||r.installing||!keys.includes(v.cache)||keys.includes(v.old))return false;const res=await (await caches.open(v.cache)).match(v.js);if(!res)return false;const d=await crypto.subtle.digest('SHA-256',await res.arrayBuffer());return [...new Uint8Array(d)].map(n=>n.toString(16).padStart(2,'0')).join('')},target);
 assert.equal(installed,exact,'activated worker must retain exact bundle');
 await q.goto(server.url);await ready(q);await q.locator('.home-featured').waitFor();await wait(q,()=>!!navigator.serviceWorker.controller);const served=await q.evaluate(async()=>{const r=await fetch('./chef.js',{cache:'no-store'});if(!r.ok)throw Error('shell HTTP '+r.status);const hash=await crypto.subtle.digest('SHA-256',await r.arrayBuffer());return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('')});assert.equal(served,exact,'bundle served by active worker');assert.equal(await q.locator('.home-featured').getAttribute('data-recipe-id'),id);
 await wait(q,()=>!syncing&&!photoLoading);await ctx.setOffline(true);await q.reload({waitUntil:'domcontentloaded'});await q.locator('.home-featured').waitFor();assert.equal(await q.locator('.home-featured').getAttribute('data-recipe-id'),id);assert.equal(new URL(q.url()).hash,'#/home');await ctx.setOffline(false);
 }finally{await ctx?.close();await b.close();await server.close()}
});
