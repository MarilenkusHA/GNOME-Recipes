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
 assert.equal(store.legacyCatalogValid(fixture['gnome-chef-web:catalog-cache']),true);
 assert.equal(store.catalogValid(fixture['gnome-chef-web:catalog-cache']),false);
});
test('available routes and fallback, no private text or IDs in route',()=>{
 assert.deepEqual(router.parseHash('').route,{page:'home'});
 for(const page of ['catalog','favorites','plan','shopping','family','home','timers','pantry','calculator'])assert.deepEqual(router.parseHash('#/'+page).route,{page});
 assert.deepEqual(router.parseHash('#/recipe/12').route,{page:'recipe',id:'12'});
 assert.deepEqual(router.parseHash('#/calculator/12').route,{page:'calculator',id:'12'});
 for(const page of ['recipeSteps','cook','cookTimer','cookComplete'])assert.deepEqual(router.parseHash('#/'+page+'/12').route,{page:'recipe',id:'12'});
 assert.equal(router.parseHash('#/categories').route.page,'catalog');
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
 const name='Кулинарная книга Гнома';assert.equal(manifest.name,name);assert.equal(manifest.short_name,name);
 assert.deepEqual(manifest.icons,[{src:'../download/chef.webp',sizes:'any',type:'image/webp',purpose:'any'}]);
 const icon=fs.readFileSync(path.join(__dirname,'../../download/chef.webp'));assert.equal(icon.toString('ascii',0,4),'RIFF');assert.equal(icon.toString('ascii',8,12),'WEBP');
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),sw=fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8');
 assert.ok(html.includes('<title>'+name+'</title>'));
 assert.ok(html.includes('apple-mobile-web-app-title" content="'+name+'"'));
 assert.ok(!html.includes('test-marker'));
 assert.match(html,/rel="apple-touch-icon" href="\.\.\/download\/chef.webp"/);
 assert.doesNotMatch(sw,/self\.skipWaiting\(|self\.clients\.claim\(/);
 assert.doesNotMatch(sw,/CORE=.*data\.json|CORE=.*\.\.\/index\.html/);
});

const book=require('../book.js'),sources=JSON.parse(fs.readFileSync(path.join(__dirname,'book-sources.json'))),cp=v=>JSON.parse(JSON.stringify(v));
const real=JSON.parse(fs.readFileSync(path.join(__dirname,'../../data.json')));
const base={id:903,title:'Тест',basePortions:4,ingredients:[{name:'Соль',quantity:'по вкусу'},{name:'Перец',quantity:'по вкусу'}],stepGroups:[{id:'prep',title:'Приготовление',steps:[{id:'903-1',text:'Смешать',timers:[]}]}]};
const optional={version:1,recipeId:903,groups:[{id:'extras',mode:'optional',default:null,options:[{id:'walnut',productId:'walnut',iconKey:'walnut',name:'Грецкие орехи',quantity:'30–40 г',group:'Начинка',shopping:true}]}]};
const registry={walnut:{iconKey:'walnut',image:'recipes/product-icons/walnut.webp'},almond:{iconKey:'almond',image:'recipes/product-icons/almond.webp'},hazel:{iconKey:'hazel',image:'recipes/product-icons/hazel.webp'}};
const one={...cp(optional),groups:[{id:'extras',mode:'one',default:'walnut',options:[optional.groups[0].options[0],{id:'almond',productId:'almond',iconKey:'almond',name:'Миндаль',quantity:'20 г',group:'Начинка',shopping:true}]}]};
test('03 strict network gate reproduces three holes; legacy preserved and Markdown fallback',()=>{
 for(const stepGroups of [[],[{}],[{steps:[{}]}]]){const rows=[{id:1,title:'T',stepGroups}];assert.equal(store.legacyCatalogValid(rows),true);assert.equal(store.catalogValid(rows),false);assert.deepEqual(store.prepare({'gnome-chef-web:catalog-cache':JSON.stringify(rows)}).catalog.data['catalog-cache'],rows)}
 assert.equal(book.catalogValid([{id:1,title:'Старый',markdown:'# Старый\n## Приготовление\n1. Смешать.'}]),true);
 assert.equal(book.catalogValid([{id:1,title:'Старый',markdown:'# Старый\n## Ингредиенты\n- Мука — 20 г'}]),false);
 for(const mutate of [r=>r.stepGroups[0].steps.push(cp(r.stepGroups[0].steps[0])),r=>r.stepGroups[0].steps[0].timers=[{minSeconds:5,maxSeconds:2}],r=>r.stepGroups[0].steps[0].image='https://evil.invalid/a.webp',r=>r.stepGroups[0].steps[0].ingredientIds=['missing'],r=>r.methods=[{id:'m',routeStepIds:['missing']}],r=>r.ingredientChoices={...optional,version:2}]){const x=cp(base);mutate(x);assert.equal(book.catalogValid([x]),false)}
});
test('03 actual web/Android source parity and missing values',()=>{
 const android=JSON.parse(require('node:child_process').execFileSync('git',['show',sources.androidRef+':chef-android/app/src/main/assets/recipes.json'],{cwd:path.join(__dirname,'../..')}));
 assert.equal(book.catalogValid(real),true);assert.equal(book.catalogValid(android),true);
 assert.deepEqual(real.filter(x=>sources.web.some(s=>s.id===x.id)).map(x=>x.id),sources.web.map(x=>x.id));
 assert.deepEqual(real.map(x=>x.id),Array.from({length:14},(_,i)=>i+1));assert.deepEqual(android.recipes.map(x=>x.id),sources.android.map(x=>x.id));
 for(const x of android.recipes){
  const w=real.find(y=>y.id===x.id);
  assert.deepEqual(book.groups(x).map(g=>[g.title,g.alternative,g.steps.map(s=>[s.id,s.image])]),book.groups(w).map(g=>[g.title,g.alternative,g.steps.map(s=>[s.id,s.image])]));
  assert.equal(w.basePortions,x.basePortions);
  for(const step of book.groups(w).flatMap(g=>g.steps))for(const timer of step.timers||[])assert.ok(Number.isFinite(timer.minSeconds)&&timer.maxSeconds>=timer.minSeconds&&timer.minSeconds>0);
 }
 assert.equal(real.length,14);assert.equal(android.recipes.length,11);assert.equal(book.model(real[0]).basePortions,null);assert.equal(book.difficulty('неизвестно'),null);
 assert.equal(book.ingredients(real[5]).length,11);assert.equal(book.ingredients(real[9]).length,8);
 assert.equal(book.ingredients(real[10]).filter(x=>x.name.includes('Крабовые')).length,1);assert.equal(book.ingredients(real[10]).some(x=>x.name==='Красная рыба'),false);
 const before=JSON.stringify(real);real.forEach(book.model);assert.equal(JSON.stringify(real),before)
});
test('03 quantity source and calculation stay separate',()=>{
 for(const [x,y] of [['30–40 г','60–80 г'],['1,5 ч. л. без горки','3 ч. л. без горки'],['½ ч. л.','1 ч. л.'],['1/2 шт.','1 шт.'],['1 1/2 кг','3 кг'],['1,2–1,4 кг','2,4–2,8 кг'],['по вкусу','по вкусу'],['200 г (1 кружка)','200 г (1 кружка)']])assert.equal(book.scale(x,2),y);
 assert.equal(book.quantity('2–1 г'),null);assert.equal(book.quantity('1/0 г'),null);assert.equal(book.scale('20 г',NaN),'20 г');
});
test('03 optional choice projection is reversible, salt and pepper independent',()=>{
 const r={...base,ingredientChoices:optional},before=JSON.stringify(r),manual=[{title:'Грецкие орехи — 30–40 г',checked:true}];
 assert.equal(book.projectIngredients(r,{},4,registry).length,2);
 const on=book.projectIngredients(r,{extras:'walnut'},8,registry);assert.equal(on.at(-1).quantity,'60–80 г');assert.equal(book.projectIngredients(r,{extras:'walnut'},4,registry).at(-1).quantity,'30–40 г');
 const list=book.replaceContribution(manual,r,{extras:'walnut'},4,registry);assert.equal(list.length,4);assert.deepEqual(book.replaceContribution(list,r,{},4,registry).map(x=>x.title),[manual[0].title,'Соль — по вкусу','Перец — по вкусу']);assert.equal(JSON.stringify(r),before);
});
test('03 one choice replaces contribution, strict cardinality, references and unknown versions',()=>{
 const r={...base,ingredientChoices:one};const first=book.replaceContribution([{title:'Ручная покупка',checked:true}],r,{},4,registry);
 const next=book.replaceContribution(first,r,{extras:'almond'},8,registry);assert.equal(next.length,4);assert.equal(next.at(-1).title,'Миндаль — 40 г');assert.deepEqual(next[0],first[0]);
 assert.throws(()=>book.choiceSelection(r,{extras:null},registry));assert.throws(()=>book.choiceSelection(r,{extras:'unknown'},registry));
 const three=cp(r);three.ingredientChoices.groups[0].options.push({id:'hazel',productId:'hazel',iconKey:'hazel',name:'Фундук',quantity:'25 г',group:'Начинка',shopping:false});assert.equal(book.catalogValid([three]),true);assert.equal(book.replaceContribution([],three,{extras:'hazel'},4,registry).length,2);
 for(const mutate of [c=>c.groups[0].options=[],c=>c.groups[0].default='missing',c=>c.groups[0].options[1].id='walnut',c=>c.recipeId=904,c=>c.version=2,c=>c.groups.push(cp(c.groups[0])),c=>c.groups[0].options[0].sourceLine=7]){const x=cp(r);mutate(x.ingredientChoices);assert.equal(book.catalogValid([x]),false)}
 const dup=cp(r);dup.ingredients.push({name:'Грецкие орехи',quantity:'30–40 г'});assert.equal(book.catalogValid([dup]),false);
 assert.throws(()=>book.choiceGroups(r,{}));
});
test('03 safe paths, legacy photo bindings by stable ID after rename, no evaluation',()=>{
 const baseURL='https://test.invalid/GNOME-Recipes/chef/#/catalog';
 assert.equal(book.assetPath('../recipes/images/012/Тест фото.webp',baseURL),'https://test.invalid/GNOME-Recipes/recipes/images/012/%D0%A2%D0%B5%D1%81%D1%82%20%D1%84%D0%BE%D1%82%D0%BE.webp');
 assert.equal(book.assetPath('recipes/photos/a.png','https://test.invalid/chef/'),'https://test.invalid/recipes/photos/a.png');
 for(const p of ['../../recipes/photos/a.png','recipes/photos/%2e%2e/a.png','recipes/photos/a%2fb.png','javascript:alert(1)','https://other.invalid/GNOME-Recipes/recipes/photos/a.png','recipes/photos/a.png?x=1'])assert.equal(book.assetPath(p,baseURL),null);
 const old=Object.keys(sources.legacyPhotoAliases)[0],id=sources.legacyPhotoAliases[old],img='data:image/webp;base64,AAAA';
 const fake='DATA = '+JSON.stringify([{title:old}])+',META = {},PHOTOS = {"0":"'+img+'"},ICONS = {}; globalThis.__bad=1';
 assert.equal(book.legacyPhotos(fake,[{id,title:'Переименован'}]).get(String(id)),img);assert.equal(globalThis.__bad,undefined);
});
test('03 method condition references and active snapshot immutability',()=>{
 const x=cp(base);x.methods=[{id:'oven',title:'Духовка',routeStepIds:['903-1']}];x.methodGroups=[{id:'heat',required:true,defaultOptionId:'low',options:[{id:'low'},{id:'high'}]}];x.stepGroups[0].steps[0].conditions=[{heat:['low','high']}];
 assert.equal(book.catalogValid([x]),true);assert.deepEqual(book.methodSteps(x).map(s=>s.id),['903-1']);assert.equal(book.methodSteps(x,{heat:'high'}).length,1);const bad=cp(x);bad.stepGroups[0].steps[0].conditions=[{heat:['low']}];assert.equal(book.catalogValid([bad]),false);
 const pin=book.pinRecipe(x,{stepId:'903-1',methods:{heat:'low'}});x.stepGroups[0].steps[0].text='Изменено';assert.equal(pin.recipe.stepGroups[0].steps[0].text,'Смешать');assert.equal(pin.stepId,'903-1');assert.equal(pin.methods.heat,'low');
});
test('03 manifest Git blob SHA vs SHA256, offline external manifest fallback, mismatch rejects',async()=>{
 const bytes=Buffer.from(JSON.stringify([base])),git=require('node:crypto').createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 const manifest={schema:1,ref:'a'.repeat(40),files:{'data.json':{sha:git,size:bytes.length}}},response=(v,status=200)=>new Response(v,{status});
 const fetcher=async url=>url.endsWith('data.json')?response(bytes):response(JSON.stringify(manifest));
 const result=await book.fetchBook(fetcher,'https://test.invalid/chef/');assert.equal(result.source,'manifest-verified');assert.equal(result.manifest.blob,git);assert.equal(result.hash.length,64);
 const fallback=await book.fetchBook(async url=>url.endsWith('data.json')?response(bytes):response('',404),'https://test.invalid/chef/');assert.equal(fallback.source,'same-origin');assert.equal(fallback.hash,result.hash);
 manifest.files['data.json'].sha='b'.repeat(40);await assert.rejects(book.fetchBook(fetcher,'https://test.invalid/chef/'),/mismatch/);
 await assert.rejects(book.fetchBook(async()=>response('[null]'),'https://test.invalid/chef/'));
});

test('03 duration range, malformed fallback and exact original quantity at factor one',()=>{
 assert.deepEqual(book.timeRange('≈ 40 мин'),{minMinutes:40,maxMinutes:40,estimated:true});
 assert.deepEqual(book.timeRange('1 ч 30 мин'),{minMinutes:90,maxMinutes:90,estimated:false});
 assert.deepEqual(book.timeRange('22–28 минут'),{minMinutes:22,maxMinutes:28,estimated:true});
 assert.equal(book.timeRange('неизвестно'),null);assert.equal(book.scale('1/2 шт.',1),'1/2 шт.');
 assert.equal(book.catalogValid([{id:1,title:'T',markdown:'## Приготовление\nСмешать',stepGroups:[{steps:'bad'}]}]),false);
});

test('03 bounded requests, absolute same-origin paths and global IDs',async()=>{
 const x=cp(base);x.dishImage='https://test.invalid/chef-book/recipes/photos/a.png';
 assert.equal(book.catalogValid([x],'https://test.invalid/chef-book/chef/'),true);
 assert.equal(book.catalogValid([x],'https://other.invalid/chef-book/chef/'),false);
 const other=cp(base);other.id=904;assert.equal(book.catalogValid([base,other]),false);
 await assert.rejects(book.fetchBook(()=>new Promise(()=>{}),'https://test.invalid/chef/',{timeout:15}),/timeout/);
 const ambiguous=cp(base);ambiguous.ingredients.push({name:'Грецкие орехи (по желанию)',quantity:'30 г'});ambiguous.ingredientChoices=optional;assert.equal(book.catalogValid([ambiguous]),false);
});
test('03 derived advanced route equipment, quantities and elapsed time',()=>{
 const r=cp(base);r.methodGroups=[{id:'heat',required:true,defaultOptionId:'oven',options:[{id:'oven',equipment:['Духовка']},{id:'air',equipment:['Аэрогриль']}]}];
 r.commonEquipment32=['Миска'];r.ingredientDetails=[{id:'salt',name:'Соль',quantity:{value:1,unit:'г'},quantityVariants:[{conditions:[{heat:['air']}],quantity:{value:2,unit:'г'}}]}];r.stepGroups[0].steps[0].timing={mode:'sequential',elapsedSeconds:{min:60,max:120}};
 const p=book.methodProjection(r,{heat:'air'});assert.deepEqual(p.equipment,['Миска','Аэрогриль']);assert.equal(p.items[0].calculatedQuantity.value,2);assert.deepEqual(p.time,{minMinutes:1,maxMinutes:2,estimated:true});
 assert.equal(book.methodProjection(r,{heat:'oven'}).items[0].calculatedQuantity.value,1);assert.equal(r.ingredientDetails[0].quantity.value,1);
});
test('03 real manifest bytes use Git SHA1 and exact data size',async()=>{
 const bytes=fs.readFileSync(path.join(__dirname,'../../data.json')),manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'../../recipes/sync-manifest.json')));
 assert.equal(bytes.length,manifest.files['data.json'].size);assert.equal(await book.blobSHA(bytes),manifest.files['data.json'].sha);
 for(const r of real)for(const ref of [...book.groups(r).flatMap(g=>g.steps.map(s=>s.image)),r.dishImage,r.ingredientImage].filter(Boolean)){assert.ok(manifest.files[ref],ref);assert.equal(fs.statSync(path.join(__dirname,'../../',ref)).size,manifest.files[ref].size)}
});

test('cache release gate rejects regenerated but already assigned version',()=>{
 const {audit,render,root}=require('../tools/shell-release.cjs');
 const refs=require('./integration-sources.json'),dir=path.join(root,'chef'),sw=fs.readFileSync(path.join(dir,'sw.js'),'utf8');
 assert.equal(sw,render(sw,dir));
 assert.throws(()=>audit(sw.replace(/shell-v\d+', PUBLIC='gnome-chef-pwa-public-v\d+/,"shell-v60', PUBLIC='gnome-chef-pwa-public-v60'"),[refs['family-v60']]),/already assigned different bytes/);
 assert.throws(()=>audit(sw.replace(/shell-v\d+', PUBLIC='gnome-chef-pwa-public-v\d+/,"shell-v61', PUBLIC='gnome-chef-pwa-public-v61'"),[refs['integration-v61']]),/already assigned different bytes/);
 assert.equal(audit(sw,Object.values(refs)).length,4);
});
