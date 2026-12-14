'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{chromium,webkit}=require('playwright');
const tmp=process.env.RUNNER_TEMP,out=path.join(tmp,'evidence061'),oldRoot=path.join(tmp,'061-old-dist'),newRoot=path.resolve('.chef-preview-dist'),meta=JSON.parse(fs.readFileSync(path.join(out,'candidate-build.json'))),old=JSON.parse(fs.readFileSync(path.join(out,'old-build.json')));
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf'};
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
async function run(engine,driver){
 let dir=oldRoot,server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');let f=path.resolve(dir,'.'+u.pathname);if(u.pathname.endsWith('/'))f=path.join(f,'index.html');const h={'Cache-Control':u.pathname.endsWith('/sw.js')?'no-store':'no-cache','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'"};if(!f.startsWith(dir+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404,h).end();return}res.writeHead(200,{...h,'Content-Type':types[path.extname(f)]||'application/octet-stream'}).end(fs.readFileSync(f))});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,url=origin+'/GNOME-Recipes/chef/';
 const b=await driver.launch(),ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'}),records=[],errors=[],external=[];
 const track=p=>{p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==origin)external.push(new URL(r.url()).origin)})};
 ctx.on('page',track);
 const ready=async p=>{await p.waitForFunction(()=>typeof store!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh',null,{timeout:45000});await p.locator('.home-featured').waitFor()};
 const served=async(p,f)=>p.evaluate(async f=>{const r=await fetch(f);if(!r.ok)throw Error('fetch '+r.status);const h=await crypto.subtle.digest('SHA-256',await r.arrayBuffer());return [...new Uint8Array(h)].map(n=>n.toString(16).padStart(2,'0')).join('')},f);
 const marker=async p=>p.locator('.test-marker').innerText();
 try{
  const p=await ctx.newPage();await p.goto(url);await ready(p);await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await ready(p);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const q=await ctx.newPage();await q.goto(url);await ready(q);await q.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const prefix='GNOME-Recipes/chef/';
  assert.match(await marker(p),new RegExp(old.sha.slice(0,12)));assert.match(await marker(q),new RegExp(old.sha.slice(0,12)));
  for(const name of ['chef.js','chef.css'])assert.equal(await served(p,name),hash(path.join(oldRoot,prefix,name)));
  // Set a genuine guest favourite via the UI and prove it survives shell replacement.
  await p.locator('nav button[data-page="catalog"]').click();await p.locator('.grid .card').first().waitFor();
  const fav=p.locator('.grid .card').first().locator('.heart');await fav.click();await p.waitForFunction(()=>document.querySelector('.grid .card .heart')?.getAttribute('aria-pressed')==='true');
  await p.locator('nav button[data-page="home"]').click();await ready(p);
  dir=newRoot;
  await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update()});
  await p.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting,null,{timeout:45000});
  assert.match(await marker(p),new RegExp(old.sha.slice(0,12)));assert.match(await marker(q),new RegExp(old.sha.slice(0,12)));
  for(const name of ['chef.js','chef.css'])assert.equal(await served(p,name),hash(path.join(oldRoot,prefix,name)));
  records.push({oldClientsPreserved:true,waitingWorker:true,oldShell:old.shell});
  const outside=await ctx.newPage();await outside.goto(origin+'/build.json?qa061-outside=1');await p.close();await q.close();
  for(let i=0;i<80;i++){await outside.goto(url);await ready(outside);if((await marker(outside)).includes(meta.sha.slice(0,12)))break;await outside.goto(origin+'/build.json?qa061-outside=1');await new Promise(r=>setTimeout(r,200))}
  assert.match(await marker(outside),new RegExp(meta.sha.slice(0,12)));await outside.waitForFunction(()=>!!navigator.serviceWorker.controller);
  for(const name of ['chef.js','chef.css','family-v2.css'])assert.equal(await served(outside,name),hash(path.join(newRoot,prefix,name)));
  await outside.locator('nav button[data-page="catalog"]').click();await outside.locator('.grid .card').first().waitFor();assert.equal(await outside.locator('.grid .card').first().locator('.heart').getAttribute('aria-pressed'),'true');
  await outside.locator('nav button[data-page="home"]').click();await ready(outside);await ctx.setOffline(true);await outside.reload({waitUntil:'domcontentloaded'});await outside.locator('.home-featured').waitFor();await ctx.setOffline(false);
  records.push({newShell:meta.shell,noMixedFiles:true,favouritePreserved:true,offlineReopen:true,isolatedOrigin:true,caches:await outside.evaluate(()=>caches.keys())});
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{fs.writeFileSync(path.join(out,engine+'-isolated-update.json'),JSON.stringify({records,errors,external},null,2));await ctx.close();await b.close();await new Promise(r=>server.close(r))}
}
(async()=>{for(const [e,d] of [['chromium',chromium],['webkit',webkit]])await run(e,d);console.log('PASS isolated actual old SHA to new SHA in both engines')})().catch(e=>{console.error(e);process.exit(1)});
