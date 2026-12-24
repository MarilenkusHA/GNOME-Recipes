'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright'),{scenarios,conditionalFixture}=require('./pwa29-matrix.cjs');
const root=path.resolve(__dirname,'../..'),book=path.resolve(process.env.CHEF_BOOK_DIR||root),rows=JSON.parse(fs.readFileSync(path.join(book,'data.json')));
const engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','pwa29',engine);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg','.webmanifest':'application/manifest+json'};
test(engine+' PWA-29 cooking UI for every published combination',{timeout:1800000},async t=>{
 fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1'),prefix='/GNOME-Recipes/';
  if(!u.pathname.startsWith(prefix)||req.headers.authorization||req.headers.apikey)return res.writeHead(403).end();
  let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';
  const base=rel==='data.json'||rel==='index.html'||rel.startsWith('recipes/')?book:root;let file=path.resolve(base,rel);
  if(rel.startsWith('recipes/')&&!fs.existsSync(file)&&process.env.CHEF_REQUIRE_BOOK_IMAGES!=='1'&&/\.(webp|png|jpe?g)$/i.test(rel))file=path.join(root,'chef/art/header-home.webp');
  if(![base,root].some(d=>file.startsWith(d+path.sep))||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':rel.startsWith('recipes/')?'public, max-age=3600':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r)}));
 const b=await driver.launch(process.env.CHEF_CHROMIUM_PATH&&engine==='chromium'?{executablePath:process.env.CHEF_CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']}:{});t.after(()=>b.close());
 const ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});t.after(()=>ctx.close());
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/');
 await p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&recipes.length>0);
 const report=[];
 // Run the real UI controls and IndexedDB transitions, including each timer and reverse navigation.
 async function exercise({id,settings,fixture}){
  const wait=async(fn,label)=>{const end=Date.now()+15000;while(!fn()){if(Date.now()>end)throw Error(label+' '+JSON.stringify({route:router?.state,dialog:document.querySelector('#dialog').open,status:document.querySelector('#status')?.textContent,timers:cookState.timers.map(t=>t.slot)}));await new Promise(r=>setTimeout(r,10))}};
  const r=fixture||recipes.find(x=>x.id===id);if(!r)throw Error('Missing recipe '+id);
  const s=await ensureCooking(r,settings);if(!s)throw Error('Cannot start '+id);
  openCook(s);await wait(()=>page==='cookRun'&&currentRun()?.run===s.run,'open');
  const route=ChefCooking.steps(r,settings.methods,settings.legacyRoute);let timers=0,images=0;
  for(let i=0;i<route.length;i++){
   const step=route[i];await wait(()=>currentRun()?.stepId===step.id&&!!document.querySelector('.cook-reading-photo'),'step '+step.id);
   const projected=ChefBook.projectStep(r,step,settings.methods,settings.choices),title=document.querySelector('.cook-reading-step')?.textContent;
   if(title!==(projected.title||'Шаг '+(i+1)))throw Error('Title '+step.id);
   const picture=document.querySelector('.cook-reading-photo img');if(step.image){images++;if(!picture?.src.includes(step.image))throw Error('Image '+step.id);
    if(window.qaRequireImages)await wait(()=>picture.complete&&picture.naturalWidth>0,'Image decode '+step.id)}
   const advice=ChefBook.adviceFor(r,projected,settings.methods);
   if(advice.length&&!document.querySelector('.cook-advice'))throw Error('Advice '+step.id);
   for(let guard=0;guard<20;guard++){
    const start=document.querySelector('.cook-reading-photo button[aria-label^="Запустить ·"]');if(!start)break;
    await wait(()=>!document.querySelector('#dialog').open&&!router.pending&&!router.state?.modal,'previous dialog');start.click();
    await wait(()=>!!document.querySelector('.cook-reading-photo button[aria-label^="Остановить таймер "]')||document.querySelector('#dialog').open,'timer dialog '+step.id);
    if(document.querySelector('#dialog').open){
     const launch=[...document.querySelectorAll('#dialog button')].find(x=>x.textContent.trim()==='Запустить');if(!launch)throw Error('Timer range');launch.click();
    }
    await wait(()=>!!document.querySelector('.cook-reading-photo button[aria-label^="Остановить таймер "]'),'timer start');
    const stop=document.querySelector('.cook-reading-photo button[aria-label^="Остановить таймер "]');stop.click();
    await wait(()=>!cookState.timers.some(t=>t.session===s.run&&t.stepId===step.id),'timer stop');timers++;
    // A stopped timer remains acknowledged in this step.
   }
   if(i+1<route.length){
    document.querySelector('.cook-next-step').click();await wait(()=>currentRun()?.stepId===route[i+1].id,'next '+step.id);
    document.querySelector('.cook-back-step').click();await wait(()=>currentRun()?.stepId===step.id,'back '+step.id);
    document.querySelector('.cook-next-step').click();await wait(()=>currentRun()?.stepId===route[i+1].id,'forward '+step.id);
   }else{
    document.querySelector('.cook-next-step').click();await wait(()=>document.querySelector('#dialog').open,'finish dialog');
    const finish=[...document.querySelectorAll('#dialog button')].find(x=>x.textContent.trim()==='Завершить');if(!finish)throw Error('Finish button');finish.click();
    await wait(()=>!cookState.sessions.some(x=>x.run===s.run)&&!document.querySelector('#dialog').open,'finish');
   }
  }return {steps:route.length,timers,images};
 }
 await p.evaluate(v=>window.qaRequireImages=v,process.env.CHEF_REQUIRE_BOOK_IMAGES==='1');
 for(const r of rows.filter(r=>!process.env.CHEF_QA_RECIPE||r.id===Number(process.env.CHEF_QA_RECIPE))){
  const cases=scenarios(r);let steps=0,timers=0,images=0;
  for(const [index,settings] of cases.entries()){
   if(index===0&&[1,2,5,11,13,14].includes(r.id)){
    await p.evaluate(async ({id,settings})=>{const s=await ensureCooking(recipes.find(x=>x.id===id),settings);if(!s)throw Error('start');openCook(s)},{id:r.id,settings});
    await p.locator('.cook-reading-photo').waitFor();await p.screenshot({path:path.join(out,'recipe-'+String(r.id).padStart(3,'0')+'.png')});
   }
   const result=await p.evaluate(exercise,{id:r.id,settings}).catch(e=>{throw Error('Recipe '+r.id+' case '+index+': '+e.message)});
   steps+=result.steps;timers+=result.timers;images+=result.images;
   // A new document resets WebKit's history API rate limit during accelerated UI testing.
   if(engine==='webkit'){await p.reload();await p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&recipes.length>0)}
  }
  report.push({id:r.id,cases:cases.length,steps,timers,images});
 }
 const fixture=conditionalFixture(rows.find(x=>x.id===14)),groups=fixture.ingredientChoices.groups;
 await p.evaluate(r=>openRecipe(r),fixture);
 for(const g of groups.slice(0,2)){
  await p.getByRole('checkbox',{name:g.options[0].name,exact:true}).check();
  await p.waitForFunction(({id,group,option})=>read('recipe-products:'+id,{wire:{}}).wire[group]===option,{id:fixture.id,group:g.id,option:g.options[0].id});
 }
 await p.evaluate(r=>prepareCooking(r),fixture);await p.locator('.method-dialog').waitFor();
 await p.getByRole('button',{name:'К первому шагу'}).click();await p.locator('.cook-reading-step').waitFor();
 assert.match(await p.locator('.cook-reading-step').innerText(),/Условный шаг/);
 assert.match(await p.locator('.cook-reading-instruction').innerText(),/Добавьте выбранные продукты/);
 await p.reload();await p.locator('.cook-reading-step').waitFor();assert.match(await p.locator('.cook-reading-step').innerText(),/Условный шаг/);
 assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'matrix.json'),JSON.stringify(report,null,2));
});
