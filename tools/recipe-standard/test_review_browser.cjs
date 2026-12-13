const {chromium}=require("playwright");
const {pathToFileURL}=require("url");
const {dirname,join}=require("node:path");
const fs=require("node:fs");
const assert=require("node:assert/strict");
(async()=>{
  const catalog=JSON.parse(fs.readFileSync(join(dirname(process.argv[2]),"catalog.json"),"utf8"));
  const browser=await chromium.launch({channel:"chrome",headless:true,args:["--allow-file-access-from-files"]});
  try {
    const page=await browser.newPage();const errors=[],network=[];
    page.on("pageerror",e=>errors.push(String(e)));
    page.on("request",r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
    await page.goto(pathToFileURL(process.argv[2]).href);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(document.getElementById("catalog-data").textContent).recipes),catalog);
    assert.equal(await page.locator("#recipe option").count(),12);
    let routeCount=0;
    for(const r of catalog){
      await page.selectOption("#recipe",String(r.id));
      assert.deepEqual(await page.locator("[data-ingredient-id]").evaluateAll(ns=>ns.map(n=>n.dataset.ingredientId)),r.ingredientDetails.map(d=>d.id));
      const methods=r.methods.length?r.methods:[{id:null,routeStepIds:r.stepGroups.flatMap(g=>g.steps.map(s=>s.id))}];
      assert.equal(await page.locator("#method option").count(),r.methods.length);
      for(const m of methods){
        routeCount++;
        if(m.id)await page.selectOption("#method",m.id);
        const steps=r.stepGroups.flatMap(g=>g.steps).filter(s=>m.routeStepIds.includes(s.id));
        const overview=r.overview.filter(o=>o.methodId===null||o.methodId===m.id);
        assert.deepEqual(await page.locator("[data-step-id]").evaluateAll(ns=>ns.map(n=>n.dataset.stepId)),m.routeStepIds);
        assert.deepEqual(await page.locator("[data-overview-id]").evaluateAll(ns=>ns.map(n=>n.dataset.overviewId)),overview.map(o=>o.id));
        assert.deepEqual(await page.locator("[data-timer-id]").evaluateAll(ns=>ns.map(n=>n.dataset.timerId)),steps.flatMap(s=>s.timers.map(t=>t.id)));
        await page.locator("img").evaluateAll(ns=>Promise.all(ns.map(n=>n.decode())));
        assert.equal(await page.locator("text=Ресурс недоступен:").count(),0);
        const shown=await page.locator("[data-step-id]").allTextContents();
        for(let i=0;i<steps.length;i++)assert.ok(shown[i].includes(steps[i].text),steps[i].id);
      }
    }
    assert.equal(routeCount,16);assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
    console.log("Offline review: 12 recipes, 16 routes, all displayed images decoded, independent catalog and rendered step/ingredient/overview/timer IDs match; no network requests");
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
