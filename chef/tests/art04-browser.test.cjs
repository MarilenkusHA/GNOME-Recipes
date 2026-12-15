'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','art04',engine);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg'};
test(engine+' ART-04 no-image recipe opens and cooks all four routes',{timeout:240000},async()=>{
 fs.mkdirSync(out,{recursive:true});const book=JSON.parse(fs.readFileSync(path.join(root,'data.json'))),id=913,n='913',names=['Аэрогриль','Духовка','Сковорода','Мультиварка'];
 const make=(key,title)=>({id:id+'-'+key,title,text:'Инструкция '+title,image:null,timers:[{label:'Таймер '+title,minSeconds:60,maxSeconds:60}],advice:[{type:'tip',text:'Совет '+title}]});
 const r={id,title:'ART-04 fixture',dishImage:null,ingredientImage:null,category:'Домашняя выпечка',basePortions:4,ingredients:[{name:'Яблоки',quantity:'400 г'}],stepGroups:[{title:'Общее',alternative:false,steps:[make('prep','Подготовка')]},...names.map((title,i)=>({title,alternative:true,steps:[make('route-'+i,title)]})),{title:'Финал',alternative:false,steps:[make('finish','Завершение')]}]};
 r.artworkException={version:1,reason:'image_generation_quota_exhausted',scope:'account_global',observedAt:'2026-12-15T08:00:00Z',missingPaths:['recipes/photos/'+n+'.webp','recipes/ingredients/'+n+'.webp',...r.stepGroups.flatMap(g=>g.steps.map(s=>'recipes/images/'+n+'/'+s.id+'.webp'))]};
 const catalog=JSON.stringify([...book,r]),missingRequests=[];const bytes=Buffer.from(catalog),crypto=require('node:crypto'),manifest=JSON.parse(fs.readFileSync(path.join(root,'recipes/sync-manifest.json'),'utf8'));manifest.files['data.json']={size:bytes.length,sha:crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')};
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}let rel=u.pathname.slice(prefix.length);if(r.artworkException.missingPaths.includes(rel))missingRequests.push(rel);if(rel==='data.json'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-cache'}).end(catalog);return}if(rel==='recipes/sync-manifest.json'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-cache'}).end(JSON.stringify(manifest));return}if(rel==='chef/')rel='chef/index.html';let file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file))});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/',b=await driver.launch();
 try{for(let i=0;i<names.length;i++){const ctx=await b.newContext({viewport:{width:i%2?820:390,height:i%2?1180:844},serviceWorkers:'allow'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));try{
 await p.goto(url);await p.waitForFunction(id=>typeof ready!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh'&&recipes.some(x=>x.id===id),id);
 await p.evaluate(id=>openRecipe(recipes.find(x=>x.id===id)),id);
 await p.getByRole('button',{name:'Начать готовить',exact:true}).click();assert.equal(await p.locator('.method-option').count(),4);
 await p.getByRole('radio',{name:names[i],exact:true}).check();await p.getByRole('button',{name:'К первому шагу',exact:true}).click();
 await p.waitForFunction(()=>page==='cookRun');await p.getByRole('button',{name:'Следующий шаг',exact:true}).click();await p.waitForFunction(key=>currentRun()?.stepId===key,id+'-route-'+i);
 assert.equal(await p.locator('.cook-reading-photo>img').count(),0);assert.equal(await p.locator('.cook-reading-photo .placeholder').count(),1);
 assert.equal(await p.locator('.cook-reading-instruction').innerText(),'Инструкция '+names[i]);assert.ok((await p.locator('.cook-advice-copy p').allTextContents()).includes('Совет '+names[i]));assert.equal(await p.locator('.cook-photo-timer').count(),1);
 await p.getByRole('button',{name:'Запустить · Таймер '+names[i],exact:true}).click();await p.getByRole('button',{name:'Пауза',exact:true}).waitFor();await p.getByRole('button',{name:'Пауза',exact:true}).click();
 await p.screenshot({path:path.join(out,'route-'+i+'.png'),fullPage:true});
 assert.deepEqual(errors,[]);console.log('PASS '+engine+' zero artwork '+names[i]);
 }finally{await ctx.close()}}assert.deepEqual(missingRequests,[]);
 }finally{await b.close();await new Promise(resolve=>server.close(resolve))}
});
