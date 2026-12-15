'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium,webkit}=require('playwright'),F=require('./fixtures/tz17.cjs');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','tz17',engine);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg'};
test(engine+' TZ17 catalog ingestion, three actual independent routes, five options, restore/offline and ingredients',{timeout:240000},async()=>{
 fs.mkdirSync(out,{recursive:true});const book=JSON.parse(fs.readFileSync(path.join(root,'data.json')));assert.ok(F.recipes.every(r=>!book.some(x=>x.id===r.id)));const catalog=JSON.stringify([...book,...F.recipes]);
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}let rel=u.pathname.slice(prefix.length);if(rel==='data.json'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-cache'}).end(catalog);return}if(rel==='recipes/sync-manifest.json'){res.writeHead(404).end();return}if(rel==='chef/')rel='chef/index.html';let file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file))});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/',b=await driver.launch();const results=[];
 try{for(let i=0;i<8;i++){const fixture=i<3?F.recipes[0]:F.recipes[1],index=i<3?i:i-3,name=F.names[index],ctx=await b.newContext({viewport:{width:i%2?820:390,height:i%2?1180:844},serviceWorkers:'allow'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 try{
 await p.goto(url);await p.waitForFunction(id=>typeof ready!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh'&&recipes.some(x=>x.id===id),fixture.id);
 await p.evaluate(id=>openRecipe(recipes.find(x=>x.id===id)),fixture.id);
 await p.getByRole('button',{name:'Начать готовить',exact:true}).click();assert.equal(await p.locator('.method-option').count(),fixture.stepGroups.length-2);assert.deepEqual(await p.locator('.method-option-label').allTextContents(),F.names.slice(0,fixture.stepGroups.length-2));
 if(index<3)assert.ok(await p.getByRole('radio',{name,exact:true}).locator('..').locator('img').count());
 for(const [w,h] of [[390,844],[820,1180],[1180,820],[844,390]]){await p.setViewportSize({width:w,height:h});assert.ok(await p.evaluate(()=>{const d=document.querySelector('#dialog').getBoundingClientRect(),c=document.querySelector('.method-confirm').getBoundingClientRect();return d.left>=-1&&d.right<=innerWidth+1&&c.bottom<=innerHeight+1&&c.top>=0}));}
 await p.setViewportSize({width:390,height:844});await p.getByRole('radio',{name,exact:true}).check();assert.equal(await p.locator('.method-option input:checked').count(),1);assert.equal(await p.evaluate(()=>cookState.sessions.length),0);await p.screenshot({path:path.join(out,'select-'+fixture.id+'-'+index+'.png'),fullPage:true});
 await p.getByRole('button',{name:'К первому шагу',exact:true}).click();await p.waitForFunction(()=>page==='cookRun');const run=await p.evaluate(()=>currentRun().run);const id=fixture.id+'-route-'+index;assert.equal(await p.evaluate(()=>currentRun().settings.legacyRoute),id);
 await p.getByRole('button',{name:'Следующий шаг',exact:true}).click();await p.waitForFunction(id=>currentRun()?.stepId===id,id);
 assert.equal(await p.locator('.cook-reading-instruction').innerText(),'Полная инструкция: Приготовить: '+name);assert.ok((await p.locator('.cook-reading-photo>img').getAttribute('src')).endsWith(F.images[index]));assert.deepEqual(await p.locator('.cook-advice-copy p').allTextContents(),['Предупреждение '+name,'Общее обязательное предупреждение QA','Совет '+name,'Второй совет '+name]);assert.equal(await p.locator('.cook-photo-timer').count(),1);
 await p.locator('.cook-route-overview summary').click();assert.deepEqual(await p.locator('.cook-route-overview li span:last-child').allTextContents(),['Подготовить яблоки и тесто','Приготовить: '+name,'Завершить приготовление']);assert.ok((await p.locator('.cook-route-overview summary').innerText()).includes((17+index)+' мин'));
 await p.getByRole('button',{name:'Ингредиенты',exact:true}).click();await p.locator('.quick-ingredients-dialog').waitFor();assert.equal(await p.locator('.quick-ingredients-scroll .recipe-ingredient-row').count(),2);await p.getByRole('button',{name:'Закрыть ингредиенты'}).click();await p.locator('#dialog').waitFor({state:'hidden'});
 await p.getByRole('button',{name:'Запустить · Таймер '+name,exact:true}).click();await p.getByRole('button',{name:'Пауза',exact:true}).waitFor();await p.getByRole('button',{name:'Пауза',exact:true}).click();await p.getByRole('button',{name:'Продолжить',exact:true}).waitFor();await p.screenshot({path:path.join(out,'route-'+fixture.id+'-'+index+'.png'),fullPage:true});
 await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await p.waitForFunction(run=>currentRun()?.run===run,run);assert.equal(await p.evaluate(()=>currentRun().settings.legacyRoute),id);assert.equal(await p.evaluate(()=>cookState.timers[0].title),'Таймер '+name);assert.equal(await p.evaluate(()=>cookState.timers[0].status),'paused');
 // Finish the online catalog request before changing network state. WebKit can
 // otherwise report an interrupted in-flight fetch as an access-control error.
 await p.waitForFunction(()=>!syncing&&!photoLoading&&bookState==='fresh'&&!!navigator.serviceWorker.controller);
 await ctx.setOffline(true);await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(run=>currentRun()?.run===run,run);
 await p.waitForFunction(()=>!syncing&&!photoLoading&&bookState==='failed');
 assert.equal(await p.evaluate(()=>currentRun().stepId),id);assert.equal(await p.evaluate(()=>cookState.timers[0].status),'paused');assert.equal(await p.evaluate(()=>navigator.onLine),false);
 await ctx.setOffline(false);await p.waitForFunction(()=>!syncing&&!photoLoading&&bookState==='fresh');
 await p.getByRole('button',{name:'Следующий шаг',exact:true}).click();await p.getByRole('button',{name:'Оставить таймеры'}).click();await p.waitForFunction(id=>currentRun()?.stepId===id,fixture.id+'-finish');
 await p.getByRole('button',{name:'Предыдущий шаг',exact:true}).click();await p.waitForFunction(id=>currentRun()?.stepId===id,id);assert.equal(await p.evaluate(()=>cookState.timers.length),1);
 assert.deepEqual(errors,[]);results.push({id:fixture.id,option:name,route:id,restore:true,offline:true,ingredients:true});console.log('PASS '+engine+' '+fixture.id+' '+name);
 }finally{await ctx.close()}}
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));
 }finally{await b.close();await new Promise(r=>server.close(r))}
});
