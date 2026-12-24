'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'chromium';
const before=process.env.CHEF_CAPTURE_PHASE==='before',baseline=process.env.CHEF_BASELINE_DIR;
if(before&&!baseline)throw Error('Missing isolated baseline directory');
const sizes=[[375,667],[390,844],[430,932],[820,1180],[1024,1366]];
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg','.webmanifest':'application/manifest+json'};
test('PWA-26 cooking and profile visual parity '+engine,{timeout:360000},async t=>{
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1'),prefix='/GNOME-Recipes/';
  if(!u.pathname.startsWith(prefix))return res.writeHead(404).end();
  let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';if(!rel)rel='index.html';
  const book=process.env.CHEF_BOOK_DIR,base=book&&(rel==='data.json'||rel.startsWith('recipes/'))?book:before&&rel.startsWith('chef/')?baseline:root,file=path.resolve(base,rel);
  if(!file.startsWith(base+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r)}));
 const browser=await (engine==='webkit'?webkit:chromium).launch({});t.after(()=>browser.close());
 const out=path.join(root,'.chef-visual','pwa26',engine,before?'before':'after');fs.mkdirSync(out,{recursive:true});const metrics=[];
 for(const [width,height] of sizes){
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(15000);
  await p.goto('http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/');
  await p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&bookState==='fresh'&&photoLoaded);
  await p.waitForFunction(()=>!document.querySelector('#status').classList.contains('visible'));
  const dir=path.join(out,width+'x'+height);fs.mkdirSync(dir,{recursive:true});
  async function shot(name){
   await p.evaluate(async()=>{for(const img of document.images)img.loading='eager';await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))});
   const m=await p.evaluate(()=>{
    const box=e=>{if(!e)return null;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {width:Math.round(r.width),height:Math.round(r.height),font:s.fontSize,line:s.lineHeight,radius:s.borderRadius,color:s.color,background:s.backgroundColor,columns:s.gridTemplateColumns}};
    return {viewport:[innerWidth,innerHeight],scrollWidth:document.documentElement.scrollWidth,dialog:box(document.querySelector('dialog[open]')),method:box(document.querySelector('.method-option')),photo:box(document.querySelector('.cook-reading-photo')),bar:box(document.querySelector('.cook-reading-bar')),advice:box(document.querySelector('.cook-advice')),footer:box(document.querySelector('.cook-reading-footer')),timer:box(document.querySelector('.timer-page-card,.cook-timer-card')),profile:box(document.querySelector('.profile-intro,.profile-recipes')),editor:box(document.querySelector('.personal-editor')),nav:box(document.querySelector('nav'))};
   });
   assert.ok(m.scrollWidth<=width,name+' overflow at '+width);
   if(!before){const wrapped=await p.locator('.timer-page-heading .section-heading,.profile-heading .section-heading').evaluateAll(es=>es.some(e=>{const s=getComputedStyle(e);return e.getBoundingClientRect().height>parseFloat(s.lineHeight)*1.5}));assert.equal(wrapped,false,name+' wrapped title')}assert.deepEqual(errors,[]);
   if(!before&&m.dialog)assert.ok(m.dialog.width<=width+1&&m.dialog.height<=height+1,name+' dialog bounds');
   metrics.push({width,height,screen:name,...m});await p.screenshot({path:path.join(dir,name+'.png'),fullPage:!name.includes('dialog')&&!name.includes('modal'),animations:'disabled'});
  }
  async function close(){await p.locator('#dialog-close').click();await p.locator('#dialog').waitFor({state:'hidden'})}
  async function aboveNav(selector){
   await p.waitForFunction(()=>Number.parseFloat(document.documentElement.style.getPropertyValue("--nav-space"))===Math.ceil(document.querySelector("nav").getBoundingClientRect().height));
   await p.evaluate(async()=>{await document.fonts.ready;scrollTo(0,document.documentElement.scrollHeight);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
   const g=await p.locator(selector).evaluate(x=>{const b=x.getBoundingClientRect(),nav=document.querySelector('nav').getBoundingClientRect(),hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {scrollY,sh:document.documentElement.scrollHeight,main:document.querySelector('main').getBoundingClientRect().bottom,padding:getComputedStyle(document.querySelector('main')).paddingBottom,space:getComputedStyle(document.documentElement).getPropertyValue('--nav-space'),top:b.top,bottom:b.bottom,navTop:nav.top,hit:x===hit||x.contains(hit)}});
   assert.ok(g.top>=0&&g.bottom<g.navTop&&g.hit,JSON.stringify({width,height,selector,...g}))
  }
  if(!before){
   assert.deepEqual(await p.locator('.home-actions button>span').allTextContents(),['Таймеры','Список покупок','Продукты дома','Калькулятор']);
   await p.getByRole('button',{name:'Продукты дома',exact:true}).click();
   await p.getByRole('heading',{name:'Продукты дома',exact:true}).waitFor();
   await p.evaluate(()=>show('home'));
   // Model a taller iPhone safe inset while retaining the actual fixed navigation.
   await p.locator('nav').evaluate(n=>n.style.paddingBottom='38px');
   await aboveNav('.home-footer');if(width===390)await p.screenshot({path:path.join(dir,'home-footer-visible.png')});
   const y=await p.evaluate(()=>scrollY);await p.evaluate(()=>redraw());assert.ok(Math.abs(y-await p.evaluate(()=>scrollY))<=1);
   await p.locator('nav').evaluate(n=>n.style.removeProperty('padding-bottom'));
   if(width===390){
    await p.getByRole('button',{name:'Калькулятор',exact:true}).click();await p.getByRole('searchbox',{name:'Найти рецепт для пересчёта'}).fill('маньтоу');
    await p.locator('.calculator-choices button').first().click();await p.getByRole('spinbutton',{name:'Количество порций'}).fill('6');
    assert.match(await p.locator('.recipe-calc-preview').innerText(),/250 г/);
    await p.getByRole('button',{name:'Применить',exact:true}).click();await p.locator('#dialog').waitFor({state:'hidden'})
   }
  }
  await p.evaluate(()=>openRecipe(recipes.find(r=>r.id===14)));
  await p.getByRole('button',{name:'Начать готовить'}).click();await p.locator('.method-dialog').waitFor();if(!before)assert.equal(await p.getByText('Дополнительные параметры',{exact:true}).count(),0);await shot('method-dialog');
  const confirm=p.getByRole('button',{name:'К первому шагу'});if(before)await confirm.press('Enter');else await confirm.click();await p.locator('.cook-reading-photo').waitFor();await shot('cooking');
  if(!before){
   assert.equal(await p.getByText('Продукты и настройки',{exact:true}).count(),0);
   await p.locator('nav').evaluate(n=>n.style.paddingBottom='38px');await aboveNav('.cook-reading-footer');await aboveNav('.cook-cancel');if(width===390)await p.screenshot({path:path.join(dir,'cooking-footer-visible.png')});
   await p.locator('nav').evaluate(n=>n.style.removeProperty('padding-bottom'))
  }
  await p.getByRole('button',{name:'Ингредиенты',exact:true}).click();await p.locator('.quick-ingredients-dialog').waitFor();await shot('ingredients-modal');
  await p.getByRole('button',{name:'Закрыть ингредиенты'}).click();await p.locator('#dialog').waitFor({state:'hidden'});
  if(!before){assert.ok(await p.getByRole('button',{name:'К рецепту',exact:true}).isVisible());await p.getByRole('button',{name:'К рецепту',exact:true}).click();await p.locator('.recipe-hero').waitFor()}
  await p.evaluate(()=>show('timers'));await shot('timers-empty');
  await p.getByRole('button',{name:'Новый таймер'}).click();if(!before){assert.equal(await p.getByLabel('Название таймера').count(),0);assert.equal(await p.evaluate(()=>document.activeElement?.className),'manual-timer-title')}await shot('timer-dialog');await p.getByRole('button',{name:'Запустить',exact:true}).click();await p.locator('#dialog').waitFor({state:'hidden'});
  await p.getByRole('button',{name:'Пауза'}).first().waitFor();await shot('timers-active');
  if(!before){
   await p.getByRole('button',{name:/Будильник На выбранное время/}).click();await p.getByLabel('Время будильника').waitFor();await shot('alarm-dialog');
   await p.getByRole('button',{name:'Установить будильник'}).click();await p.locator('#dialog').waitFor({state:'hidden'});assert.equal(await p.locator('.timer-page-card').count(),2);await shot('timers-multiple');
  }
  if(!before&&width===390){
   const open=()=>p.getByRole('button',{name:'К первому шагу',exact:true}).click();
   await p.evaluate(()=>openRecipe(recipes.find(r=>r.id===1)));await p.getByRole('button',{name:'Начать готовить',exact:true}).click();await open();
   for(let i=1;i<5;i++){await p.getByRole('button',{name:'Следующий шаг',exact:true}).click();await p.waitForFunction(i=>ChefCooking.steps(currentRun().recipe,currentRun().settings.methods,currentRun().settings.legacyRoute)[i]?.id===currentRun().stepId,i)}
   const own=await p.evaluate(async()=>{const s=currentRun();await launchCookTimer(s,'qa-final',{label:'Таймер хлеба',minSeconds:120});return s.run});
   const others=await p.evaluate(own=>({runs:cookState.sessions.filter(s=>s.run!==own).map(s=>s.run),timers:cookState.timers.filter(t=>t.session!==own).map(t=>t.run)}),own);
   await p.getByRole('button',{name:'Завершить готовку'}).click();await p.locator('#dialog').getByRole('button',{name:'Завершить',exact:true}).click();
   const done=p.getByRole('heading',{name:'Готово!',exact:true});await done.waitFor();assert.ok(await done.evaluate(x=>x.offsetHeight<=Math.max(34,parseFloat(getComputedStyle(x).lineHeight))+1),'completion heading must not wrap');await shot('finished');
   assert.deepEqual(await p.evaluate(()=>({runs:cookState.sessions.map(s=>s.run),timers:cookState.timers.map(t=>t.run)})),others);
   await p.getByRole('button',{name:'Вернуться к рецепту'}).click();
   await p.getByRole('button',{name:'Начать готовить',exact:true}).click();await open();
   await p.getByRole('button',{name:'Отменить приготовление',exact:true}).click();await p.locator('#dialog').getByRole('button',{name:'Отменить приготовление',exact:true}).click();
   await p.waitForFunction(()=>page==='recipe'&&activeRecipe?.id===1);assert.equal(await p.locator('.cook-completion').count(),0)
  }
  await p.evaluate(()=>show('family'));await p.getByRole('button',{name:'Создать личный рецепт'}).waitFor();await shot('profile');
  if(!before){
   assert.deepEqual(await p.locator('.profile-quick button>span').allTextContents(),['Избранные рецепты','Мои заметки','История просмотров','Мои покупки']);
   assert.deepEqual(await p.locator('.profile-footer button>span').allTextContents(),['Настройки приложения','О приложении']);
   assert.deepEqual(await p.locator('.profile-recipe-tiles button>span').allTextContents(),['Мои записки','Личные рецепты','На проверке у Гнома','Добавить рецепт']);
   assert.ok(await p.locator('#masthead-art').evaluate(x=>x.naturalWidth>0&&x.src.endsWith('/header-profile.webp')));
   assert.equal(await p.locator('.profile-family-card,.invite-banner,.profile-stats').count(),0);
   assert.ok(await p.locator('main[data-profile] img').evaluateAll(imgs=>imgs.every(x=>x.naturalWidth>0)));
   await p.locator('nav').evaluate(n=>n.style.paddingBottom='38px');
   await aboveNav('.profile-footer');await p.locator('nav').evaluate(n=>n.style.removeProperty('padding-bottom'));
   const minTap=await p.locator('.profile-quick button,.profile-footer button,.profile-intro button').evaluateAll(es=>Math.min(...es.map(e=>e.getBoundingClientRect().height)));
   assert.ok(minTap>=44);
   if(width===390){
    await p.getByRole('button',{name:'Изменить',exact:true}).click();
    await p.getByLabel('Имя',{exact:true}).fill('Повар Тест');
    const chooser=p.waitForEvent('filechooser');await p.getByRole('button',{name:'Выбрать фото',exact:true}).click();
    await (await chooser).setFiles(path.join(root,'chef/profile-hat.webp'));
    await p.getByAltText('Предпросмотр аватара').waitFor();
    await p.getByRole('button',{name:'Сохранить',exact:true}).click();await p.getByRole('heading',{name:'Повар Тест',exact:true}).waitFor();
    const guestKey=await p.evaluate(()=>profileKey());
    await p.reload();await p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing);
    await p.locator('nav [data-page=family]').click();await p.getByRole('heading',{name:'Повар Тест',exact:true}).waitFor();
    assert.ok(await p.locator('.profile-avatar img.profile-portrait').evaluate(e=>e.src.startsWith('data:image/')));
    const isolation=await p.evaluate(async guest=>{
     const prior=session,id='eb69e0bd-d614-414a-91d1-ec7e64591431';
     session={user:{id,user_metadata:{display_name:'Другой повар'}}};await store.switchOwner(id);
     const isolated=profileKey()!==guest&&profileName()==='Другой повар'&&!profileLocal().photo&&profileSave(guest,{name:'Leak'})===false;
     session=prior;await store.switchOwner(null);return isolated&&profileName()==='Повар Тест'
    },guestKey);
    assert.ok(isolation);
    await p.getByRole('button',{name:'История просмотров',exact:true}).click();await p.locator('#dialog').getByRole('button',{name:/борщ/i}).first().waitFor();await close();
    await p.evaluate(()=>{
     const host=document.querySelector('.profile-family-region'),id='0b016817-6a12-4219-a120-3af10ca10d5b',person='27184e20-64ff-4f48-a1c3-ba8630d975a9';
     const row={id,name:'Тестовая семья',member_count:2,role:'owner'},snapshot={account:person,status:'ready',mode:'v2',rows:[row],selected:row};
     const state={snapshot:()=>snapshot,scope:()=>({}),guard:()=>{},scoped:async (family,rpc)=>rpc==='chef_people_v2'?{family,people:[{id:person,name:'Повар Тест'}]}:[]};
     globalThis.profileTestUI=ChefFamilyUI.create({state,api:{}});host.replaceChildren();profileTestUI.profile(host)
    });
    await p.getByRole('heading',{name:'Моя семья',exact:true}).waitFor();await shot('profile-family');
    await p.getByRole('button',{name:'Рецепты: Повар Тест',exact:true}).click();
    await p.getByText('Здесь пока нет рецептов.',{exact:true}).waitFor();
    await p.locator('.family-v2-dialog').getByRole('button',{name:'Закрыть',exact:true}).click();
    await p.evaluate(()=>{delete globalThis.profileTestUI;familyPage()});
    await p.getByRole('button',{name:'О приложении',exact:true}).click();await p.getByRole('heading',{name:'О приложении',exact:true}).waitFor();await close();
   }
  }
  await p.getByRole('button',{name:'Создать личный рецепт'}).click();await p.locator('.personal-editor').waitFor();await shot('editor-dialog');await close();
  if(!before){await p.getByRole('button',{name:'Настройки приложения',exact:true}).click();await p.locator('.profile-settings-list').waitFor();await shot('settings-dialog');await close();await p.evaluate(()=>dialog('Подтверждение',el('p','Продолжить действие?'),btn('Подтвердить',closeDialog,'primary'),btn('Отмена',closeDialog,'secondary')));await shot('confirmation-dialog');await close()}
  await ctx.close();
 }
 fs.writeFileSync(path.join(out,'measurements.json'),JSON.stringify(metrics,null,2));
});
