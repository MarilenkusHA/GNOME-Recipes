'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('../book.js');require('../cooking.js');require('../storage.js');
const B=globalThis.ChefBook,C=globalThis.ChefCooking,S=globalThis.ChefStore;
const root=path.resolve(__dirname,'../..'),bookDir=process.env.CHEF_BOOK_DIR||root;
test('all published recipes have valid default routes and resumable sessions',()=>{
 const rows=JSON.parse(fs.readFileSync(path.join(bookDir,'data.json'),'utf8'));
 B.validate(rows);for(const r of rows){
  const methods=B.methodSelection(r),choices=B.choiceSelection(r),legacyRoute=C.legacyRoutes(r)[0]?.id??null;
  const route=C.steps(r,methods,legacyRoute);assert.ok(route.length, String(r.id));
  const s=C.newSession(r,{methods,choices,legacyRoute},'a'.repeat(64),require('node:crypto').randomUUID(),Date.now());
  assert.equal(C.validSession(s),true);assert.equal(s.stepId,route[0].id);
  for(const g of B.choiceGroups(r))for(const o of g.options){const sel={...choices,[g.id]:o.id};assert.ok(B.projectIngredients(r,sel).length)}
 }
 for(const id of [1,2,5,11,13,14])assert.ok(rows.some(r=>r.id===id));
});
test('shopping converts mass and volume without mixing qualifiers or losing checks',()=>{
 const groups=B.shoppingGroups([{title:'Молоко — 200 мл',checked:true},{title:'молоко — 1 л',checked:false},{title:'Мука — 1 кг',checked:false},{title:'мука — 200 г',checked:false},{title:'Соль — по вкусу',checked:true}]);
 assert.equal(groups[0].title,'Молоко — 1200 мл');assert.deepEqual(groups[0].indices,[0,1]);assert.equal(groups[0].partial,true);
 assert.equal(groups[1].title,'Мука — 1,2 кг');assert.equal(groups.length,3);
});
test('personal recipe and private note storage validates input',()=>{
 const r={id:1000000001,personal:true,title:'Тест',basePortions:2,ingredients:[{name:'Молоко',quantity:'200 мл'}],stepGroups:[{steps:[{id:'p1',text:'Смешать'}]}]};
 assert.ok(S.valid('personal-recipes',[r]));assert.equal(S.valid('personal-recipes',[{...r,id:1}]),false);
 assert.ok(S.valid('recipe-note:family-123e4567-e89b-12d3-a456-426614174000','Текст'));
 assert.equal(S.valid('notification-settings',{timers:'yes'}),false);
});
test('responsive routes, plan, personal recipes and cooking in browser',{skip:!process.env.CHEF_BROWSER,timeout:240000},async()=>{
 const {chromium,webkit}=require('playwright'),driver=process.env.CHEF_BROWSER==='webkit'?webkit:chromium,http=require('node:http');
 const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.webmanifest':'application/manifest+json','.ttf':'font/ttf','.mp3':'audio/mpeg'};
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';if(!u.pathname.startsWith(prefix))return res.writeHead(404).end();
  let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';
  const base=rel==='data.json'||rel.startsWith('recipes/')?bookDir:root,file=path.resolve(base,rel);
  if(!file.startsWith(path.resolve(base)+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await driver.launch(),ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));const out=path.join(root,'.chef-visual/pwa21',process.env.CHEF_BROWSER);fs.mkdirSync(out,{recursive:true});
 const shot=async n=>{await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:path.join(out,n+'.png'),fullPage:true})};
 const go=async p=>{await page.evaluate(p=>show(p),p);await page.waitForFunction(p=>page===p,p)};
 const close=async()=>{await page.locator('#dialog').getByRole('button',{name:'Закрыть',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('#dialog').open)};
 try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/');
  await page.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&bookState==='fresh');
  for(const [w,h] of [[375,667],[390,844],[393,852],[430,932],[768,1024],[820,1180],[1024,1366]]){
   for(const [width,height] of [[w,h],[h,w]]){
    await page.setViewportSize({width,height});
    for(const route of ['home','catalog','plan','shopping','timers','cooking','favorites','family']){
     await go(route);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route+' '+width+'x'+height);await page.waitForTimeout(300);
    }
   }
  }
  await page.setViewportSize({width:390,height:844});
  for(const route of ['home','catalog','plan','shopping','timers','cooking','favorites','family']){await go(route);await shot(route)}
  await page.getByRole('button',{name:'Создать личный рецепт'}).click();await shot('personal-editor');
  await page.getByLabel('Название',{exact:true}).fill('Проверочный рецепт');
  await page.getByLabel('Продукт 1',{exact:true}).fill('Молоко');await page.getByLabel('Количество и единица 1').fill('200 мл');
  await page.getByLabel('Описание шага 1').fill('Смешать');await page.getByRole('button',{name:'Добавить шаг'}).click();await page.getByLabel('Описание шага 2').fill('Нагреть');
  await page.getByRole('button',{name:'Сохранить',exact:true}).click();
  await page.waitForFunction(()=>read('personal-recipes',[]).length===1);
  await page.getByRole('button',{name:'Личные рецепты',exact:true}).click();
  await page.getByRole('button',{name:'Открыть',exact:true}).click();
  await page.getByRole('button',{name:'Начать готовить'}).click();await shot('method-dialog');
  await page.getByRole('button',{name:'К первому шагу'}).click();
  await page.getByRole('button',{name:'Ингредиенты',exact:true}).click();await shot('quick-ingredients');await page.getByRole('button',{name:'Закрыть ингредиенты'}).click();await page.waitForFunction(()=>!document.querySelector('#dialog').open);
  await page.getByRole('button',{name:'Следующий шаг'}).click();
  await page.getByRole('button',{name:'Завершить готовку'}).waitFor();
  await go('plan');await page.evaluate(()=>addPlan(recipes.find(r=>r.id===14)));
  await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.waitForFunction(()=>read('plan',[]).length===1);
  await go('plan');await page.locator('.plan-entry-menu summary').first().click();await page.getByRole('button',{name:'Изменить',exact:true}).click();await shot('plan-edit');
  await page.getByLabel('Количество порций').fill('4');await page.getByRole('button',{name:'Сохранить',exact:true}).click();
  await page.waitForFunction(()=>read('plan',[])[0].portions===4);
  await go('plan');await page.getByRole('button',{name:'Покупки на неделю'}).click();await shot('plan-shopping');
  await page.getByRole('button',{name:'Обновить покупки'}).click();await page.waitForFunction(()=>read('shopping',[]).some(x=>x.planContribution));
  await page.reload();await page.waitForFunction(()=>ready&&!syncing);assert.equal(await page.evaluate(()=>read('personal-recipes',[]).length),1);
  await go('catalog');await page.getByRole('button',{name:'Фильтры рецептов'}).click();await shot('catalog-filters');await close();
  await page.evaluate(()=>openRecipe(recipes.find(r=>r.id===14)));await page.locator('.recipe-optional-list').waitFor();await shot('recipe-014');
  await page.getByRole('button',{name:'Начать готовить'}).click();await shot('recipe-method-014');await close();
  await go('timers');await page.getByRole('button',{name:'Новый таймер'}).click();await shot('timer-dialog');await page.getByRole('button',{name:'Запустить',exact:true}).click();
  await page.getByRole('button',{name:'Пауза'}).first().click();await page.getByRole('button',{name:'Продолжить'}).first().click();
  await page.reload();await page.waitForFunction(()=>ready&&!syncing);assert.deepEqual(errors,[]);
 }finally{await ctx.close();await browser.close();await new Promise(r=>server.close(r))}
});

