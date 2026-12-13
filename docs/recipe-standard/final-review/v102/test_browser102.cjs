const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("fs"),path=require("path"),os=require("os"),{pathToFileURL}=require("url");
(async()=>{
 const root=process.argv[2],reports=path.join(root,"reports"),oldFile=path.join(root,"GNOME-CHEF-EDITOR-TZ101.html"),newFile=path.join(root,"GNOME-CHEF-EDITOR.html");
 let ctx,pg,errors=[],net=[],checks=[];const help=path.join(root,"help");fs.mkdirSync(help,{recursive:true});
 async function launch(file){ctx=await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(),"tz102-")),{channel:"chrome",headless:true,viewport:{width:1366,height:900},acceptDownloads:true});pg=ctx.pages()[0]||await ctx.newPage();pg.on("pageerror",e=>errors.push(String(e)));pg.on("request",r=>{if(/^https?:/.test(r.url()))net.push(r.url())});pg.on("dialog",d=>d.accept());await pg.goto(pathToFileURL(file).href);await pg.locator('[data-recipe="1"]').waitFor({timeout:60000})}
 async function open(id,review=true){await pg.locator('[data-page="Все рецепты"]').click();await pg.locator('[data-recipe="'+id+'"] button').click();if(review)await pg.getByRole("button",{name:"Согласование",exact:true}).click()}
 const card=id=>pg.locator('[data-issue="'+id+'"]'),filter=async name=>pg.getByRole("button",name==="Все вопросы"?{name,exact:true}:{name:new RegExp("^"+name+" · ")}).click();
 const idle=()=>pg.waitForFunction(()=>document.getElementById("saveStatus").textContent.includes("сохранены локально"));
 async function zip(file){let d=pg.waitForEvent("download");await pg.locator("#quickBackup").click();await (await d).saveAs(file)}
 const test=(label)=>checks.push(label);
 try{
 await launch(oldFile);
 await pg.evaluate(async()=>{
  let r=find(1),items=G101.items(D.original.find(x=>x.id===1),r);
  commit("Тестовые решения 10.1",()=>{for(let [n,i] of items.slice(0,6).entries())G101.record(state,i,n===0?"deferred":"resolved","Комментарий "+n,i.proposed,new Date().toISOString(),D.baseRef);let x=find(3),legacy=GC.issuesFor(x,state.products).find(i=>i.id==="3:tz10-pan");if(legacy)state.decisions[legacy.id]={status:"rejected",comment:"legacy конфликт",date:new Date().toISOString(),fingerprint:JSON.stringify([legacy.current,legacy.proposal]),snapshot:copy(legacy),recipeId:3};let modern=G101.items(D.original.find(x=>x.id===3),x).find(i=>i.objectId==="cooking/pan");G101.record(state,modern,"resolved","новый конфликт",modern.proposed,new Date().toISOString(),D.baseRef);let t=find(12);t.description+=" · тест владельца"},1,{invalidate:false});
  let png=GC.from64("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII="),m=await inspectImage(new File([png],"fixture.png",{type:"image/png"}));
  commit("Тестовая фотография владельца",()=>{let id=GC.uid("media");state.media[id]=m;GC.flat(find(12))[0].image="local-media:"+id},12,{invalidate:false});
 });
 await idle();let before=await pg.evaluate(()=>GC.clone(state));let fixture=path.join(reports,"TEST-TZ101-MIGRATION-102.zip");await zip(fixture);await ctx.close();
 await launch(newFile);
 await pg.locator("#importFile").setInputFiles(fixture);await pg.waitForFunction(()=>Object.values(state.decisions).some(d=>d.comment==="Комментарий 0"),{},{timeout:60000});
 let after=await pg.evaluate(()=>GC.clone(state));for(let k of ["recipes","products","media","history","decisions","choices","selectedMethods","retired"])assert.deepEqual(after[k],before[k],k);test("Импорт настоящего ZIP 10.1: все данные и история совпадают");
 let conflict=await pg.evaluate(()=>{let i=queue102().find(i=>i.id==="3:v101:option:cooking/pan");return decision102(i).conflict});assert.equal(conflict,true);test("Конфликт прежних решений выявлен");
 await open(1);test("Открыт реальный №001");await filter("Нужны изображения");
 let cover=card("1:v102:photo:cover");await cover.locator("img").first().waitFor();await pg.waitForFunction(()=>{let im=document.querySelector('[data-issue="1:v102:photo:cover"] img');return im?.complete&&im.naturalWidth>0});test("Обложка открывается");
 await cover.screenshot({path:path.join(reports,"TZ102-cover-before.png")});
 await cover.getByRole("button",{name:"Оставить эту фотографию",exact:true}).click();await cover.waitFor({state:"detached"});test("Обложка подтверждена и исчезла из нерешённых");
 await filter("Согласованные");await cover.waitFor();await cover.screenshot({path:path.join(reports,"TZ102-cover-after.png")});
 assert.equal(await pg.evaluate(()=>result101(find(1)).recipe.cover32),await pg.evaluate(()=>cover(find(1))));test("Привязка сохранена");
 await pg.getByRole("button",{name:"Ингредиенты",exact:true}).last().click();let select=pg.locator('#main [data-composition102="liquid"]');await select.waitFor();await select.selectOption("milk-only");assert.equal(await pg.locator('[data-ingredient="1-i1"]').count(),0);assert.match(await pg.locator('[data-ingredient="1-i2"]').innerText(),/300 мл/);
 await pg.locator("#shoppingButton").click();assert.match(await pg.locator("#dialog").innerText(),/Молоко комнатной температуры · 300 мл/);assert.doesNotMatch(await pg.locator("#dialog").innerText(),/Вода комнатной температуры/);await pg.locator("#dialog").getByRole("button",{name:"Отменить"}).click();test("Только молоко: состав и покупки");
 await select.selectOption("water-milk");assert.match(await pg.locator('[data-ingredient="1-i1"]').innerText(),/200 мл/);assert.match(await pg.locator('[data-ingredient="1-i2"]').innerText(),/100 мл/);await pg.locator("#shoppingButton").click();assert.match(await pg.locator("#dialog").innerText(),/Вода комнатной температуры · 200 мл/);await pg.locator("#dialog").getByRole("button",{name:"Отменить"}).click();test("Вода и молоко: состав и покупки");
 assert.match(await pg.evaluate(()=>result101(find(1)).recipe.markdown),/Настройка веса хлебопечки — 750 г/);test("750 г — настройка, не масса");
 await pg.locator('#main [data-composition102="liquid"]').screenshot({path:path.join(help,"recipe.png")});
 await open(3);await filter("Нужны изображения");let mustard=card("product:v102:icon:mustard");await mustard.waitFor();await mustard.screenshot({path:path.join(reports,"TZ102-mustard-before.png")});
 await mustard.getByRole("button",{name:"Иконка подходит",exact:true}).click();await mustard.waitFor({state:"detached"});await filter("Согласованные");await mustard.waitFor();
 let art=await pg.evaluate(()=>{let i=queue102().find(x=>x.id==="product:v102:icon:mustard");return {status:decision102(i).status,problem:P101.artProblem(G102.meta(D,state,i.actualPath||i.path),"icon"),normalization:i.normalization||null}});assert.equal(art.status,"resolved");test("Горчица: художественное решение закрыто независимо от технического");
 await mustard.screenshot({path:path.join(reports,"TZ102-mustard-after.png")});
 await filter("Нужно ваше решение");let option=card("3:v101:option:cooking/pan");await option.waitFor();await option.getByRole("button",{name:"Отклонить",exact:true}).click();await option.waitFor({state:"detached"});
 assert.equal(await pg.evaluate(()=>result101(find(3)).audit.rows.some(x=>x.selected.cooking==="pan")),false);test("Отклонённый способ действительно исключён");
 await filter("Согласованные");await option.waitFor();await option.getByRole("button",{name:"Пересмотреть",exact:true}).click();await filter("Нужно ваше решение");await option.waitFor();await option.getByRole("button",{name:"Решить позже",exact:true}).click();await filter("Отложенные");await option.waitFor();await option.getByRole("button",{name:"Пересмотреть",exact:true}).click();await filter("Нужно ваше решение");await option.waitFor();test("Пересмотр и отложенные");
 await pg.locator('[data-page="Требуют проверки"]').click();await filter("Нужно ваше решение");await option.waitFor();test("Общая очередь и рецепт синхронизированы");
 await open(1);await filter("Все вопросы");let advice=card("1:v101:step-advice:1-1-2");await advice.waitFor();
 if(await advice.getByRole("button",{name:"Пересмотреть",exact:true}).count())await advice.getByRole("button",{name:"Пересмотреть",exact:true}).click();
 await advice.getByRole("button",{name:"Изменить текст или настроение",exact:true}).click();await pg.getByLabel("Текст совета",{exact:true}).fill("Тест: проверь сухое углубление.");await pg.locator("#dialogSave").click();await pg.waitForFunction(()=>GC.flat(result101(find(1)).recipe).find(s=>s.id==="1-1-2").advice?.text==="Тест: проверь сухое углубление.");test("Изменение конкретного совета применено");
 await advice.screenshot({path:path.join(help,"approval.png")});
 await pg.locator('[data-page="Сохранение и экспорт"]').click();await pg.screenshot({path:path.join(help,"export.png")});await idle();let saved=await pg.evaluate(()=>GC.clone(state)),output=path.join(reports,"TEST-TZ102-ROUNDTRIP.zip");await zip(output);await ctx.close();
 await launch(newFile);await pg.locator("#importFile").setInputFiles(output);await pg.waitForFunction(()=>state.decisions["1:v102:photo:cover"]?.status==="resolved",{},{timeout:60000});
 let restored=await pg.evaluate(()=>GC.clone(state));for(let k of ["recipes","products","media","history","decisions","choices","selectedMethods"])assert.deepEqual(restored[k],saved[k],k);test("Новый чистый профиль: точное восстановление");
 await open(1);await filter("Согласованные");await card("1:v102:photo:cover").waitFor();test("Обложка сохранена после восстановления");
 await pg.locator('[data-page="Требуют проверки"]').click();await filter("Все вопросы");let audit=await pg.evaluate(()=>{let list=queue102(),cards=[...document.querySelectorAll("[data-issue]")];return {unique:new Set(list.map(i=>i.id)).size,total:list.length,rendered:cards.length,missing:cards.filter(c=>!c.querySelector("button")&&!c.textContent.includes("Для разработчика")).map(c=>c.dataset.issue),recipeCount:state.recipes.length}});
 assert.equal(audit.recipeCount,12);assert.equal(audit.unique,audit.total);assert.equal(audit.rendered,audit.total);assert.deepEqual(audit.missing,[]);test("Все 12: адресные карточки с действием либо технической причиной");
 await pg.locator('[data-page="Помощь"]').click();assert.match(await pg.locator("#main").innerText(),/Перенести проект 10.1/);test("Встроенная помощь");
 assert.deepEqual(errors,[]);assert.deepEqual(net,[]);fs.writeFileSync(path.join(reports,"TZ102-BROWSER-RESULTS.json"),JSON.stringify({checks,art,audit,errors,net},null,2));console.log("TZ102_BROWSER_PASS",checks.length,checks.join(" | "));
 }finally{if(ctx)await ctx.close()}
})().catch(e=>{console.error(e);process.exit(1)});
