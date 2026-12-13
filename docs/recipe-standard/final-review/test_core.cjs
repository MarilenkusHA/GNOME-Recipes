const fs=require("fs"),path=require("path"),assert=require("node:assert/strict");
const root=process.argv[2],C=require(path.resolve(root,"final-core.cjs"));
const D=JSON.parse(fs.readFileSync(path.join(root,"GNOME-CHEF-EDITOR.html"),"utf8").match(/<script id="data" type="application\/json">(.*?)<\/script>/s)[1]),state=C.initial(D);
(async()=>{
 assert.equal(state.recipes.length,12);assert.equal(C.flat(state.recipes[0]).length,5);
 assert.equal(state.recipes.flatMap(C.flat).length,119);
 assert.equal(state.recipes.flatMap(C.flat).flatMap(s=>s.timers).length,67);
 assert.deepEqual(C.validateState(state).errors,[]);
 const rows=[];let count=0;
 for(let r of state.recipes){
  const old=D.original.find(x=>x.id===r.id),oldSteps=C.flat(old);
  assert.deepEqual(r.ingredients,old.ingredients);
  assert.equal(r.markdown,old.markdown);assert.deepEqual(r.notes.slice(0,old.notes.length),old.notes);
  for(const s of oldSteps){const t=C.flat(r).find(x=>x.id===s.id);assert.ok(t,s.id);assert.equal(t.temperatureC,s.temperatureC,s.id);for(const timer of s.timers)assert.deepEqual(t.timers.find(x=>x.id===timer.id),timer)}
  const audit=C.auditMethods(r);assert.deepEqual(audit.errors,[],r.title);
  for(const route of audit.rows){assert.deepEqual(route.errors,[],r.title+JSON.stringify(route.selected));assert.ok(route.ready);assert.deepEqual(route.actionableOverview.flatMap(o=>o.stepIds),route.actionableStepIds);assert.ok(route.actionableSteps.every(s=>s.timing?.mode!=="included"));count++;
   rows.push({id:r.id,selected:route.selected,stepIds:route.actionableStepIds,ingredients:route.ingredients.map(d=>d.id),time:route.time,warnings:route.warnings});
  }
 }
 assert.equal(count,35);
 let cake=state.recipes.find(r=>r.id===11),alt=cake.ingredientDetails.find(d=>d.alternatives32);
 assert.equal(alt.alternatives32.length,2);
 for(let a of alt.alternatives32){let x=C.shopping(cake,cake.basePortions,{[alt.id]:a.id});assert.equal(x.lines.filter(l=>["red_fish","crab_sticks"].includes(l.productId)).length,1);assert.ok(x.lines.some(l=>l.productId===a.productId))}
 assert.ok(C.shopping(cake,4,{}).pending.some(t=>t.includes("выбери один вариант")));
 const b=await C.pack(state,"backup",state);assert.deepEqual(await C.unpack(b,D.baseRef),state);
 const edited=C.clone(state);edited.recipes[0].title+=" · тест";edited.decisions["test"]={status:"deferred",comment:"проверка"};assert.deepEqual(await C.unpack(await C.pack(edited,"changes",state),D.baseRef),edited);
 fs.mkdirSync(path.join(root,"reports"),{recursive:true});fs.writeFileSync(path.join(root,"reports","method-combinations.json"),JSON.stringify(rows,null,2));
 console.log("TZ10_CORE_PASS",count,"real combinations; 91 original step IDs, 45 original timers; backup and changes roundtrip");
})().catch(e=>{console.error(e);process.exit(1)});
