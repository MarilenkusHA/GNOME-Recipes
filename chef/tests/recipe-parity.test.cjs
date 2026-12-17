'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','recipe-parity',engine);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf'};
test(engine+' Android recipe overview and original product icons, portions, notes, cooking',{timeout:150000},async()=>{
 fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';let file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file))});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,url=origin+'/GNOME-Recipes/chef/';
 const b=await driver.launch(),ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const snap=async name=>{await p.evaluate(async()=>{await document.fonts.ready;for(const i of document.images)i.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))});await p.screenshot({path:path.join(out,name+'.png'),fullPage:true})};
 const close=async()=>{await p.locator('#dialog-close').click();await p.locator('#dialog').waitFor({state:'hidden'})};
 try{
  await p.goto(url);await p.waitForFunction(()=>typeof store!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh');
  await p.evaluate(()=>openRecipe(recipes.find(r=>r.id===10)));await p.locator('.recipe-title').waitFor();
  assert.equal(await p.locator('.recipe-ingredient-group').count(),2);assert.equal(await p.locator('.recipe-ingredient-row').count(),8);assert.equal(await p.locator('.recipe-timeline-row').count(),6);assert.match(await p.locator('.recipe-overview-count').innerText(),/10 шагов/);
  assert.equal(await p.locator('.recipe-full-details').evaluate(x=>x.open),false);
  for(const [w,h] of [[320,844],[390,844],[820,1180],[1180,820]]){await p.setViewportSize({width:w,height:h});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await snap('recipe-'+w+'x'+h)}
  await p.getByRole('button',{name:'Все шаги',exact:true}).click();assert.equal(await p.locator('.recipe-timeline-row').count(),10);await p.getByRole('button',{name:'Свернуть шаги',exact:true}).click();
  await p.getByRole('button',{name:'Пересчёт',exact:true}).click();await p.getByRole('spinbutton',{name:'Количество порций'}).fill('8');await p.getByRole('button',{name:'Применить',exact:true}).click();await p.locator('#dialog').waitFor({state:'hidden'});await p.waitForFunction(()=>document.querySelector('.recipe-amount')?.textContent.includes('2,4'));assert.match(await p.locator('.recipe-facts').innerText(),/8 порц/);
  await p.getByRole('button',{name:'Добавить заметку',exact:true}).click();await p.getByRole('textbox',{name:'Заметка к рецепту'}).fill('QA заметка');await p.getByRole('button',{name:'Сохранить',exact:true}).click();await p.locator('#dialog').waitFor({state:'hidden'});await p.getByRole('button',{name:'Изменить заметку',exact:true}).waitFor();assert.equal(await p.evaluate(()=>read('recipe-note:10','')),'QA заметка');
  await p.getByRole('button',{name:'Добавить продукты в покупки',exact:true}).click();await p.waitForFunction(()=>read('shopping',[]).some(x=>x.title.includes('200 г')));
  await p.getByRole('button',{name:'Начать готовить',exact:true}).click();await p.waitForFunction(()=>page==='cookRun'&&currentRun().settings.portions===8);assert.equal(await p.locator('#dialog').evaluate(x=>x.open),false);
  await p.evaluate(()=>show('catalog'));await p.locator('.catalog-card').first().waitFor();await p.evaluate(()=>openRecipe(recipes.find(r=>r.id===10)));await p.getByRole('button',{name:'Продолжить готовить',exact:true}).waitFor();
  for(const item of JSON.parse(fs.readFileSync(path.join(root,'docs/pwa/RECIPE-ANDROID-ASSETS.json')))){const resp=await p.request.get(origin+'/GNOME-Recipes/'+item.webPath);assert.equal(resp.status(),200);assert.equal(crypto.createHash('sha256').update(await resp.body()).digest('hex'),item.sha256)}
  await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await p.locator('.recipe-title').waitFor();await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
  assert.equal(await p.evaluate(()=>read('recipe-note:10','')),'QA заметка');await ctx.setOffline(true);await p.reload({waitUntil:'domcontentloaded'});await p.locator('.recipe-title').waitFor();await p.waitForFunction(()=>[...document.querySelectorAll('.recipe-product-icon img')].every(x=>x.complete&&x.naturalWidth));assert.deepEqual(errors,[]);
 }finally{await ctx.close();await b.close();await new Promise(r=>server.close(r))}
});
