'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const store=require('../storage.js'),router=require('../router.js'),update=require('../update.js');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'legacy-fixture.json')));
const raw=Object.fromEntries(Object.entries(fixture).map(([k,v])=>[k,k==='gnome-chef-web:steps:999'?v:JSON.stringify(v)]));
test('legacy snapshot preserves raw, missing public IDs and valid related records',()=>{
 const s=store.prepare(raw);
 assert.deepEqual(s.legacy,raw);assert.deepEqual(s.scopes.guest.data.favorites,['1','12','999']);
 assert.equal(s.scopes.guest.data.plan[0].id,'12');assert.deepEqual(s.scopes.guest.data['ingredients:12'],{'0':true,'1':false});
 assert.equal(s.catalog.data['catalog-cache'].length,2);assert.equal(s.migration.complete,false);
 assert.equal(s.migration.quarantine['gnome-chef-web:steps:999'],'invalid JSON');
 assert.equal(s.migration.keys,Object.keys(raw).length);
});
test('private legacy IDs preserved in backup but not assigned',()=>{
 const id='family-12345678-1234-1234-1234-123456789abc';
 const data={'gnome-chef-web:favorites':JSON.stringify(['1',id]),['gnome-chef-web:steps:'+id]:'{"private":true}'};
 const s=store.prepare(data);assert.deepEqual(s.legacy,data);assert.deepEqual(s.scopes.guest.data.favorites,['1']);
 assert.equal(s.scopes.guest.data['steps:'+id],undefined);
});
test('invalid and duplicate catalog does not become a working snapshot',()=>{
 assert.equal(store.catalogValid([]),false);assert.equal(store.catalogValid([null]),false);
 assert.equal(store.catalogValid([{id:1,title:'x',stepGroups:[null]}]),false);
 assert.equal(store.catalogValid([{id:1,title:'x',stepGroups:[]},{id:1,title:'y',stepGroups:[]}]),false);
 assert.equal(store.catalogValid(fixture['gnome-chef-web:catalog-cache']),true);
});
test('available routes and fallback, no private text or IDs in route',()=>{
 for(const page of ['catalog','favorites','plan','shopping','family'])assert.deepEqual(router.parseHash('#/'+page).route,{page});
 assert.deepEqual(router.parseHash('#/recipe/12').route,{page:'recipe',id:'12'});
 for(const page of ['recipeSteps','calculator','cook','cookTimer','cookComplete'])assert.deepEqual(router.parseHash('#/'+page+'/12').route,{page:'recipe',id:'12'});
 for(const page of ['home','categories','timers','pantry'])assert.equal(router.parseHash('#/'+page).route.page,'catalog');
 for(const page of ['memberCatalog','profile'])assert.equal(router.parseHash('#/'+page).route.page,'family');
 assert.equal(router.parseHash('#/recipe/family-private').route.page,'catalog');
 assert.equal(router.parseHash('#/recipe/12/secret').route.page,'catalog');
});
test('safe update requires idle app and exact scope',()=>{
 assert.equal(update.canOfferUpdate(),true);for(const x of [{modal:true},{busy:true},{timers:1},{editing:true},{cooking:true}])assert.equal(update.canOfferUpdate(x),false);
 assert.equal(update.inScope('https://localhost/GNOME-Recipes/chef/'),true);
 assert.equal(update.inScope('https://localhost/GNOME-Recipes/editor/'),false);
});
test('install identity and SW policy',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'../manifest.webmanifest')));
 assert.deepEqual([manifest.id,manifest.start_url,manifest.scope,manifest.display,manifest.lang],['./','./','./','standalone','ru']);
 assert.match(manifest.name,/семейная кулинарная книга/);assert.equal(manifest.short_name,'GNOME CHEF');
 const icon=fs.readFileSync(path.join(__dirname,'../../download/chef.webp'));assert.equal(icon.toString('ascii',0,4),'RIFF');assert.equal(icon.toString('ascii',8,12),'WEBP');
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),sw=fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8');
 assert.match(html,/rel="apple-touch-icon" href="\.\.\/download\/chef.webp"/);
 assert.doesNotMatch(sw,/self\.skipWaiting\(|self\.clients\.claim\(/);
 assert.doesNotMatch(sw,/CORE=.*data\.json|CORE=.*\.\.\/index\.html/);
});
