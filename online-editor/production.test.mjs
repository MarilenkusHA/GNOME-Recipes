import {androidFields} from './compat.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeAuthor,emptyAuthor,authorChoiceGroups,canEditAuthorIngredients,setOptionalIngredient,validateAuthor,linkedSteps} from './authoring.mjs';
import {existingGroups,apply,rows} from './core.mjs';
import {preparePublication,makeGitHub,gitBlobSha,validateProduction,composeProductCollage,reviewMatches,recordHash,mergeAuthorValue,hasPublicationChanges} from './production.mjs';
const raw=readFileSync(new URL('../data.json',import.meta.url),'utf8'),book=JSON.parse(raw),recipe=book[0];
const opts={raw,source:recipe,assetFor:()=>null,productFor:()=>null,compose:()=>null};
test('publication preserves all other records, original notes and legacy markdown, and binds advice',()=>{
 const d=makeAuthor(recipe);d.meta.recipeTip='Совет после правки';d.stepGroups[0].steps[0].advice=[{type:'tip',text:'Отдельный совет'}];
 const c=preparePublication({...opts,doc:d});assert.ok(c.recipe.markdown.includes('Совет после правки'));assert.equal(c.recipe.stepGroups[0].steps[0].advice[0].text,'Отдельный совет');assert.ok(c.recipe.notes.length);assert.deepEqual(JSON.parse(c.raw).slice(1),book.slice(1));
 const latest=structuredClone(book);latest[0].catalogLabel='Новая подпись';latest[0].stepGroups[0].steps[0].image='recipes/images/001/new.webp';const rebased=preparePublication({...opts,raw:JSON.stringify(latest),doc:d});assert.equal(rebased.recipe.catalogLabel,'Новая подпись');assert.equal(rebased.recipe.stepGroups[0].steps[0].image,'recipes/images/001/new.webp');assert.equal(rebased.recipe.stepGroups[0].steps[0].advice[0].text,'Отдельный совет');latest[0].recipeTip='Конкурирующий совет';assert.equal(preparePublication({...opts,raw:JSON.stringify(latest),doc:d}).recipe.recipeTip,'Совет после правки');
 d.meta.recipeTip='';assert.equal(preparePublication({...opts,doc:d}).recipe.recipeTip,'');
});
test('new recipe gets real ID and remaps step image, rejects missing photos and custom unsupported choices',()=>{
 const d=emptyAuthor(1000);Object.assign(d.meta,{title:'Тестовый хлеб',recipeTip:'Проверьте тесто',cookingTime:'30 мин',catalogLabel:'Хлеб',yieldLabel:'1 шт'});
 d.ingredients[0]={name:'Мука',quantity:'100 г',group:'Ингредиенты'};Object.assign(d.stepGroups[0].steps[0],{title:'Замес',text:'Замесить тесто'});
 assert.throws(()=>preparePublication({...opts,source:null,doc:d}),/фотографию блюда/);
 d.artwork.dish='a'.repeat(32);d.artwork['1000-1-1']='b'.repeat(32);const fake=Buffer.from('fixture');
 const c=preparePublication({...opts,source:null,doc:d,assetFor:()=>fake,productFor:()=>fake,compose:()=>fake});
 assert.equal(c.id,Math.max(...book.map(r=>r.id))+1);assert.equal(c.recipe.stepGroups[0].steps[0].id,c.id+'-1-1');assert.equal(c.assets.size,2);assert.deepEqual(JSON.parse(c.raw).slice(0,-1),book);
 d.ingredients[0].image='asset:'+'c'.repeat(32);const custom=preparePublication({...opts,source:null,doc:d,assetFor:()=>fake,productFor:()=>fake});assert.match(custom.recipe.ingredients[0].image,/ingredient-[a-f0-9]{64}\.webp$/);assert.equal(custom.assets.size,3);assert.equal(custom.recipe.ingredientImage,undefined);
});
test('GitHub writes only a new review ref and PR, never main; stale head fails before write',async()=>{
 const sha='a'.repeat(40),tree='b'.repeat(40),commit='c'.repeat(40),calls=[];let prCreated=false;
 const response=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}});
 const fetcher=async(url,o)=>{const p=new URL(url).pathname.split('/GNOME-Recipes')[1],b=o.body?JSON.parse(o.body):null;calls.push([p,o.method,b]);
  if(p==='/pulls'&&o.method==='GET')return response(prCreated?[{number:7,html_url:'https://github.com/MarilenkusHA/GNOME-Recipes/pull/7',head:{sha:commit}}]:[]);
  if(p==='/git/ref/heads/main')return response({object:{sha}});
  if(p==='/git/trees')return response({sha:tree});
  if(p==='/git/ref/heads/editor-review/recipe-1-'+ 'd'.repeat(24))return response({},404);
  if(p==='/git/commits')return response({sha:commit});
  if(p==='/git/commits/'+commit)return response({tree:{sha:tree},parents:[{sha}]});
  if(p==='/git/refs')return response({});
  if(p==='/pulls'&&o.method==='POST'){prCreated=true;return response({number:7,html_url:'https://github.com/MarilenkusHA/GNOME-Recipes/pull/7',head:{sha:commit}})}
  throw Error(p)
 };
 const github=makeGitHub({token:'test',fetcher}),candidate={id:1,recipe,raw,assets:new Map()},branch='editor-review/recipe-1-'+'d'.repeat(24);
 const r=await github.submit({ref:sha,tree},candidate,branch);assert.equal(r.number,7);
 assert.deepEqual(calls.filter(c=>c[1]==='POST').map(c=>c[0]),['/git/trees','/git/commits','/git/refs','/pulls']);assert.equal(calls.find(c=>c[0]==='/git/refs')[2].ref,'refs/heads/'+branch);
 calls.length=0;const retried=await github.submit({ref:sha,tree},candidate,branch);assert.equal(retried.number,7);assert.deepEqual(calls.filter(c=>c[1]==='POST').map(c=>c[0]),['/git/trees']);
 calls.length=0;await assert.rejects(github.submit({ref:'f'.repeat(40),tree},candidate,branch),/изменилась/);assert.ok(calls.every(c=>c[1]==='GET'));
 assert.match(gitBlobSha(Buffer.from('x')),/^[a-f0-9]{40}$/)
});


test('semantic no-op is rejected, including legacy baking normalization',()=>{
 for(const id of [4,12]){
  const source=book.find(row=>row.id===id),doc=makeAuthor(source,existingGroups(source));
  assert.throws(()=>preparePublication({...opts,raw,source,doc}),/Нет изменений/);
 }
 const source=book.find(row=>row.id===12),doc=makeAuthor(source,existingGroups(source));doc.meta.recipeTip+=' Новый совет';
 const candidate=preparePublication({...opts,raw,source,doc});
 assert.equal(candidate.recipe.category,'Выпечка');assert.equal(doc.meta.category,'Выпечка');
});

test('Git tree delta ignores re-uploaded identical resource bytes and detects real changes',()=>{
 const bytes=Buffer.from('same image bytes'),path='recipes/photos/001.webp',sha=gitBlobSha(bytes);
 const snap={raw,entries:new Map([[path,sha]])};
 assert.equal(hasPublicationChanges(snap,{raw,assets:new Map([[path,bytes]])}),false);
 assert.equal(hasPublicationChanges(snap,{raw,assets:new Map([[path,Buffer.from('changed')]])}),true);
 assert.equal(hasPublicationChanges(snap,{raw:raw+' ',assets:new Map()}),true);
 assert.equal(hasPublicationChanges(snap,{raw,textFiles:new Map([['recipes/product-icons/index.json','{}']]),assets:new Map()}),true);
});

test('review submission retry after response timeout reuses the already-created PR',async()=>{
 const sha='1'.repeat(40),tree='2'.repeat(40),commit='3'.repeat(40),branch='editor-review/recipe-1-'+'e'.repeat(24),calls=[];
 let created=false,firstTimeout=true;
 const response=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}});
 const fetcher=async(url,o)=>{
  const p=new URL(url).pathname.split('/GNOME-Recipes')[1],body=o.body?JSON.parse(o.body):null;calls.push([p,o.method,body]);
  if(p==='/pulls'&&o.method==='GET')return response(created?[{number:17,html_url:'https://github.com/MarilenkusHA/GNOME-Recipes/pull/17',head:{sha:commit}}]:[]);
  if(p==='/git/ref/heads/main')return response({object:{sha}});
  if(p==='/git/trees')return response({sha:tree});
  if(p==='/git/ref/heads/'+branch)return response({},404);
  if(p==='/git/commits')return response({sha:commit});
  if(p==='/git/commits/'+commit)return response({tree:{sha:tree},parents:[{sha}]});
  if(p==='/git/refs')return response({});
  if(p==='/pulls'&&o.method==='POST'){created=true;if(firstTimeout){firstTimeout=false;throw Error('timeout after PR creation')}return response({number:17,html_url:'https://github.com/MarilenkusHA/GNOME-Recipes/pull/17',head:{sha:commit}})}
  throw Error('Unexpected mocked route '+p)
 };
 const github=makeGitHub({token:'test-token',fetcher}),candidate={id:1,recipe,raw,assets:new Map()};
 await assert.rejects(github.submit({ref:sha,tree},candidate,branch),/timeout after PR creation/);
 assert.equal(created,true);
 calls.length=0;
 const retry=await github.submit({ref:sha,tree},candidate,branch);
 assert.equal(retry.number,17);
 assert.deepEqual(calls.filter(call=>call[1]==='POST').map(call=>call[0]),['/git/trees']);
 assert.ok(calls.some(call=>call[0]==='/git/commits/'+commit&&call[1]==='GET'));
});

test('real canonical validator runs on isolated complete catalog and leaves source untouched',async()=>{
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),entries=new Map();
 for(const p of ['recipes/validate.py',...book.flatMap(r=>[...(r.id>10?[r.dishImage,r.ingredientImage]:[]),...r.stepGroups.flatMap(g=>g.steps.map(s=>s.image).filter(Boolean))])])entries.set(p,gitBlobSha(readFileSync(path.join(root,p))));
 const d=makeAuthor(recipe);d.meta.recipeTip='Совет проверен';
 const c=preparePublication({...opts,doc:d});
 await validateProduction({entries,ref:'a'.repeat(40)},c,{readAt:()=>{throw Error('unexpected network')}},root);
 assert.equal(readFileSync(path.join(root,'data.json'),'utf8'),raw);
 await assert.rejects(validateProduction({entries:new Map(),ref:'a'.repeat(40)},c,{},root),/Валидатор основной книги изменился/);
});
test('real WebP collage and complete new recipe validate inside HA Docker', {skip:process.env.RED01_REQUIRE_PIL!=='1'},async()=>{
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),entries=new Map();
 for(const p of ['recipes/validate.py',...book.flatMap(r=>[...(r.id>10?[r.dishImage,r.ingredientImage]:[]),...r.stepGroups.flatMap(g=>g.steps.map(s=>s.image).filter(Boolean))])])entries.set(p,gitBlobSha(readFileSync(path.join(root,p))));
 const art=readFileSync(new URL('./product-images/ingredients-flour.webp',import.meta.url)),d=emptyAuthor(1000);
 Object.assign(d.meta,{title:'CI private recipe',recipeTip:'Проверьте тесто',cookingTime:'30 мин',catalogLabel:'Хлеб',yieldLabel:'1 шт'});
 d.ingredients[0]={name:'Мука',quantity:'100 г',group:'Ингредиенты',image:'asset:'+'c'.repeat(32)};d.meta.recipeTip='';Object.assign(d.stepGroups[0].steps[0],{title:'Замес',text:'Замесить тесто'});d.artwork.dish='a'.repeat(32);d.artwork['1000-1-1']='b'.repeat(32);
 const c=preparePublication({...opts,source:null,doc:d,assetFor:()=>art,productFor:()=>art,compose:composeProductCollage});
 await validateProduction({entries,ref:'a'.repeat(40)},c,{readAt:()=>{throw Error('unexpected network')}},root);
 assert.equal(c.assets.size,3);
});

test('image-only publication is never marked merged until exact PR and asset bytes are confirmed',()=>{
 const asset='recipes/photos/001.webp',sha='a'.repeat(40),commit='b'.repeat(40),r={real_id:recipe.id,record_hash:recordHash(recipe),sha:commit,asset_proof:JSON.stringify({[asset]:sha})};
 const snap={catalog:[recipe],entries:new Map([[asset,sha]])};
 assert.equal(reviewMatches(r,snap,{merged:false,sha:commit}),false);
 assert.equal(reviewMatches(r,snap,{merged:true,sha:'c'.repeat(40)}),false);
 assert.equal(reviewMatches(r,{...snap,entries:new Map([[asset,'c'.repeat(40)]])},{merged:true,sha:commit}),false);
 const advanced={merged:true,sha:'c'.repeat(40),verifiedAncestor:commit};
 assert.equal(reviewMatches(r,snap,advanced),true);
 assert.equal(reviewMatches(r,{...snap,catalog:[]},advanced),false);
 assert.equal(reviewMatches(r,{...snap,entries:new Map()},advanced),false);
 assert.equal(reviewMatches(r,snap,{merged:true,sha:commit}),true);
 assert.equal(reviewMatches({...r,asset_proof:null},snap,{merged:true,sha:commit}),false)
});

test('direct publication advances main without force and rejects a changed head',async()=>{
 const sha='a'.repeat(40),tree='b'.repeat(40),commit='c'.repeat(40),calls=[];
 const fetcher=async(url,o)=>{const p=new URL(url).pathname.split('/GNOME-Recipes')[1],b=o.body?JSON.parse(o.body):null;calls.push([p,o.method,b]);let value;if(p==='/git/ref/heads/main')value={object:{sha}};else if(p==='/git/trees')value={sha:tree};else if(p==='/git/commits')value={sha:commit};else if(p==='/git/refs/heads/main'&&o.method==='PATCH')value={object:{sha:commit}};else throw Error(p);return new Response(JSON.stringify(value),{status:200})};
 const github=makeGitHub({token:'test',fetcher}),candidate={id:1,recipe,raw,assets:new Map()};assert.equal((await github.publish({ref:sha,tree},candidate)).sha,commit);assert.deepEqual(calls.at(-1),['/git/refs/heads/main','PATCH',{sha:commit,force:false}]);calls.length=0;await assert.rejects(github.publish({ref:'f'.repeat(40),tree},candidate),/обновилась/);assert.ok(calls.every(c=>c[1]==='GET'));
});

test('whole editor merge preserves unrelated concurrent changes and explicit edits',()=>{
 const b={meta:{title:'a',category:'old'},ingredients:[{name:'a',group:'g',quantity:'1'},{name:'b',group:'g',quantity:'2'}],stepGroups:[{title:'g',alternative:false,steps:[{id:'1-1',title:'old',timers:[{label:'t',minSeconds:1,maxSeconds:2}],advice:[{type:'tip',text:'old'}]}]}],artwork:{},notes:''};
 const d=structuredClone(b),c=structuredClone(b);d.meta.title='edited';d.ingredients[0].image='library:ingredients/flour';d.stepGroups[0].steps[0].timers[0].minSeconds=2;d.stepGroups[0].steps[0].advice=[];d.notes='new';d.artwork.dish='new';c.meta.category='current';c.ingredients[0].quantity='3';c.ingredients[1].image='canonical:other';c.stepGroups[0].steps[0].title='current';c.stepGroups[0].steps[0].timers[0].maxSeconds=4;
 const m=mergeAuthorValue(b,d,c);assert.equal(m.meta.category,'current');assert.equal(m.meta.title,'edited');assert.equal(m.ingredients[0].quantity,'3');assert.equal(m.ingredients[0].image,d.ingredients[0].image);assert.equal(m.ingredients[1].image,'canonical:other');assert.equal(m.stepGroups[0].steps[0].title,'current');assert.deepEqual(m.stepGroups[0].steps[0].timers,[{label:'t',minSeconds:2,maxSeconds:4}]);assert.deepEqual(m.stepGroups[0].steps[0].advice,[]);assert.equal(m.notes,'new');assert.equal(m.artwork.dish,'new');
});
test('ingredient images and advice publish together when current ingredient list differs',()=>{
 const original=book.find(r=>r.id===3),draft=makeAuthor(original),latest=structuredClone(book),live=latest.find(r=>r.id===3);draft.ingredients[0].image='library:ingredients/chicken';draft.stepGroups[0].steps[0].advice=[{type:'tip',text:'Совет'}];live.markdown=live.markdown.replace('600 г','650 г');const fixture=structuredClone(original);fixture.markdown=live.markdown;const old=makeAuthor(original);live.ingredients=old.ingredients.map(({image,...r})=>({...r,quantity:r.quantity==='600 г'?'650 г':r.quantity}));live.notes=[];const candidate=preparePublication({...opts,source:original,doc:draft,raw:JSON.stringify(latest),productFor:()=>Buffer.from('fixture')});assert.equal(candidate.recipe.ingredients[0].quantity,'650 г');assert.match(candidate.recipe.ingredients[0].image,/ingredient-/);assert.equal(candidate.recipe.stepGroups[0].steps[0].advice[0].text,'Совет');
});

test('agent draft base is the common ancestor, not the previous image commit',async()=>{
 const main='a'.repeat(40),draft='b'.repeat(40),common='c'.repeat(40),calls=[];
 const fetcher=async(url,o)=>{calls.push(url);assert.equal(o.method,'GET');return new Response(JSON.stringify({status:'diverged',ahead_by:4,merge_base_commit:{sha:common}}),{status:200})};
 assert.equal(await makeGitHub({fetcher}).agentBase(main,draft),common);
 assert.ok(calls[0].endsWith('/compare/'+main+'...'+draft));
 const identical=makeGitHub({fetcher:async()=>new Response(JSON.stringify({status:'identical',ahead_by:0,merge_base_commit:{sha:main}}),{status:200})});
 await assert.rejects(identical.agentBase(main,draft),/не содержит/);
});

test('existing legacy choice edits publish distinct amounts and preserve instructions and other recipes',()=>{
 const source=book.find(r=>r.id===11),doc=makeAuthor(source),options=[...authorChoiceGroups(doc).values()][0];options[0].quantity='100 г';options[1].quantity='150 г';
 const c=preparePublication({...opts,source,doc});const group=c.recipe.ingredients.find(x=>x.choiceOptions);assert.equal(group.choiceOptions.length,2);assert.equal(group.choiceOptions[1].quantity,'150 г');assert.match(c.recipe.markdown,/Красная рыба \| 150 г/);assert.deepEqual(c.recipe.stepGroups,source.stepGroups);assert.equal(c.recipe.markdown.split('## Приготовление')[1],source.markdown.split('## Приготовление')[1]);assert.deepEqual(JSON.parse(c.raw).filter(r=>r.id!==11),book.filter(r=>r.id!==11));
 const reopened=makeAuthor(c.recipe);assert.equal([...authorChoiceGroups(reopened).values()][0][1].quantity,'150 г');
});

test('choice images are separate content-addressed options and validated as manifest assets',()=>{
 const source=book.find(r=>r.id===11),doc=makeAuthor(source),options=[...authorChoiceGroups(doc).values()][0];options[1].image='library:ingredients/flour';const bytes=readFileSync(new URL('./product-images/ingredients-flour.webp',import.meta.url));
 const c=preparePublication({...opts,source,doc,productFor:()=>bytes});const g=c.recipe.ingredients.find(x=>x.choiceOptions);assert.equal(g.choiceOptions[0].image,undefined);assert.match(g.choiceOptions[1].image,/recipes\/images\/011\/ingredient-[a-f0-9]{64}\.webp/);assert.deepEqual(c.assets.get(g.choiceOptions[1].image),bytes);assert.equal([...authorChoiceGroups(makeAuthor(c.recipe)).values()][0][1].image,'canonical:'+g.choiceOptions[1].image);
});

test('current main validator is pinned and old draft baking category publishes under canonical name',()=>{
 const validator=readFileSync(new URL('./validate-main-20261215.py',import.meta.url));assert.equal(gitBlobSha(validator),'e06465681024b01949a23c36a6a8ef0081f5d2d4');
 const d=makeAuthor(recipe);d.meta.category='Домашняя выпечка';d.meta.recipeTip='Совместимость со старым черновиком';const c=preparePublication({...opts,doc:d});assert.equal(c.recipe.category,'Выпечка');assert.equal(d.meta.category,'Домашняя выпечка');
});

test('validated legacy edits preserve published optional groups and reject a stale source',()=>{
 const published={...androidFields(recipe),ingredientChoices:{version:1,recipeId:recipe.id,groups:[{id:'optional_pepper',mode:'optional',default:null,options:[{id:'opt_pepper',productId:'pepper',iconKey:'bell_pepper',name:'Красный сладкий перец',quantity:'150 г',group:'Для подачи',shopping:true}]}]}};
 const first=rows(published)[0];
 const legacyPatch=[{kind:'row',index:first.index,oldName:first.name,oldQuantity:first.quantity,name:first.name,quantity:'501 г'}];
 const source=apply(published,legacyPatch);
 const input={...opts,raw:JSON.stringify([published]),source,legacyPatch,doc:makeAuthor(source)};
 const result=preparePublication(input).recipe;
 assert.deepEqual(result.ingredientChoices,published.ingredientChoices);
 assert.deepEqual(result.ingredients,source.ingredients);
 assert.equal(result.markdown,source.markdown);
 assert.throws(()=>preparePublication({...input,source:published}),/Исходная версия/);
});

test('structured choices stay separate during ingredient edits and linked rules protect only their own rows',()=>{
 const group='Для бульона',option={id:'opt_pepper',productId:'pepper',iconKey:'bell_pepper',name:'Перец',quantity:'1 шт.',group,shopping:true};
 const source={...androidFields(recipe),basePortions:4,ingredients:['Вода','Лук','Морковь'].map(name=>({name,quantity:'1 шт.',group})),
  markdown:'# '+recipe.title+'\n\n## Для бульона\n\n| Ингредиент | Количество |\n| --- | --- |\n| Вода | 1 шт. |\n| Лук | 1 шт. |\n| Морковь | 1 шт. |\n| Перец (по желанию) | 1 шт. |\n\n## Шаги\n\n1. Текст шага',
  ingredientChoices:{version:1,recipeId:recipe.id,groups:[{id:'optional_pepper',mode:'optional',default:null,options:[option]}]}};
 const photo=makeAuthor(source);
 photo.ingredients.at(-1).image='library:ingredients/flour';
 const registry=new Map([['bell_pepper',new Set(['Перец'])]]);
 const candidate=preparePublication({...opts,source,doc:photo,raw:JSON.stringify([source]),choiceIcons:registry,productFor:()=>Buffer.from('fixture')});
 const changed=candidate.recipe.ingredientChoices.groups[0].options[0];
 assert.deepEqual(changed,{...option,iconKey:changed.iconKey});
 assert.ok(candidate.assets.has('recipes/product-icons/'+changed.iconKey+'.webp'));
 assert.ok(JSON.parse(candidate.textFiles.get('recipes/product-icons/index.json'))[changed.iconKey]);
 assert.equal(registry.size,1);
 assert.ok(candidate.recipe.markdown.startsWith(source.markdown));
 // An advice-only edit must leave the entire legacy ingredient section intact.
 for(const general of [true,false]){
  const advice=makeAuthor(source);
  if(general)advice.meta.recipeTip='Общий совет для проверки';
  else advice.stepGroups[0].steps[0].advice=[{type:'tip',text:'Совет к шагу'}];
  const saved=preparePublication({...opts,source,doc:advice,raw:JSON.stringify([source])}).recipe;
  assert.deepEqual(saved.ingredients,source.ingredients);
  assert.deepEqual(saved.ingredientChoices,source.ingredientChoices);
  assert.equal(saved.recipeTip,advice.meta.recipeTip);
  assert.deepEqual(saved.stepGroups,advice.stepGroups);
  assert.ok(saved.markdown.startsWith(source.markdown));
 }
 const pepper=rows(source).at(-1);
 const replay=apply(source,[{kind:'row',index:pepper.index,oldName:pepper.name,oldQuantity:pepper.quantity,name:'Перец',quantity:'2 шт.'}]);
 assert.equal(replay.ingredientChoices.groups[0].options[0].quantity,'2 шт.');
 assert.deepEqual(replay.ingredients,source.ingredients);
 const doc=makeAuthor(source),choiceIcons=new Map([['bell_pepper',['Перец']],['onion',['Лук']],['water',['Вода']]]);
 assert.ok(canEditAuthorIngredients(doc,source));
 doc.ingredients.splice(2,1);
 doc.ingredients.reverse();
 setOptionalIngredient(doc.ingredients[1],true,true);
 assert.equal(doc.ingredients[1].name,'Лук');
 assert.equal(doc.ingredients[0].name,'Перец');
 doc.ingredients.push({name:'Соль',quantity:'1 г',group});
 const publish=()=>preparePublication({...opts,source,doc,choiceIcons,raw:JSON.stringify([source])}).recipe;
 const out=publish();
 assert.deepEqual(out.ingredients.map(x=>x.name),['Вода','Соль']);
 assert.deepEqual(out.ingredientChoices.groups[0],source.ingredientChoices.groups[0]);
 assert.equal(out.ingredientChoices.groups[1].options[0].iconKey,'onion');
 assert.ok(canEditAuthorIngredients(makeAuthor(out),out));
 assert.doesNotMatch(out.markdown,/по желанию/);
 assert.equal(makeAuthor(out).ingredients[1].optionId,out.ingredientChoices.groups[1].options[0].id);
 assert.ok(out.markdown.endsWith('1. Текст шага'));
 setOptionalIngredient(doc.ingredients[1],false);
 doc.ingredients[1].choiceGroup=doc.ingredients[2].choiceGroup='pair';
 const pair=publish();
 assert.equal(makeAuthor(pair).ingredients[1].choiceGroup,'pair');
 assert.equal(pair.ingredientChoices.groups[1].mode,'one');
 source.conditionalInstructions={steps:[{stepId:source.stepGroups[0].steps[0].id,groups:['optional_pepper']}]};
 assert.deepEqual(linkedSteps(source,doc.ingredients[0]),[source.stepGroups[0].steps[0].title]);
 validateAuthor(doc,makeAuthor(source),source);
 doc.ingredients.shift();
 assert.throws(()=>validateAuthor(doc,makeAuthor(source),source),/условие шага/);
 delete source.conditionalInstructions;
 assert.equal(publish().ingredientChoices.groups.length,1);
});

test('numbered Markdown retains the exact bold step title on edit',()=>{
 const s={id:'1-1',title:'Подайте борщ',text:'Добавьте зелень.'};
 const source={stepGroups:[{steps:[s]}],markdown:'7. **Подайте борщ.** Добавьте зелень.'};
 const edited=apply(source,[{kind:'step',id:s.id,oldText:s.text,text:'Добавьте укроп.'}]);
 assert.equal(edited.markdown,'7. **Подайте борщ.** Добавьте укроп.');
});

test('per-recipe dialog questions survive publication, can be reset and never change routes',()=>{
 const doc=makeAuthor(recipe);
 doc.meta.cookingQuestion='Где запечём овощи?';
 doc.meta.kneadingQuestion='Как приготовим тесто?';
 const saved=preparePublication({...opts,doc});
 const edit=makeAuthor(saved.recipe);
 assert.equal(edit.meta.cookingQuestion,doc.meta.cookingQuestion);
 assert.equal(edit.meta.kneadingQuestion,doc.meta.kneadingQuestion);
 assert.deepEqual(saved.recipe.stepGroups,recipe.stepGroups);
 assert.equal(saved.recipe.markdown,recipe.markdown);
 edit.meta.cookingQuestion=' ';
 const reset=preparePublication({...opts,doc:edit,source:saved.recipe,raw:saved.raw});
 assert.ok(!Object.hasOwn(reset.recipe,'cookingQuestion'));
 assert.equal(reset.recipe.kneadingQuestion,doc.meta.kneadingQuestion);
 edit.meta.cookingQuestion='a'.repeat(101);
 assert.throws(()=>validateAuthor(edit,makeAuthor(saved.recipe)),/100 символов/);
});
