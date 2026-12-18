'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const P=require('../personal-recipe.js'),B=require('../book.js'),C=require('../cooking.js'),S=require('../storage.js');
const form=()=>({title:'Суп',category:'Супы',difficulty:'Легко',portions:'4',minutes:'45',cover:'',note:'Совет автора',
 ingredients:Array.from({length:5},(_,i)=>({name:'Продукт '+i,quantity:(i+1)+' г'})),
 steps:Array.from({length:3},(_,i)=>({title:'Шаг '+(i+1),text:'Описание '+i,minutes:i<2?'5':'',photo:''}))});
test('personal recipe edits retain photos, timers, unknown fields and stable step IDs',()=>{
 const f=form(),photo='data:image/jpeg;base64,AAAA';f.cover=photo;f.steps.forEach(s=>s.photo=photo);
 const first=P.build(null,1000000001,f);B.validateRecipe(first);assert.ok(S.valid('personal-recipes',[first]));
 first.extra='keep';first.stepGroups[0].steps[0].extra='step keep';
 const edit={...f,minutesChanged:false,steps:first.stepGroups[0].steps.map(s=>({original:s,title:s.title,text:s.text,photo:s.userPhoto,minutes:s.timers[0]?String(s.timers[0].minSeconds/60):''}))};
 edit.steps=P.move(edit.steps,0,1);const next=P.build(first,first.id,edit);
 assert.equal(next.extra,'keep');assert.equal(next.userPhoto,photo);assert.equal(next.stepGroups[0].steps[1].extra,'step keep');
 assert.equal(next.stepGroups[0].steps[1].id,first.stepGroups[0].steps[0].id);
 assert.deepEqual(next.stepGroups[0].steps[1].timers,first.stepGroups[0].steps[0].timers);
 assert.equal(next.notes[0].text,'Совет автора');assert.equal(P.photo('data:image/svg+xml;base64,AAAA'),false);
 assert.equal(S.valid('personal-recipes',[{...first,userPhoto:'javascript:alert(1)'}]),false);
 assert.throws(()=>P.build(null,1000000001,{...f,steps:[{text:'',title:'',minutes:''}]}));
 const session=C.newSession(next,{methods:{},choices:{},legacyProducts:{},equipment:[]},'a'.repeat(64),require('node:crypto').randomUUID(),Date.now());
 assert.ok(C.validSession(session));assert.equal(C.steps(next,{},null).length,3);
});
test('editor create edit cook and restore with local photos',{skip:!process.env.CHEF_BROWSER,timeout:180000},async()=>{
 const {chromium,webkit}=require('playwright'),driver=process.env.CHEF_BROWSER==='webkit'?webkit:chromium,http=require('node:http');
 const root=path.resolve(__dirname,'../..'),bookDir=process.env.CHEF_BOOK_DIR||root;
 const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.webmanifest':'application/manifest+json','.ttf':'font/ttf','.mp3':'audio/mpeg'};
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';if(!u.pathname.startsWith(prefix))return res.writeHead(404).end();
  let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';
  const base=rel==='data.json'||rel.startsWith('recipes/')?bookDir:root,file=path.resolve(base,rel);
  if(!file.startsWith(path.resolve(base)+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await driver.launch(),ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const out=path.join(root,'.chef-visual/pwa22',process.env.CHEF_BROWSER);fs.mkdirSync(out,{recursive:true});
 const shot=async n=>page.screenshot({path:path.join(out,n+'.png')});
 const button=n=>page.getByRole('button',{name:n,exact:true});
 const photo=async n=>{
  const section=page.locator('.personal-photo').filter({has:page.getByText(n,{exact:true})});
  const chooser=page.waitForEvent('filechooser');await section.getByRole('button',{name:'Из галереи'}).click();
  await (await chooser).setFiles(path.join(root,'chef/art/header-home.webp'));
  await section.locator('img').waitFor();
 };
 const label=(n,v)=>page.getByLabel(n,{exact:true}).fill(v);
 try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/');
  await page.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&bookState==='fresh');
  await page.evaluate(()=>show('family'));await button('Создать личный рецепт').click();
  await label('Название','Суп проверки');await label('Категория','Супы');await label('Сложность','Легко');
  await label('Количество порций','4');await label('Время приготовления, мин','45');
  await photo('Главная фотография');
  for(let i=1;i<=5;i++){if(i>1)await button('Добавить ингредиент').click();await label('Продукт '+i,'Продукт '+i);await label('Количество и единица '+i,i*100+' г')}
  for(let i=1;i<=3;i++){
   if(i>1)await button('Добавить шаг').click();
   await label('Название шага '+i,'Этап '+i);await label('Описание шага '+i,'Описание этапа '+i);
   await photo('Фотография шага '+i);if(i<3)await label('Таймер шага '+i+', мин',String(i*5));
  }
  await label('Заметки и советы','Подавать горячим');
  await page.locator('.personal-step').first().scrollIntoViewIfNeeded();await shot('editor-step');
  await button('Сохранить').click();await page.waitForFunction(()=>read('personal-recipes',[]).length===1);
  await button('Личные рецепты').click();await button('Открыть').click();await page.getByText('Суп проверки',{exact:true}).first().waitFor();await shot('recipe');
  await button('Изменить рецепт').click();assert.equal(await page.locator('.personal-preview img').count(),4);
  const cover=page.locator('.personal-photo').filter({has:page.getByText('Главная фотография',{exact:true})});
  await cover.getByRole('button',{name:'Удалить фото'}).click();await photo('Главная фотография');
  await page.locator('.personal-step').first().getByRole('button',{name:'Ниже'}).click();
  await page.locator('.personal-step').nth(1).getByRole('button',{name:'Выше'}).click();
  await button('Добавить ингредиент').click();await button('Удалить ингредиент 6').click();
  await button('Добавить шаг').click();await page.locator('.personal-step').last().getByRole('button',{name:'Удалить шаг'}).click();
  await label('Название','Суп проверки 2');await button('Сохранить').click();
  await page.waitForFunction(()=>read('personal-recipes',[])[0].title==='Суп проверки 2');
  await button('Начать готовить').click();await button('К первому шагу').click();
  await page.locator('.cook-photo > img').waitFor();await button('Запустить · Этап 1').click();
  await page.getByRole('button',{name:'Пауза',exact:true}).waitFor();await shot('cooking');
  await page.reload();await page.waitForFunction(()=>ready&&!syncing);
  assert.equal(await page.evaluate(()=>read('personal-recipes',[])[0].stepGroups[0].steps.filter(s=>s.userPhoto).length),3);
  assert.ok(await page.evaluate(()=>cookState.sessions.length>0&&cookState.timers.length>0));
  await page.evaluate(()=>openRecipe(personalRecipes()[0]));await button('Добавить продукты в покупки').click();
  await page.waitForFunction(()=>read('shopping',[]).length===5);
  await page.getByRole('button',{name:'В избранное'}).click();await page.waitForFunction(()=>read('favorites',[]).length===1);
  await button('В план').click();await button('Сохранить').click();await page.waitForFunction(()=>read('plan',[]).length===1);
  await page.evaluate(()=>openRecipe(personalRecipes()[0]));await button('Продолжить готовить').click();
  await button('Остановить таймер Этап 1').click();await button('Следующий шаг').click();
  await button('Запустить · Этап 2').click();await button('Остановить таймер Этап 2').click();
  await button('Следующий шаг').click();await button('Завершить готовку').click();
  await page.locator('#dialog').getByRole('button',{name:'Завершить',exact:true}).click();
  await page.waitForFunction(()=>page==='cookingDone'&&cookState.sessions.length===0);
  assert.ok(await page.getByRole('heading',{name:'Готово!',exact:true}).isVisible());
  await page.evaluate(()=>show('family'));await button('Личные рецепты').click();await button('Удалить').click();
  await page.locator('#dialog').getByRole('button',{name:'Удалить',exact:true}).click();
  await page.waitForFunction(()=>read('personal-recipes',[]).length===0);
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();await browser.close();await new Promise(r=>server.close(r))}
});
