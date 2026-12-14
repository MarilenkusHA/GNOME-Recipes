import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.RED01_PLAYWRIGHT_MODULE).href);
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
test('real desktop/mobile browser, draft, optional choice and closed-tab publication',{timeout:240000},async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'red01-browser-')),state=path.join(dir,'state'),origin='http://127.0.0.1:18790',password=randomBytes(24).toString('hex'),out=process.env.RED01_SCREENSHOTS||path.join(dir,'screenshots');
 mkdirSync(out,{recursive:true});
 const command=path.join(source,'online-editor/server.mjs'),env={...process.env,RED01_STATE:state,RED01_OWNER:'browser-owner',RED01_PASSWORD:password,RED01_LOOPBACK_HTTP:'1',RED01_ORIGIN:origin,RED01_PORT:'18790'};
 let processChild,browser;
 async function login(page){await page.goto(origin);await page.getByLabel('Учётная запись стенда').fill('browser-owner');await page.getByLabel('Пароль').fill(password);await page.getByRole('button',{name:'Войти'}).click();await page.getByRole('heading',{name:'Книга рецептов'}).waitFor()}
 try{
  execFileSync(process.execPath,[command,'init',source],{env,stdio:'inherit'});
  processChild=spawn(process.execPath,[command],{env,stdio:'inherit'});
  for(let i=0;i<100;i++){try{if((await fetch(origin+'/api/profile')).status===401)break}catch{}await delay(100)}
  browser=await chromium.launch({headless:true});const desktop=await browser.newContext({viewport:{width:1440,height:1000}});const page=await desktop.newPage();await login(page);
  await page.getByLabel('Поиск рецептов').fill('грецкие орехи');await page.getByRole('button',{name:/003 · Куриная грудка/}).click();await page.getByRole('heading',{name:/003 · Куриная грудка/}).waitFor();
  await page.locator('.ingredient').nth(9).getByRole('button',{name:/Перенести в «На выбор»/}).click();
  await page.getByRole('button',{name:'Предложить условный текст для орехов'}).click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Черновик сохранён'));
  const purchase=()=>page.locator('#preview > div').allTextContents();
  assert.ok(!(await purchase()).some(x=>x.includes('Грецкие орехи')));
  await page.locator('#preview input[type=checkbox]').check();assert.ok((await purchase()).some(x=>x.includes('Грецкие орехи — 30–40 г')));
  await page.screenshot({path:path.join(out,'desktop-editor.png'),fullPage:true});
  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});const phone=await mobile.newPage();await login(phone);await phone.goto(origin+'/#/recipe/3/ingredients');await phone.getByRole('heading',{name:/003 · Куриная грудка/}).waitFor();
  assert.equal(await phone.locator('.ingredient').nth(9).locator('input').first().inputValue(),'Грецкие орехи');
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await phone.screenshot({path:path.join(out,'mobile-editor.png'),fullPage:true});
  await mobile.close();
  await page.getByRole('button',{name:'Сохранить и опубликовать'}).click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Принято сервером'));
  await desktop.close();
  const next=await browser.newContext();const newPage=await next.newPage();await login(newPage);
  let result;for(let i=0;i<100;i++){const res=await newPage.request.get(origin+'/api/recipe/3/history');result=(await res.json())[0];if(result?.status==='published')break;await delay(300)}
  assert.equal(result.status,'published');const res=await newPage.request.get(origin+'/api/test-client');const data=await res.json();assert.equal(data.catalog.find(r=>r.id===3).ingredients.find(i=>i.name==='Грецкие орехи').quantity,'30–40 г');assert.equal(data.choices[3][0].mode,'optional');
  await next.close();
 }finally{if(browser)await browser.close();if(processChild&&processChild.exitCode===null){const exited=new Promise(resolve=>processChild.once('exit',resolve));processChild.kill();await exited}rmSync(dir,{recursive:true,force:true})}
});
