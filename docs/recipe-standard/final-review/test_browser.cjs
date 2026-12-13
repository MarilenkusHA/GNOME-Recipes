const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("fs"),path=require("path"),os=require("os"),{pathToFileURL}=require("url");
(async()=>{
 const root=process.argv[2],file=path.join(root,"GNOME-CHEF-EDITOR.html"),out=path.join(root,"reports"),errors=[],net=[];
 let ctx,pg,profile=fs.mkdtempSync(path.join(os.tmpdir(),"tz10-"));
 async function launch(p){ctx=await chromium.launchPersistentContext(p,{channel:"chrome",headless:true,viewport:{width:1366,height:900},acceptDownloads:true});pg=ctx.pages()[0]||await ctx.newPage();pg.on("pageerror",e=>errors.push(String(e)));pg.on("request",r=>{if(/^https?:/.test(r.url()))net.push(r.url())});pg.on("dialog",d=>d.accept());await pg.goto(pathToFileURL(file).href);await pg.locator('[data-recipe="1"]').waitFor()}
 const tab=t=>pg.locator("main").getByRole("button",{name:t,exact:true}).click();
 async function open(id,t="Основное"){await pg.locator('[data-page="Все рецепты"]').click();await pg.locator('[data-recipe="'+id+'"] button').click();await tab(t)}
 const idle=()=>pg.waitForFunction(()=>document.getElementById("saveStatus").textContent.includes("сохранены локально"));
 try{
 await launch(profile);assert.equal(await pg.locator("[data-recipe]").count(),12);
 let combos=0;
 for(let id=1;id<=12;id++){
   await open(id);await pg.locator("#tz10-source summary").click();assert.ok((await pg.locator("#tz10-source").innerText()).includes("Исходный рецепт"));
   const rows=await pg.evaluate(id=>GC.auditMethods(find(id)).rows.map(x=>({selected:x.selected,ids:x.actionableStepIds})),id);
   for(const r of rows){
      for(const [g,o] of Object.entries(r.selected))await pg.locator('[data-method-group="'+g+'"]').selectOption(o);
      await tab("Шаги приготовления");
      assert.deepEqual(await pg.locator("[data-step]").evaluateAll(ns=>ns.map(n=>n.dataset.step)),r.ids);
      let checks=pg.locator("#completionPanel [data-action-id]");assert.equal(await checks.count(),r.ids.length);
      assert.ok(await pg.locator("#finishCooking").isDisabled());
      for(let i=0;i<r.ids.length;i++)await checks.nth(i).check();
      assert.ok(await pg.locator("#finishCooking").isEnabled());await pg.locator("#finishCooking").click();
      assert.equal(await pg.locator('#completionPanel [data-advice-type="success"]').count(),1);
      combos++;
   }
 }
 assert.equal(combos,35);
 await open(11,"Ингредиенты");let group=pg.locator('[data-ingredient="11-i6"]');assert.equal(await group.locator('input[type="radio"]').count(),2);
 for(let [i,name,other] of [[0,"Крабовые палочки","Красная рыба"],[1,"Красная рыба","Крабовые палочки"]]){await group.locator('input[type="radio"]').nth(i).check();await pg.locator("#shoppingButton").click();let rows=await pg.locator("dialog .row").allTextContents();assert.ok(rows.some(x=>x.includes(name)));assert.ok(!rows.some(x=>x.includes(other)));await pg.getByRole("button",{name:"Отменить",exact:true}).click()}
 await open(1,"Шаги приготовления");await pg.locator("#editMode").click();await pg.locator("#edit-1-1-1").click();let f=pg.getByLabel("Инструкция",{exact:true}),edited=(await f.inputValue())+" Тест владельца.";await f.fill(edited);await pg.locator("#dialogSave").click();await idle();await pg.reload();await pg.locator('[data-recipe="1"]').waitFor();await open(1,"Шаги приготовления");assert.equal(await pg.locator('[data-step="1-1-1"] .instruction').textContent(),edited);
 await pg.locator('[data-page="Требуют проверки"]').click();await pg.getByLabel("Показать",{exact:true}).selectOption("Все");
 for(let [key,button,expected] of [["2:tz10-manual","Подтвердить","Согласовано"],["3:tz10-pan","Отклонить предложение","Предложение отклонено"],["4:tz10-pan","Решить позже","Отложено"]]){let c=pg.locator('[data-issue="'+key+'"]');await c.getByRole("button",{name:button,exact:true}).click();assert.ok((await c.innerText()).includes(expected))}
 await idle();await pg.locator('[data-page="Сохранение и экспорт"]').click();
 let download=pg.waitForEvent("download");await pg.locator("main").getByRole("button",{name:"Сохранить проект",exact:true}).click();let backup=path.join(out,"TEST-TZ10-PROJECT.zip");await (await download).saveAs(backup);
 download=pg.waitForEvent("download");await pg.getByRole("button",{name:"Экспортировать изменения",exact:true}).click();await (await download).saveAs(path.join(out,"TEST-TZ10-CHANGES.zip"));
 await ctx.close();await launch(fs.mkdtempSync(path.join(os.tmpdir(),"tz10-clean-")));await pg.locator("#importFile").setInputFiles(backup);await pg.waitForFunction(()=>state.decisions["2:tz10-manual"]?.status==="resolved");
 assert.equal(await pg.evaluate(()=>state.decisions["3:tz10-pan"].status),"rejected");assert.equal(await pg.evaluate(()=>state.decisions["4:tz10-pan"].status),"deferred");
 assert.ok(await pg.evaluate(()=>state.recipes.every(r=>r.status==="draft")));
 await open(1,"Шаги приготовления");assert.equal(await pg.locator('[data-step="1-1-1"] .instruction').textContent(),edited);
 await pg.screenshot({path:path.join(out,"TZ10-editor.png")});
 assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
 fs.writeFileSync(path.join(out,"TZ10-BROWSER-RESULTS.json"),JSON.stringify({recipes:12,combinations:combos,sourceComparison:true,decisions:true,editing:true,restore:true,errors,net},null,2));
 console.log("TZ10_BROWSER_PASS 12 recipes, 35 real combinations, comparison, filling, decisions, edit/reload and ZIP restore");
 }finally{if(ctx)await ctx.close()}
})().catch(e=>{console.error(e);process.exit(1)});
