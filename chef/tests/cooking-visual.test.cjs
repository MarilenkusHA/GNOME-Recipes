'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','cooking-visual',engine);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf'};
test(engine+' Android active cooking: original LCD, segments, character, timer controls',{timeout:150000},async()=>{
 fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),prefix='/GNOME-Recipes/';if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return}let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';let file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(file))});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,url=origin+'/GNOME-Recipes/chef/';
 const b=await driver.launch(),ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const snap=async name=>{await p.evaluate(async()=>{await document.fonts.ready;for(const i of document.images)i.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))});await p.screenshot({path:path.join(out,name+'.png'),fullPage:true})};
 const close=async()=>{await p.locator('#dialog-close').click();await p.locator('#dialog').waitFor({state:'hidden'})};
 try{
  await p.goto(url);await p.waitForFunction(()=>typeof store!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh');
  await p.evaluate(()=>openRecipe(recipes.find(r=>r.id===3)));await p.getByRole('button',{name:'Начать готовить',exact:true}).click();await p.getByRole('radio',{name:'В аэрогриле',exact:true}).check();await p.getByRole('button',{name:'К первому шагу',exact:true}).click();await p.waitForFunction(()=>page==='cookRun');
  for(let j=2;j<=6;j++){await p.getByRole('button',{name:'Следующий шаг',exact:true}).click();await p.waitForFunction(j=>currentRun().stepId==='3-1-'+j,j)}await p.locator('.cook-segments').waitFor();assert.equal(await p.locator('.cook-segment').count(),8);assert.equal(await p.locator('.cook-segment.is-filled').count(),6);
  for(const [w,h] of [[320,694],[390,844],[820,1180],[1180,820],[844,390]]){await p.setViewportSize({width:w,height:h});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await snap('progress-'+w+'x'+h)}
  await p.getByRole('button',{name:'Следующий шаг',exact:true}).click();await p.locator('.cook-lcd').waitFor();assert.equal(await p.locator('.cook-lcd-digits').getAttribute('data-value'),'22:00');assert.equal(await p.locator('.cook-segments').count(),0);
  for(const [w,h] of [[320,694],[390,844],[820,1180],[1180,820],[844,390]]){await p.setViewportSize({width:w,height:h});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await snap('timer-'+w+'x'+h)}
  // Exercise the real CSS/SVG widget at short, hour and multi-digit-hour durations.
  const lcdCases=await p.evaluate(()=>{
    const host=document.createElement('div');host.style.width='280px';document.body.append(host);
    try{return [[900000,false,'idle'],[3661000,true,'paused'],[360001000,true,'done']].map(([ms,long,phase])=>{
      const face=cookLCD(ms,long,phase);host.replaceChildren(face);
      const style=getComputedStyle(face),glass=getComputedStyle(face,'::before'),digits=face.querySelector('svg');
      return {time:face.querySelector('.cook-lcd-digits').dataset.value,background:style.backgroundImage,glass:glass.backgroundImage,width:face.offsetWidth,height:face.offsetHeight,viewBox:digits.getAttribute('viewBox'),color:style.color};
    })}finally{host.remove()}
  });
  assert.deepEqual(lcdCases.map(x=>x.time),['15:00','01:01:01','100:00:01']);
  for(const item of lcdCases){assert.match(item.background,/linear-gradient/);assert.match(item.glass,/linear-gradient/);assert.doesNotMatch(item.background,/url\(/);assert.ok(item.width>0&&item.height>0)}
  assert.ok(lcdCases[1].width>lcdCases[0].width);
  assert.notEqual(lcdCases[1].color,lcdCases[2].color);

  await p.setViewportSize({width:390,height:844});await p.getByRole('button',{name:'Запустить · Аэрогриль',exact:true}).click();await p.getByRole('spinbutton',{name:'Минуты таймера'}).fill('24');await p.getByRole('button',{name:'Запустить',exact:true}).click();await p.getByRole('button',{name:'Пауза',exact:true}).waitFor();assert.equal(await p.evaluate(()=>cookState.timers[0].duration),1440000);await p.getByRole('button',{name:'Пауза',exact:true}).click();await p.getByRole('button',{name:'Продолжить',exact:true}).waitFor();await snap('paused');await p.getByRole('button',{name:'Продолжить',exact:true}).click();await p.getByRole('button',{name:'Пауза',exact:true}).waitFor();await snap('running');
  await p.getByRole('button',{name:'Следующий шаг',exact:true}).click();await p.getByRole('button',{name:'Оставить таймеры',exact:true}).click();await p.waitForFunction(()=>currentRun().stepId==='3-rest');assert.equal(await p.evaluate(()=>cookState.timers.length),1);
  for(const item of JSON.parse(fs.readFileSync(path.join(root,'docs/pwa/COOKING-VISUAL-ASSETS.json')))){const resp=await p.request.get(origin+'/GNOME-Recipes/'+item.webPath);assert.equal(resp.status(),200);assert.equal(crypto.createHash('sha256').update(await resp.body()).digest('hex'),item.sha256)}
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();await b.close();await new Promise(r=>server.close(r))}
});
