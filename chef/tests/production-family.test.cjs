'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),fixture=path.resolve('.compat-qa'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium;
const origin='https://marilenkusha.github.io',api='https://xekbzeeiohkuboxveezn.supabase.co',uid='11111111-1111-4111-8111-111111111111',fid='22222222-2222-4222-8222-222222222222';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg'};
test(engine+' official origin, existing server legacy fallback, guest migration and account isolation without live requests',{timeout:90000},async()=>{
 const b=await driver.launch(),ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),p=await ctx.newPage(),errors=[],calls=[];
 p.on('pageerror',e=>errors.push(e.message));
 await ctx.addInitScript(()=>{if(!localStorage.getItem('gnome-chef-web:favorites'))localStorage.setItem('gnome-chef-web:favorites','["1"]')});
 await ctx.route('**/*',async route=>{
  const u=new URL(route.request().url()),req=route.request();
  if(u.origin===api){
   const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'apikey,authorization,content-type,accept,prefer','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'};
   const reply=(status,data)=>route.fulfill({status,headers,body:JSON.stringify(data)});
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   calls.push(u.pathname);assert.match(req.headers()['apikey'],/^sb_publishable_/);
   const user={id:uid,email:'synthetic@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z'};
   if(u.pathname==='/auth/v1/token')return reply(200,{access_token:'synthetic-token',refresh_token:'synthetic-refresh',expires_at:Math.floor(Date.now()/1000)+3600,user});
   assert.equal(req.headers().authorization,'Bearer synthetic-token');
   if(u.pathname==='/auth/v1/user')return reply(200,user);
   if(u.pathname==='/auth/v1/logout')return reply(200,{});
   if(u.pathname.endsWith('/chef_my_families_v2'))return reply(404,{code:'PGRST202',message:'function not found'});
   if(u.pathname.endsWith('/chef_families'))return reply(200,[{id:fid,name:'Семья QA',owner_id:uid}]);
   if(u.pathname.endsWith('/chef_inbox'))return reply(200,null);
   throw Error('Unexpected mocked API '+u.pathname);
  }
  if(u.origin!==origin||!u.pathname.startsWith('/GNOME-Recipes/'))return route.abort();
  let rel=u.pathname.slice('/GNOME-Recipes/'.length);if(rel===''||rel.endsWith('/'))rel+='index.html';
  let f=rel==='recipes/sync-manifest.json'?path.join(fixture,'manifest.json'):path.resolve(fixture,rel);if(!fs.existsSync(f))f=path.resolve(root,rel);
  if(![root,fixture].some(d=>f.startsWith(d+path.sep))||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({status:200,contentType:types[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
 });
 try{
  await p.goto(origin+'/GNOME-Recipes/chef/');await p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing);
  assert.deepEqual(await p.evaluate(()=>store.get('favorites',[])),['1']);
  await p.locator('#masthead-settings').click();await p.locator('input[type=email]').fill('synthetic@example.invalid');await p.locator('input[type=password]').fill('synthetic-not-real');
  await p.getByRole('button',{name:'Войти',exact:true}).click();
  await p.waitForFunction(()=>familyState.snapshot().status==='ready'&&familyState.snapshot().mode==='legacy');
  await p.getByText('Семья QA',{exact:true}).first().waitFor();
  assert.equal(await p.evaluate(()=>store.owner),'user:'+uid);
  assert.ok(calls.includes('/rest/v1/rpc/chef_my_families_v2'));assert.ok(calls.includes('/rest/v1/chef_families'));
  assert.deepEqual(await p.evaluate(()=>store.get('favorites',[])),[]);
  await p.getByRole('button',{name:'Выйти',exact:true}).click();await p.waitForFunction(()=>store.owner==='guest');
  assert.deepEqual(await p.evaluate(()=>store.get('favorites',[])),['1']);assert.equal(await p.evaluate(()=>localStorage.getItem('gnome-chef-web:favorites')),'["1"]');
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();await b.close()}
});
