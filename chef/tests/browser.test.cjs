'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'legacy-fixture.json')));
const raw=Object.fromEntries(Object.entries(fixture).map(([k,v])=>[k,k==='gnome-chef-web:steps:999'?v:JSON.stringify(v)]));
let server,origin,version='normal',failInstall=false,offlineData=false,bookReplies=[],bookOverride=null;
const baseline='5ba51a6a2fefc7072ac063ef32a089cb81bc48db';
const oldShell=new Map(['chef/index.html','chef/chef.js','chef/chef.css','chef/sw.js','chef/manifest.webmanifest'].map(p=>[p,execFileSync('git',['show',baseline+':'+p],{cwd:root})]));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.css':'text/css','.webp':'image/webp','.png':'image/png','.ttf':'font/ttf'};
async function listen(){
 server=http.createServer((req,res)=>{
   const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';
   if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}
   let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';
   if(rel==='data.json'&&offlineData){res.writeHead(503).end();return}
   if(rel==='data.json'&&(bookReplies.length||bookOverride!==null)){const reply=bookReplies.shift()??{body:bookOverride};setTimeout(()=>{if(!res.destroyed)res.writeHead(reply.status||200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(typeof reply.body==='string'?reply.body:JSON.stringify(reply.body))},reply.delay||0);return}
   if(rel==='recipes/sync-manifest.json'&&bookOverride!==null){res.writeHead(404).end();return}
   if(rel==='chef/chef.css'&&failInstall){res.writeHead(503).end();return}
   if(rel==='editor/'||rel==='online-editor/'){res.writeHead(200,{'Content-Type':'text/plain'}).end('isolated editor');return}
   if(rel==='index.html'){res.writeHead(200,{'Content-Type':'text/html'}).end('<html>root cookbook sentinel</html>');return}
   const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}
   let body=version==='legacy'&&oldShell.has(rel)?oldShell.get(rel):fs.readFileSync(file);
   if(version==='next'&&rel==='chef/sw.js')body=Buffer.from(body.toString().replaceAll('-v53','-v54').replace("const OLD=[","const OLD=['gnome-chef-pwa-shell-v53','gnome-chef-pwa-public-v53',"));
   res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(body);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/';
}
const wait=async(page,fn)=>page.waitForFunction(fn,{},{timeout:20000});
const seed=async context=>context.addInitScript(raw=>{
 if(!localStorage.getItem('__chef_test_seeded')){for(const [k,v] of Object.entries(raw))localStorage.setItem(k,v);localStorage.setItem('__chef_test_seeded','1')}
},raw);
const engine=process.env.CHEF_BROWSER||'chromium';
const iphoneUA='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
test(engine+' stage01 at real prefix', {timeout:180000}, async()=>{
 await listen();let b,ctx;
 try{
 b=await (engine==='webkit'?webkit:chromium).launch({headless:true});
 ctx=await b.newContext({viewport:{width:390,height:844},userAgent:iphoneUA,serviceWorkers:'allow'});
 // Test HTTP CSP forbids external connect-src, including all production API calls. No Playwright interception (WebKit SW/reload race).
 await seed(ctx);const p=await ctx.newPage();const errors=[],external=[];p.on('pageerror',e=>errors.push(String(e)));p.on('crash',()=>console.error('WebKit/Chromium process crash'));p.on('request',req=>{if(/^https:\/\//.test(req.url()))external.push(req.url())});
 await p.goto(origin+'#/recipe/12');await p.locator('main h2').waitFor();
 assert.match(await p.locator('main h2').innerText(),/батон/i);
 assert.equal(new URL(p.url()).hash,'#/recipe/12');
 await p.locator('#pwa-install').waitFor({state:'visible'});await p.locator('#pwa-install button').click();
 assert.equal(await p.locator('#pwa-install').isVisible(),false);
 // The migrated legacy fixture is intentionally incomplete; do not enable recipe actions on it.
 await wait(p,()=>bookState==='fresh'&&!syncing&&!photoLoading);await p.reload({waitUntil:'domcontentloaded'});await wait(p,()=>activeRecipe?.id===12&&(()=>{try{ChefBook.validateRecipe(activeRecipe);return true}catch{return false}})());
 await p.getByRole('button',{name:'В план',exact:true}).click();await p.locator('dialog[open]').waitFor();
 await p.goBack();await wait(p,()=>!document.querySelector('dialog').open);
 assert.equal(new URL(p.url()).hash,'#/recipe/12');
 console.log('online reload after SW installation');await p.evaluate(()=>navigator.serviceWorker.ready);await wait(p,()=>bookState==='fresh'&&!syncing&&!photoLoading);await p.reload({waitUntil:'domcontentloaded'});await p.locator('main h2').waitFor();assert.match(await p.locator('main h2').innerText(),/батон/i);
 await p.getByRole('button',{name:'← К списку'}).click();await wait(p,()=>location.hash==='#/catalog');
 const search=p.getByRole('searchbox');await search.fill('батон');await p.getByRole('button',{name:'Открыть рецепт'}).first().click();await p.getByRole('button',{name:'← К списку'}).click();
 await wait(p,()=>location.hash==='#/catalog');assert.equal(await search.inputValue(),'батон');
 const length=await p.evaluate(()=>history.length);await p.evaluate(()=>{show('catalog');show('catalog')});assert.equal(await p.evaluate(()=>history.length),length);
 // Transaction tests run with real IndexedDB, separate DB names; no production state.
 const results=await p.evaluate(async(raw)=>{
   const out={};const local={length:Object.keys(raw).length,key:i=>Object.keys(raw)[i],getItem:k=>raw[k]};
   let fail=true;
   const opts={name:'chef-test-'+Date.now(),local,fault:where=>{if(fail&&where==='migration-before-commit')throw Error('simulated quota/abort')}};
   let s=ChefStore.createStore(opts);out.abort=await s.init();out.fallback=s.get('favorites',[]);s.close();
   fail=false;s=ChefStore.createStore(opts);out.retry=await s.init();out.initial=s.get('favorites',[]);
   out.saved=await s.write({favorites:['12','999']});s.close();
   s=ChefStore.createStore(opts);out.second=await s.init();out.twice=s.get('favorites',[]);
   out.account=await s.switchOwner('12345678-1234-1234-1234-123456789abc');out.accountEmpty=s.get('favorites',[]);
   await s.write({favorites:['1']});await s.switchOwner(null);out.guest=s.get('favorites',[]);
   await s.switchOwner('87654321-4321-4321-4321-cba987654321');out.other=s.get('favorites',[]);s.close();
   const abortOpts={name:opts.name+'-write',local,fault:where=>{if(where==='write-before-commit')throw Error('simulated quota/abort')}};
   s=ChefStore.createStore(abortOpts);await s.init();out.writeAbort=await s.write({favorites:['12']});out.unchanged=s.get('favorites',[]);s.close();
   return out;
 },raw);
 assert.deepEqual(results,{abort:'readonly',fallback:['1','12','999'],retry:'ready',initial:['1','12','999'],saved:true,second:'ready',twice:['12','999'],account:true,accountEmpty:[],guest:['12','999'],other:[],writeAbort:false,unchanged:['1','12','999']});
 assert.equal(await p.evaluate(()=>localStorage.getItem('gnome-chef-web:favorites')),raw['gnome-chef-web:favorites']);
 assert.deepEqual(await p.evaluate(()=>[store.get('plan',[]).map(x=>x.id),store.get('shopping',[]),store.get('ingredients:12',{}),store.get('steps:1',{})]),[['12'],[{title:'Тестовая мука',checked:true}],{'0':true,'1':false},{'1-1':true}]);
 const extra=await p.evaluate(async(raw)=>{
   const n='chef-extra-'+Date.now(),local={length:Object.keys(raw).length,key:i=>Object.keys(raw)[i],getItem:k=>raw[k]};
   const a=ChefStore.createStore({name:n,local}),b=ChefStore.createStore({name:n,local});
   await a.init();await b.init();const ok=await a.write({favorites:['1']});
   const catalog=[{id:1,title:'Проверка каталога',stepGroups:[{title:'Замес',steps:[{id:'1-1',text:'Замесить'}]}]}];
   const cat=await b.write({'catalog-cache':catalog});const stale=await b.write({favorites:['12']});
   await b.refresh();const kept=b.get('favorites',[]);a.close();b.close();
   const empty=ChefStore.createStore({name:n+'-empty',local:null});const emptyMode=await empty.init();
   const noData=empty.get('favorites',[]);empty.close();return {ok,cat,stale,kept,emptyMode,noData};
 },raw);
 assert.deepEqual(extra,{ok:true,cat:true,stale:false,kept:['1'],emptyMode:'ready',noData:[]});
 // Exercise nested history windows directly via actual app dialog API, no private data.
 await p.evaluate(()=>{dialog('Первое окно',el('p','первое'));dialog('Второе окно',el('p','второе'))});
 assert.equal(await p.locator('dialog h2').innerText(),'Второе окно');await p.goBack();assert.equal(await p.locator('dialog h2').innerText(),'Первое окно');
 await p.goBack();await wait(p,()=>!document.querySelector('dialog').open);
 await p.evaluate(()=>navigator.serviceWorker.ready);await wait(p,()=>bookState==='fresh'&&!syncing&&!photoLoading);await p.reload({waitUntil:'domcontentloaded'});await wait(p,()=>!!navigator.serviceWorker.controller);
 assert.equal(await p.evaluate(()=>navigator.serviceWorker.controller.scriptURL.endsWith('/GNOME-Recipes/chef/sw.js')),true);
 console.log('offline reload');await wait(p,()=>bookState==='fresh'&&!syncing&&!photoLoading);await ctx.setOffline(true);await p.goto(origin+'#/recipe/12');await p.reload({waitUntil:'domcontentloaded'});await p.locator('main h2').waitFor();assert.match(await p.locator('main h2').innerText(),/батон/i);await wait(p,()=>bookState==='failed'&&!syncing&&!photoLoading&&navigator.onLine===false);await ctx.setOffline(false);await wait(p,()=>bookState==='fresh'&&!syncing&&!photoLoading);
 const before=await p.evaluate(()=>caches.keys());assert.ok(before.includes('gnome-chef-pwa-shell-v53'));
 // A failed new install must leave the active shell; then successful install waits for existing clients.
 version='next';failInstall=true;await p.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update()}).catch(()=>{});
 await p.waitForTimeout(1000);
 assert.ok((await p.evaluate(()=>caches.keys())).includes('gnome-chef-pwa-shell-v53'));
 failInstall=false;await p.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update()});
 await wait(p,async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
 await p.locator('#pwa-update').waitFor({state:'visible'});
 await p.evaluate(()=>dialog('Тест редактирования',el('p','черновик')));
 await p.locator('#pwa-update').waitFor({state:'hidden'});await p.goBack();await wait(p,()=>!document.querySelector('dialog').open);
 const p2=await ctx.newPage();await p2.goto(origin+'#/shopping');await p2.locator('main h2').waitFor();
 assert.ok((await p.evaluate(()=>caches.keys())).includes('gnome-chef-pwa-shell-v53'));
 assert.equal(await p2.evaluate(()=>navigator.serviceWorker.controller.scriptURL.endsWith('/chef/sw.js')),true);
 const sentinel=await p.evaluate(async()=>{const r=await fetch('../editor/');return r.text()});assert.equal(sentinel,'isolated editor');
 const cacheKeys=await p.evaluate(async()=>{const all=[];for(const k of await caches.keys())for(const req of await (await caches.open(k)).keys())all.push(req.url);return all});
 assert.ok(!cacheKeys.some(u=>u.includes('/editor/')||u.includes('/online-editor/')||u.endsWith('/GNOME-Recipes/index.html')||u.includes('?')));
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 await p.close();await p2.close();
 // New shell is installed after old clients close; no forced reload was used.
 const p3=await ctx.newPage();await p3.goto(new URL('../editor/',origin).href);
 await p3.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration('/GNOME-Recipes/chef/');return r?.active?.state==='activated'&&!r.waiting&&(await caches.keys()).includes('gnome-chef-pwa-shell-v54')},{},{timeout:20000});
 await p3.goto(origin);await p3.locator('.home-categories').waitFor();assert.equal(new URL(p3.url()).hash,'#/home');assert.ok((await p3.evaluate(()=>caches.keys())).includes('gnome-chef-pwa-shell-v54'));
 }finally{await ctx?.close();await b?.close();await new Promise(resolve=>server.close(resolve));}
});

test(engine+' actual v3 -> new shell with old tab open', {timeout:180000}, async()=>{
 version='legacy';failInstall=false;offlineData=false;await listen();let b,ctx;
 try{
  b=await (engine==='webkit'?webkit:chromium).launch({headless:true});
  ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
  // Test HTTP CSP forbids external connections.
  await seed(ctx);const old=await ctx.newPage();await old.goto(origin);
  await old.locator('main h2').waitFor();await old.evaluate(()=>navigator.serviceWorker.ready);
  await wait(old,()=>!!navigator.serviceWorker.controller);
  assert.ok((await old.evaluate(()=>caches.keys())).includes('gnome-chef-pwa-v3'));
  // Old tab can still write legacy keys. New tab must not migrate under v3.
  version='normal';
  await old.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update()});
  await wait(old,async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
  const during=await ctx.newPage();await during.goto(origin);
  await during.locator('.home-categories').waitFor();
  await wait(during,()=>typeof store!=='undefined'&&store?.mode==='readonly');
  await old.evaluate(()=>localStorage.setItem('gnome-chef-web:favorites',JSON.stringify(['1','12','999','321'])));
  await during.close();await old.close();
  const next=await ctx.newPage();await next.goto(new URL('../editor/',origin).href);
  // Wait outside the app scope so no old client prevents activation.
  await next.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration('/GNOME-Recipes/chef/');return r?.active?.state==='activated'&&!r.waiting&&(await caches.keys()).includes('gnome-chef-pwa-shell-v53')},{},{timeout:20000});
  await next.goto(origin);await wait(next,()=>typeof store!=='undefined'&&store?.mode==='ready');
  assert.deepEqual(await next.evaluate(()=>store.get('favorites',[])),['1','12','999','321']);
  assert.ok((await next.evaluate(()=>caches.keys())).includes('gnome-chef-pwa-shell-v53'));
  assert.equal(await next.evaluate(()=>localStorage.getItem('gnome-chef-web:favorites')),JSON.stringify(['1','12','999','321']));
 }finally{await ctx?.close();await b?.close();await new Promise(resolve=>server.close(resolve));}
});

test(engine+' stage03 ordered network snapshots, active recipe, safe text and retry',{timeout:150000},async()=>{
 version='normal';failInstall=false;offlineData=false;bookReplies=[];
 const full=JSON.parse(fs.readFileSync(path.join(root,'data.json'))),copy=x=>JSON.parse(JSON.stringify(x));
 bookOverride=full;await listen();let b,ctx;
 try{
 b=await (engine==='webkit'?webkit:chromium).launch({headless:true});
 ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
 const p=await ctx.newPage(),errors=[],external=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',req=>{if(/^https:\/\//.test(req.url()))external.push(req.url())});
 await p.goto(origin);await wait(p,()=>typeof store!=='undefined'&&store?.book?.version&&bookState==='fresh'&&!syncing);assert.equal(new URL(p.url()).hash,'#/home');
 assert.equal(await p.evaluate(()=>recipes.length),12);assert.equal(await p.evaluate(()=>store.book.source),'same-origin');
 const first=await p.evaluate(()=>store.book.version);
 await p.evaluate(async()=>{await save('favorites',['12','999']);await save('plan',[{date:'2026-12-14',id:'12',title:'Тест'}]);await save('shopping',[{title:'Ручная покупка',checked:true}]);await save('steps:12',{'12-1-1':true})});
 // Failed candidate never erases old book. Includes damaged JSON and one malformed recipe.
 for(const bad of [[], '[broken', [...full,{id:903,title:'Bad',stepGroups:[{}]}]]){
  bookOverride=bad;await p.evaluate(()=>sync());assert.equal(await p.evaluate(()=>store.book.version),first);
  assert.equal(await p.evaluate(()=>bookState),'failed');
 }
 bookOverride=full;if(await p.locator('.catalog-book-tools').count()&&!await p.locator('.catalog-book-tools').evaluate(x=>x.open))await p.locator('.catalog-book-tools summary').click();await p.locator('#book-retry').click();await wait(p,()=>bookState==='fresh'&&!syncing);
 const q=await ctx.newPage();await q.goto(origin);await wait(q,()=>typeof store!=='undefined'&&store?.book?.version&&bookState==='fresh'&&!syncing);
 const older=copy(full),newer=copy(full);older[0].title='Старый ответ';newer[0].title='Новый ответ';
 bookOverride=newer;bookReplies.push({body:older,delay:1400},{body:newer});
 const late=p.evaluate(()=>sync());await new Promise(r=>setTimeout(r,200));await q.evaluate(()=>sync());await late;
 assert.equal(await p.evaluate(()=>recipes[0].title),'Новый ответ');assert.equal(await q.evaluate(()=>recipes[0].title),'Новый ответ');
 // A failed transaction leaves both committed catalog and private revision untouched.
 const tx=await p.evaluate(async()=>{
  const n='chef-book-fault-'+Date.now(),s=ChefStore.createStore({name:n,local:null,fault:w=>{if(w==='book-before-commit')throw Error('abort')}});await s.init();
  const ticket=await s.beginBook(),candidate={rows:recipes,hash:'a'.repeat(64),source:'same-origin'};
  const result=await s.commitBook(ticket,candidate),after=s.get('catalog-cache',[]);s.close();
  const reopened=ChefStore.createStore({name:n,local:null});await reopened.init();const retry=await reopened.commitBook(await reopened.beginBook(),candidate),saved=reopened.get('catalog-cache',[]);reopened.close();return {result,after,retry,len:saved.length}
 });
 assert.deepEqual(tx,{result:'failed',after:[],retry:'updated',len:12});
 const choiceTx=await p.evaluate(async()=>{const n='chef-choice-fault-'+Date.now(),s=ChefStore.createStore({name:n,local:null});await s.init();const old=recipes[0],ticket=await s.beginBook();await s.commitBook(ticket,{rows:[old],hash:'a'.repeat(64),source:'same-origin'});const r={...JSON.parse(JSON.stringify(old)),ingredientChoices:{version:1,recipeId:old.id,groups:[]}};const bad=await s.commitBook(await s.beginBook(),{rows:[r],hash:'b'.repeat(64),source:'same-origin'});const unchanged=JSON.stringify(s.get('catalog-cache',[]))===JSON.stringify([old]);s.close();const reopen=ChefStore.createStore({name:n,local:null});await reopen.init();const saved=JSON.stringify(reopen.get('catalog-cache',[]))===JSON.stringify([old]);reopen.close();return {bad,unchanged,saved}});
 assert.deepEqual(choiceTx,{bad:'invalid',unchanged:true,saved:true});
 // Open actual recipe, start timer and keep its immutable original through deletion.
 await p.evaluate(()=>openRecipe(recipes.find(x=>x.id===12)));await p.locator('main h2').waitFor();
 await p.evaluate(()=>startTimer(activeRecipe,'12-1-1-qa',{minSeconds:120,label:'Проверка снимка'}));
 await p.locator('dialog[open]').waitFor();await p.getByRole('button',{name:'Закрыть',exact:true}).click();await p.locator('dialog').waitFor({state:'hidden'});
 const removed=newer.filter(x=>x.id!==12);removed[0].title='<img src=x onerror=alert(1)>Текст';
 removed[0].dishImage='recipes/photos/does-not-exist.webp';bookOverride=removed;await p.evaluate(()=>sync());
 assert.equal(await p.evaluate(()=>recipes.some(x=>x.id===12)),false);
 assert.equal(await p.evaluate(()=>activeRecipe.id),12);assert.equal(await p.evaluate(()=>timers.size),1);
 assert.equal(await p.evaluate(()=>[...timers.values()][0].snapshot.recipe.id),12);
 await p.locator('nav button[data-page="timers"]').click();await wait(p,()=>page==='cookRun'&&activeRecipe?.id===12);assert.equal(await p.evaluate(()=>timers.size),1);
 await p.locator('#masthead-bell').click();await p.locator('main .timer-name').waitFor();await p.locator('main').getByRole('button',{name:'Открыть рецепт',exact:true}).click();
 await wait(p,()=>page==='cookRun'&&activeRecipe?.id===12);assert.equal(await p.evaluate(()=>timers.size),1);
 await p.evaluate(()=>show('catalog'));await wait(p,()=>location.hash==='#/catalog');await p.locator('.card').first().waitFor();
 assert.equal(await p.locator('.card[data-recipe-id="'+removed[0].id+'"] h3').innerText(),removed[0].title);assert.equal(await p.locator('img[src="x"]').count(),0);
 await p.locator('.card .placeholder').first().waitFor({timeout:15000});
 assert.deepEqual(await p.evaluate(()=>[store.get('favorites',[]),store.get('plan',[]).map(x=>x.id),store.get('shopping',[]),store.get('steps:12',{})]),[['12','999'],['12'],[{title:'Ручная покупка',checked:true}],{'12-1-1':true}]);
 await p.evaluate(()=>navigator.serviceWorker.ready);await wait(p,()=>bookState==='fresh'&&!syncing&&!photoLoading);await p.reload({waitUntil:'domcontentloaded'});await wait(p,()=>typeof store!=='undefined'&&ready&&store?.book?.version&&bookState==='fresh'&&!syncing&&!photoLoading);
 await ctx.setOffline(true);await p.evaluate(()=>sync());await wait(p,()=>bookState==='failed'&&!syncing);assert.equal(await p.evaluate(()=>recipes.length),11);assert.equal(await p.evaluate(()=>bookState),'failed');await ctx.setOffline(false);
 bookOverride=full;await p.locator('#book-retry').click();await wait(p,()=>bookState==='fresh'&&!syncing&&recipes.length===12);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 const cold=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});try{const empty=await cold.newPage();offlineData=true;await empty.goto(origin);await wait(empty,()=>typeof store!=='undefined'&&bookState==='failed'&&!syncing);assert.equal(await empty.locator('#book-status').innerText(),'Книга недоступна. Проверьте интернет и повторите.');offlineData=false;await empty.locator('#book-retry').click();await wait(empty,()=>bookState==='fresh'&&!syncing&&recipes.length===12)}finally{offlineData=false;await cold.close()}
 }finally{bookOverride=null;bookReplies=[];await ctx?.close();await b?.close();await new Promise(resolve=>server.close(resolve))}
});

test(engine+' stage04 home default, explicit catalog, stable day, categories and real timer previews',{timeout:150000},async()=>{
 version='normal';failInstall=false;offlineData=false;bookOverride=JSON.parse(fs.readFileSync(path.join(root,'data.json')));await listen();let b,ctx;
 try{b=await (engine==='webkit'?webkit:chromium).launch({headless:true});ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});const p=await ctx.newPage();await p.goto(origin);await wait(p,()=>bookState==='fresh'&&!syncing&&recipes.length===12);
 assert.equal(new URL(p.url()).hash,'#/home');assert.equal(await p.locator('.home-categories button').count(),6);
 const featured=await p.locator('.home-featured').getAttribute('data-recipe-id');await p.evaluate(()=>redraw());assert.equal(await p.locator('.home-featured').getAttribute('data-recipe-id'),featured);
 await p.locator('.home-dots button').last().click();const last=await p.locator('.home-dots button[aria-pressed=true]').getAttribute('aria-label');await p.locator('.home-suggestion-open').first().click();await p.getByRole('button',{name:'← К списку'}).click();await wait(p,()=>page==='home');assert.equal(await p.locator('.home-dots button[aria-pressed=true]').getAttribute('aria-label'),last);
 await p.getByRole('button',{name:'Первые блюда',exact:true}).click();await wait(p,()=>page==='catalog');assert.equal(await p.locator('.catalog-selector').first().innerText(),'Супы');assert.equal(await p.evaluate(()=>category),'Супы');await p.goBack();await wait(p,()=>page==='home');
 const q=await ctx.newPage();await q.goto(origin+'#/catalog');await q.getByRole('searchbox').waitFor();assert.equal(new URL(q.url()).hash,'#/catalog');await q.close();
 assert.deepEqual(await p.evaluate(()=>[1,2,5,11,21].map(timerCount)),['1 активный таймер','2 активных таймера','5 активных таймеров','11 активных таймеров','21 активный таймер']);
 assert.equal(await p.locator('.home-timers').count(),0);
 await p.evaluate(()=>{const r=recipes[0];timers.set('qa1',{rid:String(r.id),end:Date.now()+60000,duration:60000,title:'QA',snapshot:ChefBook.pinRecipe(r)});timers.set('qa2',{rid:String(r.id),end:Date.now()+90000,duration:90000,title:'QA2',snapshot:ChefBook.pinRecipe(r)});redraw()});
 assert.equal(await p.locator('.home-timer-row').count(),2);assert.equal(await p.locator('.home-ribbon').innerText(),'2 активных таймера');
 assert.equal(await p.locator('.home-resume').count(),1);await p.evaluate(()=>{timers.clear();redraw()});assert.equal(await p.locator('.home-timers').count(),0);
 assert.equal(await p.evaluate(()=>!!homeInboxCard({owner:'a',title:'Тест'},'b')),false);assert.equal(await p.evaluate(()=>!!homeInboxCard({owner:'a',title:'Тест'},'a')),true);
 }finally{bookOverride=null;await ctx?.close();await b?.close();await new Promise(resolve=>server.close(resolve))}
});
