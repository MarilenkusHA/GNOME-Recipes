'use strict';
/* Real isolated PostgREST + synthetic auth adapter. No production service or real user. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process'),{chromium,webkit}=require('playwright');
const root=path.resolve(__dirname,'../..'),engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium,out=path.join(root,'.chef-visual','family-v2',engine),rest='http://127.0.0.1:54330';
const secret=process.env.CHEF_TEST_JWT_SECRET;
const F=require('../family-v2.js');
const ids={};for(const actor of ['a','b','c','x','y'])ids[actor]=crypto.createHash('md5').update('pwa15-'+engine+'-'+actor).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
const email=actor=>'pwa15-'+engine+'-'+actor+'@example.invalid';
const b64=x=>Buffer.from(x).toString('base64url');
function jwt(actor){const a=b64(JSON.stringify({alg:'HS256',typ:'JWT'})),b=b64(JSON.stringify({sub:ids[actor],role:'authenticated',exp:Math.floor(Date.now()/1000)+3600}));return a+'.'+b+'.'+crypto.createHmac('sha256',secret).update(a+'.'+b).digest('base64url')}
const tokens=new Map(Object.keys(ids).map(a=>[jwt(a),a]));
const tokenFor=actor=>[...tokens].find(([,a])=>a===actor)[0];
async function rpc(actor,name,args={}){
 const response=await fetch(rest+'/rpc/'+name,{method:'POST',headers:{Authorization:'Bearer '+tokenFor(actor),'Content-Type':'application/json'},body:JSON.stringify(args),cache:'no-store',redirect:'error'});const raw=await response.text();let data=raw?JSON.parse(raw):null;
 if(!response.ok)throw Object.assign(Error(name+' '+response.status+' '+JSON.stringify(data)),{code:data?.code,status:response.status});return data
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function seed(){
 assert.ok(secret&&secret.includes('local-isolated'),'synthetic JWT key required');
 for(const actor of Object.keys(ids))execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-c',"insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values ('"+ids[actor]+"','"+email(actor)+"',now(),'{\"display_name\":\"QA "+engine+" "+actor+"\"}')"],{stdio:'pipe'});
 const A=await rpc('a','chef_create_family_v2',{p_name:'Одинаковое имя',p_request:crypto.randomUUID()}),B=await rpc('b','chef_create_family_v2',{p_name:'Мамина кухня',p_request:crypto.randomUUID()}),C=await rpc('c','chef_create_family_v2',{p_name:'Одинаковое имя',p_request:crypto.randomUUID()});
 const inviteB=await rpc('b','chef_invite',{p_family:B,p_email:email('a')}),inviteC=await rpc('c','chef_invite',{p_family:C,p_email:email('a')});
 for(const [actor,family] of [['a',A],['b',B]]){const t=await rpc(actor,'chef_invite',{p_family:family,p_email:email('y')});await rpc('y','chef_join_v2',{p_token:t})}
 const noteB=await rpc('b','chef_write_note',{p_family:B,p_title:'QA private B',p_body:'QA ONLY B CONTENT'});
 return {A,B,C,inviteB,inviteC,noteB}
}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf'};
async function serve(){
 const calls=[],server=http.createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1');const headers={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'"};
   const json=(status,data)=>res.writeHead(status,{...headers,'Content-Type':'application/json'}).end(JSON.stringify(data));
   if(u.pathname.startsWith('/auth/v1/')||u.pathname.startsWith('/rest/v1/')){
    const parts=[];for await(const chunk of req)parts.push(chunk);const raw=Buffer.concat(parts),body=raw.length?JSON.parse(raw):null,token=(req.headers.authorization||'').replace(/^Bearer /,''),actor=tokens.get(token);
    calls.push({path:u.pathname,method:req.method,actor:actor||null});
    if(u.pathname.startsWith('/auth/v1/')){
     const user=a=>({id:ids[a],email:email(a),email_confirmed_at:'2026-01-01T00:00:00Z'});
     if(u.pathname==='/auth/v1/token'&&body?.password==='synthetic-test-password'){const a=Object.keys(ids).find(a=>email(a)===body.email);if(a)return json(200,{access_token:tokenFor(a),refresh_token:'test-refresh-'+a,expires_at:Math.floor(Date.now()/1000)+3500,user:user(a)})}
     if(u.pathname==='/auth/v1/user'&&actor)return json(200,user(actor));
     if(u.pathname==='/auth/v1/logout'&&actor)return json(200,{});
     return json(401,{code:'42501'});
    }
    const target=new URL(u.pathname.slice('/rest/v1'.length)+u.search,rest);
    const upstream=await fetch(target,{method:req.method,headers:{Authorization:req.headers.authorization||'',Accept:'application/json','Content-Type':'application/json',...(req.headers.prefer?{Prefer:req.headers.prefer}:{})},body:raw.length?raw:undefined,redirect:'error'});
    const bytes=Buffer.from(await upstream.arrayBuffer());res.writeHead(upstream.status,{...headers,'Content-Type':'application/json'}).end(bytes);return;
   }
   if(!u.pathname.startsWith('/GNOME-Recipes/')){res.writeHead(404,headers).end();return}
   const rel=u.pathname.slice('/GNOME-Recipes/'.length)||'index.html';let file=path.resolve(root,rel);if(u.pathname.endsWith('/'))file=path.join(file,'index.html');
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404,headers).end();return}
   let bytes=fs.readFileSync(file);
   if(file===path.join(root,'chef/index.html'))bytes=Buffer.from(bytes.toString().replace('</head>','<meta name="chef-family-qa-key" content="synthetic-local-only"></head>'));
   res.writeHead(200,{...headers,'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);
  }catch(e){if(!res.headersSent)res.writeHead(500,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({code:'TEST_PROXY',message:String(e.message)}))}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;return {server,calls,origin,url:origin+'/GNOME-Recipes/chef/'}
}
async function login(p,actor,url){await p.goto(url);await p.waitForFunction(()=>typeof ready!=='undefined'&&ready);await p.locator('#masthead-settings').click();await p.locator('input[type=email]').fill(email(actor));await p.locator('input[type=password]').fill('synthetic-test-password');await p.getByRole('button',{name:'Войти',exact:true}).click();await p.waitForFunction(()=>familyState.snapshot().status==='ready');await p.locator('.family-v2-card').waitFor()}
const modal=p=>p.locator('.family-v2-dialog[open]');
const click=(p,name)=>modal(p).getByRole('button',{name,exact:true}).click();
const snap=async(p,name)=>{await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});await p.screenshot({path:path.join(out,name+'.png'),fullPage:true})};
const waitReady=p=>p.waitForFunction(()=>familyState.snapshot().status==='ready');
async function geometry(p,label){const data=await p.evaluate(()=>{const d=document.querySelector('.family-v2-dialog[open]'),b=d?.querySelector('.family-v2-body');return {viewport:innerWidth,document:document.documentElement.scrollWidth,dialog:d?.getBoundingClientRect().width,body:b?.scrollWidth,bodyClient:b?.clientWidth,buttons:[...(d?.querySelectorAll('button')||[])].filter(x=>x.offsetWidth&&x.offsetHeight).map(x=>({text:x.textContent.slice(0,40),h:x.getBoundingClientRect().height}))}});assert.ok(data.document<=data.viewport+1,label+' document overflow');assert.ok(data.dialog<=data.viewport+1,label+' modal overflow');assert.ok(data.body<=data.bodyClient+1,label+' list overflow');assert.ok(data.buttons.every(b=>b.h>=43.5),label+' touch target');return data}
test(engine+' actual local v2 multi-family UI, privacy, invitation and device geometry',{timeout:240000},async()=>{
 fs.mkdirSync(out,{recursive:true});const fixture=await seed(),stand=await serve(),results=[],externals=[],errors=[];let browser,ctxA,ctxB,ctxX;
 const record=(name,detail={})=>results.push({name,result:'PASS',...detail});
 try{
  browser=await driver.launch({headless:true});ctxA=await browser.newContext({viewport:{width:375,height:667},serviceWorkers:'allow'});ctxB=await browser.newContext({viewport:{width:820,height:1180}});ctxX=await browser.newContext({viewport:{width:320,height:568}});
  const a=await ctxA.newPage(),b=await ctxB.newPage(),x=await ctxX.newPage();for(const p of [a,b,x]){p.on('pageerror',e=>errors.push(String(e.message)));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(stand.origin))externals.push(r.url())})}
  await login(x,'x',stand.url);await x.getByText('Вы пока не состоите в семье',{exact:true}).waitFor();await snap(x,'0-families');record('zero families');
  await login(a,'a',stand.url);assert.equal(await a.evaluate(()=>familyState.snapshot().rows.length),1);await snap(a,'1-family');record('one family and pending invitations');
  await a.getByRole('button',{name:'Мамина кухня',exact:true}).click();await modal(a).getByText('Вас приглашают в семью «Мамина кухня».',{exact:true}).waitFor();assert.equal((await rpc('a','chef_my_families_v2')).length,1);await snap(a,'invite-confirmation');await click(a,'Вступить');await a.waitForFunction(()=>familyState.snapshot().rows.length===2);await modal(a).waitFor({state:'detached'});
  await a.getByRole('button',{name:'Одинаковое имя',exact:true}).click();await modal(a).getByText('Вас приглашают в семью «Одинаковое имя».',{exact:true}).waitFor();await click(a,'Вступить');await a.waitForFunction(()=>familyState.snapshot().rows.length===3);await modal(a).waitFor({state:'detached'});
  await a.getByRole('button',{name:'Сменить семью',exact:true}).click();await modal(a).locator('.family-v2-row').first().waitFor();assert.equal(await modal(a).locator('.family-v2-row').count(),3);assert.equal(await modal(a).locator('.family-v2-choose[aria-current=true]').count(),1);assert.equal(await modal(a).getByText('Одинаковое имя',{exact:true}).count(),2);await snap(a,'3-families-duplicate');record('three families, duplicate names, explicit invite confirmation');
  const metrics=[];for(const [w,h,zoom] of [[320,568,1],[375,667,1],[820,1180,1],[1180,820,1],[320,568,1.5],[820,1180,2]]){await a.setViewportSize({width:w,height:h});await a.evaluate(z=>document.documentElement.style.fontSize=(16*z)+'px',zoom);metrics.push({w,h,zoom,...await geometry(a,w+'x'+h+'-'+zoom)});await snap(a,'picker-'+w+'x'+h+'-'+zoom)}
  await a.evaluate(()=>document.documentElement.style.fontSize='');await a.setViewportSize({width:375,height:667});await click(a,'Закрыть');assert.equal(await a.evaluate(()=>document.activeElement?.textContent),'Сменить семью');record('viewport and focus matrix',{metrics});
  await a.getByRole('button',{name:'Сменить семью',exact:true}).click();
  const aRow=modal(a).locator('.family-v2-row').filter({hasText:'Владелец'});await aRow.getByRole('button',{name:'Управление',exact:true}).click();await click(a,'Переименовать для всех');await modal(a).getByLabel('Название семьи').fill('Наш дом');await snap(a,'common-rename');await click(a,'Сохранить');await modal(a).getByText('Общее название: Наш дом',{exact:true}).waitFor();await click(a,'К списку семей');
  const bRow=modal(a).locator('.family-v2-row').filter({hasText:'Мамина кухня'});await bRow.getByRole('button',{name:'Управление',exact:true}).click();assert.equal(await modal(a).getByRole('button',{name:'Переименовать для всех',exact:true}).count(),0);await click(a,'Назвать для себя');await modal(a).getByLabel('Название семьи').fill('Моя кухня');await snap(a,'personal-rename');await click(a,'Сохранить');await modal(a).getByText('Моя кухня',{exact:true}).waitFor();await click(a,'Закрыть');
  await login(b,'b',stand.url);const ownerB=(await rpc('b','chef_my_families_v2')).find(r=>r.id===fixture.B);assert.equal(ownerB.alias,null);await rpc('b','chef_rename_family_v2',{p_family:fixture.B,p_name:'Кухня родителей',p_version:ownerB.name_version});await a.evaluate(()=>loadFamily());assert.equal(await a.evaluate(id=>familyState.item(id).alias,fixture.B),'Моя кухня');assert.equal(await a.evaluate(id=>familyState.item(id).name,fixture.B),'Кухня родителей');record('shared and personal names independently persisted');
  const invite=await rpc('b','chef_invite',{p_family:fixture.B,p_email:email('x')});assert.equal(await rpc('a','chef_preview_invite_v2',{p_token:invite}),null);await assert.rejects(rpc('x','chef_people_v2',{p_family:fixture.A}),{code:'42501'});
  await a.evaluate(id=>familyState.select(id),fixture.A);await a.evaluate(()=>show('home'));await a.locator('.home-family').waitFor();const sendRequest=crypto.randomUUID(),sendArgs={p_family:fixture.B,p_to:ids.a,p_kind:'note',p_id:fixture.noteB,p_request:sendRequest};assert.equal(await rpc('b','chef_send',sendArgs),'sent');assert.equal(await rpc('b','chef_send',sendArgs),'sent');assert.equal(await rpc('b','chef_send',{...sendArgs,p_request:crypto.randomUUID()}),'busy');record('actual repeated request and unread delivery limit');await a.evaluate(()=>loadFamily());await a.locator('.home-inbox').getByRole('button',{name:'Открыть',exact:true}).click();await modal(a).getByText('QA ONLY B CONTENT',{exact:true}).waitFor();await a.waitForFunction(()=>!homeInbox);assert.equal(await a.evaluate(()=>familyState.snapshot().selected.id),fixture.A);await snap(a,'incoming-other-family');await click(a,'Назад');assert.equal(await rpc('a','chef_inbox_v2',{p_delivery:null}),null);record('incoming B read while selected A; ack after view');
  await a.evaluate(id=>familyState.select(id),fixture.B);await a.locator('.home-family').click();await modal(a).getByRole('button',{name:'Добавить записку',exact:true}).waitFor();await click(a,'Добавить записку');await modal(a).getByLabel('Название').fill('QA draft B');await modal(a).getByLabel('Приготовление').fill('QA UNSAVED PRIVATE DRAFT');await rpc('b','chef_remove_member',{p_family:fixture.B,p_user:ids.a});await a.evaluate(()=>loadFamily());await modal(a).waitFor({state:'detached'});assert.equal(await a.evaluate(id=>familyState.snapshot().rows.some(r=>r.id===id),fixture.B),false);assert.equal(await a.getByText('QA UNSAVED PRIVATE DRAFT',{exact:true}).count(),0);assert.equal(await rpc('a','chef_preview_invite_v2',{p_token:fixture.inviteB}),null);await assert.rejects(rpc('a','chef_people_v2',{p_family:fixture.B}),{code:'42501'});record('revocation while draft open; old link rejected');
  await a.evaluate(()=>show('family'));await a.locator('.family-v2-card').waitFor();await ctxA.setOffline(true);await a.evaluate(()=>loadFamily().catch(()=>{}));await a.getByText('Нет связи с семейным сервером.',{exact:true}).waitFor();await snap(a,'access-error-offline');assert.equal(await a.getByRole('button',{name:'Создать семью',exact:true}).count(),0);await ctxA.setOffline(false);await a.evaluate(()=>loadFamily());await waitReady(a);record('offline distinct from empty membership');
  const second=await ctxA.newPage();await login(second,'a',stand.url);await second.evaluate(id=>familyState.select(id),fixture.A);await second.evaluate(()=>show('home'));await second.locator('.home-family').click();await modal(second).getByRole('button',{name:'Добавить записку',exact:true}).waitFor();await a.getByRole('button',{name:'Выйти',exact:true}).click();await a.waitForFunction(()=>!session);await second.waitForFunction(()=>!session);await modal(second).waitFor({state:'detached'});assert.equal(await second.evaluate(()=>familyState.snapshot().status),'signed-out');await second.close();record('logout from another tab closes private notebook');await a.goBack().catch(()=>{});assert.equal(await a.getByText('QA ONLY B CONTENT',{exact:true}).count(),0);assert.equal(await a.evaluate(()=>familyState.snapshot().status),'signed-out');
  const cachePaths=await a.evaluate(async()=>{const out=[];for(const k of await caches.keys())for(const req of await(await caches.open(k)).keys())out.push(req.url);return out});assert.ok(!cachePaths.some(u=>/\/(?:rest|auth)\/v1\//.test(u)));record('logout/back and no authenticated SW cache',{cacheEntries:cachePaths.length});
  assert.deepEqual(externals,[]);assert.deepEqual(errors,[]);assert.ok(stand.calls.some(c=>c.path.endsWith('/chef_my_families_v2')));assert.ok(stand.calls.some(c=>c.path.endsWith('/chef_join_v2')));record('real HTTP PostgREST path, no external traffic',{requests:stand.calls.length});
 }finally{fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({engine,results,errors,externals},null,2));await ctxA?.close();await ctxB?.close();await ctxX?.close();await browser?.close();await new Promise(r=>stand.server.close(r))}
});
