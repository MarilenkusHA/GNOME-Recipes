'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),fixture=path.resolve(process.env.CHEF_QA_FIXTURE||'.compat-qa'),recipe=JSON.parse(fs.readFileSync(path.join(fixture,'recipe.json'))),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','production',engine);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg'};
test(engine+' editor-produced recipe: custom photo, advice priority, quick viewer and responsive interface',{timeout:120000},async()=>{
 fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';let file=rel==='recipes/sync-manifest.json'?path.join(fixture,'manifest.json'):path.resolve(fixture,rel);if(!fs.existsSync(file))file=path.resolve(root,rel);if(![root,fixture].some(d=>file.startsWith(d+path.sep))||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file))});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,url=origin+'/GNOME-Recipes/chef/';
 const b=await driver.launch(),ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const snap=async name=>{await p.evaluate(async()=>{await document.fonts.ready;for(const i of document.images)i.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))});await p.screenshot({path:path.join(out,name+'.png'),fullPage:true})};
 const photo=recipe.ingredients[0].image;
 const verifyPhoto=async selector=>{const img=p.locator(selector).first();await img.waitFor();await img.evaluate(i=>{i.loading='eager'});await p.waitForFunction(sel=>{const i=document.querySelector(sel);return i?.complete&&i.naturalWidth>0},selector);assert.ok((await img.getAttribute('src')).endsWith(photo))};
 try{
  await p.goto(url);await p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh');
  assert.equal(await p.evaluate(id=>recipes.some(r=>r.id===id),recipe.id),true);
  await p.evaluate(id=>openRecipe(recipes.find(r=>r.id===id)),recipe.id);
  await verifyPhoto('.recipe-ingredient-row .recipe-product-icon img');await snap('recipe-phone');
  await p.getByRole('button',{name:'Начать готовить',exact:true}).click();
  await p.getByRole('button',{name:'К первому шагу',exact:true}).click();
  await p.waitForFunction(id=>page==='cookRun'&&currentRun()?.recipe.id===id,recipe.id);
  assert.match(await p.locator('.cook-advice').allTextContents().then(x=>x.join(' ')),/QA совет шага/);
  assert.match(await p.locator('.cook-advice').allTextContents().then(x=>x.join(' ')),/QA предупреждение/);
  assert.doesNotMatch(await p.locator('.cook-advice').allTextContents().then(x=>x.join(' ')),/QA общий совет/);
  for(const [w,h] of [[390,844],[820,1180],[1180,820],[844,390]]){await p.setViewportSize({width:w,height:h});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.getByRole('button',{name:'Ингредиенты',exact:true}).click();await verifyPhoto('.quick-ingredients-scroll .recipe-product-icon img');assert.equal(await p.locator('.quick-ingredients-scroll .recipe-ingredient-row').count(),2);await snap('ingredients-'+w+'x'+h);await p.getByRole('button',{name:'Закрыть ингредиенты'}).click();await p.locator('#dialog').waitFor({state:'hidden'})}
  await p.setViewportSize({width:390,height:844});await p.getByRole('button',{name:'Следующий шаг',exact:true}).click();await p.waitForFunction(()=>currentRun().stepId.endsWith('-1-2'));
  assert.match(await p.locator('.cook-advice').allTextContents().then(x=>x.join(' ')),/QA общий совет/);assert.doesNotMatch(await p.locator('.cook-advice').allTextContents().then(x=>x.join(' ')),/QA совет шага/);await snap('general-advice');
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();await b.close();await new Promise(r=>server.close(r))}
});
