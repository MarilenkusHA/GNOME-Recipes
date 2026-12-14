// RED-01 isolated test server. Never connects to production or remote Git.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomBytes,timingSafeEqual,scryptSync} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {rows,search,stepList,preview,replaceRecord} from './core.mjs';
import {candidate,checkAndroidFields} from './compat.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(process.env.RED01_STATE||'');
if(!process.env.RED01_STATE||root===process.cwd()||root===path.resolve(here,'..'))throw Error('Set a dedicated RED01_STATE outside the source checkout');
const work=path.join(root,'repo'),marker=path.join(root,'RED01_ISOLATED');
const git=(...args)=>execFileSync('git',['-C',work,...args],{encoding:'utf8',maxBuffer:32*1024*1024}).trim();
const read=(p)=>fs.readFileSync(path.join(work,p),'utf8');
const book=()=>JSON.parse(read('data.json'));
const choicesPath='.red01-test-choices.json';
const choiceBook=()=>fs.existsSync(path.join(work,choicesPath))?JSON.parse(read(choicesPath)):{};
const hash=x=>createHash('sha256').update(x).digest('hex');
const rev=(r,g)=>hash(JSON.stringify([r,g]));
const json=JSON.stringify;
const decode=JSON.parse;
const idRegex=/^[1-9]\d{0,3}$/;
const fail=(status,message,extra={})=>Object.assign(Error(message),{status,extra});
const getRecipe=id=>{const r=book().find(x=>x.id===id);if(!r)throw fail(404,'Рецепт не найден');return r};
function existingGroups(recipe){
  if(recipe.id!==11||!recipe.ingredients?.some(x=>x.name==='Крабовые палочки или красная рыба'&&x.quantity.includes('(один вариант)')))return [];
  const indices=rows(recipe).filter(x=>/^(Крабовые палочки|Красная рыба)$/.test(x.name)).map(x=>x.index);
  return indices.length===2?[{id:'filling',mode:'one',indices}]:[];
}
const current=id=>{const recipe=getRecipe(id),groups=choiceBook()[id]??existingGroups(recipe);return {recipe,groups,base:rev(recipe,groups)}};
const validateGroups=(recipe,groups)=>{if(!Array.isArray(groups)||groups.length>40||groups.some(g=>!g||typeof g.id!=='string'||!/^[a-zA-Z0-9_-]{1,60}$/.test(g.id))||new Set(groups.map(g=>g.id)).size!==groups.length)throw fail(422,'Неверные группы');const canonical=groups.map(({id,mode,indices})=>({id,mode,indices}));preview(recipe,canonical);return canonical};
const head=()=>git('rev-parse','HEAD');
if(process.argv[2]==='init'){
  const source=path.resolve(process.argv[3]||'');
  if(!process.argv[3]||fs.existsSync(root)||source===root||root.startsWith(source+path.sep))throw Error('Use a new isolated directory outside source');
  fs.mkdirSync(root,{mode:0o700});
  execFileSync('git',['clone','--no-hardlinks','--no-checkout',source,work],{stdio:'inherit'});
  const ref=process.argv[4]||'5ba51a6a2fefc7072ac063ef32a089cb81bc48db';
  if(!/^[a-f0-9]{40}$/.test(ref))throw Error('Pin a source SHA');
  git('checkout','-b','red01-isolated',ref);git('remote','remove','origin');
  git('config','user.name','RED01 test');git('config','user.email','red01-test@example.invalid');
  fs.writeFileSync(marker,head()+'\n',{mode:0o600});console.log('Initialized isolated test repository '+head());process.exit(0);
}
if(!fs.existsSync(marker)||git('remote')!==''||git('branch','--show-current')!=='red01-isolated')throw Error('Not an isolated repository');
const owner=process.env.RED01_OWNER||'';
const password=process.env.RED01_PASSWORD||'';
if(!owner||password.length<20)throw Error('Configure test owner and strong password outside Git');
const secure=process.env.RED01_LOOPBACK_HTTP!=='1';
const origin=process.env.RED01_ORIGIN||'http://127.0.0.1:18789';
if(secure&&!origin.startsWith('https://'))throw Error('HTTPS required');
if(!secure&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('HTTP allowed only on loopback');
const salt=randomBytes(32),passHash=scryptSync(password,salt,32);
const db=new DatabaseSync(path.join(root,'private.sqlite'));
fs.chmodSync(path.join(root,'private.sqlite'),0o600);
db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS drafts(id INTEGER PRIMARY KEY, base TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL, updated TEXT NOT NULL); CREATE TABLE IF NOT EXISTS ops(key TEXT PRIMARY KEY,id INTEGER NOT NULL,base TEXT NOT NULL,payload TEXT NOT NULL,status TEXT NOT NULL,old TEXT NOT NULL,result TEXT,created TEXT NOT NULL,error TEXT);");
const q=(sql,...args)=>db.prepare(sql).get(...args);
const run=(sql,...args)=>db.prepare(sql).run(...args);
const all=(sql,...args)=>db.prepare(sql).all(...args);
const now=()=>new Date().toISOString();
const draft=id=>{const d=q('SELECT * FROM drafts WHERE id=?',id);return d?{...d,payload:decode(d.payload)}:null};
const opView=o=>o?{key:o.key,id:o.id,status:o.status,created:o.created,error:o.error,result:o.result?decode(o.result):null}:null;
function validatePayload(id,p){
  const c=current(id);
  if(!p||typeof p.base!=='string'||c.base!==p.base)throw fail(409,'Рецепт изменился в книге',{current:c});
  if(p.restoreKey){
    const old=q("SELECT * FROM ops WHERE key=? AND id=? AND status='published'",p.restoreKey,id);
    if(!old)throw fail(404,'Версия не найдена');
    const snapshot=decode(old.old);
    const recipe=candidate(c.recipe,[],snapshot.recipe);checkAndroidFields(c.recipe,recipe);
    return {recipe,groups:validateGroups(recipe,snapshot.groups)};
  }
  const recipe=candidate(c.recipe,p.patch);checkAndroidFields(c.recipe,recipe);
  const groups=validateGroups(recipe,p.groups);
  return {recipe,groups};
}
function saveDraft(id,p){
  if(!Number.isInteger(p.revision)||p.revision<0)throw fail(422,'Неверная ревизия');
  validatePayload(id,p);
  const prior=draft(id);
  if((prior?.revision||0)!==p.revision)throw fail(409,'Черновик изменён в другой вкладке',{draft:prior});
  const payload={base:p.base,patch:p.patch,groups:p.groups,restoreKey:p.restoreKey||null};
  run('INSERT INTO drafts VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET base=excluded.base,revision=excluded.revision,payload=excluded.payload,updated=excluded.updated',id,p.base,p.revision+1,json(payload),now());
  return draft(id);
}
function enqueue(id,p){
  if(typeof p.key!=='string'||!/^[a-f0-9-]{36}$/.test(p.key))throw fail(422,'Неверный ключ операции');
  const existing=q('SELECT * FROM ops WHERE key=?',p.key);
  if(existing){if(existing.id!==id||decode(existing.payload).revision!==p.revision)throw fail(409,'Ключ уже использован');return opView(existing)}
  const d=draft(id);
  if(!d||d.revision!==p.revision)throw fail(409,'Сначала сохраните актуальный черновик');
  const c=current(id),candidate=validatePayload(id,d.payload);
  if(rev(candidate.recipe,candidate.groups)===c.base)throw fail(422,'Нет изменений');
  const pending=q("SELECT * FROM ops WHERE id=? AND status IN ('accepted','checking','recorded','partial')",id);
  if(pending)throw fail(409,'Операция уже принята',{operation:opView(pending)});
  run('INSERT INTO ops VALUES(?,?,?,?,?,?,?,?,?)',p.key,id,c.base,json({...d.payload,revision:d.revision}),'accepted',json(c),null,now(),null);
  return opView(q('SELECT * FROM ops WHERE key=?',p.key));
}
function verifyManifest(){
  const m=decode(read('recipes/sync-manifest.json'));
  if(m.schema!==1||!/^[a-f0-9]{40}$/.test(m.ref)||!m.files?.['data.json'])throw Error('Некорректный манифест');
  for(const [name,v] of Object.entries(m.files)){
    if(!/^(data\.json|recipes\/(images|photos|ingredients|product-icons)\/[A-Za-z0-9_/-]+\.webp)$/.test(name)||name.includes('..'))throw Error('Неверный путь');
    if(git('rev-parse',m.ref+':'+name)!==v.sha||Number(git('cat-file','-s',m.ref+':'+name))!==v.size)throw Error('Файл манифеста не совпадает');
  }
  if(git('rev-parse','HEAD:data.json')!==m.files['data.json'].sha)throw Error('Устаревший манифест');
  if(json(m.iconRules)!==json(decode(git('show',m.ref+':recipes/product-icons/index.json'))))throw Error('Правила иконок не совпадают');
  return m;
}
function python(script,...args){
  const env={...process.env};delete env.CHEF_FIREBASE_SERVICE_ACCOUNT;
  return execFileSync('python3',[script,...args],{cwd:work,env,encoding:'utf8',timeout:120000});
}
function fault(name){
  if(process.env.RED01_TEST_FAULTS!=='1')return;
  const file=path.join(root,'fault');
  if(fs.existsSync(file)&&fs.readFileSync(file,'utf8').trim()===name){fs.unlinkSync(file);throw Error('Injected test fault '+name)}
}
function worker(){
  const o=q("SELECT * FROM ops WHERE status IN ('accepted','checking','recorded') ORDER BY created,key LIMIT 1");if(!o)return;
  let committed=false;
  try{
    // Recover exact operation after a process crash between Git commit and SQLite update.
    const msg='RED01 test publication '+o.key;
    const found=git('log','--format=%H%x09%s').split('\n').find(l=>l.split('\t')[1]===msg)?.split('\t')[0];
    committed=!!found;
    if(!committed){
      // Dedicated clone only: discard interrupted candidate changes, never touch source.
      git('reset','--hard','HEAD');
      if(!git('ls-files',choicesPath)&&fs.existsSync(path.join(work,choicesPath)))fs.unlinkSync(path.join(work,choicesPath));
      run("UPDATE ops SET status='checking',error=NULL WHERE key=?",o.key);
      const c=current(o.id);if(c.base!==o.base)throw fail(409,'Конфликт версии рецепта');
      const p=decode(o.payload),candidate=validatePayload(o.id,p);
      const raw=read('data.json'),next=replaceRecord(raw,o.id,candidate.recipe);
      const groups=choiceBook();groups[o.id]=candidate.groups;
      fs.writeFileSync(path.join(work,'data.json'),next);
      fs.writeFileSync(path.join(work,choicesPath),json(groups,null,2)+'\n');
      fault('validation');python('recipes/validate.py');fault('transport');
      git('add','--','data.json',choicesPath);
      git('commit','-m',msg);committed=true;
    }
    run("UPDATE ops SET status='recorded' WHERE key=?",o.key);
    fault('manifest');python('recipes/publish_sync.py');
    git('add','--','recipes/sync-manifest.json');
    if(git('diff','--cached','--name-only'))git('commit','-m','RED01 test manifest '+o.key);
    const m=verifyManifest(),updated=current(o.id);
    // No push/network transport is called. Existing script verifies existing IDs cause no notification.
    const previous=found?git('rev-parse',found+'^'):git('log','--format=%H%x09%s').split('\n').find(l=>l.split('\t')[1]===msg)?.split('\t')[0]+'^';
    const oldRef=git('rev-parse',previous);
    const notification=python('recipes/send_recipe_push.py',oldRef,m.ref);
    if(!notification.includes('No new recipes'))throw Error('Unexpected notification classification');
    run("UPDATE ops SET status='published',result=?,error=NULL WHERE key=?",json({ref:m.ref,manifest:m.files['data.json'],current:updated,notification:notification.trim(),testOnly:true}),o.key);
    run('DELETE FROM drafts WHERE id=? AND revision=?',o.id,decode(o.payload).revision);
  }catch(e){
    if(!committed){try{git('reset','--hard','HEAD');if(!git('ls-files',choicesPath)&&fs.existsSync(path.join(work,choicesPath)))fs.unlinkSync(path.join(work,choicesPath))}catch{}}
    run('UPDATE ops SET status=?,error=? WHERE key=?',committed?'partial':e.status===409?'conflict':'error',e.status===409?'Конфликт версии рецепта':committed?'Каталог записан, проверка манифеста не завершена':'Проверка кандидата не пройдена',o.key);
  }
}
setInterval(worker,1500).unref();
const attempts=new Map();
function respond(res,status,data,headers={}){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...headers});res.end(json(data));
}
async function body(req){let s='';for await(const chunk of req){s+=chunk;if(Buffer.byteLength(s)>256000)throw fail(413,'Слишком большой запрос')}try{return decode(s)}catch{throw fail(400,'Некорректный JSON')}}
function token(req){return /(?:^|;\s*)red01=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1]}
function requireOwner(req){const t=token(req);if(!t||!q('SELECT * FROM sessions WHERE token=? AND expires>?',hash(t),Date.now()))throw fail(401,'Необходим вход владельца');return t}
const cookie=(t,age)=>'red01='+t+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(secure?'; Secure':'');
const server=http.createServer(async(req,res)=>{try{
  const url=new URL(req.url,origin),p=url.pathname;
  if(req.method!=='GET'&&(req.headers.origin!==origin||!String(req.headers['content-type']||'').startsWith('application/json')))throw fail(403,'Недопустимый источник запроса');
  const staticFiles={'/':['index.html','text/html; charset=utf-8'],'/ui.mjs':['ui.mjs','text/javascript; charset=utf-8'],'/core.mjs':['core.mjs','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8']};
  if(req.method==='GET'&&Object.hasOwn(staticFiles,p)){const [name,type]=staticFiles[p];res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});return res.end(fs.readFileSync(path.join(here,name)))}
  if(p==='/api/login'&&req.method==='POST'){
    const ip=req.socket.remoteAddress,previous=attempts.get(ip)||{count:0,until:0};
    if(previous.until>Date.now()&&previous.count>=5)throw fail(429,'Слишком много попыток');
    const b=await body(req);if(typeof b.password!=='string'||b.password.length>256||b.owner!==owner||!timingSafeEqual(scryptSync(b.password,salt,32),passHash)){attempts.set(ip,{count:previous.until>Date.now()?previous.count+1:1,until:Date.now()+60000});throw fail(401,'Неверные данные входа')}
    attempts.delete(ip);const t=randomBytes(32).toString('hex');run('INSERT INTO sessions VALUES(?,?)',hash(t),Date.now()+3600000);return respond(res,200,{owner,testOnly:true},{'Set-Cookie':cookie(t,3600)});
  }
  const t=requireOwner(req);
  if(p==='/api/logout'&&req.method==='POST'){run('DELETE FROM sessions WHERE token=?',hash(t));return respond(res,200,{ok:true},{'Set-Cookie':cookie('',0)})}
  if(p==='/api/profile'&&req.method==='GET')return respond(res,200,{owner,testOnly:true});
  if(p==='/api/catalog'&&req.method==='GET')return respond(res,200,search(book(),url.searchParams.get('q')||''));
  if(p==='/api/operations'&&req.method==='GET')return respond(res,200,all('SELECT * FROM ops ORDER BY created DESC LIMIT 100').map(opView));
  if(p==='/api/test-client'&&req.method==='GET'){
    const m=verifyManifest(),choicesRef=head(),tracked=git('ls-files',choicesPath),choices=tracked?decode(git('show',choicesRef+':'+choicesPath)):{};
    const choiceBlob=tracked?{sha:git('rev-parse',choicesRef+':'+choicesPath),size:Number(git('cat-file','-s',choicesRef+':'+choicesPath))}:null;
    return respond(res,200,{manifest:m,catalog:decode(git('show',m.ref+':data.json')),choices,choicesRef,choiceBlob,testOnly:true})
  }
  const photo=p.match(/^\/api\/photo\/([1-9]\d{0,3})$/);
  if(photo&&req.method==='GET'){
    const r=getRecipe(Number(photo[1])),asset=r.dishImage||r.stepGroups.flatMap(g=>g.steps).find(s=>s.image)?.image;
    if(!asset||!/^recipes\/(?:photos|images)\/[a-zA-Z0-9_/-]+\.webp$/.test(asset)||asset.includes('..'))throw fail(404,'Иллюстрация отсутствует');
    res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(fs.readFileSync(path.join(work,asset)));
  }
  const match=p.match(/^\/api\/recipe\/([1-9]\d{0,3})(?:\/(draft|publish|history|retry))?$/);
  if(!match)throw fail(404,'Неизвестный адрес');const id=Number(match[1]),action=match[2];
  if(req.method==='GET'&&!action){const c=current(id);return respond(res,200,{...c,rows:rows(c.recipe),steps:stepList(c.recipe),draft:draft(id)})}
  if(req.method==='POST'&&action==='draft')return respond(res,200,saveDraft(id,await body(req)));
  if(req.method==='POST'&&action==='publish')return respond(res,202,enqueue(id,await body(req)));
  if(req.method==='GET'&&action==='history')return respond(res,200,all('SELECT * FROM ops WHERE id=? ORDER BY created DESC',id).map(o=>({...opView(o),previous:decode(o.old)})));
  if(req.method==='POST'&&action==='retry'){const b=await body(req),o=q("SELECT * FROM ops WHERE key=? AND id=? AND status IN ('partial','error')",b.key,id);if(!o)throw fail(409,'Нет операции для повтора');run("UPDATE ops SET status=?,error=NULL WHERE key=?",o.status==='partial'?'recorded':'accepted',o.key);return respond(res,202,{ok:true})}
  throw fail(405,'Недопустимый метод');
}catch(e){respond(res,e.status||422,{error:e.status?e.message:'Операция отклонена',...e.extra})}});
server.listen(Number(process.env.RED01_PORT||18789),'127.0.0.1',()=>console.log('RED01 isolated test server ready'));
