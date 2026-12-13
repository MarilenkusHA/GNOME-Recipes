const C=require("./core.js"),assert=require("node:assert/strict"),fs=require("fs");
const h=fs.readFileSync(process.argv[2],"utf8"),D=JSON.parse(h.match(/<script id="data" type="application\/json">(.*?)<\/script>/s)[1]),state=C.initial(D);
(async()=>{
 assert.equal(state.recipes.length,12);assert.equal(state.recipes.flatMap(C.flat).length,91);assert.equal(state.recipes.flatMap(r=>r.ingredientDetails).length,99);
 assert.deepEqual(C.validateState(state).errors,[]);
 assert.equal(C.quantity("½","tsp").value,.5);assert.equal(C.quantity("1,5","glass").value,1.5);assert.equal(C.quantity("2–3","piece").max,3);assert.throws(()=>C.quantity("3–2","piece"));assert.throws(()=>C.timerSeconds(0,0,0));assert.throws(()=>C.timerSeconds(0,-1,0));assert.equal(C.timerSeconds(1,30,0),5400);
 const cake=state.recipes.find(r=>r.id===11),alt=cake.ingredientDetails.find(d=>d.alternatives32);
 assert.equal(alt.alternatives32.length,2);
 for(let a of alt.alternatives32){let result=C.shopping(cake,cake.basePortions,{[alt.id]:a.id});assert.equal(result.lines.filter(l=>["red_fish","crab_sticks"].includes(l.productId)).length,1);assert.ok(result.lines.some(l=>l.productId===a.productId))}
 assert.ok(C.shopping(cake,4,{}).pending.some(t=>t.includes("выбери один вариант")));
 let buns=state.recipes.find(r=>r.id===6),p=C.shopping(buns,buns.basePortions);assert.equal(p.lines.find(l=>l.productId==="sugar").quantity.value,170);assert.equal(p.lines.find(l=>l.productId==="butter").quantity.value,110);
 assert.equal(C.shopping(buns,buns.basePortions*2).lines.find(l=>l.productId==="sugar").quantity.value,340);
 assert.ok(!C.shopping(state.recipes.find(r=>r.id===9),3).lines.some(l=>l.productId==="pasta_water"));
 let r=C.clone(state.recipes[1]),s=r.stepGroups[0].steps[0],n=C.step(r,r.stepGroups[0],s);assert.notEqual(s.id,n.id);C.removeStep(r,n.id);assert.ok(!C.flat(r).some(x=>x.id===n.id));assert.deepEqual(r.methods.map(m=>m.routeStepIds),state.recipes[1].methods.map(m=>m.routeStepIds));
 assert.equal(C.selectAdvice({type:"warning",text:"x"},true).type,"warning");assert.equal(C.selectAdvice(null,true).type,"waiting");
 let b=await C.pack(state,"backup",state),restored=await C.unpack(b,D.baseRef);assert.deepEqual(restored,state);let damaged=b.slice();damaged[50]^=255;await assert.rejects(C.unpack(damaged,D.baseRef));await assert.rejects(C.unpack(b,"wrong"));
 assert.throws(()=>C.zip({"../bad":"x"}));
 console.log("EDITOR32 CORE PASS: 12 recipes, 91 steps, 99 ingredient positions, ranges/fractions, choices, scaling, routing, priority, ZIP hashes and corrupt import");
})().catch(e=>{console.error(e);process.exit(1)});
