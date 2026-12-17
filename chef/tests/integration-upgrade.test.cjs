'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const http=require('node:http'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {chromium,webkit}=require('playwright'),{core,canonical,sha,cacheVersions,root}=require('../tools/shell-release.cjs');
const inputs=require('./integration-sources.json'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium;
const prefix='/GNOME-Recipes/',segment=prefix+'chef/',out=path.join(root,'.chef-visual','upgrade',engine);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg'};
const asFile=(d,rel)=>path.join(d,rel==='chef/'?'chef/index.html':rel);
const keys=v=>['gnome-chef-pwa-shell-v'+v,'gnome-chef-pwa-public-v'+v];
const files=['./','./index.html','./chef.js','./chef.css','./family-v2.css','./art/header-home.webp','./art/quick-basket.webp','./manifest.webmanifest'];
const verified=core(fs.readFileSync(path.join(root,'chef/sw.js'),'utf8'));
const target=cacheVersions(fs.readFileSync(path.join(root,'chef/sw.js'),'utf8'));
function checkout(ref,dest){
  // Git archive yields the pinned old tree, including original service worker.
  fs.mkdirSync(dest,{recursive:true});
  const archive=path.join(path.dirname(dest),ref+'.tar'),fd=fs.openSync(archive,'w');
  try{const p=spawnSync('git',['-c','core.autocrlf=false','archive',ref,'chef','download'],{cwd:root,stdio:['ignore',fd,'inherit']});assert.equal(p.status,0,ref)}
  finally{fs.closeSync(fd)}
  assert.equal(spawnSync('tar',['-xf',archive,'-C',dest]).status,0);
  fs.rmSync(archive);
}
test(engine+' four real same-origin CacheStorage upgrades with recovery and data preservation',{timeout:240000},async t=>{
  fs.mkdirSync(out,{recursive:true});const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'chef172-old-'));
  const trees=Object.fromEntries(Object.entries(inputs).map(([name,ref])=>[name,path.join(scratch,name)]));
  const b=await driver.launch();t.after(async()=>{await b.close();fs.rmSync(scratch,{recursive:true,force:true})});
  for(const [name,ref] of Object.entries(inputs))checkout(ref,trees[name]);
  for(const label of Object.keys(inputs))await t.test(label+' → v'+target,async()=>{
    const old=Number(label.split('-v').at(-1)),trace=[],failures=[];
    let active=trees[label],cut=null,broken=0,stale=0,denied=0;
    const server=http.createServer((req,res)=>{
      const u=new URL(req.url,'http://127.0.0.1');
      if(u.pathname==='/neutral')return res.setHeader('content-type','text/html').end('<!doctype html><title>QA observer</title>');
      if(!u.pathname.startsWith(prefix))return res.writeHead(404).end();
      const rel=u.pathname.slice(prefix.length),testEntry='chef/art/quick-basket.webp';
      if(rel===testEntry&&cut==='wire'){broken++;return req.socket.destroy()}
      if(req.headers.authorization||req.headers.apikey||u.search){denied++;return res.writeHead(403,{'Cache-Control':'private, no-store'}).end('synthetic private')}
      let file=asFile(active,rel);
      if(!rel.startsWith('chef/')&&!rel.startsWith('download/'))file=asFile(root,rel||'index.html');
      if(!file.startsWith(active+path.sep)&&!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
      let bytes=fs.readFileSync(file);
      if(rel===testEntry&&cut==='mixed'){stale++;bytes=Buffer.from(bytes);bytes[bytes.length-1]^=1}
      return res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream',
        'Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(bytes);
    });
    await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,url=origin+segment;
    const ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
    const watch=p=>{p.on('pageerror',e=>failures.push(e.message));return p};
    const waitReady=p=>p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing);
    const seed={favorites:['2'],plan:[{id:'2',title:'План QA',date:'2027-01-02'}],shopping:[{title:'Покупка QA',checked:true}]};if(old===60)seed['recipe-products:11']={legacy:{},wire:{}};
    const observer=await ctx.newPage(),first=watch(await ctx.newPage());
    const cached=async(p,v,list,src)=>{
      const actual=await p.evaluate(async ({name,list})=>{
        const cache=await caches.open(name),out={};
        for(const entry of list){
          const u=new URL(entry,location.href),r=await cache.match(u);
          if(!r)throw Error('cache miss '+entry);
          const hex=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
          out[entry]=[await hex(await r.arrayBuffer()),await hex(await (await fetch(u,{cache:'no-store'})).arrayBuffer())];
        }
        return out;
      },{name:keys(v)[0],list});
      for(const entry of list){
        const expected=sha(fs.readFileSync(path.resolve(src,'chef',canonical(entry))));
        assert.deepEqual(actual[entry],[expected,expected],entry);
      }
      return Object.fromEntries(list.map(x=>[x,actual[x][0]]));
    };
    const attempt=p=>p.evaluate(async()=>{
      const reg=await navigator.serviceWorker.getRegistration();
      await reg.update().catch(()=>{});
      return new Promise((resolve,reject)=>{
        const installed=reg.waiting||reg.installing;
        if(!installed)return resolve(null);
        const timer=setTimeout(()=>reject(Error('install did not settle')),40000);
        const done=()=>{if(['installed','redundant','activated'].includes(installed.state)){clearTimeout(timer);resolve(installed.state)}};
        installed.addEventListener('statechange',done);done();
      });
    });
    try{
      await observer.goto(origin+'/neutral');
      await first.goto(url);await waitReady(first);await first.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
      await first.reload();await first.waitForFunction(()=>!!navigator.serviceWorker.controller);await waitReady(first);
      assert.equal(await first.evaluate(data=>store.write(data),seed),true);
      await first.evaluate(async()=>{
        localStorage.setItem('qa-unrelated','keep');
        const cache=await caches.open('another-app-cache');await cache.put('/neutral',new Response('do not delete'));
        const r=recipes.find(r=>r.id===2);if(!r)throw Error('missing fixture from local book');
        const s=await ensureCooking(r);if(!s?.run)throw Error('cannot save unfinished cook');
      });
      const second=watch(await ctx.newPage());await second.goto(url);await second.waitForFunction(()=>!!navigator.serviceWorker.controller);await waitReady(second);
      const oldDigests=await cached(first,old,files,active);
      trace.push({step:'old worker controls two tabs',version:old,bytes:oldDigests});
      if(label==='family-v60'){
        active=trees['book-v60'];assert.equal(await attempt(first),null);
        assert.equal(sha(fs.readFileSync(path.join(active,'chef/sw.js'))),sha(fs.readFileSync(path.join(trees[label],'chef/sw.js'))));
        assert.notEqual(oldDigests['./chef.js'],sha(fs.readFileSync(path.join(active,'chef/chef.js'))));
        assert.deepEqual(await cached(second,old,files,trees[label]),oldDigests);
        trace.push({step:'reproduced v60 collision: identical SW, different JS; old cache kept'});
      }
      active=root;cut='wire';await attempt(first);
      await first.waitForFunction(async v=>!(await navigator.serviceWorker.getRegistration()).installing&&!(await caches.keys()).includes(v),'gnome-chef-pwa-shell-v'+target);
      assert.ok(broken>0);assert.deepEqual(await cached(second,old,files,trees[label]),oldDigests);
      trace.push({step:'connection dropped mid-install, v'+target+' discarded and old tab unchanged',interruptedRequests:broken});
      cut='mixed';await attempt(first);
      await first.waitForFunction(async v=>!(await navigator.serviceWorker.getRegistration()).installing&&!(await caches.keys()).includes(v),'gnome-chef-pwa-shell-v'+target);
      assert.ok(stale>0);assert.deepEqual(await cached(second,old,files,trees[label]),oldDigests);
      trace.push({step:'same-size mixed asset rejected by SHA-256',requests:stale});
      cut=null;await attempt(first);
      await first.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
      assert.deepEqual(await cached(first,old,files,trees[label]),oldDigests);
      assert.deepEqual(await cached(second,old,files,trees[label]),oldDigests);
      assert.equal(await first.evaluate(()=>cookStore.snapshot().sessions.length),1);
      assert.equal(await first.locator('#pwa-update').isVisible(),false);
      await first.close();
      assert.equal(await second.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting),true);
      await second.close();
      await observer.waitForFunction(async ({u,obsolete})=>{
        const reg=await navigator.serviceWorker.getRegistration(u),names=await caches.keys();
        return reg?.active?.state==='activated'&&!reg.waiting&&obsolete.every(name=>!names.includes(name));
      },{u:url,obsolete:keys(old)});
      const reopened=watch(await ctx.newPage());await reopened.goto(url);
      await reopened.waitForFunction(()=>!!navigator.serviceWorker.controller);await waitReady(reopened);
      assert.equal(await reopened.evaluate(()=>typeof BOOK_CHECK_INTERVAL_MS!=='undefined'&&BOOK_CHECK_INTERVAL_MS===30000),true);
      assert.equal(await reopened.evaluate(()=>typeof familyState.familyCode==='function'),true);
      assert.deepEqual(await reopened.evaluate(keys=>Object.fromEntries(keys.map(k=>[k,store.get(k,null)])),Object.keys(seed)),seed);
      assert.equal(await reopened.evaluate(()=>cookStore.snapshot().sessions[0]?.recipe.id),2);
      assert.equal(await reopened.evaluate(()=>localStorage.getItem('qa-unrelated')),'keep');
      assert.equal(await reopened.evaluate(async()=>await (await (await caches.open('another-app-cache')).match('/neutral')).text()),'do not delete');
      assert.equal(await reopened.evaluate(async v=>await (await caches.open('gnome-chef-pwa-shell-v'+v)).keys().then(r=>r.length),target),verified.length);
      assert.equal(await reopened.evaluate(async()=>{const r=await fetch('./chef.js',{headers:{authorization:'Bearer synthetic'}});const q=await fetch('./chef.js?signature=synthetic');return r.status===403&&q.status===403}),true);
      assert.equal(denied,2);
      const newDigests=await cached(reopened,target,[...files,'../download/chef.webp','../download/family-cooking.webp'],root);
      await ctx.setOffline(true);
      assert.deepEqual(await cached(reopened,target,Object.keys(newDigests),root),newDigests);
      assert.deepEqual(failures,[]);
      trace.push({step:'new worker after last old client closed, all core present, sampled online/offline bytes identical',entries:verified.length,bytes:newDigests,
        storage:['favorites','plan','shopping','selected products','unfinished cook','localStorage','foreign cache'],privateBypasses:denied});
      fs.writeFileSync(path.join(out,label+'.json'),JSON.stringify({engine,sourceSha:inputs[label],trace},null,2));
    }finally{await ctx.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
  });
});
