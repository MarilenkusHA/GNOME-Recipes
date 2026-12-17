'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'webkit',out=path.join(root,'.chef-visual');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.ttf':'font/ttf','.json':'application/json','.webmanifest':'application/manifest+json'};
test(engine+' stage02 component sizes, text enlargement and orientation',{timeout:150000},async()=>{
 fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{
   const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';
   if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}
   let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';
   const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}
   res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file))
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/';
 let b,ctx;try{
 b=await (engine==='webkit'?webkit:chromium).launch({headless:true});
 ctx=await b.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(origin+'tests/components.html');await p.evaluate(()=>document.fonts.ready);
 await p.waitForFunction(()=>[...document.images].every(i=>i.complete&&i.naturalWidth>0));
 async function check(width,height,scale){
   await p.setViewportSize({width,height});await p.evaluate(s=>document.documentElement.style.fontSize=s+'%',scale);
   await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const g=await p.evaluate(()=>{const n=document.querySelector('nav'),r=n.getBoundingClientRect(),all=[...document.querySelectorAll('button')].filter(x=>x.getBoundingClientRect().width>0);
     return {width:document.documentElement.scrollWidth,inner:innerWidth,nav:[...n.querySelectorAll('button')].map(x=>{const b=x.getBoundingClientRect();return [b.x,b.right,b.width,b.height,x.scrollWidth,x.clientWidth]}),navBottom:r.bottom,all:all.map(x=>[x.getBoundingClientRect().width,x.getBoundingClientRect().height]),image:document.querySelector('.masthead img').getBoundingClientRect().width}});
   assert.ok(g.width<=g.inner+1,JSON.stringify({width,height,scale,g}));assert.ok(g.nav.every(x=>x[0]>=-1&&x[1]<=width+1&&x[2]>=44&&x[3]>=44),JSON.stringify(g));
   assert.ok(g.nav.every(x=>x[4]<=x[5]+1),JSON.stringify({width,scale,g}));
   const labels=await p.locator('nav button span:first-of-type').evaluateAll(xs=>xs.map(x=>({text:x.textContent,width:x.clientWidth,scroll:x.scrollWidth,height:x.getBoundingClientRect().height,line:parseFloat(getComputedStyle(x).lineHeight)})));
   assert.ok(labels.every(x=>x.scroll<=x.width+1&&x.height<=x.line+1),JSON.stringify({width,scale,labels}));
   assert.ok(g.all.every(x=>x[0]>=44&&x[1]>=44),JSON.stringify(g));
   assert.ok(g.image<=840.5);assert.ok(Math.abs(g.navBottom-height)<=1);
   await p.locator('#last').scrollIntoViewIfNeeded();await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));const last=await p.locator('#last').boundingBox(),nav=await p.locator('nav').boundingBox();assert.ok(last.y+last.height<=nav.y+1,'last line obscured');
   await p.evaluate(()=>window.scrollTo(0,0));
   await p.screenshot({path:path.join(out,engine+'-'+width+'x'+height+'-'+scale+'.png'),fullPage:true});
 }
 for(const width of [320,375,390,430,768,820,1024])await check(width,width>=768?1024:844,100);
 await check(1024,600,100);await check(320,844,150);await check(320,844,200);await check(844,390,200);
 await p.setViewportSize({width:390,height:844});await p.evaluate(()=>document.documentElement.style.fontSize='100%');
 await p.locator('#counter-action').click();assert.equal(await p.locator('#counter').innerText(),'2');
 await p.locator('#open').click();await p.locator('dialog[open]').waitFor();await p.screenshot({path:path.join(out,engine+'-dialog.png')});await p.getByRole('button',{name:'Закрыть'}).click();await p.locator('input[aria-label="Поиск"]').focus();await p.keyboard.type('Хлеб');assert.equal(await p.locator('input[aria-label="Поиск"]').inputValue(),'Хлеб');await p.setViewportSize({width:844,height:390});await p.setViewportSize({width:390,height:844});assert.equal(await p.locator('input[aria-label="Поиск"]').inputValue(),'Хлеб');
 await p.goto(origin);await p.locator('.home-featured').waitFor({timeout:30000});assert.equal(new URL(p.url()).hash,'#/home');
 await p.getByRole('button',{name:'Рецепты',exact:true}).click();await p.locator('.card').first().waitFor({timeout:30000});
 await p.screenshot({path:path.join(out,engine+'-catalog.png'),fullPage:true});
 assert.deepEqual(await p.locator('nav button span:first-of-type').allTextContents(),['Главная','Рецепты','Готовим','План','Профиль']);
 await p.getByRole('button',{name:'Главная',exact:true}).click();await p.locator('.home-actions').waitFor();
 await p.screenshot({path:path.join(out,engine+'-home.png'),fullPage:true});
 for(const [w,h] of [[375,812],[390,844],[430,932],[768,1024],[1024,768],[320,844],[1024,1366]]){await p.setViewportSize({width:w,height:h});await p.evaluate(()=>window.scrollTo(0,0));assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await p.screenshot({path:path.join(out,engine+'-home-'+w+'x'+h+'.png'),fullPage:true})}
 await p.setViewportSize({width:390,height:844});for(const [name,selector] of [['header','.masthead'],['day','.home-featured'],['categories','.home-categories'],['heading','.home-suggestions .section-heading'],['nav','nav']])await p.locator(selector).screenshot({path:path.join(out,engine+'-home-'+name+'.png')});
 await p.evaluate(()=>{const r=recipes[0];timers.set('qa1',{rid:String(r.id),end:Date.now()+60000,duration:60000,title:'QA',snapshot:ChefBook.pinRecipe(r)});timers.set('qa2',{rid:String(r.id),end:Date.now()+90000,duration:90000,title:'QA2',snapshot:ChefBook.pinRecipe(r)});session={user:{id:'qa-only'}};family={name:'Тестовая семья',verifiedOwner:'qa-only'};homeInbox={owner:'qa-only',title:'Тестовое входящее',text:'Только изолированный тест'};redraw()});
 await p.screenshot({path:path.join(out,engine+'-home-dynamic-fixture.png'),fullPage:true});await p.locator('.home-timers').screenshot({path:path.join(out,engine+'-home-timers-fixture.png')});await p.evaluate(()=>{timers.clear();session=null;family=null;homeInbox=null;redraw()});
 await p.getByRole('button',{name:'Список покупок',exact:true}).click();await p.getByRole('heading',{name:'Список покупок',exact:true}).waitFor();await p.getByRole('button',{name:'Готовим',exact:true}).click();await p.getByText('Нет активных таймеров.').waitFor();
 await p.getByRole('button',{name:'План',exact:true}).click();await p.getByRole('heading',{name:'План питания'}).waitFor();
 await p.evaluate(()=>startTimer(recipes[0],'visual-qa',{minSeconds:30,label:'QA таймер'}));
 await p.locator('dialog[open]').waitFor();await p.getByRole('button',{name:'Закрыть',exact:true}).click();await p.locator('dialog').waitFor({state:'hidden'});
 await p.locator('#nav-live').waitFor({state:'visible'});assert.equal(await p.locator('#nav-live').innerText(),'1 тайм.');
 await p.locator('nav button[data-page="timers"]').click();await p.locator('main[data-cooking]').waitFor();await p.locator('#masthead-bell').click();await p.locator('main .timer-name').getByText('QA таймер',{exact:true}).waitFor();await p.locator('main').getByRole('button',{name:'Остановить таймер QA таймер',exact:true}).click();await p.getByText('Нет активных таймеров.').waitFor();
 assert.equal(await p.locator('#nav-live').isVisible(),false);
 const levels=await p.evaluate(()=>['Легко','Средне','Сложно',''].map(x=>difficultyBadge(x).querySelectorAll('rect.is-filled').length));assert.deepEqual(levels,[1,2,3,0]);
 assert.deepEqual(errors,[]);
 }finally{if(ctx)await ctx.close();if(b)await b.close();await new Promise(r=>server.close(r))}
});
