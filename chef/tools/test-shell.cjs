'use strict';
// Build an isolated shell without connecting account or family APIs.
const fs=require('node:fs'),path=require('node:path');
const {root,core,canonical,render,sha}=require('./shell-release.cjs');
const build=(dir,{publicBook=false}={})=>{
  const sw=fs.readFileSync(path.join(root,'chef/sw.js'),'utf8'),app=path.join(dir,'chef');
  for(const name of new Set(core(sw).map(canonical))){
    const source=path.resolve(root,'chef',name),dest=path.resolve(app,name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);
  }
  const exact=(str,from,to)=>{if(!str.includes(from))throw Error('Missing isolation anchor '+from);return str.replace(from,to)};
  const apply=(name,fn)=>{const f=path.join(app,name);fs.writeFileSync(f,fn(fs.readFileSync(f,'utf8')))};
  if(publicBook)apply('index.html',html=>{
    // A versioned entry can recover from an older installed worker without clearing user data.
    const revision=sha(fs.readFileSync(path.join(app,'chef.js'))).slice(0,16);
    html=html.replace(/((?:src|href)="\.\/(?:chef\.js|[^"]+\.css))"/g,'$1?rev='+revision+'"');
    html=exact(html,"img-src 'self' data:","img-src 'self' data: https://raw.githubusercontent.com");
    html=exact(html,"connect-src 'self' https://xekbzeeiohkuboxveezn.supabase.co","connect-src 'self' https://raw.githubusercontent.com");
    return exact(html,'<meta name="referrer"','<meta name="chef-public-book" content="https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/main/">\n<meta name="referrer"')
  });
  apply('chef.js',js=>exact(js.replace(/^const BASE=.*;$/m,"const BASE='', KEY='';"),'function localFamilyConfig(){','function localFamilyConfig(){return null;'));
  const markup=render(sw,app),namespace=sha("live-test-activation-v1\n"+markup).slice(0,20);
  fs.writeFileSync(path.join(app,'sw.js'),markup.replace(/const CACHE=.*;/,"const CACHE='gnome-chef-test-shell-"+namespace+"', PUBLIC='gnome-chef-test-public-"+namespace+"';").replace(/^const OLD=.*;$/m,'const OLD=[];').replace('// No skipWaiting: active clients keep the old complete shell until they close.','await self.skipWaiting();'));
  if(publicBook){
    const worker=path.join(app,'sw.js');
    const code=fs.readFileSync(worker,'utf8').replace('const r=e.request,u=new URL(r.url);',`const r=e.request,u=new URL(r.url);
  if(u.origin===ROOT.origin&&/^\\?rev=[a-f0-9]{16}$/.test(u.search)){
    const clean=new URL(u);clean.search='';clean.hash='';
    if(shell.has(clean.href)){
      e.respondWith((async()=>{const c=await caches.open(CACHE);return await c.match(clean.href)||fetch(r)})());return;
    }
  }`);
    fs.writeFileSync(worker,code);
  }
  return {name:'Кулинарная книга Гнома',namespace,dir};
};
module.exports={build};
