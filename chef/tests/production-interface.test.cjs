'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),fixture=path.resolve(process.env.CHEF_QA_FIXTURE||'.compat-qa'),recipe=JSON.parse(fs.readFileSync(path.join(fixture,'recipe.json'))),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','production',engine);
const crypto=require('node:crypto'),baseData=fs.readFileSync(path.join(fixture,'data.json')),baseManifest=JSON.parse(fs.readFileSync(path.join(fixture,'manifest.json')));
const variantRows=JSON.parse(baseData);variantRows.find(r=>r.id===recipe.id).title+=' — QA обновлено';
variantRows.push({id:9041,title:'QA дополнительная карточка',basePortions:2,category:'Выпечка',ingredients:[{name:'Мука',quantity:'100 г'}],
 stepGroups:[{title:'Приготовление',alternative:false,steps:[{id:'9041-1',title:'Замес',text:'Смешать',timers:[]}]}]});
const variantData=Buffer.from(JSON.stringify(variantRows));
const variantManifest=JSON.stringify({...baseManifest,ref:'b'.repeat(40),files:{...baseManifest.files,'data.json':{sha:crypto.createHash('sha1').update('blob '+variantData.length+'\0').update(variantData).digest('hex'),size:variantData.length}}});
const formats=[[390,844],[844,390],[820,1180],[1180,820]];
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg'};
test(engine+' editor-produced recipe: custom photo, advice priority, quick viewer and responsive interface',{timeout:120000},async()=>{
 fs.mkdirSync(out,{recursive:true});let updated=false,checks=0;
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';if(rel==='data.json')checks++;if(updated&&(rel==='data.json'||rel==='recipes/sync-manifest.json')){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-cache'}).end(rel==='data.json'?variantData:variantManifest);return}let file=rel==='recipes/sync-manifest.json'?path.join(fixture,'manifest.json'):path.resolve(fixture,rel);if(!fs.existsSync(file))file=path.resolve(root,rel);if(![root,fixture].some(d=>file.startsWith(d+path.sep))||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file))});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,url=origin+'/GNOME-Recipes/chef/';
 const b=await driver.launch(),ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const snap=async name=>{await p.evaluate(async()=>{await document.fonts.ready;for(const i of document.images)i.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))});await p.screenshot({path:path.join(out,name+'.png'),fullPage:true})};
 const photo=recipe.ingredients[0].image;
 const verifyPhoto=async selector=>{const img=p.locator(selector).first();await img.waitFor();await img.evaluate(i=>{i.loading='eager'});await p.waitForFunction(sel=>{const i=document.querySelector(sel);return i?.complete&&i.naturalWidth>0},selector);assert.ok((await img.getAttribute('src')).endsWith(photo))};
 try{
  await ctx.addInitScript(()=>{
    // Two independent visible client windows can share a book. WebKit headless
    // may mark the second synthetic page hidden depending on runner scheduling.
    Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>window.qaVisibility||'visible'});
    const original=window.setInterval;window.setInterval=function(fn,ms,...args){if(ms===30000)window.qaBookTick=fn;return original.call(this,fn,ms,...args)};
  });
  await p.goto(url);await p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh');
  assert.equal(await p.evaluate(id=>recipes.some(r=>r.id===id),recipe.id),true);
  assert.equal(await p.evaluate(()=>typeof window.qaBookTick),'function');
  for(const [w,h] of formats){await p.setViewportSize({width:w,height:h});await snap('home-'+w+'x'+h)}
  await p.setViewportSize({width:390,height:844});await p.locator('nav [data-page=catalog]').click();
  const search=p.getByRole('searchbox',{name:'Поиск рецептов'}),cards=p.locator('.catalog-grid .catalog-card');
  const initial=await cards.count();
  const beforeOffline=checks;
  await p.evaluate(async()=>{window.qaVisibility='hidden';try{await window.qaBookTick()}finally{window.qaVisibility='visible'}});
  assert.equal(checks,beforeOffline,'background must not fetch');
  await p.getByRole('button',{name:'Категория',exact:true}).click();
  await p.getByRole('button',{name:'Выпечка',exact:true}).click();
  assert.ok(await p.getByRole('heading',{name:'Выпечка',exact:true}).isVisible());
  await search.fill('QA');await search.evaluate(x=>window.qaSearch=x);const oldCount=await cards.count();assert.equal(oldCount,1);
  updated=true;
  const beforeOnline=checks;
  await p.evaluate(async()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:false});await window.qaBookTick();delete navigator.onLine});
  assert.equal(checks,beforeOnline,'offline must not fetch');
  await p.evaluate(()=>dispatchEvent(new Event('online')));
  await p.waitForFunction(()=>!syncing&&recipes.some(x=>x.id===9041));
  assert.equal(await cards.count(),oldCount);
  assert.equal(await search.inputValue(),'QA');assert.equal(await search.evaluate(el=>el===window.qaSearch&&document.activeElement===el),true);
  await search.press('Enter');await p.waitForFunction(()=>document.querySelectorAll('.catalog-card').length===2);
  assert.equal(await search.inputValue(),'QA');
  await p.getByRole('button',{name:'Очистить поиск'}).click();await search.press('Enter');
  await p.getByRole('button',{name:'Категория',exact:true}).click();await p.getByRole('button',{name:'Все рецепты',exact:true}).click();
  assert.equal(await cards.count(),initial+1);
  for(const [w,h] of formats){
    await p.setViewportSize({width:w,height:h});
    assert.ok(await cards.evaluateAll(xs=>{const boxes=xs.map(x=>x.getBoundingClientRect());const end=boxes.at(-1),start=boxes[0];return end.top>start.top&&Math.abs(end.width-start.width)<2&&end.right<=innerWidth+1&&document.documentElement.scrollWidth<=innerWidth+1}));
    await snap('catalog-'+w+'x'+h);
  }
  await p.setViewportSize({width:390,height:844});
  // Two real tabs obtain and commit ordered tickets against their shared IndexedDB.
  // The earlier response is held after reading its matching fixture manifest.
  const second=await ctx.newPage();await second.goto(url);await second.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&bookState==='fresh');
  await p.waitForFunction(()=>!syncing);
  await p.evaluate(()=>{window.qaOriginalFetch=window.fetch;window.fetch=async(...args)=>{const r=await window.qaOriginalFetch(...args);if(String(args[0]).endsWith('/recipes/sync-manifest.json'))await new Promise(r=>window.qaRelease=r);return r};window.qaSlow=sync()});
  await p.waitForFunction(()=>typeof qaRelease==='function');
  updated=false;await second.evaluate(()=>sync());await second.waitForFunction(()=>!syncing&&!recipes.some(x=>x.id===9041));
  await p.evaluate(async()=>{window.fetch=window.qaOriginalFetch;window.qaRelease();await window.qaSlow});
  assert.equal(await p.evaluate(()=>recipes.some(x=>x.id===9041)),false);
  assert.match(await p.evaluate(()=>bookMessage),/более свежий/);
  await second.close();
  await p.evaluate(id=>openRecipe(recipes.find(r=>r.id===id)),recipe.id);
  updated=true;await p.evaluate(()=>window.qaBookTick());
  await p.waitForFunction(()=>!syncing&&activeRecipe?.title.endsWith('QA обновлено'));assert.equal(await p.evaluate(()=>page),'recipe');
  await verifyPhoto('.recipe-ingredient-row .recipe-product-icon img');await snap('recipe-phone');
  await p.getByRole('button',{name:'Начать готовить',exact:true}).click();
  await p.getByRole('button',{name:'К первому шагу',exact:true}).click();
  await p.waitForFunction(id=>page==='cookRun'&&currentRun()?.recipe.id===id,recipe.id);
  const before=checks;updated=false;await p.evaluate(()=>window.qaBookTick());await p.waitForFunction(()=>!syncing&&bookState==='fresh');assert.ok(checks>before);assert.match(await p.evaluate(()=>currentRun().recipe.title),/QA обновлено/);
  assert.match(await p.locator('.cook-advice').allTextContents().then(x=>x.join(' ')),/QA совет шага/);
  assert.match(await p.locator('.cook-advice').allTextContents().then(x=>x.join(' ')),/QA предупреждение/);
  assert.doesNotMatch(await p.locator('.cook-advice').allTextContents().then(x=>x.join(' ')),/QA общий совет/);
  for(const [w,h] of formats){await p.setViewportSize({width:w,height:h});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.getByRole('button',{name:'Ингредиенты',exact:true}).click();await verifyPhoto('.quick-ingredients-scroll .recipe-product-icon img');assert.equal(await p.locator('.quick-ingredients-scroll .recipe-ingredient-row').count(),2);await snap('ingredients-'+w+'x'+h);await p.getByRole('button',{name:'Закрыть ингредиенты'}).click();await p.locator('#dialog').waitFor({state:'hidden'})}
  await p.setViewportSize({width:390,height:844});await p.getByRole('button',{name:'Следующий шаг',exact:true}).click();await p.waitForFunction(()=>currentRun().stepId.endsWith('-1-2'));
  assert.match(await p.locator('.cook-advice').allTextContents().then(x=>x.join(' ')),/QA общий совет/);assert.doesNotMatch(await p.locator('.cook-advice').allTextContents().then(x=>x.join(' ')),/QA совет шага/);await snap('general-advice');
  await p.locator('nav [data-page=family]').click();await p.getByRole('heading',{name:'Профиль',exact:true}).waitFor();
  for(const [w,h] of formats){await p.setViewportSize({width:w,height:h});await snap('profile-guest-'+w+'x'+h)}
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();await b.close();await new Promise(r=>server.close(r))}
});
