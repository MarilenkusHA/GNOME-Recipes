'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','method-parity',engine);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf'};
test(engine+' Android method dialog: exact artwork, exclusive choice, cancel, resume, responsive layout',{timeout:150000},async()=>{
 fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';let file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file))});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,url=origin+'/GNOME-Recipes/chef/';
 const b=await driver.launch(),ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const snap=async name=>{await p.evaluate(async()=>{await document.fonts.ready;for(const i of document.images)i.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))});await p.screenshot({path:path.join(out,name+'.png'),fullPage:true})};
 const close=async()=>{await p.locator('#dialog-close').click();await p.locator('#dialog').waitFor({state:'hidden'})};
 try{
  await p.goto(url);await p.waitForFunction(()=>typeof store!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh');
  await p.evaluate(()=>openRecipe(recipes.find(r=>r.id===4)));await p.locator('.recipe-title').waitFor();
  await p.getByRole('button',{name:'Начать готовить',exact:true}).click();
  assert.equal(await p.locator('.method-title').innerText(),'Как будем готовить?');
  assert.equal(await p.locator('.method-dialog .method-legend').innerText(),'Где приготовим?');
  assert.equal(await p.getByRole('radio',{name:'В аэрогриле',exact:true}).isChecked(),true);
  assert.equal(await p.getByRole('radio',{name:'В духовке',exact:true}).isChecked(),false);
  for(const [w,h] of [[320,844],[390,844],[820,1180],[1180,820],[844,390]]){await p.setViewportSize({width:w,height:h});assert.ok(await p.evaluate(()=>{const d=document.querySelector('#dialog').getBoundingClientRect(),b=document.querySelector('.method-confirm').getBoundingClientRect();return d.left>=-1&&d.right<=innerWidth+1&&b.bottom<=innerHeight+1&&b.top>=0}));await snap('method-'+w+'x'+h)}
  await p.getByRole('radio',{name:'В духовке',exact:true}).check();assert.equal(await p.getByRole('radio',{name:'В аэрогриле',exact:true}).isChecked(),false);await snap('selected-oven');
  await p.locator('.method-close').click();await p.locator('#dialog').waitFor({state:'hidden'});assert.equal(await p.evaluate(()=>cookState.sessions.length),0);
  await p.getByRole('button',{name:'Начать готовить',exact:true}).click();await p.getByRole('radio',{name:'В духовке',exact:true}).check();
  await p.locator('.method-extra summary').click();await p.getByRole('spinbutton',{name:'Порции'}).fill('6');await p.getByRole('textbox',{name:'Прибор'}).fill('QA духовка');await p.getByRole('button',{name:'К первому шагу',exact:true}).click();await p.waitForFunction(()=>page==='cookRun'&&currentRun().settings.legacyRoute==='4-oven'&&currentRun().settings.portions===6);assert.deepEqual(await p.evaluate(()=>currentRun().settings.equipment),['QA духовка']);
  await p.evaluate(()=>show('catalog'));await p.locator('.catalog-card').first().waitFor();await p.evaluate(()=>openRecipe(recipes.find(r=>r.id===4)));await p.getByRole('button',{name:'Продолжить готовить',exact:true}).click();await p.waitForFunction(()=>page==='cookRun'&&currentRun().settings.legacyRoute==='4-oven');
  for(const item of JSON.parse(fs.readFileSync(path.join(root,'docs/pwa/METHOD-ANDROID-ASSETS.json')))){const resp=await p.request.get(origin+'/GNOME-Recipes/'+item.webPath);assert.equal(resp.status(),200);assert.equal(crypto.createHash('sha256').update(await resp.body()).digest('hex'),item.sha256)}
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();await b.close();await new Promise(r=>server.close(r))}
});
