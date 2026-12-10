'use strict';
const CACHE='gnome-chef-preview-pwa-v4', ROOT=new URL('./',self.location.href);
const REQUIRED=['./','./index.html','./chef.css','./chef.js','./manifest.webmanifest','./art/catalog_header.webp','./art/paper_main.webp','./art/divider_heart.webp','../data.json'];
const OPTIONAL=['../icons/icon-180.png','../icons/icon-192.png','../icons/icon-512.png','../index.html'];
const SHELL=[...REQUIRED,...OPTIONAL];
const urlFor=x=>new URL(x,ROOT).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  await c.addAll(REQUIRED.map(x=>new Request(urlFor(x),{cache:'reload'})));
  // A missing photo archive or icon must not prevent the core app from installing.
  await Promise.allSettled(OPTIONAL.map(x=>c.add(new Request(urlFor(x),{cache:'reload'}))));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('gnome-chef-preview-pwa-')&&k!==CACHE)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==ROOT.origin||r.headers.has('Authorization'))return;
  const publicRecipe=u.pathname.startsWith(new URL('../recipes/',ROOT).pathname)&&/\.(webp|png|jpe?g)$/.test(u.pathname);
  const known=SHELL.find(x=>new URL(x,ROOT).pathname===u.pathname);
  if(!publicRecipe&&!known)return;
  // Normalize query strings for the public application shell only.
  const key=known?urlFor(known):r;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE);
    try{
      const res=await fetch(r);
      if(res.ok){
        if(res.type==='basic')try{await c.put(key,res.clone())}catch{}
        return res;
      }
    }catch{}
    return await c.match(key)||Response.error();
  })());
});
