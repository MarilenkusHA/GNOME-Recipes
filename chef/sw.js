'use strict';
// A version identifies the complete shell. Never reuse this cache name for changed shell bytes.
const ROOT=new URL('./',self.location.href);
const CACHE='gnome-chef-pwa-shell-v60', PUBLIC='gnome-chef-pwa-public-v60';
const OLD=['gnome-chef-pwa-shell-v59','gnome-chef-pwa-public-v59','gnome-chef-pwa-shell-v58','gnome-chef-pwa-public-v58','gnome-chef-pwa-shell-v57','gnome-chef-pwa-public-v57','gnome-chef-pwa-shell-v56','gnome-chef-pwa-public-v56','gnome-chef-pwa-shell-v54','gnome-chef-pwa-public-v54','gnome-chef-pwa-shell-v48','gnome-chef-pwa-public-v48','gnome-chef-pwa-shell-v46','gnome-chef-pwa-public-v46','gnome-chef-pwa-shell-v44','gnome-chef-pwa-public-v44','gnome-chef-pwa-shell-v42','gnome-chef-pwa-public-v42','gnome-chef-pwa-shell-v40','gnome-chef-pwa-public-v40','gnome-chef-pwa-shell-v38','gnome-chef-pwa-public-v38','gnome-chef-pwa-shell-v36','gnome-chef-pwa-public-v36','gnome-chef-pwa-shell-v34','gnome-chef-pwa-public-v34','gnome-chef-pwa-shell-v32','gnome-chef-pwa-public-v32','gnome-chef-pwa-shell-v30','gnome-chef-pwa-public-v30','gnome-chef-pwa-shell-v28','gnome-chef-pwa-public-v28','gnome-chef-pwa-shell-v27','gnome-chef-pwa-public-v27','gnome-chef-pwa-shell-v26','gnome-chef-pwa-public-v26','gnome-chef-pwa-shell-v25','gnome-chef-pwa-public-v25','gnome-chef-pwa-shell-v24','gnome-chef-pwa-public-v24','gnome-chef-pwa-shell-v23','gnome-chef-pwa-public-v23','gnome-chef-pwa-shell-v21','gnome-chef-pwa-public-v21','gnome-chef-pwa-shell-v22','gnome-chef-pwa-public-v22','gnome-chef-pwa-shell-v20','gnome-chef-pwa-public-v20','gnome-chef-pwa-shell-v19','gnome-chef-pwa-public-v19','gnome-chef-pwa-shell-v18','gnome-chef-pwa-public-v18','gnome-chef-pwa-shell-v17','gnome-chef-pwa-public-v17','gnome-chef-pwa-shell-v16','gnome-chef-pwa-public-v16','gnome-chef-pwa-shell-v15','gnome-chef-pwa-public-v15','gnome-chef-pwa-shell-v14','gnome-chef-pwa-public-v14','gnome-chef-pwa-shell-v13','gnome-chef-pwa-public-v13','gnome-chef-pwa-shell-v12','gnome-chef-pwa-public-v12','gnome-chef-pwa-shell-v11','gnome-chef-pwa-public-v11','gnome-chef-pwa-shell-v10','gnome-chef-pwa-public-v10','gnome-chef-pwa-shell-v9','gnome-chef-pwa-public-v9','gnome-chef-pwa-shell-v8','gnome-chef-pwa-public-v8','gnome-chef-pwa-v3','gnome-chef-pwa-shell-v4','gnome-chef-pwa-public-v4','gnome-chef-pwa-shell-v5','gnome-chef-pwa-public-v5','gnome-chef-pwa-shell-v6','gnome-chef-pwa-public-v6','gnome-chef-pwa-shell-v7','gnome-chef-pwa-public-v7'];
const CORE=['./art/quick-bell.mp3','./art/quick-ingredients.css','./art/quick-basket.webp','./art/cooking-reading.css','./art/cook-lcd-short-active.png','./art/cook-lcd-short-expired.png','./art/cook-lcd-long-active.png','./art/cook-lcd-long-expired.png','./art/cook-timer-button.webp','./art/cook-character-tip.webp','./art/cook-character-waiting.webp','./art/cook-character-warning.png','./art/cook-character-success.webp','./art/method-dialog.css','./art/method-knead_manual.webp','./art/method-knead_mixer.webp','./art/method-breadmaker.webp','./art/method-air_fryer.webp','./art/method-oven.webp','./art/method-frying_pan.webp','./art/method-multicooker.webp','./art/method-steamer.webp','./art/method-pot.webp','./art/method-grill.webp','./art/method-microwave.webp','./art/method-no_heat.webp','./art/recipe-page.css','./art/recipe-product-ingredients-water.webp','./art/recipe-product-ingredients-milk.webp','./art/recipe-product-ingredients-butter.webp','./art/recipe-product-ingredients-salt.webp','./art/recipe-product-ingredients-sugar.webp','./art/recipe-product-ingredients-flour.webp','./art/recipe-product-ingredients-yeast.webp','./art/recipe-product-ingredients-vegetable_oil.webp','./art/recipe-product-ingredients-chicken.webp','./art/recipe-product-ingredients-prunes.webp','./art/recipe-product-ingredients-cheese.webp','./art/recipe-product-ingredients-sour_cream.webp','./art/recipe-product-ingredients-garlic.webp','./art/recipe-product-ingredients-mustard.webp','./art/recipe-product-ingredients-spices.webp','./art/recipe-product-ingredients-walnuts.webp','./art/recipe-product-ingredients-eggs.webp','./art/recipe-product-ingredients-pork.webp','./art/recipe-product-ingredients-soy_sauce.webp','./art/recipe-product-ingredients-honey.webp','./art/recipe-product-ingredients-dry_pasta.webp','./art/recipe-product-ingredients-shrimp.webp','./art/recipe-product-ingredients-cream.webp','./art/recipe-product-ingredients-teriyaki.webp','./art/recipe-product-ingredients-rice.webp','./art/recipe-product-product_icons-mayonnaise.webp','./art/recipe-product-product_icons-roe.webp','./art/recipe-product-product_icons-crab_sticks.webp','./art/recipe-product-ingredients-fish.webp','./art/recipe-product-product_icons-nori.webp','./art/recipe-product-product_icons-kefir.webp','./art/recipe-product-ingredients-onion.webp','./art/recipe-product-ingredients-potato.webp','./art/recipe-product-ingredients-tomato.webp','./art/recipe-product-ingredients-carrot.webp','./art/recipe-product-ingredients-greens.webp','./art/recipe-product-ingredients-mushrooms.webp','./art/recipe-product-ingredients-beef.webp','./art/recipe-product-ingredients-lemon.webp','./art/recipe-product-ingredients-tomato_paste.webp','./art/catalog.css','./art/catalog-breakfast.webp','./art/catalog-drinks.webp','./art/catalog-baking.webp','./art/catalog-main_dishes.webp','./art/catalog-soups.webp','./art/catalog-salads.webp','./art/catalog-meat.webp','./art/catalog-seafood.webp','./art/catalog-pasta.webp','./art/catalog-desserts.webp','./art/catalog-air_fryer.webp','./art/catalog-bread_maker.webp','./art/catalog-steamer.webp','./art/catalog-mixer.webp','./art/catalog-oven.webp','./art/catalog-frying_pan.webp','./art/card-frames.css','./art/card-frame-v1.png','./art/card-frame-v11.png','./art/card-frame-featured.png','./art/cook-quiet-gnome.png','./art/home-timer-small.png','./art/home-timer-olive-left.png','./art/home-timer-olive-right.png','./art/home-family-olive.png','./art/home-soups.png','./art/home-main-dishes.png','./art/home-salads.png','./art/home-baking.png','./art/home-desserts.png','./art/home-cookbook.png','./art/home-timer.png','./art/home-pantry.png','./art/home-calculator.png','./art/home-next.png','./art/home-featured-olive.png','./art/home-timer-main.png','./art/home-family.png','./art/home-footer.png','./art/header-home.webp','./art/header-profile.webp','./art/paper-mirror.png','./art/olive-left.png','./art/olive-right.png','./art/nav-home.png','./art/nav-recipes.png','./art/nav-cook.png','./art/nav-plan.png','./art/nav-profile.png','./art/nav-shopping.png','./art/bell.png','./art/settings.png','./art/footer-divider.png','./art/chef_hat.png','./art/MarckScript-Regular.ttf','./','./index.html','./chef.css','./family-v2.css','./chef.js','./manifest.webmanifest'];
const urlFor=x=>new URL(x,ROOT).href;
const shell=new Set(CORE.map(urlFor));
const rootOK=ROOT.pathname==='/GNOME-Recipes/chef/';
self.addEventListener('install',e=>e.waitUntil((async()=>{
  if(!rootOK)throw Error('Unexpected PWA scope');
  try{const c=await caches.open(CACHE);await c.addAll(CORE.map(x=>new Request(urlFor(x),{cache:'reload',credentials:'omit',redirect:'error'})))}
  catch(e){await caches.delete(CACHE);throw e}
  // No skipWaiting: active clients keep the old complete shell until they close.
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  if(!rootOK)return;
  // Only explicitly known obsolete GNOME CHEF caches. Never remove unrelated caches or a waiting version.
  for(const name of OLD)await caches.delete(name);
  // No clients.claim: do not switch a running page to another version.
})()));
self.addEventListener('message',e=>{
  if(e.data?.type==='CHEF_SHELL_VERSION'&&e.ports?.[0])e.ports[0].postMessage({chefShell:1});
});
function safeImagePath(path){try{const p=path.split('/').map(decodeURIComponent);return p.length>=3&&['photos','ingredients','images','product-icons'].includes(p[0])&&p.every(x=>x&&x!=='.'&&x!=='..'&&!/[\\/?#\u0000-\u001f]/.test(x))&&/\.(webp|png|jpe?g)$/i.test(p.at(-1))}catch{return false}}
function publicAsset(u){
  const prefix=new URL('../recipes/',ROOT).pathname;
  return u.href===urlFor('./family-dinner.webp')||u.href===urlFor('../download/chef.webp')||u.href===urlFor('../download/family-cooking.webp')||
    u.pathname.startsWith(prefix)&&safeImagePath(u.pathname.slice(prefix.length));
}
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(!rootOK||r.method!=='GET'||u.origin!==ROOT.origin||r.headers.has('Authorization')||r.headers.has('apikey')||u.search)return;
  // Some browser engines preserve a navigation fragment in Request.url.
  // Route fragments never select a cache key; signed/query URLs still bypass us.
  u.hash='';
  const navigation=r.mode==='navigate'&&(u.href===ROOT.href||u.href===urlFor('./index.html'));
  const core=shell.has(u.href);
  // Root cookbook, editor, auth and arbitrary URLs are never intercepted.
  if(navigation||core){
    e.respondWith((async()=>{const c=await caches.open(CACHE);return await c.match(u.href)||Response.error()})());
    return;
  }
  if(r.destination!=='image'||!publicAsset(u))return;
  e.respondWith((async()=>{
    const c=await caches.open(PUBLIC);const old=await c.match(r);if(old)return old;
    const res=await fetch(r);
    const cc=res.headers.get('Cache-Control')||'';
    if(res.ok&&res.type==='basic'&&!res.redirected&&!/\b(private|no-store)\b/i.test(cc))try{await c.put(r,res.clone())}catch{}
    return res;
  })());
});
