'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),fixture=path.resolve('.compat-qa'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium;
const origin='https://marilenkusha.github.io',api='https://xekbzeeiohkuboxveezn.supabase.co',uid='11111111-1111-4111-8111-111111111111',fid='22222222-2222-4222-8222-222222222222',fid2='33333333-3333-4333-8333-333333333333',other='44444444-4444-4444-8444-444444444444';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf','.mp3':'audio/mpeg'};
test(engine+' official origin, existing server legacy fallback, guest migration and account isolation without live requests',{timeout:90000},async()=>{
 const b=await driver.launch(),ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),p=await ctx.newPage(),errors=[],calls=[];
 p.on('pageerror',e=>errors.push(e.message));let multi=false,rotated=false;const row=(id,name,owner)=>({id,name,owner_id:owner,role:owner===uid?'owner':'member',member_count:2,name_version:1,alias:null,alias_version:null});
 await ctx.addInitScript(()=>{if(!localStorage.getItem('gnome-chef-web:favorites'))localStorage.setItem('gnome-chef-web:favorites','["1"]')});
 await ctx.route('**/*',async route=>{
  const u=new URL(route.request().url()),req=route.request();
  if(u.origin===api){
   const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'apikey,authorization,content-type,accept,prefer','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'};
   const reply=(status,data)=>route.fulfill({status,headers,body:JSON.stringify(data)});
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   calls.push(u.pathname);assert.match(req.headers()['apikey'],/^sb_publishable_/);
   const account=other===req.headers().authorization?.replace('Bearer qa-','')?other:uid;
   const userFor=id=>({id,email:'synthetic@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z'});
   const sessionFor=id=>({access_token:'qa-'+id,refresh_token:'qa-refresh-'+id,expires_at:Math.floor(Date.now()/1000)+3600,user:userFor(id)});
   if(u.pathname==='/auth/v1/signup'){assert.equal(req.postDataJSON().data.display_name,'Участник QA');return reply(200,{user:{id:other}})}
   if(u.pathname==='/auth/v1/verify'){assert.equal(req.postDataJSON().token,'123456');return reply(200,sessionFor(other))}
   if(u.pathname==='/auth/v1/token')return reply(200,sessionFor(req.postDataJSON().email.startsWith('other')?other:uid));
   assert.equal(req.headers().authorization,'Bearer qa-'+account);
   if(u.pathname==='/auth/v1/user')return reply(200,userFor(account));
   if(u.pathname==='/auth/v1/logout')return reply(200,{});
   if(u.pathname==='/rest/v1/rpc/chef_personal_sync_pull')return reply(404,{code:'PGRST202',message:'function not found'});
   if(account===other&&u.pathname.endsWith('/chef_my_families_v2'))return reply(200,[]);
   if(u.pathname.endsWith('/chef_my_families_v2'))return multi?reply(200,[row(fid,'Семья QA',uid),row(fid2,'Вторая семья QA',other)]):reply(404,{code:'PGRST202',message:'function not found'});
   if(u.pathname.endsWith('/chef_pending_invites_v2'))return reply(200,[]);
   if(u.pathname.endsWith('/chef_family_code_v3')){assert.equal(req.postDataJSON().p_family,fid);if(req.postDataJSON().p_rotate)rotated=true;return reply(200,rotated?'T9K7-M4P8-R2H6':'K7M4-P8R2-H6T9')}
   if(u.pathname.endsWith('/chef_join_by_code_v3')){if(req.postDataJSON().p_code==='K7M4P8R2H6T9'&&rotated)return reply(200,{result:'invalid'});assert.equal(req.postDataJSON().p_code,'T9K7M4P8R2H6');multi=true;return reply(200,{result:'joined',family_id:fid2})}
   if(u.pathname.endsWith('/chef_notebook_page')){const q=req.postDataJSON();assert.ok([fid,...(multi?[fid2]:[])].includes(q.p_family));const index=q.p_index||0;return reply(200,{total:2,index,item:{id:q.p_family+'-'+index,kind:'note',title:(q.p_family===fid?'Первая':'Вторая')+' запись '+index,body:'QA',author_id:other}})}
   if(u.pathname.endsWith('/chef_inbox_v2'))return reply(200,null);
   if(u.pathname.endsWith('/chef_people')||u.pathname.endsWith('/chef_people_v2')){
    const family=u.pathname.endsWith('/chef_people_v2')?req.postDataJSON().p_family:fid;
    if(account===other||![fid,...(multi?[fid2]:[])].includes(family))return reply(403,{code:'42501',message:'not a member'});
    return reply(200,{family,people:[{id:other,name:'Синтетический участник QA'}]});
   }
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
  const launch=origin+'/GNOME-Recipes/chef/';
  await p.goto(launch+'?invite=old-synthetic#invite=old-synthetic');
  await p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing);
  assert.equal(await p.evaluate(()=>location.search.includes('invite')||location.hash.includes('old-synthetic')),false);
  assert.equal(calls.some(x=>x.includes('chef_join')),false);
  const login=async(page,email)=>{
    await page.locator('nav [data-page=family]').click();
    await page.getByRole('button',{name:'Вход',exact:true}).click();
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill('synthetic-not-real');
    await page.getByRole('button',{name:'Войти',exact:true}).click();
  };
  const sibling=await ctx.newPage();await sibling.goto(launch);await sibling.waitForFunction(()=>typeof ready!=='undefined'&&ready);
  await login(sibling,'synthetic@example.invalid');await sibling.waitForFunction(id=>session?.user?.id===id,uid);
  assert.deepEqual(await p.evaluate(()=>store.get('favorites',[])),['1']);
  await p.locator('nav [data-page=family]').click();await p.getByRole('button',{name:'Вход',exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'Регистрация',exact:true}).count(),1);assert.equal(await p.locator('input[type=email]').count(),0);await p.getByRole('button',{name:'Вход',exact:true}).click();await p.locator('input[type=email]').fill('synthetic@example.invalid');await p.locator('input[type=password]').fill('synthetic-not-real');
  await p.getByRole('button',{name:'Войти',exact:true}).click();
  await p.waitForFunction(()=>familyState.snapshot().status==='ready'&&familyState.snapshot().mode==='legacy');
  await p.getByText('Семья QA',{exact:true}).first().waitFor();
  assert.equal(await p.evaluate(()=>store.owner),'user:'+uid);
  assert.ok(calls.includes('/rest/v1/rpc/chef_my_families_v2'));assert.ok(calls.includes('/rest/v1/chef_families'));
  assert.deepEqual(await p.evaluate(()=>store.get('favorites',[])),[]);
  await p.locator('nav button[data-page=home]').click();
  const home=p.locator('.home-family');await home.waitFor();assert.match(await home.innerText(),/Записки с домашней кухни/);assert.doesNotMatch(await home.innerText(),/Семья QA/);
  assert.equal(await p.locator('.family-v2-home-switch').count(),0);
  await home.click();await p.getByText('Первая запись 0',{exact:true}).waitFor();
  assert.equal(await p.getByLabel('Сменить семью',{exact:true}).count(),0);
  await p.getByRole('button',{name:'Следующая →',exact:true}).click();await p.getByText('Первая запись 1',{exact:true}).waitFor();
  await p.evaluate(()=>{window.qaNotebookDialog=document.querySelector('dialog.family-v2-dialog');window.qaNotebookRoute=location.hash});
  multi=true;await p.evaluate(()=>familyState.refresh());const chooser=p.getByLabel('Сменить семью',{exact:true});await chooser.waitFor();
  assert.equal(await chooser.inputValue(),fid);
  await chooser.selectOption(fid2);await p.getByText('Вторая запись 0',{exact:true}).waitFor();
  assert.equal(await p.evaluate(()=>document.querySelector('dialog.family-v2-dialog')===window.qaNotebookDialog&&location.hash===window.qaNotebookRoute),true);
  assert.equal(await p.getByText('Первая запись 1',{exact:true}).count(),0);
  await chooser.selectOption(fid);await p.getByText('Первая запись 1',{exact:true}).waitFor();
  assert.equal(await p.evaluate(()=>document.querySelector('dialog.family-v2-dialog')===window.qaNotebookDialog),true);
  multi=false;await p.evaluate(()=>familyState.refresh());assert.equal(await p.getByLabel('Сменить семью',{exact:true}).count(),0);
  assert.equal(await p.getByText('Первая запись 1',{exact:true}).count(),1);
  await p.locator('.family-v2-dialog').getByRole('button',{name:'Закрыть',exact:true}).click();
  await p.locator('nav [data-page=family]').click();
  await p.getByRole('heading',{name:'Моя семья',exact:true}).waitFor();
  await p.getByRole('button',{name:'Рецепты: Синтетический участник QA',exact:true}).waitFor();
  await p.getByRole('button',{name:'Управление семьёй',exact:true}).click();
  await p.getByRole('button',{name:'Пригласить в семью',exact:true}).click();
  await p.getByLabel('Код вашей семьи').waitFor();
  assert.equal(await p.getByLabel('Код вашей семьи').inputValue(),'K7M4-P8R2-H6T9');
  await p.getByRole('button',{name:'Заменить код',exact:true}).click();
  await p.getByRole('button',{name:'Заменить',exact:true}).click();
  await p.getByLabel('Код вашей семьи').waitFor();assert.equal(await p.getByLabel('Код вашей семьи').inputValue(),'T9K7-M4P8-R2H6');
  assert.equal(rotated,true);
  await p.locator('.family-v2-dialog').getByRole('button',{name:'Закрыть',exact:true}).click();
  await p.getByRole('button',{name:'Добавить семью',exact:true}).click();
  await p.getByRole('heading',{name:'Присоединиться к семье',exact:true}).waitFor();
  assert.equal(await p.getByRole('button',{name:'Создать семью',exact:true}).count(),0);
  await p.getByLabel('Код приглашения').fill('t9k7 m4p8-r2h6');
  await p.getByRole('button',{name:'Присоединиться',exact:true}).click();
  await p.waitForFunction(()=>familyState.snapshot().status==='ready'&&familyState.snapshot().rows.length===2);
  await p.getByRole('heading',{name:'Мои семьи',exact:true}).waitFor();
  const out=path.resolve('.chef-visual','family',engine);fs.mkdirSync(out,{recursive:true});
  for(const [w,h] of [[390,844],[844,390],[820,1180],[1180,820]]){
    await p.setViewportSize({width:w,height:h});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await p.screenshot({path:path.join(out,'profile-owner-'+w+'x'+h+'.png'),fullPage:true});
  }
  await p.evaluate(async id=>{
    familyState.draft(id,'qa-draft',{body:'Черновик QA'});const pending=familyState.refresh();
    if(familyState.snapshot().status!=='checking'||familyState.snapshot().rows.length)throw Error('Missing protection during refresh');
    await pending;
  },fid);
  assert.deepEqual(await p.evaluate(id=>familyState.draft(id,'qa-draft'),fid),{body:'Черновик QA'});
  await p.getByText('Настройки аккаунта',{exact:true}).click();await p.getByRole('button',{name:'Выйти',exact:true}).click();await p.waitForFunction(()=>store.owner==='guest');
  await sibling.waitForFunction(()=>store.owner==='guest'&&!session);
  assert.deepEqual(await p.evaluate(()=>store.get('favorites',[])),['1']);assert.equal(await p.evaluate(()=>localStorage.getItem('gnome-chef-web:favorites')),'["1"]');
  await sibling.getByRole('button',{name:'Регистрация',exact:true}).click();
  await sibling.getByLabel('Ваше имя',{exact:true}).fill('Участник QA');
  await sibling.locator('input[type=email]').fill('other@example.invalid');
  await sibling.locator('input[type=password]').fill('synthetic-not-real');
  await sibling.getByRole('button',{name:'Зарегистрироваться',exact:true}).click();
  await sibling.getByLabel('Код из письма',{exact:true}).fill('123456');
  await sibling.getByRole('button',{name:'Подтвердить почту',exact:true}).click();
  await sibling.waitForFunction(id=>store.owner==='user:'+id&&familyState.snapshot().status==='ready',other);
  assert.deepEqual(await sibling.evaluate(()=>familyState.snapshot().rows),[]);
  assert.deepEqual(await sibling.evaluate(()=>store.get('favorites',[])),[]);
  assert.equal(await p.evaluate(()=>store.owner),'guest');
  assert.equal(await p.getByText('Семья QA',{exact:true}).count(),0);
  assert.equal(await p.getByText('Синтетический участник QA',{exact:true}).count(),0);
  assert.ok(calls.includes('/auth/v1/signup')&&calls.includes('/auth/v1/verify'));
  await sibling.close();
  assert.deepEqual(errors,[]);
 }finally{await ctx.close();await b.close()}
});
