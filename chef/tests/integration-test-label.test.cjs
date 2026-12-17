'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright'),{build}=require('../tools/test-shell.cjs');
const engine=process.env.CHEF_BROWSER||'webkit',driver=engine==='webkit'?webkit:chromium;
test(engine+' isolated shell keeps the official identity, separate cache and no account access',{timeout:60000},async t=>{
  const dest=fs.mkdtempSync(path.join(os.tmpdir(),'chef172-test-'));t.after(()=>fs.rmSync(dest,{recursive:true,force:true}));
  const {namespace}=build(dest),requests=[];
  const server=http.createServer((req,res)=>{
    const u=new URL(req.url,'http://127.0.0.1'), prefix='/GNOME-Recipes/';
    if(!u.pathname.startsWith(prefix)){requests.push(u.pathname);return res.writeHead(404).end()}
    const rel=u.pathname.slice(prefix.length),f=path.resolve(dest,rel==='chef/'?'chef/index.html':rel);
    if(!f.startsWith(dest+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return res.writeHead(404).end();
    const mime={'.html':'text/html; charset=utf-8','.webmanifest':'application/manifest+json','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.ttf':'font/ttf','.mp3':'audio/mpeg'};
    res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-cache','Content-Security-Policy':"connect-src 'self'"}).end(fs.readFileSync(f));
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r)}));
  const b=await driver.launch();t.after(()=>b.close());
  const ctx=await b.newContext({viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'});
  const p=await ctx.newPage(),out=path.resolve('.chef-visual','test-label',engine);fs.mkdirSync(out,{recursive:true});
  await p.goto('http://127.0.0.1:'+server.address().port+'/GNOME-Recipes/chef/');
  await p.waitForFunction(()=>typeof ready!=='undefined'&&ready);
  assert.equal(await p.title(),'Кулинарная книга Гнома');
  assert.equal(await p.locator('.test-marker').count(),0);
  assert.match(await p.locator('#pwa-install').innerText(),/Кулинарная книга Гнома/);
  assert.equal(await p.locator('meta[name=apple-mobile-web-app-title]').getAttribute('content'),'Кулинарная книга Гнома');
  assert.deepEqual(await p.evaluate(async()=>{const m=await (await fetch('./manifest.webmanifest')).json();return [m.name,m.short_name,m.scope,m.id]}),['Кулинарная книга Гнома','Кулинарная книга Гнома','./','./']);
  await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  assert.deepEqual(await p.evaluate(()=>caches.keys()),['gnome-chef-test-shell-'+namespace]);
  await p.locator('#masthead-settings').click();
  assert.equal(await p.getByRole('button',{name:'Регистрация',exact:true}).count(),0);
  await p.getByText('Гостевой режим',{exact:true}).waitFor();
  const visible=await p.locator('body').innerText();assert.doesNotMatch(visible,/\b(?:TEST|DEBUG|DEV|QA|PWA|Android|GitHub|Supabase|API)\b/);
  assert.deepEqual(requests,[]);
  await p.screenshot({path:path.join(out,'isolated-install-test.png'),fullPage:true});
  await ctx.close();
});
