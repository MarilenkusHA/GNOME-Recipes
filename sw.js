const PREFIX='gnome-recipes-';
const CACHE=PREFIX+'v1.2.3-standalone-cover';
const ROOT=new URL('./',self.location.href);
const FILES=['./index.html','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/icon-180.png','./icons/maskable-512.png'];
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(FILES.map(f=>new Request(new URL(f,ROOT),{cache:'reload'})));await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{const req=event.request,u=new URL(req.url);if(req.method!=='GET'||u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname))return;
 if(req.mode==='navigate'&&(u.pathname===ROOT.pathname||u.pathname===new URL('index.html',ROOT).pathname)){event.respondWith((async()=>{try{const response=await fetch(req);if(response.ok){const cache=await caches.open(CACHE);await cache.put(new URL('index.html',ROOT),response.clone());return response;}}catch{}return (await caches.match(new URL('index.html',ROOT),{cacheName:CACHE}))||Response.error();})());return;}
 if(FILES.some(f=>new URL(f,ROOT).pathname===u.pathname))event.respondWith((async()=>{const cached=await caches.match(req,{cacheName:CACHE,ignoreSearch:true});return cached||fetch(req);})());
});
