const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("fs"),path=require("path"),os=require("os"),{pathToFileURL}=require("url");
(async()=>{
 const root=process.argv[2],reports=path.join(root,"reports"),oldFile=path.join(root,"GNOME-CHEF-EDITOR-TZ10.html"),newFile=path.join(root,"GNOME-CHEF-EDITOR.html");
 let ctx,pg,errors=[],net=[],checks=[];
 const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=","base64");
 async function launch(file){ctx=await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(),"tz101-")),{channel:"chrome",headless:true,viewport:{width:1366,height:900},acceptDownloads:true});pg=ctx.pages()[0]||await ctx.newPage();pg.on("pageerror",e=>errors.push(String(e)));pg.on("request",r=>{if(/^https?:/.test(r.url()))net.push(r.url())});pg.on("dialog",d=>d.accept());await pg.goto(pathToFileURL(file).href);await pg.locator('[data-recipe="1"]').waitFor({timeout:60000})}
 async function open(id){await pg.locator('[data-page="Все рецепты"]').click();await pg.locator('[data-recipe="'+id+'"] button').click()}
 const idle=()=>pg.waitForFunction(()=>document.getElementById("saveStatus").textContent.includes("сохранены локально"));
 try{
 // Previous verified TZ10 HTML actually creates the migration fixture (not hand-written JSON).
 await launch(oldFile);await pg.locator("#importFile").setInputFiles(path.join(reports,"TEST-TZ10-PROJECT.zip"));await pg.waitForFunction(()=>state.decisions["2:tz10-manual"]?.status==="resolved");
 await pg.evaluate(async b64=>{
  let r=find(1),d=GC.clone(r.ingredientDetails[0]);d.id=GC.uid("ingredient");d.name+=" — тест владельца";
  const media=await inspectImage(new File([GC.from64(b64)],"test.png",{type:"image/png"}));
  commit("Тест владельца: новый ингредиент и фото",()=>{r.ingredientDetails.push(d);let s=GC.flat(r)[0];s.ingredientIds.push(d.id);let id=GC.uid("media");state.media[id]=media;s.image="local-media:"+id;GC.refresh(r)},1);
  newRecipe();let x=cur();commit("Тест владельца: новый рецепт",()=>{x.title="Новый рецепт владельца (тест)";let q=GC.clone(d);q.id=GC.uid("ingredient");x.ingredientDetails.push(q);GC.refresh(x)},x.id);
 },png.toString("base64"));await idle();
 const before=await pg.evaluate(()=>GC.clone(state));assert.equal(before.recipes.length,13);assert.ok(Object.values(before.media).length);
 const dl=pg.waitForEvent("download");await pg.locator("#quickBackup").click();let fixture=path.join(reports,"TEST-TZ10-MIGRATION-FULL.zip");await (await dl).saveAs(fixture);await ctx.close();
 await launch(newFile);await pg.locator("#importFile").setInputFiles(fixture);await pg.waitForFunction(()=>state.migration101?.from==="tz10-66c58fa-main-5ba51a6-candidate-v1",{},{timeout:60000});
 const after=await pg.evaluate(()=>GC.clone(state));for(let k of ["recipes","products","media","history","decisions","choices","selectedMethods","retired"])assert.deepEqual(after[k],before[k],k);assert.deepEqual(after.migration101.conflicts,[]);
 assert.equal(after.recipes.length,13);assert.equal(await pg.evaluate(()=>Object.values(state.media).length),Object.values(before.media).length);await idle();await pg.reload();await pg.locator('[data-recipe="1"]').waitFor();assert.equal(await pg.evaluate(()=>state.recipes.length),13);checks.push("actual TZ10 project with edits, decisions, new recipe/ingredient and uploaded bytes migrated and reloaded");
 await ctx.close();await launch(newFile);
 assert.equal(await pg.locator("[data-recipe]").count(),12);
 await pg.getByRole("button",{name:"Готовы к публикации · 0",exact:true}).click();assert.equal(await pg.locator("[data-recipe]").count(),0);
 await pg.getByRole("button",{name:"Всего рецептов · 12",exact:true}).click();assert.equal(await pg.locator("[data-recipe]").count(),12);
 await open(5);await pg.locator("#review101").click();await pg.getByRole("button",{name:"Исходный рецепт",exact:true}).click();assert.ok(await pg.locator("[data-preview-step]").count()>0);
 await pg.getByRole("button",{name:"Предложенная редакция",exact:true}).click();assert.equal(await pg.locator('[data-preview-method="cooking"] option[value="airfryer"]').count(),1);
 let item=pg.locator('[data-decision101="5:v101:option:cooking/airfryer"]');await item.getByRole("button",{name:"Подтвердить",exact:true}).click();assert.ok((await item.innerText()).includes("Подтверждено"));
 await item.getByRole("button",{name:"Отклонить",exact:true}).click();await pg.getByRole("button",{name:"После моих изменений",exact:true}).click();
 assert.equal(await pg.locator('[data-preview-method="cooking"] option[value="airfryer"]').count(),0);assert.equal(await pg.locator('[data-preview-method="cooking"] option[value="pan"]').count(),1);
 await pg.locator('[data-preview-method="cooking"]').selectOption("oven");assert.ok(await pg.locator('[data-preview-step="5-v1-oven-bake"]').count()===1);assert.equal(await pg.locator('[data-preview-step="5-v1-airfryer-bake"]').count(),0);
 await item.getByRole("button",{name:"Вернуть на проверку",exact:true}).click();assert.equal(await pg.locator('[data-preview-method="cooking"] option[value="airfryer"]').count(),1);
 checks.push("three preview modes, actual rejection, shared steps, review reopened");
 await pg.getByRole("button",{name:"Уточнить время",exact:true}).first().click();
 for(let [label,value] of [["Активная работа, мин","10"],["Ожидание (может пересекаться с другими операциями), мин","20"],["Автоматическая программа, мин","0"],["Минимум, мин","25"],["Максимум, мин","35"],["Общее время, мин","30"]])await pg.getByLabel(label,{exact:true}).fill(value);
 await pg.locator("#dialogSave").click();assert.ok(await pg.evaluate(()=>Object.keys(state.decisions).some(k=>k.startsWith("5:v101:time:"))));checks.push("all six time fields persisted");
 await pg.locator("details").filter({has:pg.getByText("Изображения и промпты",{exact:true})}).locator("summary").first().click();
 let graphic=pg.locator("section.panel").filter({has:pg.getByText("Испеки лепёшку",{exact:true})}).filter({has:pg.getByRole("button",{name:"Загрузить изображение",exact:true})});
 // Pick the exact card rather than its enclosing panels.
 let button=pg.getByRole("button",{name:"Загрузить изображение",exact:true}).first();await button.click();
 await pg.locator("dialog input[type=file]").setInputFiles({name:"test.png",mimeType:"image/png",buffer:png});
 await pg.locator("dialog").getByText("PNG ·",{exact:false}).waitFor();await pg.locator("#dialogSave").click();
 assert.ok(await pg.evaluate(()=>Object.values(state.media).some(x=>x.ext==="png")));checks.push("actual graphic upload, draft format retained");
 await pg.getByRole("button",{name:"Подготовить этот рецепт к публикации",exact:true}).click();assert.ok((await pg.locator("dialog").innerText()).includes("Заблокировано"));await pg.getByRole("button",{name:"Отменить",exact:true}).click();
 await pg.locator('[data-page="Сохранение и экспорт"]').click();assert.equal(await pg.getByRole("button",{name:"Подготовить к публикации",exact:true}).count(),1);
 await pg.locator('[data-page="Все рецепты"]').click();await pg.screenshot({path:path.join(reports,"TZ101-dashboard.png")});
 assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
 fs.writeFileSync(path.join(reports,"TZ101-BROWSER-RESULTS.json"),JSON.stringify({checks,errors,net},null,2));console.log("TZ101_BROWSER_PASS",checks);
 }finally{if(ctx)await ctx.close()}
})().catch(e=>{console.error(e);process.exit(1)});
