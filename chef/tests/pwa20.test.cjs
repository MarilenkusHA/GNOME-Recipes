'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('../book.js');require('../cooking.js');
const B=globalThis.ChefBook,C=globalThis.ChefCooking;
const remote='https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/main/';
test('explicit ingredient artwork is safe and optional names are compact',()=>{
 assert.equal(B.productIconPath('bell_pepper'),'recipes/product-icons/bell_pepper.webp');
 for(const k of ['../secret','x/y','a\\nb','',null])assert.equal(B.productIconPath(k),null);
 assert.equal(B.optionalName('Сахар (по желанию)'),'Сахар');
 assert.equal(B.optionalIngredient({name:'Сахар',quantity:'по желанию'}),true);
 assert.equal(C.legacyIngredientGroups({ingredients:[{name:'Сахар',quantity:'10 г',optional:true}]})[0].mode,'optional');
});
test('shopping groups comparable amounts without losing source indices or check state',()=>{
 const groups=B.shoppingGroups([{title:'Молоко — 200 мл',checked:true,recipeContribution:'1'},{title:'молоко — 100 мл',checked:false,recipeContribution:'2'},{title:'Молоко — 1 л',checked:false},{title:'Соль — по вкусу',checked:false}]);
 assert.equal(groups.length,2);assert.equal(groups[0].title,'Молоко — 1300 мл');
 assert.deepEqual(groups[0].indices,[0,1,2]);assert.equal(groups[0].partial,true);
});
test('the published catalog and matching resource manifest load from the approved public source',async()=>{
 const root=process.env.CHEF_BOOK_DIR||path.resolve(__dirname,'../..');
 const data=fs.readFileSync(path.join(root,'data.json')),manifest=fs.readFileSync(path.join(root,'recipes/sync-manifest.json'));
 const calls=[],fetcher=async url=>{calls.push(url);return new Response(url===remote+'data.json'?data:url===remote+'recipes/sync-manifest.json'?manifest:Buffer.alloc(0),{status:200})};
 const book=await B.fetchBook(fetcher,'https://test.invalid/GNOME-Recipes/chef/',{bookRoot:remote});
 assert.ok(book.rows.some(r=>r.id===14));assert.equal(book.source,'manifest-verified');assert.ok(book.choiceIcons.includes('bell_pepper'));
 assert.deepEqual(calls,[remote+'data.json',remote+'recipes/sync-manifest.json']);
 await assert.rejects(B.fetchBook(fetcher,'https://test.invalid/chef/',{bookRoot:'https://example.org/'}),/unapproved/);
 await assert.rejects(B.fetchBook(async url=>new Response(url.endsWith('data.json')?data:Buffer.from('{}')),'https://test.invalid/chef/',{bookRoot:remote}));
});
test('optional controls use one frame, explicit icons and shopping state', {skip:!process.env.CHEF_BROWSER,timeout:90000},async()=>{
 const {chromium,webkit}=require('playwright'),driver=process.env.CHEF_BROWSER==='webkit'?webkit:chromium;
 const http=require('node:http'),root=path.resolve(__dirname,'../..'),bookDir=process.env.CHEF_BOOK_DIR||root;
 const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.webmanifest':'application/manifest+json','.ttf':'font/ttf','.mp3':'audio/mpeg'};
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';if(!u.pathname.startsWith(prefix))return res.writeHead(404).end();
  let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';
  const base=rel==='data.json'||rel.startsWith('recipes/')?bookDir:root,file=path.resolve(base,rel);
  if(!file.startsWith(path.resolve(base)+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await driver.launch(process.env.CHEF_CHROMIUM_PATH&&driver===chromium?{executablePath:process.env.CHEF_CHROMIUM_PATH}:{});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const out=path.resolve(root,'.chef-visual/pwa20',process.env.CHEF_BROWSER);fs.mkdirSync(out,{recursive:true});
 const shot=async name=>{await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:path.join(out,name+'.png'),fullPage:true})};
 try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/');
  await page.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&bookState==='fresh');
  for(const [width,height] of [[390,844],[820,1180]]){
   await page.setViewportSize({width,height});await shot('home-'+width);
   await page.evaluate(()=>show('catalog'));await shot('catalog-'+width);
   await page.evaluate(()=>openRecipe(recipes.find(r=>r.id===14)));await page.locator('.recipe-optional-list').waitFor();await shot('recipe-014-'+width);
   await page.evaluate(()=>show('home'));await page.waitForFunction(()=>page==='home');
  }
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>openRecipe(recipes.find(r=>r.id===14)));
  const panel=page.locator('.recipe-optional-list');assert.equal(await panel.count(),1);
  assert.equal(await panel.locator('legend').innerText(),'По желанию');
  const borsch=JSON.parse(fs.readFileSync(path.join(bookDir,'data.json'),'utf8')).find(r=>r.id===14);
  const optional=borsch.ingredientChoices.groups.filter(g=>g.mode==='optional').flatMap(g=>g.options);
  assert.ok(optional.length>0);
  assert.equal(await panel.getByRole('checkbox').count(),optional.length);
  assert.deepEqual(await page.evaluate(()=>[
   methodTitle({id:'kneading',options:[]},{kneadingQuestion:' Чем замесим? '}),
   methodTitle({id:'baking',options:[]},recipes.find(r=>r.id===14)),
   methodTitle({id:'cooking',options:[]},{cookingQuestion:'строка\nстрока'}),
   methodTitle({id:'legacy-route',options:[]},{cookingQuestion:'Куда поставим?'})
  ]),['Чем замесим?',borsch.cookingQuestion,'Где приготовим?','Куда поставим?']);
  assert.match(await panel.locator('img').first().getAttribute('src'),/recipes\/product-icons\/bell_pepper.webp$/);
  await panel.getByRole('checkbox').first().check();await page.getByRole('button',{name:'Добавить продукты в покупки'}).click();
  await page.getByRole('button',{name:'Обновить продукты в покупках'}).waitFor();
  await page.evaluate(()=>show('shopping'));await page.getByRole('button',{name:'Очистить список'}).click();
  await page.getByRole('button',{name:'Очистить',exact:true}).click();
  await page.waitForFunction(()=>read('shopping',[]).length===0);
  for(const [width,height] of [[390,844],[820,1180]]){
   await page.setViewportSize({width,height});await shot('home-'+width);
   await page.evaluate(()=>show('catalog'));await shot('catalog-'+width);
   await page.evaluate(()=>openRecipe(recipes.find(r=>r.id===14)));await page.locator('.recipe-optional-list').waitFor();await shot('recipe-014-'+width);
   await page.evaluate(()=>show('home'));await page.waitForFunction(()=>page==='home');
  }
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>openRecipe(recipes.find(r=>r.id===14)));
  await page.getByRole('button',{name:'Добавить продукты в покупки'}).waitFor();
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();await browser.close();await new Promise(r=>server.close(r))}
});
