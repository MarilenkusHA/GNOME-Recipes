'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright'),{execFileSync}=require('node:child_process');
const f=JSON.parse(fs.readFileSync(process.env.CHEF18_FIXTURE,'utf8')),root=path.resolve(__dirname,'../..');
assert.equal(new URL(f.base).hostname,'127.0.0.1');assert.equal(process.env.PGHOST,'127.0.0.1');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.webmanifest':'application/manifest+json','.ttf':'font/ttf','.mp3':'audio/mpeg'};
test('two isolated browser profiles synchronize personal data in both engines',{timeout:180000},async t=>{
 // Reset only the disposable candidate schema, never an external database.
 execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-c','truncate chef_sync_private.records,chef_sync_private.receipts']);
 const server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1');
   if(u.pathname==='/auth/v1/user'){
    const token=req.headers.authorization?.replace(/^Bearer /,'');
    const user=Object.values(f.users).find(v=>v.token===token);
    if(!user)return res.writeHead(401).end('{}');
    return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({id:user.id,email_confirmed_at:'2026-01-01T00:00:00Z'}))
   }
   if(u.pathname.startsWith('/rest/v1/rpc/chef_personal_sync_')){
    const chunks=[];for await(const c of req)chunks.push(c);
    const upstream=await fetch(f.base+u.pathname.slice('/rest/v1'.length)+u.search,{method:req.method,headers:{Authorization:req.headers.authorization||'', 'Content-Type':'application/json'},body:Buffer.concat(chunks)});
    return res.writeHead(upstream.status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(await upstream.text())
   }
   const prefix='/GNOME-Recipes/';if(!u.pathname.startsWith(prefix))return res.writeHead(404).end();
   let rel=u.pathname.slice(prefix.length);if(rel==='chef/')rel='chef/index.html';
   const file=path.resolve(root,rel);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
   let bytes=fs.readFileSync(file);
   if(rel==='chef/index.html')bytes=Buffer.from(bytes.toString().replace('<head>','<head><meta name="chef-family-qa-key" content="synthetic-local">'));
   res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'}).end(bytes)
  }catch{res.writeHead(500).end('{}')}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r)}));
 const url='http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/';
 for(const [name,driver] of Object.entries({chromium,webkit})){
  await t.test(name,{timeout:85000},async()=>{
   const browser=await driver.launch();try{
    const contexts=await Promise.all([0,1].map(()=>browser.newContext({serviceWorkers:'block'})));
    const pages=await Promise.all(contexts.map(c=>c.newPage()));
    const errors=[];for(const p of pages)p.on('pageerror',e=>errors.push(e.message));
    const user=f.users.a,session={access_token:user.token,refresh_token:'synthetic-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:user.id,email_confirmed_at:'2026-01-01T00:00:00Z'}};
    for(const p of pages){await p.goto(url);await p.waitForFunction(()=>typeof ready!=='undefined'&&ready);await p.evaluate(async s=>{await bindSession(s)},session)}
    const [a,b]=pages;
    async function sync(p){await p.waitForFunction(()=>!personalBusy);await p.evaluate(async()=>{await runPersonalSync()});await p.waitForFunction(()=>!personalBusy);assert.equal(await p.evaluate(()=>personalStatus),'Синхронизировано')}
    await a.evaluate(async()=>{
     const photo='data:image/png;base64,AAAA';
     const r=ChefPersonal.build(null,1000000001,{title:'Суп двух устройств',category:'Супы',difficulty:'Легко',portions:'4',minutes:'5',cover:photo,note:'Совет',ingredients:[{name:'Вода',quantity:'1 л'}],steps:[{title:'Шаг',text:'Варить',minutes:'5',photo}]});
     await saveMany({'personal-recipes':[r],favorites:['1000000001'],plan:[{id:'1000000001',title:r.title,date:'2026-12-17',meal:1,portions:4}],shopping:[{title:'Вода',checked:true}],'recipe-note:1000000001':'Моя заметка'});
     const s=ChefCooking.newSession(r,{},'a'.repeat(64),crypto.randomUUID(),Date.now());await cookChange({type:'start',value:s},cookStore.scope,{paint:false})
    });
    await sync(a);await sync(b);
    assert.deepEqual(await b.evaluate(()=>[personalRecipes()[0].title,personalRecipes()[0].userPhoto,read('shopping',[])[0].checked,read('recipe-note:1000000001',''),cookStore.snapshot().sessions.length]),['Суп двух устройств','data:image/png;base64,AAAA',true,'Моя заметка',1]);
    await b.evaluate(()=>save('recipe-note:1000000001','Изменено на втором'));await sync(b);await sync(a);
    assert.equal(await a.evaluate(()=>read('recipe-note:1000000001','')),'Изменено на втором');
    await contexts[0].setOffline(true);await a.evaluate(async()=>{await save('recipe-note:1000000001','Без интернета');await runPersonalSync()});
    await contexts[0].setOffline(false);await sync(a);await sync(b);
    assert.equal(await b.evaluate(()=>read('recipe-note:1000000001','')),'Без интернета');
    await b.evaluate(()=>save('recipe-note:1000000001',''));await sync(b);await sync(a);
    assert.equal(await a.evaluate(()=>read('recipe-note:1000000001','')),'');
    assert.deepEqual(errors,[]);
   }finally{await browser.close()}
  })
 }
});
