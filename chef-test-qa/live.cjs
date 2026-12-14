'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{chromium,webkit}=require('playwright');
const origin=process.env.TEST_ORIGIN,url=origin+'/GNOME-Recipes/chef/',tmp=process.env.RUNNER_TEMP,out=path.join(tmp,'evidence061'),phase=process.argv[2];
const candidate=JSON.parse(fs.readFileSync(path.join(out,'candidate-build.json'))),old=JSON.parse(fs.readFileSync(path.join(out,'old-build.json')));
const hashes=JSON.parse(fs.readFileSync(path.join(out,'candidate-hashes.json')));
const dims=[[390,844],[844,390],[820,1180],[1180,820]];
async function ready(p){await p.waitForFunction(()=>typeof store!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh',null,{timeout:45000});await p.locator('.home-featured').waitFor()}
async function settle(p){await p.evaluate(async()=>{for(const i of document.images)i.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));await document.fonts.ready;scrollTo(0,0)})}
async function shot(p,engine,name,full=false){await settle(p);await p.screenshot({path:path.join(out,engine+'-'+name+'.png'),fullPage:full})}
async function worker(p){await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await ready(p);await p.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:30000});return p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return {scope:r.scope,script:r.active.scriptURL,caches:await caches.keys()}})}
async function openRecipe(p,id){
 await p.locator('nav button[data-page="catalog"]').click();await p.waitForFunction(()=>page==='catalog');
 const title=await p.evaluate(id=>recipes.find(r=>r.id===id).title,id);
 await p.getByRole('searchbox',{name:'Поиск рецептов'}).fill(title);
 await p.locator('.grid .card').filter({has:p.getByRole('heading',{name:title,exact:true})}).getByRole('button',{name:'Открыть рецепт',exact:true}).click();
 await p.getByRole('button',{name:'Начать готовить',exact:true}).waitFor();
}
async function start(p,id){await openRecipe(p,id);await p.getByRole('button',{name:'Начать готовить',exact:true}).click();
 if(id===3)await p.getByRole('combobox',{name:'Способ замеса / прибор'}).selectOption('3-oven'); const portions=p.getByRole('spinbutton',{name:'Порции'});if(await portions.count())await portions.fill('4');
 await p.getByRole('button',{name:'Начать',exact:true}).click();await p.waitForFunction(()=>page==='cookRun'&&!!currentRun());return p.evaluate(()=>currentRun().run)}
async function serveHash(p){return p.evaluate(async()=>{const res=await fetch('./chef.js');if(!res.ok)throw Error('bundle '+res.status);const hash=await crypto.subtle.digest('SHA-256',await res.arrayBuffer());return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('')})}
async function execute(engine,driver){
 const errors=[],external=[],records=[];
 const browser=await driver.launch({headless:true});const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
 const track=p=>{p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==origin)external.push(new URL(r.url()).origin)})};
 ctx.on('page',track);
 await ctx.route('**/*',r=>{const u=r.request().url();if(/^https?:/.test(u)&&new URL(u).origin!==origin){external.push(new URL(u).origin);return r.abort()}return r.continue()});
 let p=ctx.pages()[0]||await ctx.newPage();track(p);
 try {
  await p.goto(url);await ready(p);
  if(phase==='before'){
    const w=await worker(p);assert.equal(w.scope,url);assert.ok(w.caches.includes('gnome-chef-test-shell-'+old.shell));
    assert.match(await p.locator('.test-marker').innerText(),new RegExp(old.sha.slice(0,12)));
    await shot(p,engine,'before-old-home');
    const q=await ctx.newPage();await q.goto(url);await ready(q);
    assert.match(await q.locator('.test-marker').innerText(),new RegExp(old.sha.slice(0,12)));
    records.push({oldWorker:w,twoTabs:true});
  } else {
    // Restart the saved real previous-version browser profile; allow old clients to finish
    // and close them before activating the waiting worker. No storage clearing.
    const marker=await p.locator('.test-marker').innerText();
    records.push({firstMarker:marker});
    await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();if(r)await r.update()});
    const q=await ctx.newPage();await q.goto(origin+'/build.json?qa061-outside=1');
    for(const tab of ctx.pages())if(tab!==q)await tab.close();
    for(let i=0;i<80;i++){
      await q.goto(url);await ready(q);
      if((await q.locator('.test-marker').innerText()).includes(candidate.sha.slice(0,12)))break;
      await q.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();if(r)await r.update()});
      await q.goto(origin+'/build.json?qa061-outside=1');await new Promise(r=>setTimeout(r,300));
    }
    p=q;
    assert.match(await p.locator('.test-marker').innerText(),new RegExp(candidate.sha.slice(0,12)));
    const w=await worker(p);assert.equal(w.scope,url);assert.ok(w.caches.includes('gnome-chef-test-shell-'+candidate.shell));
    assert.equal(await serveHash(p),hashes['GNOME-Recipes/chef/chef.js']);records.push({newWorker:w,servedBundleMatches:true});
    for(const [width,height] of dims){await p.setViewportSize({width,height});await shot(p,engine,'home-'+width+'x'+height)}
    await p.setViewportSize({width:390,height:844});
    await p.locator('nav button[data-page="catalog"]').click();await p.locator('.grid').waitFor();await shot(p,engine,'catalog-390x844');
    await openRecipe(p,3);await shot(p,engine,'recipe-390x844');
    const run=await start(p,3);
    await p.getByRole('button',{name:/Запустить · Замачивание/}).click();await p.locator('.cook-photo-timer').waitFor();
    await p.locator('.cook-photo-timer').first().getByRole('button',{name:'Пауза'}).click();await p.waitForFunction(()=>cookState.timers[0].status==='paused');
    for(const [width,height] of dims){await p.setViewportSize({width,height});await shot(p,engine,'cooking-'+width+'x'+height)}
    await p.setViewportSize({width:390,height:844});
    await p.locator('.cook-photo-timer').first().getByRole('button',{name:'Продолжить'}).click();await p.waitForFunction(()=>cookState.timers[0].status==='running');
    await p.locator('nav button[data-page="home"]').click();await p.locator('.cook-session-card').getByRole('button',{name:'Продолжить'}).click();assert.equal(await p.evaluate(()=>currentRun().run),run);
    const second=await start(p,11);assert.notEqual(run,second);
    await p.locator('nav button[data-page="home"]').click();await p.waitForFunction(()=>cookState.sessions.length===2);await shot(p,engine,'two-cooking-390x844');
    await p.locator('nav button[data-page="timers"]').click();await p.waitForFunction(()=>page==='cooking');
    assert.equal(await p.locator('.cook-session-card').count(),2);
    await p.locator('.cook-session-card').filter({hasText:await p.evaluate(()=>cookState.sessions.find(s=>s.recipe.id===11).recipe.title)}).getByRole('button',{name:'Продолжить',exact:true}).click();assert.equal(await p.evaluate(()=>currentRun().run),second);
    for(let i=0;i<80;i++){const next=p.getByRole('button',{name:'Следующий шаг',exact:true});if(!(await next.count()))break;const step=await p.evaluate(()=>currentRun().stepId);await next.click();await p.waitForFunction(old=>currentRun().stepId!==old,step)}
    await p.getByRole('button',{name:'Завершить готовку',exact:true}).click();await p.locator('dialog[open]').getByRole('button',{name:'Завершить',exact:true}).click();await p.waitForFunction(()=>cookState.sessions.length===1);assert.equal(await p.evaluate(()=>cookState.sessions[0].run),run);assert.equal(await p.evaluate(()=>cookState.timers.length),1);
    await p.locator('nav button[data-page="home"]').click();await p.locator('.cook-session-card').getByRole('button',{name:'Продолжить'}).click();assert.equal(await p.evaluate(()=>currentRun().run),run);
    const other=await ctx.newPage();await other.goto(url);await ready(other);assert.equal(await other.locator('.cook-session-card').count(),1);assert.equal(await serveHash(other),hashes['GNOME-Recipes/chef/chef.js']);await other.bringToFront();await p.bringToFront();assert.equal(await p.evaluate(()=>currentRun().run),run);const blank=await ctx.newPage();await blank.goto('about:blank');await p.close();await other.close();p=blank;await p.goto(url);await ready(p);assert.equal(await p.locator('.cook-session-card').count(),1);
    await ctx.setOffline(true);await p.reload({waitUntil:'domcontentloaded'});await p.locator('.home-featured').waitFor();assert.equal(await p.locator('.cook-session-card').count(),1);await ctx.setOffline(false);
    await p.locator('nav button[data-page="family"]').click();await p.getByText('Рабочий аккаунт отключён.',{exact:false}).waitFor();assert.equal(await p.locator('input[type=password]').count(),0);await shot(p,engine,'family-disabled-390x844');
    records.push({guestCooking:true,photoTimer:true,pauseResume:true,twoCooking:true,completionPreservesOtherRun:true,returnFromHome:true,twoTabs:true,reopen:true,offline:true,familyDisabled:true});
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{fs.writeFileSync(path.join(out,engine+'-'+phase+'.json'),JSON.stringify({records,errors,external},null,2));await ctx.close();await browser.close()}
}
(async()=>{for(const [e,d] of [['chromium',chromium],['webkit',webkit]])await execute(e,d);console.log('PASS',phase,'both engines')})().catch(e=>{console.error(e);process.exit(1)});
