import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import https from 'node:https';
import http from 'node:http';
const {chromium}=await import(pathToFileURL(process.env.RED01_PLAYWRIGHT_MODULE).href);
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
test('HTTPS desktop/mobile, private unsupported draft, ordinary edit, conflict, restart and manifest recovery',{timeout:240000},async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'red01-browser-')),state=path.join(dir,'state'),origin='https://127.0.0.1:18791',password=randomBytes(24).toString('hex'),out=process.env.RED01_SCREENSHOTS||path.join(dir,'screenshots');
 mkdirSync(out,{recursive:true});
 const command=path.join(source,'online-editor/server.mjs'),env={...process.env,RED01_STATE:state,RED01_OWNER:'browser-owner',RED01_PASSWORD:password,RED01_ORIGIN:origin,RED01_PORT:'18790',RED01_TEST_FAULTS:'1'};
 delete env.RED01_LOOPBACK_HTTP;
 let processChild,browser,proxy;
 const git=(...args)=>execFileSync('git',['-C',path.join(state,'repo'),...args],{encoding:'utf8'}).trim();
 async function login(page){await page.goto(origin);await page.getByLabel('Учётная запись стенда').fill('browser-owner');await page.getByLabel('Пароль').fill(password);await page.getByRole('button',{name:'Войти'}).click();await page.getByRole('heading',{name:'Книга рецептов'}).waitFor()}
 async function start(){processChild=spawn(process.execPath,[command],{env,stdio:'inherit'});for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:18790/api/profile')).status===401)return}catch{}await delay(100)}throw Error('server not ready')}
 async function stop(){if(processChild&&processChild.exitCode===null){const exited=new Promise(resolve=>processChild.once('exit',resolve));processChild.kill();await exited}}
 async function stateOf(page,id,key,wanted){for(let i=0;i<100;i++){const res=await page.request.get(origin+'/api/recipe/'+id+'/history');const item=(await res.json()).find(x=>x.key===key);if(item?.status===wanted)return item;if(item&&['error','conflict'].includes(item.status))throw Error(JSON.stringify(item));await delay(200)}throw Error('Expected state '+wanted)}
 async function open(page,id){const target=origin+'/#/recipe/'+id+'/ingredients';if(page.url()===target)await page.reload();else await page.goto(target);await page.locator('h1').filter({hasText:new RegExp(String(id).padStart(3,'0')+' ·')}).waitFor()}
 async function saved(page){try{await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Черновик сохранён'),{},{timeout:12000})}catch(e){throw Error('Draft not saved: '+await page.locator('#status').textContent())}}
 try{
  execFileSync(process.execPath,[command,'init',source],{env,stdio:'inherit'});
  await start();
  const keyfile=path.join(dir,'tls.key'),certfile=path.join(dir,'tls.crt');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',keyfile,'-out',certfile,'-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'pipe'});
  const cert=readFileSync(certfile);
  proxy=https.createServer({key:readFileSync(keyfile),cert},(req,res)=>{const upstream=http.request({hostname:'127.0.0.1',port:18790,path:req.url,method:req.method,headers:req.headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});upstream.on('error',()=>{res.writeHead(502);res.end('Unavailable')});req.pipe(upstream)});
  await new Promise(resolve=>proxy.listen(18791,'127.0.0.1',resolve));
  // Independently validate TLS trust using the test CA, no disabled verification for this probe.
  const tlsStatus=await new Promise((resolve,reject)=>https.get(origin+'/api/profile',{ca:cert},r=>{r.resume();resolve(r.statusCode)}).on('error',reject));assert.equal(tlsStatus,401);
  // Chromium uses a generated one-run local certificate. Public staging must use a trusted CA.
  browser=await chromium.launch({headless:true});const desktop=await browser.newContext({viewport:{width:1440,height:1000},ignoreHTTPSErrors:true});const page=await desktop.newPage();await login(page);
  assert.ok((await desktop.cookies()).some(c=>c.name==='red01'&&c.secure&&c.httpOnly&&c.sameSite==='Strict'));
  await page.getByLabel('Поиск рецептов').fill('грецкие орехи');await page.getByRole('button',{name:/003 · Куриная грудка/}).click();await page.getByRole('heading',{name:/003 · Куриная грудка/}).waitFor();
  const nut=page.locator('.ingredient').nth(9);
  await nut.getByLabel('Режим продукта').selectOption('optional');await nut.getByLabel('Убрать пометку').check();await nut.getByRole('button',{name:'Применить режим продукта'}).click();
  await nut.getByRole('button',{name:'Найти связанные шаги'}).click();
  await page.locator('#related').getByRole('button',{name:/Приготовьте начинку/}).click();
  await page.getByLabel('Будет').fill('Сыр крупно натереть, смешать с черносливом. Если выбраны орехи, добавить их измельчёнными.');
  await page.getByRole('button',{name:'Подтвердить изменение текста'}).click();await saved(page);
  const purchase=()=>page.locator('#preview > div').allTextContents();
  assert.ok(!(await purchase()).some(x=>x.includes('Грецкие орехи')));
  await page.locator('#preview input[type=checkbox]').check();assert.ok((await purchase()).some(x=>x.includes('Грецкие орехи — 30–40 г')));
  assert.equal(await page.locator('#publish').isDisabled(),true);
  const draft=(await (await page.request.get(origin+'/api/recipe/3')).json()).draft;
  const rejected=await page.request.post(origin+'/api/recipe/3/publish',{headers:{origin},data:{revision:draft.revision,key:randomUUID()}});assert.equal(rejected.status(),422);
  assert.equal((await (await page.request.get(origin+'/api/recipe/3/history')).json()).length,0);
  await page.screenshot({path:path.join(out,'desktop-editor.png'),fullPage:true});
  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,ignoreHTTPSErrors:true});const phone=await mobile.newPage();await login(phone);await open(phone,3);
  assert.equal(await phone.locator('.ingredient').nth(9).locator('input').first().inputValue(),'Грецкие орехи');
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  assert.equal(await phone.locator('#publish').isDisabled(),true);
  await phone.screenshot({path:path.join(out,'mobile-editor.png'),fullPage:true});
  // Ordinary compatible quantity edit in another record; two contexts share the same server revision.
  await open(page,4);await open(phone,4);
  async function findRow(p,name){const all=p.locator('.ingredient');for(let i=0;i<await all.count();i++){const row=all.nth(i);if(await row.locator('input').first().inputValue()===name)return row}throw Error('row not found '+name)}
  const one=await findRow(page,'Грецкие орехи'),two=await findRow(phone,'Грецкие орехи');
  await one.getByLabel('Количество или диапазон').fill('41');await saved(page);
  await two.getByLabel('Количество или диапазон').fill('42');
  await phone.locator('#conflict').waitFor();
  await phone.locator('#conflict select').first().selectOption('mine');await phone.getByRole('button',{name:'Применить выбранные изменения'}).click();await saved(phone);
  const before=git('rev-parse','HEAD');writeFileSync(path.join(state,'fault'),'manifest');
  const publishResponse=phone.waitForResponse(r=>r.url().endsWith('/api/recipe/4/publish')&&r.status()===202);
  await phone.locator('#publish').click();const accepted=await (await publishResponse).json();const opKey=accepted.key;
  await mobile.close();await desktop.close();await stop();await start();
  const next=await browser.newContext({ignoreHTTPSErrors:true});const newPage=await next.newPage();await login(newPage);
  const partial=await stateOf(newPage,4,opKey,'partial');assert.equal(partial.status,'partial');const afterData=git('rev-parse','HEAD');assert.notEqual(afterData,before);
  const repeat=await newPage.request.post(origin+'/api/recipe/4/publish',{headers:{origin},data:{revision:2,key:opKey}});assert.equal(repeat.status(),202);
  await open(newPage,4);await newPage.getByRole('button',{name:'Повторить манифест'}).click();
  const published=await stateOf(newPage,4,opKey,'published');assert.match(published.result.notification,/No new recipes/);
  const response=await newPage.request.get(origin+'/api/test-client/catalog'),bytes=await response.body(),ref=response.headers()['x-recipe-ref'];const digest=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  assert.equal(digest,response.headers()['x-git-blob']);assert.equal(ref,published.result.ref);const data=JSON.parse(bytes);const original=JSON.parse(readFileSync(path.join(source,'data.json'),'utf8'));
  assert.equal(data.find(r=>r.id===4).ingredients.find(i=>i.name==='Грецкие орехи').quantity,'42 г');
  for(const rec of original.filter(x=>x.id!==4))assert.deepEqual(data.find(x=>x.id===rec.id),rec);
  assert.equal(git('log','--format=%s',before+'..HEAD').split('\n').filter(x=>x==='RED01 test publication '+opKey).length,1);
  // Restore from the currently open card; the editor itself reloads the authoritative revision.
  await newPage.getByRole('button',{name:'Восстановить эту версию'}).first().click();await saved(newPage);
  const restoreResponse=newPage.waitForResponse(r=>r.url().endsWith('/api/recipe/4/publish')&&r.status()===202);
  await newPage.locator('#publish').click();const restoration=await (await restoreResponse).json();await stateOf(newPage,4,restoration.key,'published');
  const restored=JSON.parse(await (await newPage.request.get(origin+'/api/test-client/catalog')).body());assert.equal(restored.find(r=>r.id===4).ingredients.find(i=>i.name==='Грецкие орехи').quantity,'40 г');
  for(const rec of original.filter(x=>x.id!==4))assert.deepEqual(restored.find(x=>x.id===rec.id),rec);
  await next.close();
  // Owner mode (no test flag): isolated publication/worker off, no catalog writes.
  await stop();delete env.RED01_TEST_FAULTS;await start();
  const owner=await browser.newContext({ignoreHTTPSErrors:true}),p=await owner.newPage();
  const guest=await browser.newContext({ignoreHTTPSErrors:true});
  for(const endpoint of ['profile','catalog','recipe/4','recipe/4/history','photo/4','operations','test-client','test-client/catalog']){
    assert.equal((await guest.request.get(origin+'/api/'+endpoint)).status(),401,endpoint);
  }
  assert.equal((await guest.request.post(origin+'/api/login',{headers:{origin},data:{owner:'outsider',password}})).status(),401);
  await guest.close();await login(p);await open(p,4);
  const immutable=git('rev-parse','HEAD');
  const getDraft=async page=>(await (await page.request.get(origin+'/api/recipe/4')).json()).draft;
  assert.equal(await p.locator('#publish').isDisabled(),true);
  assert.match(await p.locator('#publication-warning').textContent(),/Публикация выключена/);
  await (await findRow(p,'Грецкие орехи')).getByLabel('Количество или диапазон').fill('41');await saved(p);
  assert.equal((await getDraft(p)).payload.patch.find(x=>x.kind==='row').quantity,'41 г');
  const d=await getDraft(p);
  assert.equal((await p.request.post(origin+'/api/recipe/4/publish',{headers:{origin},data:{revision:d.revision,key:randomUUID()}})).status(),403);
  assert.equal((await p.request.post(origin+'/api/recipe/4/retry',{headers:{origin},data:{key:opKey}})).status(),403);
  await p.close();await owner.close();
  const reopened=await browser.newContext({ignoreHTTPSErrors:true}),a=await reopened.newPage();await login(a);await open(a,4);
  assert.equal(await (await findRow(a,'Грецкие орехи')).getByLabel('Количество или диапазон').inputValue(),'41');
  const b=await reopened.newPage();await open(b,4);
  await (await findRow(a,'Грецкие орехи')).getByLabel('Количество или диапазон').fill('40');await saved(a);
  await (await findRow(b,'Грецкие орехи')).getByLabel('Количество или диапазон').fill('43');
  await b.locator('#conflict').waitFor();
  await b.locator('#conflict select').first().selectOption('server');
  await b.getByRole('button',{name:'Применить выбранные изменения'}).click();await saved(b);
  await b.reload();await open(b,4);assert.equal(await (await findRow(b,'Грецкие орехи')).getByLabel('Количество или диапазон').inputValue(),'40');
  // Simulated network interruption: failure is visible, input retained, no server ACK.
  await b.route('**/api/recipe/4/draft',route=>route.abort('internetdisconnected'));
  await (await findRow(b,'Грецкие орехи')).getByLabel('Количество или диапазон').fill('44');
  await b.waitForFunction(()=>document.querySelector('#status').textContent.includes('Нет связи с сервером'));
  assert.equal(await (await findRow(b,'Грецкие орехи')).getByLabel('Количество или диапазон').inputValue(),'44');
  await b.unroute('**/api/recipe/4/draft');
  await b.getByRole('button',{name:'Сохранить черновик'}).click();await saved(b);
  await (await findRow(b,'Грецкие орехи')).getByLabel('Количество или диапазон').fill('40');await saved(b);
  await b.screenshot({path:path.join(out,'red01-2d-draft-only.png'),fullPage:true});
  await open(b,3);assert.equal(await b.locator('.ingredient').nth(9).locator('input').first().inputValue(),'Грецкие орехи');
  assert.equal(await b.locator('#preview input[type=checkbox]').count(),1);
  assert.equal(await b.locator('#publish').isDisabled(),true);
  // New owner form, same authenticated editor, no public fixtures.
  await b.getByRole('button',{name:'Связать группы с постоянными ID'}).click();
  await b.getByRole('button',{name:'Подтвердить соответствия'}).click();await saved(b);
  const linked=(await (await b.request.get(origin+'/api/recipe/3')).json()).draft;
  assert.equal(linked.payload.ingredientChoices.groups[0].mode,'optional');
  assert.equal(linked.payload.ingredientChoices.groups[0].options[0].name,'Грецкие орехи');
  await b.reload();await open(b,3);
  assert.equal((await (await b.request.get(origin+'/api/recipe/3')).json()).draft.payload.ingredientChoices.groups[0].id,linked.payload.ingredientChoices.groups[0].id);
  assert.equal((await b.request.get(origin+'/api/photo/903')).status(),404);
  assert.equal((await b.request.get(origin+'/api/profile')).status(),200);
  await open(b,903);
  const wp=b.locator('#wire-preview');await wp.waitFor();
  assert.ok(!(await wp.innerText()).includes('Добавьте измельчённые грецкие орехи'));
  await wp.locator('select').first().selectOption('walnut');assert.match(await wp.innerText(),/Добавьте измельчённые грецкие орехи/);
  await wp.locator('select').first().selectOption('');assert.match(await wp.innerText(),/Продолжайте без дополнительных продуктов/);
  const step=b.locator('.conditional-step').first();
  await step.getByRole('button',{name:'Зависит от выбора продуктов'}).click();
  await step.getByRole('button',{name:'Построить варианты'}).click();
  await step.getByRole('button',{name:'Сохранить условный шаг'}).click();
  await b.waitForFunction(()=>document.querySelector('#status').textContent.includes('safeBase'));
  await step.getByLabel('Подтверждаю безопасную базовую инструкцию, Markdown, предупреждения и совместимость всех вариантов').check();
  await step.getByLabel('Краткий текст варианта').first().fill('Перемешайте начинку без орехов');
  await step.getByRole('button',{name:'Сохранить условный шаг'}).click();await saved(b);
  const d903=(await (await b.request.get(origin+'/api/recipe/903')).json()).draft;
  assert.equal(d903.payload.conditionalInstructions.steps[0].branches[0].overview,'Перемешайте начинку без орехов');
  const malformed=JSON.parse(JSON.stringify(d903.payload));malformed.conditionalInstructions.steps[0].branches.pop();
  assert.equal((await b.request.post(origin+'/api/recipe/903/draft',{headers:{origin},data:{...malformed,revision:d903.revision}})).status(),422);
  assert.equal((await (await b.request.get(origin+'/api/recipe/903')).json()).draft.revision,d903.revision);
  await b.screenshot({path:path.join(out,'red01-2e-optional.png'),fullPage:true});
  await open(b,904);await b.locator('#wire-preview select').selectOption('crab');assert.match(await b.locator('#wire-preview').innerText(),/Используйте мелко нарезанные крабовые палочки/);
  assert.ok(!(await b.locator('#wire-preview').innerText()).includes('Используйте красную рыбу'));
  const opts=b.locator('.wire-option');await opts.nth(1).getByRole('button',{name:'Выше'}).click();await saved(b);
  let d904=(await (await b.request.get(origin+'/api/recipe/904')).json()).draft;assert.equal(d904.payload.ingredientChoices.groups[0].options[0].id,'crab');assert.equal(d904.payload.ingredientChoices.groups[0].default,'fish');
  await b.getByRole('button',{name:'Отменить действие'}).click();await saved(b);d904=(await (await b.request.get(origin+'/api/recipe/904')).json()).draft;assert.equal(d904.payload.ingredientChoices.groups[0].options[0].id,'fish');
  await b.screenshot({path:path.join(out,'red01-2e-one-of.png'),fullPage:true});
  // Private full authoring, no public recipe or legacy draft overwrite.
  await open(b,1);
  await b.getByRole('button',{name:'Полный редактор: название, советы, шаги и фото'}).click();
  await b.getByLabel('Название рецепта',{exact:true}).fill('Хлеб — авторский черновик');
  await b.getByLabel('Общий совет Гнома',{exact:true}).fill('Авторский совет к хлебу');
  await b.getByRole('button',{name:'+ Совет Гнома',exact:true}).first().click();
  await b.getByLabel('Совет Гнома',{exact:true}).first().fill('Совет к шагу');
  await b.getByRole('button',{name:'Сохранить черновик',exact:true}).first().click();
  await b.waitForFunction(()=>document.querySelector('#status').textContent.includes('Авторский черновик сохранён'));
  await b.reload();
  await b.getByLabel('Название рецепта',{exact:true}).waitFor();
  assert.equal(await b.getByLabel('Название рецепта',{exact:true}).inputValue(),'Хлеб — авторский черновик');
  assert.equal(await b.getByLabel('Общий совет Гнома',{exact:true}).inputValue(),'Авторский совет к хлебу');
  assert.equal(await b.getByLabel('Совет Гнома',{exact:true}).first().inputValue(),'Совет к шагу');
  await b.screenshot({path:path.join(out,'red01-author-existing.png'),fullPage:true});
  await b.getByRole('button',{name:'← К книге'}).click();
  await b.getByRole('button',{name:'+ Новый рецепт',exact:true}).click();
  await b.getByLabel('Название рецепта',{exact:true}).fill('CI новый рецепт');
  await b.getByLabel('Название продукта',{exact:true}).first().fill('Мука');
  await b.getByLabel('Количество и единица',{exact:true}).first().fill('300 г');
  await b.getByLabel('Название шага',{exact:true}).first().fill('Замес');
  await b.getByLabel('Инструкция приготовления',{exact:true}).first().fill('Замесить тесто');
  await b.getByRole('button',{name:'Сохранить черновик',exact:true}).first().click();
  await b.waitForFunction(()=>document.querySelector('#status').textContent.includes('Авторский черновик сохранён'));
  const authoredId=Number(new URL(b.url()).hash.split('/').pop());assert.ok(authoredId>=1000);
  await b.getByRole('button',{name:'← К книге'}).click();
  await b.getByRole('button',{name:/CI новый рецепт/}).click();
  await b.getByLabel('Название рецепта',{exact:true}).waitFor();assert.equal(await b.getByLabel('Название рецепта',{exact:true}).inputValue(),'CI новый рецепт');
  await b.screenshot({path:path.join(out,'red01-author-new.png'),fullPage:true});
  await b.close();await reopened.close();await stop();await start();
  const after=await browser.newContext({ignoreHTTPSErrors:true}),p2=await after.newPage();await login(p2);await open(p2,903);
  assert.equal((await (await p2.request.get(origin+'/api/recipe/903')).json()).draft.payload.conditionalInstructions.steps[0].branches[0].overview,'Перемешайте начинку без орехов');
  await p2.goto(origin+'/#/author/'+authoredId);
  await p2.getByLabel('Название рецепта',{exact:true}).waitFor();
  assert.equal(await p2.getByLabel('Название рецепта',{exact:true}).inputValue(),'CI новый рецепт');
  assert.equal(await p2.getByLabel('Название продукта',{exact:true}).first().inputValue(),'Мука');
  assert.equal(git('rev-parse','HEAD'),immutable);await after.close();

 }finally{if(browser)await browser.close();if(proxy)await new Promise(resolve=>proxy.close(resolve));await stop();rmSync(dir,{recursive:true,force:true})}
});
