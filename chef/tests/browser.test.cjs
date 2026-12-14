'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'legacy-fixture.json')));
const raw=Object.fromEntries(Object.entries(fixture).map(([k,v])=>[k,k==='gnome-chef-web:steps:999'?v:JSON.stringify(v)]));
let server,origin,version='normal',failInstall=false,offlineData=false;
const baseline='5ba51a6a2fefc7072ac063ef32a089cb81bc48db';
const oldShell=new Map(['chef/index.html','chef/chef.js','chef/chef.css','chef/sw.js','chef/manifest.webmanifest'].map(p=>[p,execFileSync('git',['show',baseline+':'+p],{cwd:root})]));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.css':'text/css','.webp':'image/webp','.png':'image/png','.ttf':'font/ttf'};
async function listen(){
 server=http.createServer((req,res)=>{
   const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';
   if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}
   let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';
   if(rel==='data.json'&&offlineData){res.writeHead(503).end();return}
   if(rel==='chef/chef.css'&&failInstall){res.writeHead(503).end();return}
   if(rel==='editor/'||rel==='online-editor/'){res.writeHead(200,{'Content-Type':'text/plain'}).end('isolated editor');return}
   if(rel==='index.html'){res.writeHead(200,{'Content-Type':'text/html'}).end('<html>root cookbook sentinel</html>');return}
   const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}
   let body=version==='legacy'&&oldShell.has(rel)?oldShell.get(rel):fs.readFileSync(file);
   if(version==='next'&&rel==='chef/sw.js')body=Buffer.from(body.toString().replaceAll('-v14','-v15').replace("const OLD=[","const OLD=['gnome-chef-pwa-shell-v14','gnome-chef-pwa-public-v14',"));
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
 await p.getByRole('button',{name:'В план',exact:true}).click();await p.locator('dialog[open]').waitFor();
 await p.goBack();await wait(p,()=>!document.querySelector('dialog').open);
 assert.equal(new URL(p.url()).hash,'#/recipe/12');
 console.log('online reload after SW installation');await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload({waitUntil:'domcontentloaded'});await p.locator('main h2').waitFor();assert.match(await p.locator('main h2').innerText(),/батон/i);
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
 await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload({waitUntil:'domcontentloaded'});await wait(p,()=>!!navigator.serviceWorker.controller);
 assert.equal(await p.evaluate(()=>navigator.serviceWorker.controller.scriptURL.endsWith('/GNOME-Recipes/chef/sw.js')),true);
 console.log('offline reload');await ctx.setOffline(true);await p.goto(origin+'#/recipe/12');await p.reload({waitUntil:'domcontentloaded'});await p.locator('main h2').waitFor();assert.match(await p.locator('main h2').innerText(),/батон/i);await ctx.setOffline(false);
 const before=await p.evaluate(()=>caches.keys());assert.ok(before.includes('gnome-chef-pwa-shell-v14'));
 // A failed new install must leave the active shell; then successful install waits for existing clients.
 version='next';failInstall=true;await p.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update()}).catch(()=>{});
 await p.waitForTimeout(1000);
 assert.ok((await p.evaluate(()=>caches.keys())).includes('gnome-chef-pwa-shell-v14'));
 failInstall=false;await p.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update()});
 await wait(p,async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
 await p.locator('#pwa-update').waitFor({state:'visible'});
 await p.evaluate(()=>dialog('Тест редактирования',el('p','черновик')));
 await p.locator('#pwa-update').waitFor({state:'hidden'});await p.goBack();await wait(p,()=>!document.querySelector('dialog').open);
 const p2=await ctx.newPage();await p2.goto(origin+'#/shopping');await p2.locator('main h2').waitFor();
 assert.ok((await p.evaluate(()=>caches.keys())).includes('gnome-chef-pwa-shell-v14'));
 assert.equal(await p2.evaluate(()=>navigator.serviceWorker.controller.scriptURL.endsWith('/chef/sw.js')),true);
 const sentinel=await p.evaluate(async()=>{const r=await fetch('../editor/');return r.text()});assert.equal(sentinel,'isolated editor');
 const cacheKeys=await p.evaluate(async()=>{const all=[];for(const k of await caches.keys())for(const req of await (await caches.open(k)).keys())all.push(req.url);return all});
 assert.ok(!cacheKeys.some(u=>u.includes('/editor/')||u.includes('/online-editor/')||u.endsWith('/GNOME-Recipes/index.html')||u.includes('?')));
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 await p.close();await p2.close();
 // New shell is installed after old clients close; no forced reload was used.
 const p3=await ctx.newPage();await p3.goto(new URL('../editor/',origin).href);
 await p3.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration('/GNOME-Recipes/chef/');return r?.active?.state==='activated'&&!r.waiting&&(await caches.keys()).includes('gnome-chef-pwa-shell-v15')},{},{timeout:20000});
 await p3.goto(origin);await p3.locator('main h2').waitFor();assert.ok((await p3.evaluate(()=>caches.keys())).includes('gnome-chef-pwa-shell-v15'));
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
  await during.locator('main h2').waitFor();
  await wait(during,()=>typeof store!=='undefined'&&store?.mode==='readonly');
  await old.evaluate(()=>localStorage.setItem('gnome-chef-web:favorites',JSON.stringify(['1','12','999','321'])));
  await during.close();await old.close();
  const next=await ctx.newPage();await next.goto(new URL('../editor/',origin).href);
  // Wait outside the app scope so no old client prevents activation.
  await next.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration('/GNOME-Recipes/chef/');return r?.active?.state==='activated'&&!r.waiting&&(await caches.keys()).includes('gnome-chef-pwa-shell-v14')},{},{timeout:20000});
  await next.goto(origin);await wait(next,()=>typeof store!=='undefined'&&store?.mode==='ready');
  assert.deepEqual(await next.evaluate(()=>store.get('favorites',[])),['1','12','999','321']);
  assert.ok((await next.evaluate(()=>caches.keys())).includes('gnome-chef-pwa-shell-v14'));
  assert.equal(await next.evaluate(()=>localStorage.getItem('gnome-chef-web:favorites')),JSON.stringify(['1','12','999','321']));
 }finally{await ctx?.close();await b?.close();await new Promise(resolve=>server.close(resolve));}
});
