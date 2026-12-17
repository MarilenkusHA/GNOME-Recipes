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
  await p.evaluate(()=>openRecipe(recipes.find(r=>r.id===14)));
  await p.getByRole('button',{name:'Начать готовить'}).click();await p.locator('.method-dialog').waitFor();await shot('method-dialog');
  const confirm=p.getByRole('button',{name:'К первому шагу'});if(before)await confirm.press('Enter');else await confirm.click();await p.locator('.cook-reading-photo').waitFor();await shot('cooking');
  await p.getByRole('button',{name:'Ингредиенты',exact:true}).click();await p.locator('.quick-ingredients-dialog').waitFor();await shot('ingredients-modal');
  await p.getByRole('button',{name:'Закрыть ингредиенты'}).click();await p.locator('#dialog').waitFor({state:'hidden'});
  if(!before){assert.ok(await p.getByRole('button',{name:'К рецепту',exact:true}).isVisible());await p.getByRole('button',{name:'К рецепту',exact:true}).click();await p.locator('.recipe-hero').waitFor()}
  await p.evaluate(()=>show('timers'));await shot('timers-empty');
  await p.getByRole('button',{name:'Новый таймер'}).click();await shot('timer-dialog');await p.getByRole('button',{name:'Запустить',exact:true}).click();await p.locator('#dialog').waitFor({state:'hidden'});
  await p.getByRole('button',{name:'Пауза'}).first().waitFor();await shot('timers-active');
  if(!before){
   await p.getByRole('button',{name:/Будильник На выбранное время/}).click();await p.getByLabel('Время будильника').waitFor();await shot('alarm-dialog');
   await p.getByRole('button',{name:'Установить будильник'}).click();await p.locator('#dialog').waitFor({state:'hidden'});assert.equal(await p.locator('.timer-page-card').count(),2);await shot('timers-multiple');
  }
  await p.evaluate(()=>show('family'));await p.getByRole('button',{name:'Создать личный рецепт'}).waitFor();await shot('profile');
  await p.getByRole('button',{name:'Создать личный рецепт'}).click();await p.locator('.personal-editor').waitFor();await shot('editor-dialog');await close();
  if(!before){await p.getByRole('button',{name:'Настройки',exact:true}).click();await p.locator('.profile-settings-list').waitFor();await shot('settings-dialog');await close();await p.getByRole('button',{name:'Подтвердить',exact:true}).count();await p.evaluate(()=>dialog('Подтверждение',el('p','Продолжить действие?'),btn('Подтвердить',closeDialog,'primary'),btn('Отмена',closeDialog,'secondary')));await shot('confirmation-dialog');await close()}
  await ctx.close();
 }
 fs.writeFileSync(path.join(out,'measurements.json'),JSON.stringify(metrics,null,2));
});
