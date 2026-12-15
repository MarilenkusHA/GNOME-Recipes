'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{execFileSync}=require('node:child_process'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','05',engine),base='98719fb5c8ab137edacb56d9ff0a117a614bc3dd';
const files=['chef/index.html','chef/chef.js','chef/chef.css','chef/sw.js','chef/manifest.webmanifest'],before=new Map(files.map(p=>[p,execFileSync('git',['show',base+':'+p],{cwd:root})]));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ttf':'font/ttf','.json':'application/json','.webmanifest':'application/manifest+json'};
fs.mkdirSync(out,{recursive:true});
async function listen(initial='after'){
 let mode=initial;
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';
  if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}
  let rel=u.pathname.slice(prefix.length);if(rel==='outside/'){res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>QA outside SW scope</title>');return}if(rel==='chef/')rel='chef/index.html';
  const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}
  let bytes=mode==='before'&&before.has(rel)?before.get(rel):fs.readFileSync(file);
  if(mode==='next'&&rel==='chef/sw.js')bytes=Buffer.from(bytes.toString().replaceAll('-v53','-v54').replace('const OLD=[',"const OLD=['gnome-chef-pwa-shell-v53','gnome-chef-pwa-public-v53',"));
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(bytes)
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));return {url:'http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/',setMode:v=>mode=v,close:()=>new Promise(r=>server.close(r))}
}
async function wait(p,fn,arg){await p.waitForFunction(fn,arg,{timeout:30000})}
async function ready(p){await wait(p,()=>typeof store!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh')}
async function clock(ctx){await ctx.addInitScript(()=>{window.__qaNow=1800000000000;Date.now=()=>window.__qaNow})}
async function setup(p,id,portions){
 await p.evaluate(id=>openRecipe(recipes.find(r=>r.id===id)),id);await p.getByRole('button',{name:'Начать готовить',exact:true}).click();
 await p.locator('.method-extra summary').click();if(portions!=null)await p.getByRole('spinbutton',{name:'Порции'}).fill(String(portions));if(id===3)await p.getByRole('radio',{name:'В духовке',exact:true}).check();await p.getByRole('textbox',{name:'Прибор'}).fill('QA тестомес');
 await p.getByRole('button',{name:'К первому шагу',exact:true}).click();await wait(p,()=>page==='cookRun'&&!!currentRun());return p.evaluate(()=>currentRun().run)
}
async function screenshot(p,name){await p.evaluate(async()=>{for(const i of document.images)i.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));await document.fonts.ready;scrollTo(0,0)});await p.screenshot({path:path.join(out,name+'.png'),fullPage:true,animations:'disabled'})}
async function matrix(p,prefix){
 const rows=[];
 for(const [w,h] of [[375,667],[390,844],[844,390],[768,1024],[820,1180],[1180,820]])for(const scale of [100,150,200]){
  await p.setViewportSize({width:w,height:h});await p.evaluate(s=>document.documentElement.style.fontSize=s+'%',scale);
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const g=await p.evaluate(()=>{const n=document.querySelector('nav').getBoundingClientRect();return {width:document.documentElement.scrollWidth,inner:innerWidth,navBottom:n.bottom,buttons:[...document.querySelectorAll('main button, nav button')].map(b=>{const r=b.getBoundingClientRect();return [r.x,r.right,r.width,r.height,b.scrollWidth,b.clientWidth]}).filter(r=>r[2]>0&&r[3]>0)}});
  assert.ok(g.width<=g.inner+1,JSON.stringify({w,h,scale,g}));assert.ok(Math.abs(g.navBottom-h)<=2);assert.ok(g.buttons.every(r=>r[0]>=-1&&r[1]<=w+1&&r[2]>=43.9&&r[3]>=43.9&&r[4]<=r[5]+2),JSON.stringify({w,h,scale,g}));
  await p.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));const [last,nav]=await Promise.all([p.locator('main > :last-child').boundingBox(),p.locator('nav').boundingBox()]);assert.ok(last.y+last.height<=nav.y+2,JSON.stringify({w,h,scale,last,nav}));rows.push({w,h,scale,...g});await screenshot(p,prefix+'-'+w+'x'+h+'-'+scale)
 }
 fs.writeFileSync(path.join(out,prefix+'-geometry.json'),JSON.stringify(rows,null,2))
}
test(engine+' 05 before home and durable run, timers, reload/offline, 0/1/2 navigation', {timeout:220000},async()=>{
 const server=await listen('before'),b=await driver.launch({headless:true});let ctx;
 try{
 ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});const old=await ctx.newPage();await old.goto(server.url);await ready(old);
 for(const [w,h] of [[375,667],[390,844],[844,390],[768,1024],[820,1180],[1180,820]]){await old.setViewportSize({width:w,height:h});await screenshot(old,'before-home-'+w+'x'+h)}
 await ctx.close();server.setMode('after');ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow',reducedMotion:'reduce'});await clock(ctx);
 let p=await ctx.newPage(),errors=[],external=[];const track=q=>{q.on('pageerror',e=>errors.push(e.message));q.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(new URL(server.url).origin))external.push(r.url())})};track(p);
 await p.goto(server.url);await ready(p);await p.locator('nav button[data-page="timers"]').click();await p.locator('.cook-quiet').waitFor();assert.equal(await p.getByRole('button',{name:'К рецептам',exact:true}).count(),1);await screenshot(p,'after-empty');
 await p.getByRole('button',{name:'Новый таймер'}).click();await p.getByRole('spinbutton',{name:'Минуты'}).fill('2');await p.getByRole('textbox',{name:'Название таймера'}).fill('QA ручной');await p.getByRole('button',{name:'Запустить',exact:true}).click();await p.locator('dialog').waitFor({state:'hidden'});await p.locator('.cook-timer-card').waitFor();await p.locator('nav button[data-page="timers"]').click();assert.equal(await p.evaluate(()=>page),'timers');await p.getByRole('button',{name:'Остановить таймер QA ручной'}).click();await p.locator('.cook-quiet').waitFor();
 const run=await setup(p,3,8);assert.equal(await p.evaluate(()=>currentRun().settings.portions),8);assert.equal(await p.evaluate(()=>currentRun().settings.legacyRoute),'3-oven');assert.equal(await p.evaluate(()=>currentRun().settings.equipment.includes('QA тестомес')),true);
 assert.equal(await p.locator('.cook-products').count(),0);await p.evaluate(()=>cookChange({type:'product',session:currentRun().run,index:0,checked:true},cookStore.scope,{paint:false}));await wait(p,()=>currentRun().checked[0]===true);
 await p.getByRole('button',{name:/Запустить · Замачивание/}).click();await p.locator('.cook-photo-timer').waitFor();
 await p.evaluate(()=>launchCookTimer(currentRun(),'qa-extra',{label:'QA второй',minSeconds:120}));await wait(p,()=>cookState.timers.length===2);assert.equal(await p.locator('.cook-segments').count(),0);
 await p.locator('nav button[data-page="timers"]').click();assert.equal(await p.evaluate(()=>currentRun().run),run);
 await p.locator('.cook-photo-timer').first().getByRole('button',{name:'Пауза'}).click();await wait(p,()=>cookState.timers[0].status==='paused');const remaining=await p.evaluate(()=>cookState.timers[0].remaining);
 await p.evaluate(()=>window.__qaNow+=60000);await p.locator('.cook-photo-timer').first().getByRole('button',{name:'Продолжить'}).click();await wait(p,()=>cookState.timers[0].status==='running');assert.equal(await p.evaluate(()=>cookState.timers[0].end-Date.now()),remaining);
 await p.getByRole('button',{name:'Следующий шаг'}).click();await p.getByRole('button',{name:'Оставить таймеры'}).click();await p.locator('dialog').waitFor({state:'hidden'});await wait(p,()=>currentRun().stepId==='3-1-2');assert.equal(await p.evaluate(()=>cookState.timers.length),2);
 await p.locator('nav button[data-page="home"]').click();await p.locator('.cook-session-card').waitFor();await screenshot(p,'after-home-one');assert.equal(await p.locator('.home-durable-timer .cook-timer-controls').count(),0);assert.equal(await p.locator('.home-clock-face').count(),2);assert.ok(await p.locator('.home-recipe-link').evaluate(x=>getComputedStyle(x,'::before').borderImageSource.includes('card-frame-v11.png')));assert.ok(await p.locator('.home-resume-cancel').evaluate(x=>getComputedStyle(x,'::before').borderImageSource.includes('card-frame-v11.png')));assert.ok(await p.locator('.home-ribbon').evaluate(x=>getComputedStyle(x,'::before').borderImageSource.includes('home-android-ribbon.png')));await p.locator('#masthead-bell').click();await p.locator('.cook-timer-card').first().getByRole('button',{name:'Пауза'}).click();await wait(p,()=>cookState.timers[0].status==='paused');await p.locator('.cook-timer-card').first().getByRole('button',{name:'Продолжить'}).click();await wait(p,()=>cookState.timers[0].status==='running');await p.locator('nav button[data-page="home"]').click();await wait(p,()=>page==='home');await p.locator('.cook-session-card').getByRole('button',{name:'Продолжить'}).click();assert.equal(await p.evaluate(()=>currentRun().stepId),'3-1-2');
 await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await wait(p,()=>!!currentRun()&&currentRun().run===currentRun().run);assert.equal(await p.evaluate(()=>currentRun().run),run);assert.equal(await p.evaluate(()=>currentRun().settings.portions),8);assert.equal(await p.evaluate(()=>currentRun().settings.legacyRoute),'3-oven');assert.equal(await p.evaluate(()=>currentRun().checked[0]),true);
 await wait(p,()=>!syncing&&!photoLoading);await ctx.setOffline(true);await p.reload({waitUntil:'domcontentloaded'});await wait(p,()=>typeof cookStore!=='undefined'&&!!currentRun());assert.equal(await p.evaluate(()=>currentRun().run),run);assert.equal(await p.evaluate(()=>cookState.timers.length),2);await ctx.setOffline(false);
 await p.close();p=await ctx.newPage();track(p);await p.goto(server.url);await ready(p);assert.equal(await p.locator('.cook-session-card').count(),1);await p.locator('nav button[data-page="timers"]').click();await wait(p,()=>page==='cookRun');assert.equal(await p.evaluate(()=>currentRun().stepId),'3-1-2');
 const second=await setup(p,11,4);await p.locator('nav button[data-page="timers"]').click();await wait(p,()=>page==='cooking');assert.equal(await p.locator('.cook-session-card').count(),2);assert.ok(await p.getByText('Без таймеров',{exact:true}).isVisible());
 await p.locator('nav button[data-page="home"]').click();await p.locator('.cook-session-card').first().waitFor();assert.equal(await p.locator('.cook-session-card').count(),1);await p.getByRole('button',{name:'Все приготовления · 2 →'}).click();await wait(p,()=>page==='cooking');assert.equal(await p.locator('.cook-session-card').count(),2);await p.locator('nav button[data-page="home"]').click();await wait(p,()=>page==='home');await matrix(p,'after-home-two');
 await p.evaluate(()=>openCook(cookRun(cookState.sessions.find(s=>s.recipe.id===3).run)));await p.getByRole('button',{name:'Предыдущий шаг'}).click();await wait(p,()=>currentRun().stepId==='3-1-1');await matrix(p,'after-cook-two-timers');
 await p.locator('#masthead-bell').click();await p.locator('.cook-timer-card').first().waitFor();assert.equal(await p.locator('.cook-timer-card').count(),2);await matrix(p,'after-timers');
 await p.evaluate(()=>openCook(cookRun(cookState.sessions.find(s=>s.recipe.id===11).run)));await p.evaluate(()=>launchCookTimer(currentRun(),'qa-other',{label:'QA другое блюдо',minSeconds:120}));await wait(p,()=>cookState.timers.length===3);assert.equal(await p.locator('.cook-products').count(),0);await p.getByRole('button',{name:'Отменить приготовление',exact:true}).click();await p.locator('dialog[open]').getByRole('button',{name:'Отменить приготовление',exact:true}).click();await wait(p,()=>cookState.sessions.length===1);assert.equal(await p.evaluate(()=>cookState.sessions[0].run),run);assert.equal(await p.evaluate(()=>cookState.timers.length),2);assert.notEqual(second,run);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{await ctx?.close();await b.close();await server.close()}
});
test(engine+' 05 two tabs atomic timer claim/ack, expiry, stale action and verified owner isolation',{timeout:120000},async()=>{
 const server=await listen(),b=await driver.launch({headless:true});let ctx;
 try{
 ctx=await b.newContext({viewport:{width:390,height:844}});await clock(ctx);const p=await ctx.newPage(),q=await ctx.newPage();await p.goto(server.url);await ready(p);await q.goto(server.url);await ready(q);
 const a=await setup(p,3,4);await p.evaluate(()=>launchCookTimer(currentRun(),'qa-race',{label:'QA гонка',minSeconds:2}));
 await q.evaluate(()=>refreshCooking());await wait(q,()=>cookState.timers.length===1);
 const timer=await p.evaluate(()=>cookState.timers[0]);const advance=x=>x.evaluate(()=>{window.__qaNow+=3000});
 // Claim from two independent IDB handles, with no reliance on a single tab lock.
 await Promise.all([advance(p),advance(q)]);const claims=await Promise.all([p.evaluate(()=>cookStore.change({type:'claim'})),q.evaluate(()=>cookStore.change({type:'claim'}))]);assert.ok(claims.every(x=>x.ok));assert.ok(claims.flatMap(x=>x.claimed).length<=1);
 await Promise.all([p.evaluate(()=>refreshCooking()),q.evaluate(()=>refreshCooking())]);await wait(p,()=>cookState.timers[0].notified);await wait(q,()=>cookState.timers[0].notified);
 await p.locator('.cook-photo-timer').getByRole('button',{name:'Подтвердить таймер QA гонка'}).waitFor();const cmds=await Promise.all([p.evaluate(t=>cookStore.change({type:'ack',run:t.run,rev:t.rev}),timer),q.evaluate(t=>cookStore.change({type:'ack',run:t.run,rev:t.rev}),timer)]);assert.equal(cmds.filter(x=>x.ok).length,1);await p.evaluate(()=>refreshCooking());await wait(p,()=>cookState.timers.length===0);await p.locator('.cook-photo-bar').waitFor();assert.equal(await p.locator('.cook-lcd-digits[data-value="10:00"]').count(),1);
 const next=await p.evaluate(()=>launchCookTimer(currentRun(),'qa-race',{label:'QA новый',minSeconds:30}));assert.notEqual(next.run,timer.run);const stale=await q.evaluate(t=>cookStore.change({type:'stop',run:t.run,rev:t.rev}),timer);assert.equal(stale.ok,false);
 const owner='11111111-1111-4111-8111-111111111111',owner2='22222222-2222-4222-8222-222222222222';
 // No real auth endpoint: verify the existing bindSession gate with synthetic user response.
 const login=async(page,id)=>page.evaluate(async id=>{const original=request;try{request=async(path)=>{if(path==='/auth/v1/user')return {id,email_confirmed_at:'QA'};throw Error('forbidden QA request')};await bindSession({access_token:'QA',user:{id},expires_at:9999999999});}finally{request=original}},id);
 await login(p,owner);assert.equal(await p.evaluate(()=>cookState.sessions.length),0);assert.equal(await p.evaluate(()=>cookStore.scope),'user:'+owner);await p.locator('nav button[data-page="home"]').click();const userRun=await setup(p,11,4);
 await p.evaluate(()=>dropSession());assert.equal(await p.evaluate(()=>cookState.sessions[0].run),a);await login(p,owner2);assert.equal(await p.evaluate(()=>cookState.sessions.length),0);await p.close();
 const reopened=await ctx.newPage();await reopened.goto(server.url);await ready(reopened);assert.equal(await reopened.evaluate(()=>cookState.sessions[0].run),a);
 await login(reopened,owner);assert.equal(await reopened.evaluate(()=>cookState.sessions[0].run),userRun);assert.equal(await reopened.evaluate(()=>cookState.timers.length),0);await reopened.evaluate(()=>dropSession());assert.equal(await reopened.evaluate(()=>cookState.sessions[0].run),a);
 }finally{await ctx?.close();await b.close();await server.close()}
});
test(engine+' 05 IDB abort, damaged row isolation, temporary mode and no private recipe cache',{timeout:90000},async()=>{
 const server=await listen(),b=await driver.launch({headless:true});let ctx;
 try{
 ctx=await b.newContext({viewport:{width:390,height:844}});const p=await ctx.newPage();await p.goto(server.url);await ready(p);
 const result=await p.evaluate(async()=>{
  const name='cook-qa-'+crypto.randomUUID(),now=()=>1000000,version='a'.repeat(64),a=ChefCooking.newSession(recipes.find(r=>r.id===3),{},version,crypto.randomUUID(),now()),b=ChefCooking.newSession(recipes.find(r=>r.id===11),{},version,crypto.randomUUID(),now());
  const db=ChefCooking.createStore({name,now});await db.init();await db.change({type:'start',value:a});await db.change({type:'start',value:b});db.close();
  const fault=ChefCooking.createStore({name,now,fault:()=>{throw Error('QA abort')}});await fault.init();const aborted=await fault.change({type:'finish',session:a.run});fault.close();
  const conn=await new Promise((ok,no)=>{const q=indexedDB.open(name,1);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
  await new Promise((ok,no)=>{const tx=conn.transaction('owners','readwrite'),os=tx.objectStore('owners'),q=os.get('guest');q.onsuccess=()=>{const v=q.result;v.sessions.push({...a,run:crypto.randomUUID(),version:'bad'});v.timers.push(null);os.put(v,'guest')};tx.oncomplete=ok;tx.onabort=()=>no(tx.error)});conn.close();
  const recovered=ChefCooking.createStore({name,now});await recovered.init();const snapshot=recovered.snapshot();await recovered.change({type:'product',session:b.run,index:0,checked:true});recovered.close();
  const reopened=ChefCooking.createStore({name,now});await reopened.init();const after=reopened.snapshot();reopened.close();
  const raceName=name+'-race',race1=ChefCooking.createStore({name:raceName,now}),race2=ChefCooking.createStore({name:raceName,now});await race1.init();await race2.init();const manual={run:crypto.randomUUID(),session:null,stepId:null,slot:'qa',title:'QA гонка',duration:1000,end:now(),remaining:1000,status:'running',notified:false,rev:0};await race1.change({type:'timer',session:null,value:manual});const claims=await Promise.all([race1.change({type:'claim'}),race2.change({type:'claim'})]);const exactClaims=claims.flatMap(x=>x.claimed).length;const acks=await Promise.all([race1.change({type:'ack',run:manual.run,rev:0}),race2.change({type:'ack',run:manual.run,rev:0})]);const exactAcks=acks.filter(x=>x.ok).length;race1.close();race2.close();
  const temp=ChefCooking.createStore({idb:null,now});await temp.init();await temp.change({type:'start',value:a});const privateRecipe={...a.recipe,id:'family-'+crypto.randomUUID()};let denied=false;try{ChefCooking.newSession(privateRecipe,{},version,crypto.randomUUID(),now())}catch{denied=true}
  return {aborted:aborted.ok,good:snapshot.sessions.length,quarantine:snapshot.quarantine.length,after:after.sessions.length,afterQuarantine:after.quarantine.length,checked:after.sessions.find(x=>x.run===b.run).checked[0],mode:temp.mode,tempCount:temp.snapshot().sessions.length,denied,exactClaims,exactAcks};
 });
 assert.deepEqual(result,{aborted:false,good:2,quarantine:2,after:2,afterQuarantine:2,checked:true,mode:'temporary',tempCount:1,denied:true,exactClaims:1,exactAcks:1});
 }finally{await ctx?.close();await b.close();await server.close()}
});

async function pollResult(page,predicate,arg,timeout=30000){const limit=Date.now()+timeout;do{const value=await page.evaluate(predicate,arg);if(value)return value;await new Promise(r=>setTimeout(r,150))}while(Date.now()<limit);throw Error('SW did not reach expected state')}
test(engine+' 05 saved session and active timer survive actual v53→v54 shell activation, home ack does not navigate',{timeout:120000},async()=>{
 const server=await listen(),b=await driver.launch({headless:true});let ctx;
 try{
 ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});await clock(ctx);
 const p=await ctx.newPage();await p.goto(server.url);await ready(p);await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await ready(p);await wait(p,()=>!!navigator.serviceWorker.controller);
 const run=await setup(p,3,8);const timer=await p.evaluate(()=>launchCookTimer(currentRun(),'qa-update',{label:'QA обновление',minSeconds:120}));
 await p.getByRole('button',{name:'Следующий шаг'}).click();await p.getByRole('button',{name:'Оставить таймеры'}).click();await p.locator('dialog').waitFor({state:'hidden'});await wait(p,()=>currentRun().stepId==='3-1-2');
 const before=await p.evaluate(()=>({sessions:cookState.sessions,timers:cookState.timers}));server.setMode('next');await p.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update()});
 const scope=new URL(server.url).pathname;
 await pollResult(p,async scope=>{const r=await navigator.serviceWorker.getRegistration(scope),keys=await caches.keys();return r?.waiting?.state==='installed'&&keys.includes('gnome-chef-pwa-shell-v53')&&keys.includes('gnome-chef-pwa-shell-v54')},scope);
 assert.deepEqual(await p.evaluate(()=>({sessions:cookState.sessions,timers:cookState.timers})),before);await p.close();
 const q=await ctx.newPage();await q.goto(new URL('../outside/',server.url).href);
 await pollResult(q,async scope=>{const r=await navigator.serviceWorker.getRegistration(scope),keys=await caches.keys();return r?.active?.state==='activated'&&!r.waiting&&!r.installing&&keys.includes('gnome-chef-pwa-shell-v54')&&!keys.includes('gnome-chef-pwa-shell-v53')},scope);
 await q.goto(server.url);await ready(q);await wait(q,()=>!!navigator.serviceWorker.controller);assert.deepEqual(await q.evaluate(()=>({sessions:cookState.sessions,timers:cookState.timers})),before);
 await q.locator('.cook-session-card').getByRole('button',{name:'Продолжить'}).click();assert.equal(await q.evaluate(()=>currentRun().run),run);assert.equal(await q.evaluate(()=>currentRun().stepId),'3-1-2');
 await q.locator('nav button[data-page="home"]').click();await q.evaluate(()=>window.__qaNow+=121000);await q.locator('.home-durable-timer').getByRole('button',{name:'Подтвердить таймер QA обновление'}).waitFor();await q.locator('.home-durable-timer').getByRole('button',{name:'Подтвердить таймер QA обновление'}).click();await wait(q,()=>cookState.timers.length===0);assert.equal(await q.evaluate(()=>page),'home');assert.equal(await q.evaluate(()=>cookState.sessions[0].run),run);assert.ok(timer.run);
 }finally{await ctx?.close();await b.close();await server.close()}
});
