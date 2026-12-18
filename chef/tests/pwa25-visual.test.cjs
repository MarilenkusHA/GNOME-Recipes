'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'chromium';
const before=process.env.CHEF_CAPTURE_PHASE==='before',baseline=process.env.CHEF_BASELINE_DIR;
if(before&&!baseline)throw Error('Missing isolated baseline directory');
const sizes=[[375,667],[390,844],[430,932],[820,1180],[1024,1366]];
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg','.webmanifest':'application/manifest+json'};
test('PWA-25 Android dimensions and screen captures '+engine,{timeout:240000},async t=>{
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1'),prefix='/GNOME-Recipes/';
  if(!u.pathname.startsWith(prefix))return res.writeHead(404).end();
  let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';if(!rel)rel='index.html';
  const base=before&&rel.startsWith('chef/')?baseline:root;
  const file=path.resolve(base,rel);if(!file.startsWith(base+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r)}));
 const driver=engine==='webkit'?webkit:chromium;
 const browser=await driver.launch(process.env.CHEF_CHROMIUM_PATH&&engine==='chromium'?{executablePath:process.env.CHEF_CHROMIUM_PATH}:{});
 t.after(()=>browser.close());
 const out=path.join(root,'.chef-visual','pwa25',engine,before?'before':'after');fs.mkdirSync(out,{recursive:true});
 const metrics=[];
 for(const [width,height] of sizes){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:width<600,serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/');
  await p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&bookState==='fresh'&&photoLoaded);
  await p.evaluate(async()=>{
   await saveMany({favorites:[String(recipes[0].id),String(recipes[1].id)],
    plan:[{uid:'visual-plan',date:dateText(),meal:0,id:String(recipes[0].id),title:recipes[0].title,portions:4}],
    shopping:[{title:'Молоко — 200 мл',checked:false},{title:'Мука — 450 г',checked:true}]});
  });
  await p.waitForFunction(()=>!document.querySelector('#status').classList.contains('visible'));
  const dir=path.join(out,width+'x'+height);fs.mkdirSync(dir,{recursive:true});
  async function capture(name){
   await p.evaluate(async()=>{for(const img of document.images)img.loading='eager';await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))});
   const m=await p.evaluate(()=>{
    const box=e=>{if(!e)return null;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {width:Math.round(r.width),height:Math.round(r.height),font:s.fontSize,line:s.lineHeight,radius:s.borderRadius,color:s.color,background:s.backgroundColor,columns:s.gridTemplateColumns}};
    return {viewport:[innerWidth,innerHeight],scrollWidth:document.documentElement.scrollWidth,
     nav:box(document.querySelector('nav')),navItem:box(document.querySelector('nav button')),
     featured:box(document.querySelector('.home-featured')),card:box(document.querySelector('.catalog-card')),
     cardTitle:box(document.querySelector('.catalog-card h3')),hero:box(document.querySelector('.recipe-hero')),
     planHead:box(document.querySelector('.plan-meal-head')||document.querySelector('.plan-week-switch')),planCard:box(document.querySelector('.plan-entry')),
     shopHead:box(document.querySelector('.shopping-section-head')||document.querySelector('main .panel')),shopRow:box(document.querySelector('.shopping-row')||document.querySelector('main .line'))};
   });
   if(!before)assert.ok(m.scrollWidth<=width,name+' horizontal overflow at '+width);
   if(!before)assert.equal(m.nav.columns.split(' ').length,5);
   assert.deepEqual(errors,[]);metrics.push({width,height,screen:name,...m});
   if(name==='navigation')await p.locator('nav').screenshot({path:path.join(dir,name+'.png')});
   else await p.screenshot({path:path.join(dir,name+'.png'),fullPage:true,animations:'disabled'});
  }
  await capture('home');await capture('navigation');
  await p.evaluate(()=>show('catalog'));await p.locator('.catalog-card').first().waitFor();await capture('catalog');
  const cards=await p.locator('.catalog-card').evaluateAll(es=>es.slice(0,4).map(e=>({y:e.getBoundingClientRect().y,h:e.getBoundingClientRect().height})));
  assert.ok(cards.length>=2);if(!before)for(const c of cards)if(c.y===cards[0].y)assert.equal(c.h,cards[0].h);
  if(!before&&width<600){
   // Visually overlap a real catalog heart and the fixed menu, as on iOS while scrolling.
   const overlap=await p.evaluate(()=>{
    const menu=[...document.querySelectorAll('nav button')],start=scrollY;
    const max=document.scrollingElement.scrollHeight-innerHeight;
    for(const heart of document.querySelectorAll('.catalog-card .heart')){
     const r=heart.getBoundingClientRect(),x=r.left+r.width/2;
     const button=menu.find(e=>{const b=e.getBoundingClientRect();return x>b.left+2&&x<b.right-2});
     if(!button)continue;
     const b=button.getBoundingClientRect(),y=b.top+b.height/2;
     const to=start+r.top+r.height/2-y;
     if(to<10||to>max-1)continue;
     window.scrollTo({top:to,behavior:'instant'});
     const h=heart.getBoundingClientRect();
     if(y<h.top+4||y>h.bottom-4)continue;
     const hit=document.elementFromPoint(x,y);
     return {x,y,menu:button.dataset.page,hit:hit?.closest('nav button')?.dataset.page??null,target:hit?.closest('button')?.className??hit?.tagName??null};
    }
    return null;
   });
   assert.ok(overlap,'must exercise a real heart/menu overlap at '+width);
   assert.equal(overlap.hit,overlap.menu,'bottom menu must receive the tap, not '+overlap.target+' at '+width);
   await p.screenshot({path:path.join(dir,'catalog-menu-overlap.png')});
   await p.touchscreen.tap(overlap.x,overlap.y);
   await p.locator('nav button[data-page="'+overlap.menu+'"][aria-current="page"]').waitFor();
   await p.evaluate(()=>{show('catalog');window.scrollTo(0,0)});
   const heart=p.locator('.catalog-card .heart').first();
   const pressed=await heart.getAttribute('aria-pressed');
   await heart.tap();
   await p.waitForFunction(old=>document.querySelector('.catalog-card .heart')?.getAttribute('aria-pressed')!==old,pressed);
   await heart.tap();
   await p.waitForFunction(old=>document.querySelector('.catalog-card .heart')?.getAttribute('aria-pressed')===old,pressed);
  }
  await p.evaluate(()=>openRecipe(recipes[0]));await p.locator('.recipe-hero').waitFor();await capture('recipe');
  await p.evaluate(()=>show('favorites'));await p.locator('main[data-catalog] .catalog-card').first().waitFor();await capture('favorites');
  await p.evaluate(()=>show('plan'));await p.locator(before?'.plan-week-switch':'.plan-meal-head').first().waitFor();if(!before){const h=await p.locator('.plan-entry').first().boundingBox();assert.ok(h.height<=105,'compact Android plan card');await p.locator('.plan-entry-menu summary').first().click();assert.ok(await p.getByRole('button',{name:'Изменить',exact:true}).isVisible());await p.locator('.plan-entry-menu summary').first().click()}await capture('plan');
  await p.evaluate(()=>show('shopping'));await p.locator(before?'main .panel':'.shopping-section').first().waitFor();await capture('shopping');
  await ctx.close();
 }
 fs.writeFileSync(path.join(out,'measurements.json'),JSON.stringify(metrics,null,2));
});
