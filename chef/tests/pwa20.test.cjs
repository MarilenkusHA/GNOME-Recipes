'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','pwa20',engine);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg'};
const TECH=/\b(?:TEST|DEBUG|DEV|QA|PWA|Android|GitHub|Supabase|API|RPC|HTTP|JSON|UUID|SHA|commit|branch|manifest|IndexedDB|localStorage)\b|манифест|структур(?:а|ы|ный)|снимок|оболочк|к[эе]ш|сервер|токен|сессия|идентификатор|заглушк|следующий этап|ошибка сервера/i;

async function startServer(){
 const state={photo:null};
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1'),prefix='/GNOME-Recipes/';
  if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}
  let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';
  const file=path.resolve(root,rel);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}
  let body=fs.readFileSync(file);
  if(rel==='recipes/photos/011.webp'&&state.photo)body=state.photo;
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':rel.endsWith('.webp')?'no-cache':'no-cache','Content-Security-Policy':"connect-src 'self'"});
  res.end(body);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {server,url:'http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/',setPhoto:value=>state.photo=value};
}
const waitReady=p=>p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh');
function assertNoTechnical(text,label){assert.doesNotMatch(text,TECH,label)}

test(engine+' PWA-20 routes, fourteen recipes, compact optional block, shopping status and step controls',{timeout:180000},async()=>{
 fs.mkdirSync(out,{recursive:true});
 const {server,url}=await startServer(),b=await driver.launch({headless:true}),ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'}),p=await ctx.newPage(),errors=[],external=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('request',req=>{if(/^https?:/.test(req.url())&&!req.url().startsWith(new URL(url).origin))external.push(req.url())});
 const snap=async name=>{await p.evaluate(async()=>{await document.fonts.ready;for(const i of document.images)i.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});await p.screenshot({path:path.join(out,name+'.png'),fullPage:true,animations:'disabled'})};
 const text=async label=>assertNoTechnical(await p.locator('body').innerText(),label);
 try{
  await p.goto(url+'#/home');await waitReady(p);
  assert.equal(await p.evaluate(()=>recipes.length),14);
  assert.equal(await p.evaluate(()=>store.book.source),'manifest-verified');
  assert.ok(await p.evaluate(()=>Object.keys(store.book.iconRules||{}).length>=20));
  assert.equal(await p.locator('.home-timers').count(),0);
  await text('home');
  await snap('home-390x844');
  await p.locator('nav [data-page=catalog]').click();await p.locator('.catalog-card').first().waitFor();
  assert.equal(await p.locator('.catalog-card').count(),14);
  await text('catalog');
  await snap('catalog-390x844');
  const ids=[];
  for(let id=1;id<=14;id++){
   await p.evaluate(id=>openRecipe(recipes.find(recipe=>recipe.id===id)),id);
   await p.locator('.recipe-title').waitFor();
   assert.equal(await p.evaluate(id=>String(activeRecipe?.id)===String(id),id),true,'recipe '+id);
   assert.ok(await p.locator('.recipe-ingredient-row,.recipe-optional-row').count()>0,'ingredients '+id);
   assert.ok(await p.locator('.recipe-timeline-row,.recipe-full-details').count()>0,'steps '+id);
   await text('recipe '+id);
   ids.push(id);
  }
  assert.deepEqual(ids,Array.from({length:14},(_,i)=>i+1));
  await p.evaluate(()=>openRecipe(recipes.find(recipe=>recipe.id===14)));await p.locator('.recipe-title').waitFor();
  assert.equal(await p.locator('.recipe-optional-block').count(),1);
  const optionalLegend=p.locator('.recipe-optional-block>legend');
  assert.equal((await optionalLegend.textContent()).trim(),'По желанию');
  assert.ok((await optionalLegend.boundingBox()).height>0,'optional heading must be visible');
  const optionalCount=await p.evaluate(()=>recipes.find(recipe=>recipe.id===14).ingredientChoices.groups.filter(group=>group.mode==='optional').reduce((total,group)=>total+group.options.length,0));
  assert.ok(optionalCount>=5);assert.equal(await p.locator('.recipe-optional-row').count(),optionalCount);
  assert.doesNotMatch((await p.locator('.recipe-optional-row').allTextContents()).join(' ').toLowerCase(),/по желанию/);
  const optionalGeometry=await p.locator('.recipe-optional-block').evaluate(block=>{
   const style=getComputedStyle(block),rows=[...block.querySelectorAll('.recipe-optional-row')];
   return {tag:block.tagName,border:style.borderTopStyle,nested:block.querySelectorAll('fieldset,section,.panel,.card').length,
    legends:block.querySelectorAll('legend').length,rowBorders:rows.map(row=>getComputedStyle(row).borderTopStyle),
    rows:rows.map(row=>{const box=row.getBoundingClientRect(),input=row.querySelector('input').getBoundingClientRect(),icon=row.querySelector('.recipe-product-icon').getBoundingClientRect(),name=row.querySelector('.recipe-product-name').getBoundingClientRect(),amount=row.querySelector('.recipe-amount').getBoundingClientRect();return {inputRight:input.right,iconLeft:icon.left,iconRight:icon.right,nameLeft:name.left,amountRight:amount.right,rowRight:box.right,inputWidth:input.width,iconWidth:icon.width}})};
  });
  assert.equal(optionalGeometry.tag,'FIELDSET');assert.equal(optionalGeometry.border,'solid');assert.equal(optionalGeometry.nested,0);assert.equal(optionalGeometry.legends,1);assert.ok(optionalGeometry.rowBorders.every(x=>x==='none'||x==='0px none'));
  for(const row of optionalGeometry.rows){assert.ok(row.inputRight<=row.iconLeft+1);assert.ok(row.iconRight<=row.nameLeft+1);assert.ok(row.amountRight<=row.rowRight+1);assert.ok(Math.abs(row.iconWidth-row.inputWidth)<=4)}
  const pepper=p.getByRole('checkbox',{name:/Красный сладкий перец/});
  const pepperIcon=await p.locator('.recipe-optional-row').filter({hasText:'Красный сладкий перец'}).locator('img').getAttribute('src');
  assert.match(pepperIcon,/\/recipes\/product-icons\/bell_pepper\.webp$/);
  await pepper.check();
  await p.getByRole('button',{name:'Добавить продукты в покупки',exact:true}).click();
  await p.waitForFunction(()=>read('shopping',[]).some(row=>row.name==='Красный сладкий перец'));
  await p.getByRole('button',{name:'Обновить продукты в покупках',exact:true}).waitFor();
  await p.evaluate(async()=>{await addShopping(recipes.find(recipe=>recipe.id===1),null)});
  await p.evaluate(()=>show('shopping'));await p.getByRole('heading',{name:'Список покупок',exact:true}).waitFor();
  await text('shopping');
  const carrot=await p.locator('.shopping-line').filter({hasText:'Морковь'}).allTextContents();
  assert.equal(carrot.length,1);assert.match(carrot[0],/1 шт\./);assert.match(carrot[0],/150 г/);
  const salt=await p.locator('.shopping-line').filter({hasText:'Соль'}).allTextContents();assert.equal(salt.length,1);assert.match(salt[0],/\+/);
  assert.equal(await p.locator('.shopping-line').filter({hasText:'Уксус 9%'}).count(),0);
  await p.getByRole('button',{name:'Очистить весь список покупок',exact:true}).click();await p.locator('dialog[open]').getByRole('button',{name:'Очистить',exact:true}).click();
  await p.getByText('Список покупок пуст. Добавьте продукты из рецепта.',{exact:true}).waitFor();
  await p.evaluate(()=>openRecipe(recipes.find(recipe=>recipe.id===14)));await p.locator('.recipe-title').waitFor();
  await p.getByRole('button',{name:'Добавить продукты в покупки',exact:true}).waitFor();
  assert.equal(await p.evaluate(()=>recipes.find(recipe=>recipe.id===10).methodGroups?.length||0),0);
  await p.evaluate(()=>openRecipe(recipes.find(recipe=>recipe.id===10)));await p.locator('.recipe-title').waitFor();
  await p.getByRole('button',{name:'Начать готовить',exact:true}).click();await p.waitForFunction(()=>page==='cookRun'&&currentRun()?.recipe.id===10);
  assert.equal(await p.locator('#dialog').evaluate(x=>x.open),false);
  assert.equal(await p.evaluate(()=>methodTitle({id:'baking',options:[]},{cookingQuestion:'В чём будем запекать?'})),'В чём будем запекать?');
  await p.evaluate(()=>openRecipe(recipes.find(recipe=>recipe.id===4)));await p.locator('.recipe-title').waitFor();
  await p.getByRole('button',{name:'Начать готовить',exact:true}).click();await p.locator('.method-dialog').waitFor();
  assert.equal(await p.locator('.method-legend').innerText(),'Где приготовим?');
  await p.getByRole('button',{name:'Закрыть',exact:true}).click();await p.locator('#dialog').waitFor({state:'hidden'});
  await p.setViewportSize({width:390,height:420});
  await p.evaluate(()=>openRecipe(recipes.find(recipe=>recipe.id===14)));await p.locator('.recipe-title').waitFor();
  await p.getByRole('button',{name:'Начать готовить',exact:true}).click();await p.getByRole('button',{name:'К первому шагу',exact:true}).click();
  await p.waitForFunction(()=>page==='cookRun'&&currentRun()?.recipe.id===14);
  await p.locator('.cook-reading-cancel').waitFor();
  const scrolled=await p.evaluate(()=>document.documentElement.scrollHeight>innerHeight+30);assert.equal(scrolled,true,'recipe step must be scrollable');
  await p.evaluate(()=>window.scrollTo({top:0,left:0,behavior:'instant'}));await p.waitForFunction(()=>scrollY===0&&Number(getComputedStyle(document.querySelector('.cook-reading-footer')).opacity)<.6);
  const topOpacity=Number(await p.locator('.cook-reading-footer').evaluate(x=>getComputedStyle(x).opacity));
  const topScroll=await p.evaluate(()=>scrollY);
  await p.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,left:0,behavior:'instant'}));await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.cook-reading-footer')).opacity)>.95);
  const bottomOpacity=Number(await p.locator('.cook-reading-footer').evaluate(x=>getComputedStyle(x).opacity));
  const metrics=await p.evaluate(()=>({innerHeight,scrollY,scrollHeight:document.documentElement.scrollHeight,bodyScrollHeight:document.body.scrollHeight,footerStyle:document.querySelector('.cook-reading-footer')?.style.opacity}));
  assert.ok(topOpacity<.75,JSON.stringify({topOpacity,topScroll,bottomOpacity,...metrics}));assert.ok(bottomOpacity>.95,JSON.stringify({topOpacity,topScroll,bottomOpacity,...metrics}));
  await snap('cooking-390x420');
  await p.setViewportSize({width:390,height:844});
  await p.evaluate(()=>show('family'));await p.getByRole('heading',{name:'Профиль',exact:true}).waitFor();
  await p.getByText('Гостевой режим',{exact:true}).waitFor();
  assert.ok(await p.locator('.profile-shortcut-grid button').count()>=5);
  await p.locator('.profile-settings>summary').click();
  assert.match(await p.locator('.profile-version').innerText(),/версия 1\.0/i);
  await p.locator('.profile-settings select').selectOption('110');
  await p.waitForFunction(()=>document.documentElement.style.fontSize==='110%');
  await p.evaluate(async()=>{await saveSettings({fontScale:100});applySettings()});
  await p.locator('.profile-settings>summary').click();await text('profile settings');
  assert.doesNotMatch(await p.evaluate(()=>humanError(new Error('Supabase API HTTP 503 for test@example.invalid'))),TECH);
  assert.doesNotMatch(await p.evaluate(()=>sanitizeDiagnostic('Bearer secret-token test@example.invalid https://example.invalid/x')),/secret-token|test@example\.invalid|https:\/\//);
  await text('profile');
  await p.evaluate(()=>{const meta=document.createElement('meta');meta.name='chef-family-qa-key';meta.content='synthetic-local-only';document.head.append(meta);familyPage()});
  await p.getByRole('button',{name:'Вход',exact:true}).waitFor();await text('profile guest auth choices');
  await p.getByRole('button',{name:'Вход',exact:true}).click();await p.locator('input[type=email]').waitFor();await text('profile login form');
  await p.locator('main').getByRole('button',{name:'Назад',exact:true}).click();await p.getByRole('button',{name:'Регистрация',exact:true}).click();await p.getByLabel('Ваше имя',{exact:true}).waitFor();await text('profile registration form');
  await p.locator('main').getByRole('button',{name:'Назад',exact:true}).click();
  await p.evaluate(()=>show('plan'));await p.getByRole('heading',{name:'План питания',exact:true}).waitFor();await text('plan');
  await p.evaluate(()=>show('pantry'));await p.getByRole('heading',{name:'Продукты дома',exact:true}).waitFor();await text('pantry');assert.equal(await p.locator('nav [data-page=home]').getAttribute('aria-current'),'page');
  await p.evaluate(()=>show('calculator'));await p.getByRole('heading',{name:'Калькулятор рецептов',exact:true}).waitFor();await text('calculator');assert.equal(await p.locator('nav [data-page=catalog]').getAttribute('aria-current'),'page');
  await p.evaluate(()=>show('favorites'));await p.getByRole('heading',{name:'Любимые рецепты',exact:true}).waitFor();await text('favorites');
  await p.evaluate(()=>show('timers'));await p.getByRole('heading',{name:'Готовим',exact:true}).waitFor();await text('timers');
  for(const [w,h] of [[320,568],[390,844],[844,390],[820,1180],[1180,820]]){
   await p.setViewportSize({width:w,height:h});
   for(const route of ['home','catalog','family','shopping']){
    await p.evaluate(route=>show(route),route);await p.waitForTimeout(30);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route+' '+w+'x'+h);
    const nav=await p.locator('nav').boundingBox();assert.ok(nav.y+nav.height<=h+1,'nav '+w+'x'+h);
   }
  }
  await p.setViewportSize({width:390,height:844});await p.evaluate(()=>openRecipe(recipes.find(recipe=>recipe.id===14)));await p.locator('.recipe-title').waitFor();await snap('recipe-014-390x844');
  await p.setViewportSize({width:820,height:1180});await snap('recipe-014-820x1180');
  await p.setViewportSize({width:390,height:844});await p.evaluate(()=>show('family'));await snap('profile-390x844');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{await ctx.close();await b.close();await new Promise(resolve=>server.close(resolve))}
});

test(engine+' PWA-20 conditional instructions, freshest public images, offline book and iPhone viewports',{timeout:180000},async()=>{
 fs.mkdirSync(out,{recursive:true});
 const stand=await startServer(),{server,url}=stand,b=await driver.launch({headless:true}),ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'}),p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const fixture={
  id:9042,title:'Проверка условного рецепта',category:'Выпечка',cookingTime:'20 мин',yieldLabel:'2 порции',basePortions:2,
  ingredients:[{name:'Соль',quantity:'2 г',group:'Основное'}],
  ingredientChoices:{version:1,recipeId:9042,groups:[{id:'herbs',mode:'optional',default:null,options:[{id:'dill',productId:'dill',iconKey:'dill',name:'Укроп',quantity:'5 г',group:'Основное',shopping:true}]}]},
  conditionalInstructions:{version:1,recipeId:9042,safeBase:true,steps:[{stepId:'9042-1',groups:['herbs'],branches:[
   {when:{herbs:null},overview:'Смешать основу',text:'Добавьте основу в миску.',tip:null},
   {when:{herbs:'dill'},overview:'Смешать с укропом',text:'Добавьте укроп в миску.',tip:'Порвите укроп руками.'}
  ]}]},
  stepGroups:[{title:'Приготовление',alternative:false,steps:[{id:'9042-1',title:'Смешать',text:'Смешайте основу.',timers:[]}]}]
 };
 try{
  await p.goto(url+'#/home');await waitReady(p);
  await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await p.waitForFunction(()=>!!navigator.serviceWorker.controller);await waitReady(p);
  const cacheKeys=await p.evaluate(()=>caches.keys());assert.ok(cacheKeys.includes('gnome-chef-pwa-shell-v63'));
  await p.evaluate(recipe=>{recipes.push(recipe);openRecipe(recipe)},fixture);await p.locator('.recipe-title').waitFor();
  assert.match(await p.locator('.recipe-timeline-row').first().innerText(),/Смешать основу/);
  await p.getByRole('checkbox',{name:/Укроп/}).check();
  await p.waitForFunction(()=>document.querySelector('.recipe-timeline-row')?.textContent.includes('Смешать с укропом'));
  await p.getByRole('button',{name:'Начать готовить',exact:true}).click();await p.waitForFunction(()=>page==='cookRun'&&currentRun()?.recipe.id===9042);
  assert.match(await p.locator('.cook-reading-instruction').innerText(),/Смешайте основу\./);assert.match(await p.locator('.cook-reading-instruction').innerText(),/Добавьте укроп в миску\./);
  assert.match(await p.locator('.cook-advice').allTextContents().then(x=>x.join(' ')),/Порвите укроп руками/);
  assert.deepEqual(await p.evaluate(()=>currentRun().settings.choices),{herbs:'dill'});
  await p.reload({waitUntil:'domcontentloaded'});await waitReady(p);await p.waitForFunction(()=>!!currentRun()&&currentRun().stepId==='9042-1');
  assert.match(await p.locator('.cook-reading-instruction').innerText(),/Добавьте укроп в миску\./);
  for(const [w,h] of [[390,844],[844,390],[820,1180],[1180,820]]){
   await p.setViewportSize({width:w,height:h});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),w+'x'+h);
   for(const selector of ['.cook-voice','.quick-ingredients-trigger','.cook-reading-footer'])if(await p.locator(selector).count()){const box=await p.locator(selector).first().boundingBox();assert.ok(box.x>=-1&&box.x+box.width<=w+1,selector+' '+w+'x'+h)}
  }
  await p.setViewportSize({width:390,height:844});
  const original=fs.readFileSync(path.join(root,'recipes/photos/011.webp')),updated=fs.readFileSync(path.join(root,'recipes/photos/012.webp'));
  await p.evaluate(()=>openRecipe(recipes.find(recipe=>recipe.id===11)));await p.locator('.recipe-title').waitFor();
  await p.evaluate(async()=>{for(const image of document.images){image.loading='eager';if(!image.complete)await new Promise(resolve=>{image.onload=image.onerror=resolve})}});
  const cachedBefore=await p.evaluate(async()=>Array.from(new Uint8Array(await (await (await caches.open('gnome-chef-pwa-public-v63')).match(location.href.replace(/chef\/.*$/,'recipes/photos/011.webp'))).arrayBuffer())));
  assert.deepEqual(Buffer.from(cachedBefore),original);
  stand.setPhoto(updated);
  const fresh=await ctx.newPage();await fresh.goto(url+'#/recipe/11');await waitReady(fresh);await fresh.locator('.recipe-title').waitFor();
  await fresh.evaluate(async()=>{for(const image of document.images){image.loading='eager';if(!image.complete)await new Promise(resolve=>{image.onload=image.onerror=resolve})}});
  await fresh.waitForFunction(async()=>{const response=await (await caches.open('gnome-chef-pwa-public-v63')).match(location.href.replace(/chef\/.*$/,'recipes/photos/011.webp'));if(!response)return false;const bytes=new Uint8Array(await response.arrayBuffer());return bytes.length>0});
  const cachedAfter=Buffer.from(await fresh.evaluate(async()=>Array.from(new Uint8Array(await (await (await caches.open('gnome-chef-pwa-public-v63')).match(location.href.replace(/chef\/.*$/,'recipes/photos/011.webp'))).arrayBuffer()))));
  assert.deepEqual(cachedAfter,updated);
  await ctx.setOffline(true);await fresh.reload({waitUntil:'domcontentloaded'});await fresh.locator('.recipe-title').waitFor();
  await fresh.waitForFunction(()=>bookState==='failed'&&!syncing||bookState==='fresh');assert.equal(await fresh.locator('.placeholder').count(),0);
  await ctx.setOffline(false);await fresh.close();
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();await b.close();await new Promise(resolve=>server.close(resolve))}
});
