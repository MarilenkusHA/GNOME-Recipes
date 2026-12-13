const fs=require("fs"),path=require("path"),assert=require("node:assert/strict");
const root=process.argv[2];require(path.resolve(root,"core102.cjs"));
const C=globalThis.GC,V=globalThis.G101,U=globalThis.G102,P=globalThis.P101;
const D=JSON.parse(fs.readFileSync(path.join(root,"GNOME-CHEF-EDITOR.html"),"utf8").match(/<script id="data" type="application\/json">(.*?)<\/script>/s)[1]);
U.install(D);const state=C.initial(D),base=C.clone(state),get=(s,id)=>s.recipes.find(r=>r.id===id),date="2026-12-13T13:00:00Z";
const write=(name,v)=>fs.writeFileSync(path.join(root,"reports",name),JSON.stringify(v,null,2));
(async()=>{
 const queue=U.queue(D,state,true);assert.equal(new Set(queue.map(i=>i.id)).size,queue.length);
 for(let i of queue){assert.ok(i.title&&i.where&&i.category&&i.recipeIds.length);assert.ok(["owner","images","technical"].includes(i.category));if(i.category==="technical")assert.equal(i.canAccept,false)}
 assert.ok(!queue.some(i=>["Уточнение исходных данных","Обоснование исключения","Не указан ресурс","Неоднозначное соответствие продукта"].includes(i.title)));
 let total=0;for(let r of state.recipes){let old=U.oldFor(D,r),res=U.effective(old,r,state,D.baseRef,D);let previous=U.originalEffective(old,r,state,D.baseRef);total+=res.audit.rows.length;assert.deepEqual(res.audit.rows.map(x=>x.actionableStepIds),previous.audit.rows.map(x=>x.actionableStepIds));assert.ok(P.prepare(old,r,state,D,globalThis.validateApp101).blocks.length,"real recipe must remain draft")}assert.equal(total,35);
 let r=get(state,1),cover=queue.find(i=>i.id==="1:v102:photo:cover");assert.ok(cover?.canAccept,"existing cover must be available");let originalMeta=U.meta(D,state,cover.path);assert.ok(originalMeta.sha256);
 U.record(state,cover,"resolved","test cover",cover.proposed,D,date);assert.equal(U.decision(state,cover,D).status,"resolved");assert.equal(U.effective(U.oldFor(D,r),r,state,D.baseRef,D).recipe.cover32,cover.path);
 let g=U.composition(r,state,D);assert.ok(g);assert.equal(g.options.length,2);assert.equal(U.effective(U.oldFor(D,r),r,state,D.baseRef,D).recipe.yield.amount,1);
 let result=U.effective(U.oldFor(D,r),r,state,D.baseRef,D).recipe;assert.ok(result.markdown.includes("Настройка веса хлебопечки — 750 г"));
 for(let [choice,water,milk] of [["water-milk",200,100],["milk-only",null,300]]){
  let x=U.applyLiquid(result,g,choice),items=C.shopping(x,1,{}, {},{},{}).lines;
  let a=x.ingredientDetails.find(d=>d.productId==="water"),b=x.ingredientDetails.find(d=>d.productId==="milk");
  assert.equal(a?.quantity.value??null,water);assert.equal(b.quantity.value,milk);
  assert.equal(items.some(i=>i.productId==="water"),water!==null);
  assert.equal(items.find(i=>i.productId==="milk").text,milk+" мл");
  assert.match(C.flat(x)[0].text,choice==="milk-only"?/300 мл молока/:/200 мл воды и 100 мл молока/);
  assert.deepEqual(x.ingredientDetails.filter(d=>!["water","milk"].includes(d.productId)),r.ingredientDetails.filter(d=>!["water","milk"].includes(d.productId)));
  assert.equal(C.methodGroups(x).length,C.methodGroups(r).length);
 }
 let ci=U.liquidItem(r);U.record(state,ci,"rejected","test only",ci.original,D,date);assert.equal(U.composition(r,state,D),null);
 U.record(state,ci,"resolved","test only",ci.proposed,D,date);assert.ok(U.composition(r,state,D));
 let mustard=queue.find(i=>i.id==="product:v102:icon:mustard");assert.ok(mustard?.canAccept);assert.ok(mustard.recipeIds.includes(3)&&mustard.recipeIds.includes(4));U.record(state,mustard,"resolved","test art",mustard.proposed,D,date);assert.equal(U.decision(state,mustard,D).status,"resolved");
 let norm=D.normalizedIcons102.mustard;if(norm){assert.equal(norm.pixelIdentical,true);assert.equal(norm.normalizedSize[0],norm.normalizedSize[1]);assert.equal(U.meta(D,state,norm.source).sha256,norm.sourceSha256);assert.notEqual(norm.path,norm.source)}
 let chicken=get(state,3),option=U.tasks(D,state,chicken,false).find(i=>i.kind==="option"&&i.optionId==="pan");assert.ok(option);U.record(state,option,"rejected","test rejection",null,D,date);
 let eff=U.effective(U.oldFor(D,chicken),chicken,state,D.baseRef,D);assert.ok(!eff.audit.rows.some(x=>x.selected.cooking==="pan"));assert.ok(!C.flat(eff.recipe).some(s=>s.id==="3-v1-pan"));
 U.record(state,option,"deferred","later",null,D,date);assert.equal(U.decision(state,option,D).status,"deferred");U.record(state,option,"open","again",null,D,date);assert.equal(U.decision(state,option,D).status,"open");
 let advice=U.tasks(D,state,r,false).find(i=>i.kind==="step-advice");assert.ok(advice);let v={...advice.proposed,text:"Тестовое изменение совета"};U.record(state,advice,"modified","test",v,D,date);assert.equal(C.flat(U.effective(U.oldFor(D,r),r,state,D.baseRef,D).recipe).find(x=>x.id===advice.objectId).advice.text,v.text);
 let old=C.clone(base);old.baseRef=U.OLD;old.decisions["test-preserve"]={status:"deferred",comment:"тест комментария"};old.recipes[0].description+=" тест";old.choices[U.selectionKey]="milk-only";
 let oldBase=C.clone(base);oldBase.baseRef=U.OLD;let migrated=V.migrate(oldBase,old,base);for(let k of ["recipes","products","media","decisions","choices","history","selectedMethods","retired"])assert.deepEqual(migrated[k],old[k],k);
 let b=await C.pack(migrated,"backup",base),back=await C.unpack(b,D.baseRef);for(let k of ["recipes","products","media","decisions","choices","history"])assert.deepEqual(back[k],migrated[k],k);
 let report=U.audit(D,base);write("TZ102-AUDIT.json",report);write("TZ102-CORE-RESULTS.json",{recipes:12,originalCombinations:total,compositionVariants:2,uniqueQuestions:queue.length,mustard:{source:mustard.path,technical:P.artProblem(U.meta(D,state,mustard.path),"icon"),normalized:norm||null},migration:"PASS",strictRealReady:0,tests:"PASS"});
 let md=["# Аудит 10.2","","Было: старая вкладка + отдельная панель 10.1 (сырые числа, не уникальные). После: единые вопросы по рецепту; общие иконки могут учитываться в нескольких рецептах.","","| Рецепт | Старая вкладка | Панель 10.1 | Общих между рецептами | Автоматически | Кулинарные | Графика | Технические | Согласованные |","|---|---:|---:|---:|---:|---:|---:|---:|---:|"];
 for(let r of report)md.push("| "+[r.title,r.before,r.beforeNewQueue,r.globalShared,r.automatic.length,r.owner,r.images,r.technical,r.closed].join(" | ")+" |");
 md.push("","Полный адресный список с источниками, статусами и техническими деталями — TZ102-AUDIT.json.","Ни одна из 12 реальных записей не объявлена готовой; данные №001 требуют отдельной поддержки состава в Android.");
 fs.writeFileSync(path.join(root,"reports","TZ102-AUDIT.md"),md.join("\n")+"\n");console.log("TZ102_CORE_PASS",total,"combinations, 2 compositions, unique queue",queue.length);
})().catch(e=>{console.error(e);process.exit(1)});
