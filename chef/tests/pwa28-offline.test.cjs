'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {chromium,webkit}=require('playwright');
const Book=require('../book.js'),Update=require('../update.js');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg','.webmanifest':'application/manifest+json'};
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const blob=b=>crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
test('PWA-28 public asset allowlist and keyboard viewport',()=>{
 const good={sha:'a'.repeat(40),size:10};
 assert.deepEqual(Book.offlineAssetEntries({'recipes/photos/014.webp':good,'recipes/photos/../secret.webp':good,'private/photo.webp':good,'recipes/images/a.webp':{...good,sha:'bad'},'recipes/photos/a.webp?token=x':good}),[{path:'recipes/photos/014.webp',...good}]);
 assert.equal(Update.viewportState({layoutHeight:844,height:480,editing:true}).keyboard,true);
 assert.equal(Update.viewportState({layoutHeight:844,height:480,editing:false}).keyboard,false);
 assert.equal(Update.viewportState({layoutHeight:844,height:480,scale:2,editing:true}),null);
});
test(engine+' PWA-28 offline navigation, public images, storage and iOS geometry',{timeout:240000},async t=>{
 let down=false,requests=0;const trace=[],out=path.join(root,'.chef-visual','pwa28',engine);fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{
  requests++;if(down)return req.socket.destroy();
  const u=new URL(req.url,'http://127.0.0.1'),prefix='/GNOME-Recipes/';
  if(!u.pathname.startsWith(prefix)||req.headers.authorization||req.headers.apikey)return res.writeHead(403,{'Cache-Control':'private, no-store'}).end();
  let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';
  if(rel==='recipes/photos/qa-offline.png')return res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public'}).end(image);
  const base=process.env.CHEF_BOOK_DIR&&(rel==='data.json'||rel==='index.html'||rel.startsWith('recipes/'))?path.resolve(process.env.CHEF_BOOK_DIR):root;
  const file=path.resolve(base,rel);if(!file.startsWith(base+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r)}));
 const b=await driver.launch(process.env.CHEF_CHROMIUM_PATH&&engine==='chromium'?{executablePath:process.env.CHEF_CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']}:{});t.after(()=>b.close());
 const url='http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/';
 const ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});t.after(()=>ctx.close());
 await ctx.addInitScript(()=>{
  const v=new EventTarget();
  Object.defineProperties(v,{height:{get:()=>window.qaKeyboardHeight||innerHeight},offsetTop:{get:()=>0},scale:{get:()=>1}});
  Object.defineProperty(window,'visualViewport',{configurable:true,value:v});
 });
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const ready=q=>q.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&recipes.length>0);
 await p.goto(url);await ready(p);await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
 await p.reload();await ready(p);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 assert.equal(await p.evaluate(()=>store.write({favorites:['2'],plan:[{id:'2',title:'План',date:'2027-01-02'}],shopping:[{title:'Мука',checked:true}],'recipe-note:2':'Личная заметка'})),true);
 await p.locator('nav [data-page=family]').click();
 await p.getByRole('button',{name:'Создать личный рецепт'}).click();
 await p.getByLabel('Название',{exact:true}).fill('Офлайн рецепт');
 await p.getByLabel('Продукт 1',{exact:true}).fill('Молоко');
 await p.getByLabel('Количество и единица 1').fill('200 мл');
 await p.getByLabel('Описание шага 1').fill('Смешать');
 await p.getByRole('button',{name:'Сохранить',exact:true}).click();
 await p.waitForFunction(()=>read('personal-recipes',[]).length===1);
 await p.evaluate(async()=>{const r=recipes.find(x=>x.id===2);await ensureCooking(r)});
 const prepared=await p.evaluate(async a=>new Promise((resolve,reject)=>{
  const ch=new MessageChannel(),timer=setTimeout(()=>reject(Error('worker timeout')),30000);
  ch.port1.onmessage=e=>{if(e.data.finished||e.data.error){clearTimeout(timer);ch.port1.close();resolve(e.data)}};
  navigator.serviceWorker.controller.postMessage({type:'CHEF_PREPARE_PUBLIC_BOOK',remote:false,assets:a},[ch.port2]);
 }),[{path:'recipes/photos/qa-offline.png',sha:blob(image),size:image.length},{path:'recipes/photos/qa-bad.png',sha:'0'.repeat(40),size:3}]);
 assert.equal(prepared.failed,1);assert.equal(prepared.done,2);
 const rejected=await p.evaluate(async()=>new Promise(resolve=>{const ch=new MessageChannel();ch.port1.onmessage=e=>{ch.port1.close();resolve(e.data)};navigator.serviceWorker.controller.postMessage({type:'CHEF_PREPARE_PUBLIC_BOOK',remote:false,assets:[{path:'../private.png',sha:'a'.repeat(40),size:1}]},[ch.port2])}));
 assert.equal(rejected.error,true);
 trace.push({step:'verified public image cached; invalid hash and private path rejected'});
 // Playwright WebKit may fail before navigation reaches the worker when setOffline is used.
 // Record only that exact engine error, then exercise real socket loss independently.
 const simulated=await b.newContext({serviceWorkers:'allow'});const sp=await simulated.newPage();
 await sp.goto(url);await ready(sp);await sp.evaluate(()=>navigator.serviceWorker.ready);await sp.reload();await sp.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await simulated.setOffline(true);
 try{await sp.reload({timeout:15000});await ready(sp);trace.push({step:'setOffline reload',result:'passed'})}
 catch(e){if(engine!=='webkit'||!e.message.includes('WebKit encountered an internal error'))throw e;trace.push({step:'setOffline reload',result:'WebKit internal navigation error',error:e.message.split('\n')[0]})}
 await simulated.close();
 down=true;
 await p.reload();await ready(p);
 const direct=await ctx.newPage();await direct.goto(url+'#/recipe/14');await ready(direct);
 await direct.waitForFunction(()=>page==='recipe');
 const state=await direct.evaluate(()=>({favorites:read('favorites',[]),plan:read('plan',[]),shopping:read('shopping',[]),sessions:cookStore.snapshot().sessions.length,personal:read('personal-recipes',[]).map(r=>r.title),note:read('recipe-note:2','')}));
 assert.deepEqual(state.favorites,['2']);assert.equal(state.plan.length,1);assert.equal(state.shopping[0].checked,true);assert.equal(state.sessions,1);assert.deepEqual(state.personal,['Офлайн рецепт']);assert.equal(state.note,'Личная заметка');
 const imageOK=await direct.evaluate(()=>new Promise(resolve=>{const i=new Image();i.onload=()=>resolve(i.naturalWidth>0);i.onerror=()=>resolve(false);i.src='../recipes/photos/qa-offline.png'}));
 assert.equal(imageOK,true);
 for(const route of ['catalog','favorites','plan','shopping','family','cooking']){
  await direct.evaluate(r=>show(r),route);await direct.waitForFunction(r=>page===r,route);
 }
 trace.push({step:'socket outage reload, fresh direct link, routes, public image and user data passed',requests});
 down=false;await direct.evaluate(()=>dispatchEvent(new Event('online')));await direct.waitForFunction(()=>!syncing&&bookState==='fresh');await direct.close();await p.bringToFront();
 for(const [w,h] of [[375,667],[390,844],[393,852],[430,932],[768,1024],[820,1180],[1024,1366]])for(const [width,height] of [[w,h],[h,w]]){
  await p.setViewportSize({width,height});await p.evaluate(()=>show('catalog'));
  const m=await p.evaluate(()=>({width:innerWidth,height:innerHeight,scroll:document.documentElement.scrollWidth,nav:document.querySelector('nav').getBoundingClientRect().bottom}));
  assert.ok(m.scroll<=width+1);assert.ok(m.nav<=height+1);trace.push({step:'viewport',...m});
  await p.screenshot({path:path.join(out,width+'x'+height+'.png'),animations:'disabled'});
 }
 await p.setViewportSize({width:390,height:844});
 await p.evaluate(()=>{
  window.qaKeyboardHeight=460;
  dialog('Проверка клавиатуры',fieldForQA());function fieldForQA(){const i=document.createElement('input');i.id='qa-keyboard';return i}
  document.querySelector('#qa-keyboard').focus();visualViewport.dispatchEvent(new Event('resize'));
 });
 assert.equal(await p.evaluate(()=>document.documentElement.classList.contains('chef-keyboard-open')),true);
 const geometry=await p.evaluate(()=>({dialog:document.querySelector('#dialog').getBoundingClientRect().toJSON(),nav:getComputedStyle(document.querySelector('nav')).visibility}));
 assert.equal(geometry.nav,'hidden');assert.ok(geometry.dialog.bottom<=461);await p.screenshot({path:path.join(out,'keyboard.png')});
 trace.push({step:'simulated keyboard',geometry});fs.writeFileSync(path.join(out,'trace.json'),JSON.stringify(trace,null,2));
});
