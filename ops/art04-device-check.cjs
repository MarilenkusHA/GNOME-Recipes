'use strict';
const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict');
const host=process.argv[2],sha='53d969cd98ca45e4f015ef6be874ec47a66a224b';
const names=['Аэрогриль','Духовка','Сковорода','Мультиварка'];
(async()=>{
 for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
  const b=await driver.launch();
  try{
   for(let i=0;i<names.length;i++){
    const ctx=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'}),p=await ctx.newPage(),errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const js=p.waitForResponse(r=>r.url().includes('/chef/chef.js?art04='+sha)&&r.ok());
    try{
     await p.goto(host+'/GNOME-Recipes/chef/art04-check.html');await js;
     await p.waitForFunction(()=>typeof ready!=='undefined'&&ready&&!syncing&&!photoLoading&&bookState==='fresh'&&recipes.some(x=>x.id===913),null,{timeout:60000});
     await p.evaluate(()=>openRecipe(recipes.find(x=>x.id===913)));
     await p.getByRole('button',{name:'Начать готовить',exact:true}).click();
     await p.getByRole('radio',{name:names[i],exact:true}).waitFor({timeout:15000});
     assert.equal(await p.locator('.method-option').count(),4);
     await p.getByRole('radio',{name:names[i],exact:true}).check();
     await p.getByRole('button',{name:'К первому шагу',exact:true}).click();
     await p.waitForFunction(()=>page==='cookRun');
     await p.getByRole('button',{name:'Следующий шаг',exact:true}).click();
     await p.waitForFunction(key=>currentRun()?.stepId===key,'913-route-'+i);
     assert.equal(await p.locator('.cook-reading-photo>img').count(),0);
     assert.equal(await p.locator('.cook-reading-photo .placeholder').count(),1);
     assert.equal(await p.locator('.cook-reading-instruction').innerText(),'Проверка маршрута: '+names[i]);
     await p.getByRole('button',{name:'Запустить · ТЕСТ — '+names[i],exact:true}).click();
     await p.getByRole('button',{name:'Пауза',exact:true}).waitFor();
     await p.getByRole('button',{name:'Пауза',exact:true}).click();
     assert.deepEqual(errors,[]);
     console.log('PASS',host,engine,names[i]);
    }finally{await ctx.close()}
   }
  }finally{await b.close()}
 }
})().catch(e=>{console.error(e);process.exit(1)});
