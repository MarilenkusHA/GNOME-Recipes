import {isDeepStrictEqual} from 'node:util';
// RED-01 isolated test server. Never connects to production or remote Git.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomBytes,timingSafeEqual,scryptSync} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {rows,search,stepList,preview,replaceRecord,draftRecipe,existingGroups} from './core.mjs';
import {candidate,checkAndroidFields,publicationBlock} from './compat.mjs';
import {bookIcons,validateIngredientChoices,validChoiceId} from './choice-validator.mjs';
import {validateConditional,choiceIdentity} from './conditional.mjs';
import {ingressContext} from './ha-ingress.mjs';
import {makeAuthor,emptyAuthor,validateAuthor,authorMarkdown,migrateAuthorChoices,authorPublicationReadiness} from './authoring.mjs';
import {describeAuthorChanges,resolveAuthorStatus} from './status.mjs';
import {iconAliases} from './icons.mjs';
import {agentBranch,inspectAgentDraft,buildAgentCandidate} from './agent-drafts.mjs';
import {makeGitHub,preparePublication,composeProductCollage,validateProduction,recordHash,gitBlobSha,reviewMatches,hasPublicationChanges} from './production.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(process.env.RED01_STATE||'');
if(!process.env.RED01_STATE||root===process.cwd()||root===path.resolve(here,'..'))throw Error('Set a dedicated RED01_STATE outside the source checkout');
const work=path.join(root,'repo'),marker=path.join(root,'RED01_ISOLATED');
// Deliberately exclude inherited production tokens, Git configuration and hooks.
const childEnv={PATH:process.env.PATH||'/usr/bin:/bin',HOME:root,LANG:'C.UTF-8',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0'};
const git=(...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null','-C',work,...args],{env:childEnv,encoding:'utf8',maxBuffer:32*1024*1024}).trim();
const read=(p)=>fs.readFileSync(path.join(work,p),'utf8');
let liveSnapshot=null,liveAt=0,liveLoading=null;
const book=()=>{const catalog=liveSnapshot?.catalog??JSON.parse(read('data.json'));for(const recipe of catalog)validateIngredientChoices(recipe,liveSnapshot?.choiceIcons);return catalog};
const choicesPath='.red01-test-choices.json';
const BASE='5ba51a6a2fefc7072ac063ef32a089cb81bc48db';
const hash=x=>createHash('sha256').update(x).digest('hex');
const rev=(r,g)=>hash(JSON.stringify([r,g]));
const json=JSON.stringify;
const decode=JSON.parse;
const idRegex=/^[1-9]\d{0,3}$/;
const fail=(status,message,extra={})=>Object.assign(Error(message),{status,extra});
const conditionalFixtures=JSON.parse(fs.readFileSync(path.join(here,'fixtures/conditional-v1/examples.json'),'utf8'));
const fixtureRecipes=[...conditionalFixtures.recipes,conditionalFixtures.matrix.recipe].map(r=>({...r,title:'ТЕСТ — варианты '+r.id,category:'Тестовые примеры',markdown:'## Ингредиенты\n| Продукт | Количество |\n| --- | --- |\n'+r.ingredients.map(i=>'| '+i.name+' | '+i.quantity+' |').join('\n')}));
const editorBook=()=>publicationEnabled||liveMode?book():[...book(),...fixtureRecipes];
const getRecipe=id=>{const r=editorBook().find(x=>x.id===id);if(!r)throw fail(404,'Рецепт не найден');return r};
const current=id=>{const recipe=getRecipe(id),groups=existingGroups(recipe);return {recipe,groups,base:rev(recipe,groups)}};
const validateGroups=(recipe,groups)=>{if(!Array.isArray(groups)||groups.length>40||groups.some(g=>!g||!validChoiceId(g.id))||new Set(groups.map(g=>g.id)).size!==groups.length)throw fail(422,'Неверные группы');const canonical=groups.map(({id,mode,indices})=>({id,mode,indices}));preview(recipe,canonical);return canonical};
const head=()=>git('rev-parse','HEAD');
function preflight(directory){
  const g=(...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null','-C',directory,...args],{env:childEnv,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  const missing=(detail)=>{throw Error('RED01_HISTORY: '+detail+'; требуется полная история с базой '+BASE+' (checkout fetch-depth: 0)')};
  try{g('cat-file','-e',BASE+'^{commit}')}catch{missing('фиксированная база отсутствует')}
  if(g('rev-parse','--is-shallow-repository')==='true')missing('ограниченная shallow-история');
  try{g('merge-base','--is-ancestor',BASE,'HEAD')}catch{missing('HEAD не является потомком фиксированной базы')}
  const m=JSON.parse(g('show',BASE+':recipes/sync-manifest.json'));
  if(!/^[a-f0-9]{40}$/.test(m.ref))missing('некорректный ref исходного манифеста');
  try{g('cat-file','-e',m.ref+'^{commit}');g('merge-base','--is-ancestor',m.ref,BASE);g('cat-file','-e',m.ref+':data.json')}catch{missing('нет истории исходного манифеста '+m.ref)}
}
if(process.argv[2]==='init'){
  const source=path.resolve(process.argv[3]||'');
  if(!process.argv[3]||fs.existsSync(root)||source===root||root.startsWith(source+path.sep))throw Error('Use a new isolated directory outside source');
  if(process.argv[4]&&process.argv[4]!==BASE)throw Error('RED01_HISTORY: only the fixed base '+BASE+' is allowed');
  preflight(source);
  fs.mkdirSync(root,{mode:0o700});
  execFileSync('git',['-c','core.hooksPath=/dev/null','clone','--no-hardlinks','--no-checkout',source,work],{env:childEnv,stdio:'inherit'});
  git('checkout','-b','red01-isolated',BASE);git('remote','remove','origin');
  git('config','user.name','RED01 test');git('config','user.email','red01-test@example.invalid');
  preflight(work);
  fs.writeFileSync(marker,BASE+'\n',{mode:0o600});console.log('Initialized isolated test repository '+head());process.exit(0);
}
if(!fs.existsSync(marker)||fs.readFileSync(marker,'utf8').trim()!==BASE||git('remote')!==''||git('branch','--show-current')!=='red01-isolated')throw Error('Not an isolated repository');
preflight(work);
if(fs.existsSync(path.join(work,choicesPath)))throw Error('RED01_STATE: legacy test choices sidecar detected; preserve old state for audit and initialize a clean isolated volume');
const owner=process.env.RED01_OWNER||'';
const password=process.env.RED01_PASSWORD_FILE?fs.readFileSync(process.env.RED01_PASSWORD_FILE,'utf8').trimEnd():process.env.RED01_PASSWORD||'';
if(!owner||password.length<20||password.length>256)throw Error('Configure test owner and strong password outside Git');
const secure=process.env.RED01_LOOPBACK_HTTP!=='1';
const haIngress=process.env.RED01_HA_INGRESS==='1';
// Only the pre-existing isolated regression harness can exercise legacy publication.
// Never enable it in an HA App, even with inherited test flags.
const publicationEnabled=!haIngress&&process.env.RED01_TEST_FAULTS==='1';
const liveMode=haIngress&&process.env.RED01_LIVE_CATALOG==='1';
const githubToken=liveMode&&process.env.RED01_GITHUB_TOKEN_FILE?fs.readFileSync(process.env.RED01_GITHUB_TOKEN_FILE,'utf8').trim():'';
const github=makeGitHub({token:githubToken});
async function refreshLive(force=false){if(!liveMode)return;if(!force&&liveSnapshot&&Date.now()-liveAt<60000)return;if(!liveLoading)liveLoading=github.snapshot().then(async s=>{
 if(s.entries.has('recipes/product-icons/index.json')||s.catalog.some(r=>Object.hasOwn(r,'ingredientChoices')))s.choiceIcons=(await bookIcons(s,github)).keys;
 for(const r of s.catalog)validateIngredientChoices(r,s.choiceIcons);liveSnapshot=s;liveAt=Date.now()}).catch(()=>{throw fail(503,'Не удалось получить актуальный каталог GitHub. Черновики сохранены; повторите подключение.')}).finally(()=>liveLoading=null);await liveLoading}
async function liveImage(asset){if(!liveMode)return null;const sha=liveSnapshot.entries.get(asset);if(!sha)throw fail(404,'Иллюстрация отсутствует');const local=path.join(work,asset);if(fs.existsSync(local)){const b=fs.readFileSync(local);if(gitBlobSha(b)===sha)return b}return github.readAt(liveSnapshot.ref,asset,sha)}
const requirePublication=()=>{if(!publicationEnabled)throw fail(403,'Публикация выключена в РЕД-01.2D. Сохраняйте только черновик.')};
if(haIngress&&(!secure||process.env.RED01_TEST_FAULTS==='1'))throw Error('HA Ingress requires HTTPS without fault injection');
const origin=process.env.RED01_ORIGIN||'http://127.0.0.1:18789';
if(secure&&(new URL(origin).protocol!=='https:'||new URL(origin).origin!==origin))throw Error('HTTPS required');
if(!secure&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('HTTP allowed only on loopback');
const salt=randomBytes(32),passHash=scryptSync(password,salt,32);
const db=new DatabaseSync(path.join(root,'private.sqlite'));
fs.chmodSync(path.join(root,'private.sqlite'),0o600);
db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS drafts(id INTEGER PRIMARY KEY, base TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL, updated TEXT NOT NULL); CREATE TABLE IF NOT EXISTS ops(key TEXT PRIMARY KEY,id INTEGER NOT NULL,base TEXT NOT NULL,payload TEXT NOT NULL,status TEXT NOT NULL,old TEXT NOT NULL,result TEXT,created TEXT NOT NULL,error TEXT);");
if(!db.prepare('PRAGMA table_info(ops)').all().some(x=>x.name==='start_head'))db.exec('ALTER TABLE ops ADD COLUMN start_head TEXT');
if(!db.prepare('PRAGMA table_info(ops)').all().some(x=>x.name==='data_commit'))db.exec('ALTER TABLE ops ADD COLUMN data_commit TEXT');
db.exec('CREATE TABLE IF NOT EXISTS auth_config(id INTEGER PRIMARY KEY CHECK(id=1), fingerprint TEXT NOT NULL); CREATE TABLE IF NOT EXISTS login_attempts(ip TEXT PRIMARY KEY,count INTEGER NOT NULL,until INTEGER NOT NULL)');
const q=(sql,...args)=>db.prepare(sql).get(...args);
const run=(sql,...args)=>db.prepare(sql).run(...args);
const all=(sql,...args)=>db.prepare(sql).all(...args);
const saltFile=path.join(root,'auth-epoch-salt');if(!fs.existsSync(saltFile))fs.writeFileSync(saltFile,randomBytes(32),{mode:0o600,flag:'wx'});
const fingerprint=scryptSync(JSON.stringify([owner,password,origin,haIngress]),fs.readFileSync(saltFile),32).toString('hex');const previousConfig=q('SELECT fingerprint FROM auth_config WHERE id=1');if(previousConfig?.fingerprint!==fingerprint){db.exec('DELETE FROM sessions; DELETE FROM login_attempts');run('INSERT OR REPLACE INTO auth_config VALUES(1,?)',fingerprint)}
db.exec("CREATE TABLE IF NOT EXISTS author_drafts(id INTEGER PRIMARY KEY,revision INTEGER NOT NULL,source_base TEXT,legacy_revision INTEGER NOT NULL,source TEXT NOT NULL,doc TEXT NOT NULL,updated TEXT NOT NULL,create_key TEXT UNIQUE); CREATE TABLE IF NOT EXISTS author_assets(id TEXT PRIMARY KEY,recipe_id INTEGER NOT NULL,bytes BLOB NOT NULL)");
db.exec('CREATE TABLE IF NOT EXISTS production_reviews(id INTEGER NOT NULL,revision INTEGER NOT NULL,real_id INTEGER NOT NULL,record_hash TEXT NOT NULL,number INTEGER NOT NULL,url TEXT NOT NULL,sha TEXT NOT NULL,PRIMARY KEY(id,revision)); CREATE TABLE IF NOT EXISTS author_archive(id INTEGER NOT NULL,revision INTEGER NOT NULL,source TEXT NOT NULL,doc TEXT NOT NULL,archived TEXT NOT NULL,PRIMARY KEY(id,revision)); CREATE TABLE IF NOT EXISTS author_archive_v2(archive_id INTEGER PRIMARY KEY,id INTEGER NOT NULL,revision INTEGER NOT NULL,source TEXT NOT NULL,doc TEXT NOT NULL,review TEXT NOT NULL,legacy TEXT NOT NULL,archived TEXT NOT NULL); CREATE TABLE IF NOT EXISTS production_review_history(archive_id INTEGER PRIMARY KEY,id INTEGER NOT NULL,review TEXT NOT NULL,archived TEXT NOT NULL)');
db.exec('CREATE TABLE IF NOT EXISTS author_submissions(id INTEGER NOT NULL,revision INTEGER NOT NULL,request_key TEXT NOT NULL UNIQUE,branch TEXT NOT NULL UNIQUE,status TEXT NOT NULL,error TEXT,created TEXT NOT NULL,updated TEXT NOT NULL,PRIMARY KEY(id,revision))');
if(!all('PRAGMA table_info(author_submissions)').some(x=>x.name==='proof'))db.exec('ALTER TABLE author_submissions ADD COLUMN proof TEXT');
if(!all('PRAGMA table_info(production_reviews)').some(x=>x.name==='asset_proof'))db.exec('ALTER TABLE production_reviews ADD COLUMN asset_proof TEXT');
if(!all('PRAGMA table_info(production_reviews)').some(x=>x.name==='merged_verified'))db.exec('ALTER TABLE production_reviews ADD COLUMN merged_verified INTEGER NOT NULL DEFAULT 0');
if(!all('PRAGMA table_info(production_reviews)').some(x=>x.name==='remote_state'))db.exec("ALTER TABLE production_reviews ADD COLUMN remote_state TEXT NOT NULL DEFAULT 'unknown'");
if(!all('PRAGMA table_info(production_reviews)').some(x=>x.name==='remote_merged'))db.exec('ALTER TABLE production_reviews ADD COLUMN remote_merged INTEGER NOT NULL DEFAULT 0');
db.exec('CREATE TABLE IF NOT EXISTS agent_published(branch TEXT PRIMARY KEY, sha TEXT NOT NULL, recipe_id INTEGER NOT NULL, published_sha TEXT NOT NULL)');
const now=()=>new Date().toISOString();
const draft=id=>{const d=q('SELECT * FROM drafts WHERE id=?',id);return d?{...d,payload:decode(d.payload)}:null};
function authorRecord(id){
 const a=q('SELECT * FROM author_drafts WHERE id=?',id);
 if(a){
  const source=decode(a.source);
  // A pre-upgrade draft could have updated only the Markdown quantities.
  // Repair in memory only when the exact original revision and patch agree.
  if(a.legacy_revision&&source?.ingredientChoices&&editorBook().some(r=>r.id===id)){
   const old=draft(id),c=current(id);
   if(old?.revision===a.legacy_revision&&c.base===a.source_base&&old.base===c.base&&
      isDeepStrictEqual(source.ingredientChoices,c.recipe.ingredientChoices)&&
      (!old.payload.ingredientChoices||isDeepStrictEqual(old.payload.ingredientChoices,c.recipe.ingredientChoices))){
    const replay=draftRecipe(c.recipe,old.payload.patch);
    if(isDeepStrictEqual({...replay,ingredientChoices:source.ingredientChoices},source))source.ingredientChoices=replay.ingredientChoices;
   }
  }
  return {...a,source,doc:migrateAuthorChoices(decode(a.doc),source)};
 }
 const c=current(id),d=draft(id);
 if(d&&d.base!==c.base)throw fail(409,'Сначала разрешите конфликт прежнего черновика');
 const recipe=d?validatePayload(id,d.payload).recipe:c.recipe;
 const full={...recipe,...(d?.payload.ingredientChoices&&!isDeepStrictEqual(d.payload.ingredientChoices,c.recipe.ingredientChoices)?{ingredientChoices:d.payload.ingredientChoices}:{}),...(d?.payload.conditionalInstructions?{conditionalInstructions:d.payload.conditionalInstructions}:{})};
 return {id,revision:0,source_base:c.base,legacy_revision:d?.revision??0,source:full,doc:makeAuthor(full,d?.payload.groups??c.groups),updated:null};
}
const bundledProducts=new Map();
for(const [name,ref] of Object.entries(iconAliases)){
 const file=path.join(here,'product-images',ref.replace('/','-')+'.webp');
 if(!fs.existsSync(file))continue;
 const entry=bundledProducts.get('library:'+ref)??{file,names:[]};entry.names.push(name);bundledProducts.set('library:'+ref,entry)
}
function savedProductImages(){
 const result=new Map();for(const row of all('SELECT doc FROM author_drafts')){
  for(const r of decode(row.doc).ingredients??[]){if(!/^asset:[0-9a-f]{32}$/.test(r.image??'')||!q('SELECT id FROM author_assets WHERE id=?',r.image.slice(6)))continue;const names=result.get(r.image)??[];if(!names.includes(r.name)&&r.name.trim())names.push(r.name);result.set(r.image,names)}
 }
 return result
}
function canonicalProducts(){
 const result=new Map();
 for(const [key,names] of liveSnapshot?.choiceIcons??[]){
  result.set('canonical:recipes/product-icons/'+key+'.webp',[...names]);
 }
 for(const r of editorBook())for(const item of (r.ingredients??[]).flatMap(x=>[x,...(x.choiceOptions??[])]))if(typeof item.image==='string'&&/^recipes\/images\/[0-9]{3}\/ingredient-[a-f0-9]{64}\.webp$/.test(item.image)){const ref='canonical:'+item.image,names=result.get(ref)??[];if(!names.includes(item.name))names.push(item.name);result.set(ref,names)}return result}
function productLibrary(){return [...[...canonicalProducts()].map(([ref,names])=>({ref,names})),...[...bundledProducts].map(([ref,p])=>({ref,names:p.names})),...[...savedProductImages()].map(([ref,names])=>({ref,names:names.length?names:['Загруженное фото']}))]}
function productBytes(id,ref,saved=savedProductImages()){
 if(bundledProducts.has(ref))return fs.readFileSync(bundledProducts.get(ref).file);
 if(!/^asset:[0-9a-f]{32}$/.test(ref??''))return null;
 const row=q('SELECT recipe_id,bytes FROM author_assets WHERE id=?',ref.slice(6));
 return row&&(row.recipe_id===id||saved.has(ref))?row.bytes:null
}
function reviewFor(a){const r=q('SELECT * FROM production_reviews WHERE id=? ORDER BY revision DESC LIMIT 1',a.id);if(!r)return null;const merged=reviewMatches(r,liveSnapshot,{merged:r.merged_verified===1,sha:r.sha});return {...r,state:r.remote_state??'unknown',remoteMerged:r.remote_merged===1,mergePending:r.remote_merged===1&&!merged,merged}}
async function refreshReview(id){if(!liveMode)return;const r=q('SELECT * FROM production_reviews WHERE id=? ORDER BY revision DESC LIMIT 1',id);if(!r)return;let remote;try{remote=await github.pull(r.number,r.sha)}catch{run("UPDATE production_reviews SET remote_state='unknown',remote_merged=0,merged_verified=0 WHERE id=? AND revision=?",id,r.revision);run("UPDATE author_submissions SET status='unknown',error='Не удалось проверить Pull Request',updated=? WHERE id=? AND revision=?",now(),id,r.revision);return}const verified=reviewMatches(r,liveSnapshot,remote),state=remote.merged&&!verified?'merge-pending':remote.state;run('UPDATE production_reviews SET remote_state=?,remote_merged=?,merged_verified=? WHERE id=? AND revision=?',state,remote.merged?1:0,verified?1:0,id,r.revision);run('UPDATE author_submissions SET status=?,error=NULL,updated=? WHERE id=? AND revision=?',verified?'published':state==='open'?'review':state,now(),id,r.revision)}
let activeAuthor=null;
function saveReview(a,submitted,proof){
 db.exec('BEGIN IMMEDIATE');try{
  run('INSERT INTO production_reviews(id,revision,real_id,record_hash,number,url,sha,asset_proof,merged_verified,remote_state,remote_merged) VALUES(?,?,?,?,?,?,?,?,0,?,0)',a.id,a.revision,proof.realId,proof.recordHash,submitted.number,submitted.url,submitted.sha,json(proof.assets),'open');
  run("UPDATE author_submissions SET status='review',error=NULL,updated=? WHERE id=? AND revision=?",now(),a.id,a.revision);
  db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
}
async function recoverAuthor(a){
 const pending=q("SELECT * FROM author_submissions WHERE id=? AND revision=? AND status IN ('checking','submitting','unknown','retry')",a.id,a.revision);
 if(!pending||activeAuthor?.id===a.id||reviewFor(a))return;
 try{
  const match=pending.proof?await github.recoverSubmission(pending.branch,decode(pending.proof)):null;
  if(activeAuthor?.id===a.id||reviewFor(a))return;
  if(match){saveReview(a,match,decode(pending.proof));return}
  run("UPDATE author_submissions SET status='retry',error=NULL,updated=? WHERE id=? AND revision=?",now(),a.id,a.revision);
 }catch{run("UPDATE author_submissions SET status='unknown',updated=? WHERE id=? AND revision=? AND status IN ('checking','submitting','unknown','retry')",now(),a.id,a.revision)}
}
function authorView(a){
 const latest=editorBook().find(r=>r.id===a.id)??null;
 const published=a.source_base!==null?latest:null;
 const baseline=published?makeAuthor(published,existingGroups(published)):a.source?makeAuthor(a.source,existingGroups(a.source)):emptyAuthor(a.id);
 const normalized=normalizeAuthorUploads(a,a.doc);
 const changes=describeAuthorChanges({...baseline,publishedAssets:published},{...normalized,publishedAssets:a.source});
 const sourceChanged=a.source_base!==null&&(!published||rev(published,existingGroups(published))!==a.source_base||(draft(a.id)?.revision??0)!==a.legacy_revision);
 const review=liveMode?reviewFor(a):null;
 const stored=q('SELECT status,updated FROM author_submissions WHERE id=? AND revision=?',a.id,a.revision);
 const operation=activeAuthor?.id===a.id?activeAuthor:stored&&['checking','submitting'].includes(stored.status)?{status:'unknown'}:stored;
 const missing=authorPublicationReadiness(a.doc,a.source);
 const status=resolveAuthorStatus({existing:a.source_base!==null,currentExists:!!published,sourceChanged,changes,review,operation,missing});
 const canSubmit=liveMode&&!!githubToken&&!review&&!['conflict','unknown','publishing'].includes(status.state);
 return {doc:normalized,revision:a.revision,sourceBase:a.source_base,legacyRevision:a.legacy_revision,existing:a.source_base!==null,original:a.source,publishedBaseline:{...baseline,publishedAssets:published?{dishImage:published.dishImage??null,ingredientImage:published.ingredientImage??null}:null},updated:a.updated,productImages:productLibrary(),status,...(liveMode?{liveMode:true,canSubmit,publicationConfigured:!!githubToken,sourceRef:liveSnapshot?.ref,review,retryPending:operation?.status==='retry'}:{})}
}
let submitBusy=false;

const agentCache=new Map();
async function loadAgent(branch,sha){
 if(!liveMode)throw fail(403,'Рабочий режим выключен');
 if(!agentBranch.test(branch)||!(/^[a-f0-9]{40}$/).test(sha))throw fail(422,'Неверный черновик');
 if(await github.agentRef(branch)!==sha)throw fail(409,'Черновик обновился; откройте его снова');
 const key=branch+':'+sha;
 if(agentCache.has(key))return agentCache.get(key);
 if(!await github.agentReady(sha,branch))throw fail(409,'Черновик ещё не прошёл проверку');
 const remote=await github.snapshotAt(sha);
 // The entire draft branch may contain many image-transfer commits. Compare
 // to its actual common ancestor with main, not the last image commit.
 const baseRef=await github.agentBase(await github.head(),sha);
 const base=await github.snapshotAt(baseRef),checked=inspectAgentDraft(base,remote);
 const v={base,remote,checked};agentCache.set(key,v);
 if(agentCache.size>20)agentCache.delete(agentCache.keys().next().value);
 return v;
}
async function listAgentDrafts(){
 if(!liveMode)return [];
 await refreshLive(false);
 const refs=await github.agentRefs(),result=[];
 for(const ref of refs){
  if(q('SELECT branch FROM agent_published WHERE branch=? AND sha=?',ref.branch,ref.sha))continue;
  try{
   const a=await loadAgent(ref.branch,ref.sha);
   if(liveSnapshot.catalog.some(r=>r.title===a.checked.recipe.title))continue;
   result.push({...ref,title:a.checked.recipe.title,ready:true})
  }catch(e){result.push({...ref,title:ref.branch.slice(13),ready:false})}
 }
 return result;
}
async function publishAgent(branch,sha){
 if(!liveMode||!githubToken)throw fail(403,'Подключите GitHub в настройках приложения');
 if(submitBusy)throw fail(409,'Другая публикация уже проверяется');submitBusy=true;
 try{
  const prior=q('SELECT * FROM agent_published WHERE branch=? AND sha=?',branch,sha);
  if(prior)return {published:true,id:prior.recipe_id,sha:prior.published_sha};
  const a=await loadAgent(branch,sha);await refreshLive(true);const snap=liveSnapshot;
  const marker=snap.entries.get('recipes/editor-contract.json');
  if(!marker)throw fail(409,'Контракт книги отсутствует');
  const contract=decode((await github.readAt(snap.ref,'recipes/editor-contract.json',marker)).toString('utf8'));
  if(contract.version!==2||contract.publicationEnabled!==true)throw fail(409,'Публикация формата выключена');
  const candidate=await buildAgentCandidate(snap,a.base,a.remote,(x,p)=>github.readAt(x.ref,p,x.entries.get(p)));
  if(Object.hasOwn(candidate.recipe,'ingredientChoices')){
   const icons=await bookIcons(snap,github,candidate);
   validateIngredientChoices(candidate.recipe,icons.keys);
  }
  if(candidate.recipe.conditionalInstructions)validateConditional(candidate.recipe);
  await validateProduction(snap,candidate,github,work);
  if(await github.agentRef(branch)!==sha)throw fail(409,'Черновик обновился; откройте его снова');
  const published=await github.publish(snap,candidate);
  run('INSERT OR REPLACE INTO agent_published VALUES(?,?,?,?)',branch,sha,candidate.id,published.sha);
  liveAt=0;return {published:true,id:candidate.id,sha:published.sha};
 }catch(e){throw fail(e.status||422,e.message)}finally{submitBusy=false}
}

async function submitAuthor(id,b){
 if(!liveMode||!githubToken)throw fail(403,'Подключите GitHub в настройках приложения');
 if(submitBusy)throw fail(409,'Другая публикация уже проверяется');
 submitBusy=true;activeAuthor={id,status:'checking'};
 let operationStarted=false;
 try{
  await refreshLive(true);
  const a=authorRecord(id);if(b.revision!==a.revision||!a.revision)throw fail(409,'Сначала сохраните актуальный черновик');
  const previous=reviewFor(a);
  if(previous){if(previous.revision!==a.revision)throw fail(409,'Предыдущий Pull Request ещё не закрыт');return {published:previous.merged,review:previous,status:authorView(a).status};}
  ensureAuthorSource(a,b);a.doc=normalizeAuthorUploads(a,a.doc);const snap=liveSnapshot;
  const latest=snap.catalog.find(r=>r.id===id);
  if(a.source_base!==null){
   if(!latest)throw fail(409,'Рецепт отсутствует в текущей книге');
   const changes=describeAuthorChanges(makeAuthor(latest,existingGroups(latest)),a.doc);
   if(!changes.changed)throw fail(409,'Изменений нет. Рецепт уже опубликован; новая версия не создаётся.');
  }
  let legacyPatch;
  if(a.legacy_revision){const old=draft(id),legacyCheck=validatePayload(id,old.payload);if(legacyCheck.blocked)throw fail(422,legacyCheck.blocked);
   if(latest?.ingredientChoices)legacyPatch=old.payload.patch;
  }
  const missing=authorPublicationReadiness(a.doc,a.source);if(missing.length)throw fail(422,'Заполните: '+missing.join(', '));
  const marker=snap.entries.get('recipes/editor-contract.json');
  if(!marker)throw fail(409,'Новый контракт книги ещё не активирован. Сначала выпустите совместимые Android и PWA.');
  const contract=JSON.parse((await github.readAt(snap.ref,'recipes/editor-contract.json',marker)).toString('utf8'));
  if(contract.version!==2||contract.publicationEnabled!==true)throw fail(409,'Публикация нового формата выключена до приёмки клиентов.');
  const photos=new Map();for(const row of a.doc.ingredients)if(row.image?.startsWith('canonical:')){if(snap.entries.has(row.image.slice(10)))photos.set(row.image,await liveImage(row.image.slice(10)))}
  const candidate=preparePublication({raw:snap.raw,doc:a.doc,legacyPatch,choiceIcons:snap.choiceIcons,source:a.legacy_revision&&!legacyPatch?latest:a.source,assetFor:asset=>q('SELECT bytes FROM author_assets WHERE id=? AND recipe_id=?',asset,id)?.bytes,productFor:ref=>photos.get(ref)??productBytes(id,ref),compose:composeProductCollage});
  if(!hasPublicationChanges(snap,candidate))throw fail(422,'Нет изменений: данные и ресурсы совпадают с опубликованной книгой.');
  await validateProduction(snap,candidate,github,work);
  if(await github.head()!==snap.ref)throw fail(409,'Основная книга обновилась во время проверки; сохранённый черновик не отправлен.');
  const proof={base:snap.ref,realId:candidate.id,recordHash:recordHash(candidate.recipe),dataSha:gitBlobSha(candidate.raw),assets:Object.fromEntries([...candidate.assets].map(([p,bytes])=>[p,gitBlobSha(bytes)]))};
  let submission=q('SELECT * FROM author_submissions WHERE id=? AND revision=?',id,a.revision);
  if(submission?.proof&&submission.status!=='closed'&&json(decode(submission.proof))!==json(proof))throw fail(409,'Книга изменилась после незавершённой отправки. Сначала проверьте состояние прежней операции.');
  if(!submission||submission.status==='closed'){
   const key=randomBytes(16).toString('hex'),branch='editor-review/recipe-'+id+'-'+key.slice(0,24);
   run("INSERT INTO author_submissions(id,revision,request_key,branch,status,created,updated,proof) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id,revision) DO UPDATE SET request_key=excluded.request_key,branch=excluded.branch,status=excluded.status,error=NULL,updated=excluded.updated,proof=excluded.proof",id,a.revision,key,branch,'checking',now(),now(),json(proof));
   submission={branch};
  }
  run("UPDATE author_submissions SET status='submitting',proof=?,error=NULL,updated=? WHERE id=? AND revision=?",json(proof),now(),id,a.revision);operationStarted=true;activeAuthor.status='submitting';
  const submitted=await github.submit(snap,candidate,submission.branch);
  saveReview(a,submitted,proof);operationStarted=false;activeAuthor=null;
  return {published:false,review:reviewFor(a),status:authorView(a).status};
 }catch(e){
  if(operationStarted)run("UPDATE author_submissions SET status='unknown',error=?,updated=? WHERE id=? AND revision=?",String(e.message).slice(0,500),now(),id,b.revision);
  throw fail(operationStarted?503:e.status===409?409:e.status===503?503:422,operationStarted?'Не удалось подтвердить отправку. Черновик сохранён; проверьте статус перед повтором.':e.message)
 }finally{activeAuthor=null;submitBusy=false}
}
function archivePublished(id,b){if(!liveMode||submitBusy)throw fail(403,'Рабочий режим выключен или выполняется публикация');const a=authorRecord(id),r=reviewFor(a);if(!r?.merged||b.revision!==a.revision||r.revision!==a.revision)throw fail(409,'Публикация ещё не подтверждена каталогом или черновик изменён');const legacy=draft(id);if(legacy&&(legacy.revision!==a.legacy_revision||legacy.base!==a.source_base))throw fail(409,'Обнаружен другой прежний черновик; требуется сверка');db.exec('BEGIN IMMEDIATE');try{run('INSERT INTO author_archive_v2(id,revision,source,doc,review,legacy,archived) VALUES(?,?,?,?,?,?,?)',id,a.revision,json(a.source),json(a.doc),json(r),json(legacy),now());run('DELETE FROM production_reviews WHERE id=? AND revision=?',id,r.revision);run("UPDATE author_submissions SET status='published',error=NULL,updated=? WHERE id=? AND revision=?",now(),id,r.revision);if(legacy)run('DELETE FROM drafts WHERE id=? AND revision=?',id,legacy.revision);run('DELETE FROM author_drafts WHERE id=? AND revision=?',id,a.revision);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}return {id:r.real_id}}
async function releaseClosedReview(id,b){if(!liveMode||!githubToken||submitBusy)throw fail(403,'Рабочий режим недоступен');const a=authorRecord(id),r=reviewFor(a);if(!r||a.revision!==b.revision)throw fail(409,'Черновик изменён');const status=await github.pull(r.number);if(status.state!=='closed'||status.merged||status.sha!==r.sha)throw fail(409,'Сначала закройте Pull Request в GitHub без слияния');db.exec('BEGIN IMMEDIATE');try{run('INSERT INTO production_review_history(id,review,archived) VALUES(?,?,?)',id,json(r),now());run('DELETE FROM production_reviews WHERE id=? AND revision=?',id,r.revision);run("UPDATE author_submissions SET status='closed',error=NULL,updated=? WHERE id=? AND revision=?",now(),id,r.revision);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}return authorView(authorRecord(id))}
function ensureAuthorSource(a,b){
 if(b.sourceBase!==a.source_base||b.legacyRevision!==a.legacy_revision)throw fail(409,'Исходный черновик изменился; откройте актуальную версию');
 if(a.source_base!==null&&((!editorBook().some(r=>r.id===a.id))||current(a.id).base!==a.source_base||(draft(a.id)?.revision??0)!==a.legacy_revision))throw fail(409,'Основная книга или прежний черновик изменились после открытия. Сохранённые данные не потеряны; откройте актуальную версию для сверки.');
}
function newAuthor(b){
 if(typeof b?.key!=='string'||!/^[0-9a-f-]{36}$/.test(b.key))throw fail(422,'Неверный ключ создания');
 const prior=q('SELECT id FROM author_drafts WHERE create_key=?',b.key);if(prior)return authorView(authorRecord(prior.id));
 if(q('SELECT COUNT(*) AS n FROM author_drafts').n>=200)throw fail(422,'Лимит авторских черновиков');
 const used=new Set([...editorBook().map(r=>r.id),...all('SELECT id FROM author_drafts').map(r=>r.id),...all('SELECT id FROM author_archive_v2').map(r=>r.id)]);let id=1000;while(used.has(id))id++;if(id>9999)throw fail(422,'Нет временного номера');
 const doc=emptyAuthor(id);run('INSERT INTO author_drafts VALUES(?,?,?,?,?,?,?,?)',id,1,null,0,json(null),json(doc),now(),b.key);return authorView(authorRecord(id))
}
function normalizeAuthorUploads(a,doc){
 if(!a.source)return doc;
 const original=new Map([['dish',a.source.dishImage],['ingredients',a.source.ingredientImage],...(a.source.stepGroups??[]).flatMap(g=>g.steps.map(step=>[step.id,step.image]))]);
 const docCopy=structuredClone(doc),lookup=p=>{
  if(typeof p!=='string'||!/^recipes\/(?:photos|ingredients|images|product-icons)\/[a-zA-Z0-9_/-]+\.webp$/.test(p))return null;
  if(liveMode)return liveSnapshot?.entries.get(p);
  const local=path.join(work,p);return fs.existsSync(local)?gitBlobSha(fs.readFileSync(local)):null;
 };
 for(const [key,asset] of Object.entries(docCopy.artwork)){
  const bytes=q('SELECT bytes FROM author_assets WHERE id=? AND recipe_id=?',asset,a.id)?.bytes;
  const previous=original.get(key);
  if(previous&&bytes&&lookup(previous)===gitBlobSha(bytes))delete docCopy.artwork[key];
 }
 const canonical=makeAuthor(a.source,existingGroups(a.source));
 for(const row of docCopy.ingredients){
  if(!row.image||row.image.startsWith('canonical:'))continue;
  const matches=canonical.ingredients.filter(p=>p.group===row.group&&p.name===row.name&&p.choiceGroup===row.choiceGroup&&p.image?.startsWith('canonical:'));
  if(matches.length!==1)continue;
  const bytes=productBytes(a.id,row.image);
  if(bytes&&lookup(matches[0].image.slice(10))===gitBlobSha(bytes))row.image=matches[0].image;
 }
 return docCopy;
}
function saveAuthor(id,b){
 if(submitBusy||q('SELECT id FROM production_reviews WHERE id=?',id)||q("SELECT id FROM author_submissions WHERE id=? AND status IN ('checking','submitting','unknown','retry','review','open','merge-pending') LIMIT 1",id))throw fail(409,'Этот черновик отправлен на проверку или ожидает подтверждения операции. Сначала обновите статус; прежние данные сохранены.');
 const a=authorRecord(id);ensureAuthorSource(a,b);
 if(!Number.isInteger(b.revision)||b.revision!==a.revision)throw fail(409,'Авторский черновик изменён в другой вкладке');
 const original=a.source===null?emptyAuthor(id):makeAuthor(a.source,draft(id)?.payload.groups??existingGroups(a.source));
 try{validateAuthor(b.doc,original,a.source)}catch(e){throw fail(422,e.message)}
 const savedImages=savedProductImages();for(const r of b.doc.ingredients)if(r.image&&!canonicalProducts().has(r.image)&&!productBytes(id,r.image,savedImages))throw fail(422,'Фотография ингредиента отсутствует или недоступна');
 for(const asset of Object.values(b.doc.artwork))if(!q('SELECT id FROM author_assets WHERE id=? AND recipe_id=?',asset,id))throw fail(422,'Изображение не принадлежит этому черновику');
 b.doc=normalizeAuthorUploads(a,b.doc);
 const latest=editorBook().find(r=>r.id===id)??null;
 if(a.revision===0&&q('SELECT COUNT(*) AS n FROM author_drafts').n>=200)throw fail(422,'Лимит авторских черновиков');
 const same=a.source_base!==null&&latest&&!describeAuthorChanges(makeAuthor(latest,existingGroups(latest)),b.doc).changed;
 if(same&&a.revision===0&&b.legacyRevision===0)return authorView(a);
 // Never recycle a revision from a reviewed or archived draft.
 const last=q('SELECT MAX(revision) AS n FROM (SELECT revision FROM author_archive_v2 WHERE id=? UNION ALL SELECT revision FROM author_submissions WHERE id=?)',id,id).n??0;
 run('INSERT INTO author_drafts VALUES(?,?,?,?,?,?,?,NULL) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,doc=excluded.doc,updated=excluded.updated',id,Math.max(a.revision,last)+1,a.source_base,a.legacy_revision,json(a.source),json(b.doc),now());
 return authorView(authorRecord(id))
}
function authorCatalog(query){
 const saved=all('SELECT id,doc FROM author_drafts').map(a=>decode(a.doc));
 const ids=new Set(saved.map(a=>a.id));
 const legacyIds=new Set(all('SELECT id FROM drafts').map(row=>row.id));
 const ordinary=search(editorBook().filter(r=>!ids.has(r.id)),query).map(r=>{
  if(!legacyIds.has(r.id))return {...r,status:resolveAuthorStatus()};
  try{return {...r,status:authorView(authorRecord(r.id)).status}}
  catch(e){if(e.status!==409)throw e;return {...r,status:{state:'conflict',label:'Конфликт версий',changes:[]}}}
 });
 const authored=search(saved.map(d=>({...d.meta,id:d.id,markdown:authorMarkdown(d)})),query).map(r=>({...r,authorDraft:true,status:authorView(authorRecord(r.id)).status}));
 return [...ordinary,...authored].sort((a,b)=>a.id-b.id)
}
function uploadAuthor(id,b){
 const a=authorRecord(id);ensureAuthorSource(a,b);
 if(typeof b.data!=='string'||b.data.length>2796204||b.data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.data))throw fail(422,'Некорректный WebP');
 const bytes=Buffer.from(b.data,'base64');
 if(bytes.toString('base64')!==b.data||bytes.length<20||bytes.length>2097152||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP'||bytes.readUInt32LE(4)!==bytes.length-8||!['VP8 ','VP8L','VP8X'].includes(bytes.toString('ascii',12,16)))throw fail(422,'Требуется корректный WebP до 2 МБ');
 if(q('SELECT COUNT(*) AS n FROM author_assets WHERE recipe_id=?',id).n>=150||q('SELECT COALESCE(SUM(length(bytes)),0) AS n FROM author_assets').n+bytes.length>100*1024*1024)throw fail(413,'Лимит частного хранилища изображений');
 const asset=randomBytes(16).toString('hex');run('INSERT INTO author_assets VALUES(?,?,?)',asset,id,bytes);return {asset}
}
const sendWebP=(res,bytes)=>{res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(Buffer.from(bytes))};
const opView=o=>o?{key:o.key,id:o.id,status:o.status,created:o.created,error:o.error,result:o.result?decode(o.result):null}:null;
const draftForTransition=id=>draft(id);
function validatePayload(id,p,publish=false){
  const c=current(id);
  if(!p||typeof p.base!=='string'||c.base!==p.base)throw fail(409,'Рецепт изменился в книге',{current:c});
  if(!Array.isArray(p.patch)||!Array.isArray(p.groups))throw fail(422,'Некорректный черновик');
  let restore=null;
  if(p.restoreKey){
    if(p.patch.length)throw fail(422,'Восстановление и ручные правки — отдельные операции');
    const old=q("SELECT * FROM ops WHERE key=? AND id=? AND status='published'",p.restoreKey,id);
    if(!old)throw fail(404,'Версия не найдена');
    restore=decode(old.old).recipe;
  }
  const draft=restore??draftRecipe(c.recipe,p.patch);
  const groups=validateGroups(draft,p.groups);
  let wireBlock=null;
  const hasChoices=Object.hasOwn(p,'ingredientChoices')||Object.hasOwn(draft,'ingredientChoices');
  const combined={...draft,...(Object.hasOwn(p,'ingredientChoices')?{ingredientChoices:p.ingredientChoices}:{}),...(Object.hasOwn(p,'conditionalInstructions')?{conditionalInstructions:p.conditionalInstructions}:{})};
  if(Object.hasOwn(combined,'conditionalInstructions')){
    if(!hasChoices)throw fail(422,'Условные инструкции требуют ingredientChoices');
    try{validateConditional(combined)}catch(e){throw fail(422,e.message)}
    const priorDraft=draftForTransition(id);
    const oldChoices=priorDraft?.payload.ingredientChoices??c.recipe.ingredientChoices;
    if((priorDraft?.payload.conditionalInstructions||c.recipe.conditionalInstructions)&&choiceIdentity(oldChoices)!==choiceIdentity(combined.ingredientChoices))throw fail(422,'Изменение ID/default требует отдельной миграции');
    wireBlock??='Условные инструкции — только приватный черновик';
  }
  if(hasChoices){
    try{validateIngredientChoices({...combined,ingredients:combined.ingredients??[]},liveSnapshot?.choiceIcons)}catch(e){if(e.code!=='CHOICE_LEGACY_CONFLICT')throw fail(422,e.message);wireBlock=e.message}
    if(!liveMode||restore||!isDeepStrictEqual(combined.ingredientChoices,c.recipe.ingredientChoices))
      wireBlock??='Изменение вариантов в прежней форме доступно только в черновике.';
  }
  const blocked=wireBlock||publicationBlock(c.recipe,c.groups,p.patch,groups,restore);
  if(publish&&blocked)throw fail(422,blocked,{draftOnly:true});
  const recipe=publish?candidate(c.recipe,p.patch,restore):draft;
  if(publish)checkAndroidFields(c.recipe,recipe);
  return {recipe,groups,blocked};
}
function saveDraft(id,p){
  if(q('SELECT id FROM author_drafts WHERE id=?',id))throw fail(409,'Откройте полный авторский черновик; прежняя форма защищена от перезаписи');
  if(!Number.isInteger(p.revision)||p.revision<0)throw fail(422,'Неверная ревизия');
  const prior=draft(id);
  if((prior?.revision||0)!==p.revision)throw fail(409,'Черновик изменён в другой вкладке',{draft:prior});
  const checked=validatePayload(id,p);
  if(prior?.payload.conditionalInstructions&&!Object.hasOwn(p,'conditionalInstructions'))throw fail(422,'Удаление условных инструкций требует отдельной миграции');
  const payload={base:p.base,patch:p.patch,groups:p.groups,restoreKey:p.restoreKey||null,...(Object.hasOwn(p,'ingredientChoices')?{ingredientChoices:p.ingredientChoices}:{}),...(Object.hasOwn(p,'conditionalInstructions')?{conditionalInstructions:p.conditionalInstructions}:{})};
  run('INSERT INTO drafts VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET base=excluded.base,revision=excluded.revision,payload=excluded.payload,updated=excluded.updated',id,p.base,p.revision+1,json(payload),now());
  return {...draft(id),blocked:checked.blocked};
}
function enqueue(id,p){
  requirePublication();
  if(typeof p.key!=='string'||!/^[a-f0-9-]{36}$/.test(p.key))throw fail(422,'Неверный ключ операции');
  const existing=q('SELECT * FROM ops WHERE key=?',p.key);
  if(existing){if(existing.id!==id||decode(existing.payload).revision!==p.revision)throw fail(409,'Ключ уже использован');return opView(existing)}
  const d=draft(id);
  if(!d||d.revision!==p.revision)throw fail(409,'Сначала сохраните актуальный черновик');
  const c=current(id),candidate=validatePayload(id,d.payload,true);
  if(rev(candidate.recipe,candidate.groups)===c.base)throw fail(422,'Нет изменений');
  const pending=q("SELECT * FROM ops WHERE id=? AND status IN ('accepted','checking','recorded','partial')",id);
  if(pending)throw fail(409,'Операция уже принята',{operation:opView(pending)});
  run('INSERT INTO ops(key,id,base,payload,status,old,result,created,error) VALUES(?,?,?,?,?,?,?,?,?)',p.key,id,c.base,json({...d.payload,revision:d.revision}),'accepted',json(c),null,now(),null);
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
  return execFileSync('python3',[script,...args],{cwd:work,env:childEnv,encoding:'utf8',timeout:120000});
}
function fault(name){
  if(process.env.RED01_TEST_FAULTS!=='1')return;
  const file=path.join(root,'fault');
  if(fs.existsSync(file)&&fs.readFileSync(file,'utf8').trim()===name){fs.unlinkSync(file);throw Error('Injected test fault '+name)}
}
function worker(){
  if(!publicationEnabled)return;
  if(q("SELECT key FROM ops WHERE status='partial' LIMIT 1"))return;
  const o=q("SELECT * FROM ops WHERE status IN ('accepted','checking','recorded') ORDER BY CASE status WHEN 'recorded' THEN 0 WHEN 'checking' THEN 1 ELSE 2 END,created,key LIMIT 1");if(!o)return;
  let committed=false;
  try{
    // Recover exact operation after a process crash between Git commit and SQLite update.
    const msg='RED01 test publication '+o.key;
    const start=o.start_head||head();
    if(!/^[a-f0-9]{40}$/.test(start))throw Error('Invalid operation start');
    git('merge-base','--is-ancestor',start,head());
    const recent=git('log','--max-count=3','--format=%H%x09%s',start+'..HEAD').split('\n').filter(Boolean);
    if(recent.length>2)throw Error('Unexpected isolated operation history');
    const found=recent.find(l=>l.split('\t')[1]===msg)?.split('\t')[0];
    if(o.data_commit&&o.data_commit!==found)throw Error('Stored commit mismatch');
    committed=!!found;
    if(!o.start_head)run('UPDATE ops SET start_head=? WHERE key=?',start,o.key);
    if(!committed){
      // Dedicated clone only: discard interrupted candidate changes, never touch source.
      git('reset','--hard','HEAD');
      run("UPDATE ops SET status='checking',error=NULL WHERE key=?",o.key);
      const c=current(o.id);if(c.base!==o.base)throw fail(409,'Конфликт версии рецепта');
      const p=decode(o.payload),candidate=validatePayload(o.id,p,true);
      const raw=read('data.json'),next=replaceRecord(raw,o.id,candidate.recipe);
      fs.writeFileSync(path.join(work,'data.json'),next);
      fault('validation');python('recipes/validate.py');fault('transport');
      git('add','--','data.json');
      git('commit','-m',msg);committed=true;
    }
    const dataCommit=found||head();
    run("UPDATE ops SET status='recorded',data_commit=? WHERE key=?",dataCommit,o.key);
    fault('manifest');python('recipes/publish_sync.py');
    git('add','--','recipes/sync-manifest.json');
    if(git('diff','--cached','--name-only'))git('commit','-m','RED01 test manifest '+o.key);
    const m=verifyManifest(),updated=current(o.id);
    // No push/network transport is called. Existing script verifies existing IDs cause no notification.
    const oldRef=git('rev-parse',dataCommit+'^');
    if(git('rev-parse',m.ref+':data.json')!==git('rev-parse',dataCommit+':data.json'))throw Error('Manifest does not reference exact operation data');
    const notification=python('recipes/send_recipe_push.py',oldRef,m.ref);
    if(!notification.includes('No new recipes'))throw Error('Unexpected notification classification');
    run("UPDATE ops SET status='published',result=?,error=NULL WHERE key=?",json({ref:m.ref,manifest:m.files['data.json'],current:updated,notification:notification.trim(),testOnly:true}),o.key);
    run('DELETE FROM drafts WHERE id=? AND revision=?',o.id,decode(o.payload).revision);
  }catch(e){
    if(!committed){try{git('reset','--hard','HEAD');run('UPDATE ops SET start_head=NULL WHERE key=?',o.key)}catch{}}
    run('UPDATE ops SET status=?,error=? WHERE key=?',committed?'partial':e.status===409?'conflict':'error',e.status===409?'Конфликт версии рецепта':committed?'Каталог записан, проверка манифеста не завершена':'Проверка кандидата не пройдена',o.key);
  }
}
if(publicationEnabled)setInterval(worker,1500).unref();

function respond(res,status,data,headers={}){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...headers});res.end(json(data));
}
async function body(req,limit=256000){let s='';for await(const chunk of req){s+=chunk;if(Buffer.byteLength(s)>limit)throw fail(413,'Слишком большой запрос')}try{return decode(s)}catch{throw fail(400,'Некорректный JSON')}}
function token(req){return /(?:^|;\s*)red01=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1]}
function requireOwner(req){const t=token(req);if(!t||!q('SELECT * FROM sessions WHERE token=? AND expires>?',hash(t),Date.now()))throw fail(401,'Необходим вход владельца');return t}
const cookie=(t,age,cookiePath)=>'red01='+t+'; HttpOnly; SameSite=Strict; Path='+cookiePath+'; Max-Age='+age+(secure?'; Secure':'');
const server=http.createServer(async(req,res)=>{let stage='ingress';try{
  const context=haIngress?ingressContext(req,origin):{cookiePath:'/',frameAncestors:"'none'"};
  stage='request-target';
  if(haIngress){
    // Supervisor appends ingress_entry to a URL already ending in slash.
    // Redirect legacy root-only // to the validated Ingress prefix, before URL parsing.
    // Do not serve HTML at //: its relative asset URLs would also contain //.
    const targetPath=String(req.url||'').split('?')[0];
    if(req.method==='GET'&&/^\/{2,}$/.test(targetPath)){
      res.writeHead(307,{'Location':context.cookiePath,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});return res.end();
    }
    if(!targetPath.startsWith('/')||targetPath.startsWith('//')||targetPath.includes('\\'))throw fail(400,'Некорректный путь запроса');
  }
  const url=new URL(req.url,origin),p=url.pathname;
  stage='dispatch';
  if(req.method!=='GET'&&(req.headers.origin!==origin||!String(req.headers['content-type']||'').startsWith('application/json')))throw fail(403,'Недопустимый источник запроса');
  const staticFiles={'/':['index.html','text/html; charset=utf-8'],'/ui.mjs':['ui.mjs','text/javascript; charset=utf-8'],'/core.mjs':['core.mjs','text/javascript; charset=utf-8'],'/icons.mjs':['icons.mjs','text/javascript; charset=utf-8'],'/conditional.mjs':['conditional.mjs','text/javascript; charset=utf-8'],'/variant-form.mjs':['variant-form.mjs','text/javascript; charset=utf-8'],'/authoring.mjs':['authoring.mjs','text/javascript; charset=utf-8'],'/author-ui.mjs':['author-ui.mjs','text/javascript; charset=utf-8'],'/status.mjs':['status.mjs','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8']};
  if(req.method==='GET'&&Object.hasOwn(staticFiles,p)){const [name,type]=staticFiles[p];res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; frame-ancestors "+context.frameAncestors+"; base-uri 'none'; form-action 'self'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});const bytes=fs.readFileSync(path.join(here,name));return res.end(name==='index.html'?bytes.toString('utf8').replace('<span id="editor-mode">Редактор рецептов</span>','<span id="editor-mode">'+(liveMode?'Рабочая книга GitHub':'Режим черновиков · публикация отключена')+'</span>'):bytes)}
  if(p==='/api/login'&&req.method==='POST'){
    const ip=req.socket.remoteAddress,previous=q('SELECT count,until FROM login_attempts WHERE ip=?',ip)||{count:0,until:0};
    if(previous.until>Date.now()&&previous.count>=5)throw fail(429,'Слишком много неверных попыток входа',{retryAfter:Math.max(1,Math.ceil((previous.until-Date.now())/1000))});
    const b=await body(req);if(typeof b.password!=='string'||b.password.length>256||b.owner!==owner||!timingSafeEqual(scryptSync(b.password,salt,32),passHash)){run('INSERT OR REPLACE INTO login_attempts VALUES(?,?,?)',ip,previous.until>Date.now()?previous.count+1:1,Date.now()+60000);throw fail(401,'Неверные данные входа')}
    run('DELETE FROM login_attempts WHERE ip=?',ip);const t=randomBytes(32).toString('hex');run('INSERT INTO sessions VALUES(?,?)',hash(t),Date.now()+3600000);return respond(res,200,{owner,testOnly:!liveMode,liveMode},{'Set-Cookie':cookie(t,3600,context.cookiePath)});
  }
  const t=requireOwner(req);
  if(p==='/api/logout'&&req.method==='POST'){await body(req);requireOwner(req);run('DELETE FROM sessions WHERE token=?',hash(t));return respond(res,200,{ok:true},{'Set-Cookie':cookie('',0,context.cookiePath)})}
  if(p==='/api/profile'&&req.method==='GET')return respond(res,200,{owner,testOnly:!liveMode,publicationEnabled,liveMode,canSubmit:liveMode&&!!githubToken});
  if(liveMode&&(p==='/api/catalog'||p.startsWith('/api/recipe/')||p.startsWith('/api/author/')||p.startsWith('/api/photo/'))){
   try{await refreshLive(false)}catch(e){if(!(p.startsWith('/api/author/')&&req.method==='GET'&&!p.includes('/asset/')&&!p.includes('/image')))throw e}
  }
  if(p==='/api/live-refresh'&&req.method==='POST'){await body(req);if(!liveMode)throw fail(403,'Рабочий режим выключен');await refreshLive(true);return respond(res,200,{ref:liveSnapshot.ref,count:liveSnapshot.catalog.length})}
  if(p==='/api/agent-drafts'&&req.method==='GET')return respond(res,200,await listAgentDrafts());
  if(p==='/api/agent-draft'&&req.method==='GET'){
   const a=await loadAgent(url.searchParams.get('branch')??'',url.searchParams.get('sha')??'');
   return respond(res,200,{recipe:a.checked.recipe,canSubmit:!!githubToken})
  }
  if(p==='/api/agent-draft/image'&&req.method==='GET'){
   const a=await loadAgent(url.searchParams.get('branch')??'',url.searchParams.get('sha')??''),asset=url.searchParams.get('path');
   if(!a.checked.paths.has(asset)&&!a.checked.icons.has(asset))throw fail(404,'Иллюстрация отсутствует');
   return sendWebP(res,await github.readAt(a.remote.ref,asset,a.remote.entries.get(asset)))
  }
  if(p==='/api/agent-draft/publish'&&req.method==='POST'){const b=await body(req);requireOwner(req);return respond(res,200,await publishAgent(b.branch,b.sha))}
  if(p==='/api/catalog'&&req.method==='GET')return respond(res,200,publicationEnabled?search(editorBook(),url.searchParams.get('q')||''):authorCatalog(url.searchParams.get('q')||''));
  if(p.startsWith('/api/author/')){
   if(publicationEnabled)throw fail(403,'Авторская мастерская доступна только в режиме приватных черновиков');
   if(p==='/api/author/new'&&req.method==='POST')return respond(res,201,newAuthor(await body(req)));
   const a=p.match(/^\/api\/author\/([1-9]\d{0,3})(?:\/(asset|image|product-image|submit|archive|release-review)(?:\/([0-9a-f]{32}))?)?$/);
   if(!a)throw fail(404,'Неизвестный адрес мастерской');const aid=Number(a[1]),action=a[2];
   if(!action&&req.method==='GET'){
    let sourceError=null;try{await refreshLive(true)}catch(e){sourceError=e}
    const prior=q('SELECT review FROM author_archive_v2 WHERE id=? ORDER BY archive_id DESC LIMIT 1',aid);
    const permanent=prior&&decode(prior.review).real_id;
    if(permanent&&permanent!==aid&&!q('SELECT id FROM author_drafts WHERE id=?',aid)&&editorBook().some(r=>r.id===permanent)){
     return respond(res,200,{...authorView(authorRecord(permanent)),confirmedId:permanent})
    }
    const record=authorRecord(aid);
    if(!sourceError){
     await recoverAuthor(record);await refreshReview(aid);
     const proof=reviewFor(record);
     if(proof?.merged&&!submitBusy){
      const confirmed=archivePublished(aid,{revision:record.revision});
      return respond(res,200,{...authorView(authorRecord(confirmed.id)),confirmedId:confirmed.id});
     }

    }
    const view=authorView(record);
    if(sourceError){view.status={state:'unknown',label:'Статус неизвестен',explanation:'Не удалось получить актуальную основную книгу. Черновик сохранён; публикация заблокирована до восстановления связи.',changes:view.status?.changes??[],missing:view.status?.missing??[]};view.canSubmit=false;view.serverStatusKnown=false}
    return respond(res,200,view)
   }
   if(!action&&req.method==='POST'){await refreshLive(true);return respond(res,200,saveAuthor(aid,await body(req)))};
   if(action==='submit'&&!a[3]&&req.method==='POST'){const b=await body(req);requireOwner(req);return respond(res,200,await submitAuthor(aid,b))}
   if(action==='release-review'&&!a[3]&&req.method==='POST'){const b=await body(req);requireOwner(req);return respond(res,200,await releaseClosedReview(aid,b))}
   if(action==='archive'&&!a[3]&&req.method==='POST'){const b=await body(req);requireOwner(req);await refreshLive(true);await refreshReview(aid);return respond(res,200,archivePublished(aid,b))}
   if(action==='product-image'&&!a[3]&&req.method==='GET'){authorRecord(aid);const ref=url.searchParams.get('ref');const bytes=canonicalProducts().has(ref)?(liveMode?await liveImage(ref.slice(10)):fs.readFileSync(path.join(work,ref.slice(10)))):productBytes(aid,ref);if(!bytes)throw fail(404,'Фотография ингредиента отсутствует');return sendWebP(res,bytes)}
   if(action==='asset'&&!a[3]&&req.method==='POST'){await refreshLive(true);return respond(res,201,uploadAuthor(aid,await body(req,3000000)))}
   if(action==='asset'&&a[3]&&req.method==='GET'){const row=q('SELECT bytes FROM author_assets WHERE recipe_id=? AND id=?',aid,a[3]);if(!row)throw fail(404,'Изображение отсутствует');return sendWebP(res,row.bytes)}
   if(action==='image'&&!a[3]&&req.method==='GET'){
    const a=authorRecord(aid),key=url.searchParams.get('key'),r=a.source;
    const asset=key==='dish'?r?.dishImage:key==='ingredients'?r?.ingredientImage:r?.stepGroups?.flatMap(g=>g.steps).find(s=>s.id===key)?.image;
    if(!asset||!/^recipes\/(?:photos|ingredients|images)\/[a-zA-Z0-9_/-]+\.webp$/.test(asset)||asset.includes('..')||(!liveMode&&!fs.existsSync(path.join(work,asset))))throw fail(404,'Иллюстрация отсутствует');
    return sendWebP(res,liveMode?await liveImage(asset):fs.readFileSync(path.join(work,asset)));
   }
   throw fail(405,'Недопустимый метод');
  }
  if(p==='/api/operations'&&req.method==='GET'){
   const legacy=all('SELECT * FROM ops ORDER BY created DESC LIMIT 100').map(opView);
   const author=all('SELECT id,status,created FROM author_submissions ORDER BY created DESC LIMIT 100').map(o=>({...o,author:true,status:!activeAuthor&&['checking','submitting'].includes(o.status)?'unknown':o.status}));
   return respond(res,200,[...legacy,...author].sort((a,b)=>b.created.localeCompare(a.created)).slice(0,100))
  }
  if(p==='/api/test-client'&&req.method==='GET'){
    const m=verifyManifest(),catalog=decode(git('show',m.ref+':data.json'));
    return respond(res,200,{manifest:m,catalog,choices:Object.fromEntries(catalog.map(r=>[r.id,existingGroups(r)])),testOnly:true})
  }
  if(p==='/api/test-client/catalog'&&req.method==='GET'){
    const m=verifyManifest(),bytes=execFileSync('git',['-c','core.hooksPath=/dev/null','-C',work,'show',m.ref+':data.json'],{env:childEnv,maxBuffer:32*1024*1024});
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Recipe-Ref':m.ref,'X-Git-Blob':m.files['data.json'].sha});return res.end(bytes)
  }
  const photo=p.match(/^\/api\/photo\/([1-9]\d{0,3})$/);
  if(photo&&req.method==='GET'){
    const r=getRecipe(Number(photo[1])),asset=r.dishImage||r.stepGroups.flatMap(g=>g.steps).find(s=>s.image)?.image;
    if(!asset||!/^recipes\/(?:photos|images)\/[a-zA-Z0-9_/-]+\.webp$/.test(asset)||asset.includes('..'))throw fail(404,'Иллюстрация отсутствует');
    if(liveMode)return sendWebP(res,await liveImage(asset));const imagePath=path.join(work,asset);if(!fs.existsSync(imagePath))throw fail(404,'Иллюстрация отсутствует');const bytes=fs.readFileSync(imagePath);res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(bytes);
  }
  const match=p.match(/^\/api\/recipe\/([1-9]\d{0,3})(?:\/(draft|publish|history|retry))?$/);
  if(!match)throw fail(404,'Неизвестный адрес');const id=Number(match[1]),action=match[2];
  if(req.method==='GET'&&!action){const c=current(id),d=draft(id);let blocked=null;if(d){try{blocked=validatePayload(id,d.payload).blocked}catch(e){blocked=e.message}}return respond(res,200,{...c,rows:rows(c.recipe),steps:stepList(c.recipe),draft:d?{...d,blocked}:null})}
  if(req.method==='POST'&&action==='draft'){const b=await body(req);requireOwner(req);return respond(res,200,saveDraft(id,b))}
  if(req.method==='POST'&&action==='publish'){const b=await body(req);requireOwner(req);return respond(res,202,enqueue(id,b))}
  if(req.method==='GET'&&action==='history')return respond(res,200,all('SELECT * FROM ops WHERE id=? ORDER BY created DESC',id).map(o=>({...opView(o),previous:decode(o.old)})));
  if(req.method==='POST'&&action==='retry'){const b=await body(req);requireOwner(req);requirePublication();const o=q("SELECT * FROM ops WHERE key=? AND id=? AND status IN ('partial','error')",b.key,id);if(!o)throw fail(409,'Нет операции для повтора');run("UPDATE ops SET status=?,error=NULL WHERE key=?",o.status==='partial'?'recorded':'accepted',o.key);return respond(res,202,{ok:true})}
  throw fail(405,'Недопустимый метод');
}catch(e){
  // Never emit headers, URLs, credentials, request bodies or raw exception messages.
  if(!e.status)console.warn('RED01 unexpected request failure',JSON.stringify({stage,method:req.method==='GET'?'GET':req.method==='POST'?'POST':'OTHER',kind:e instanceof TypeError?'TypeError':e instanceof Error?'Error':'Unknown',code:['ERR_INVALID_URL','ENOENT','EACCES','ERR_INVALID_CHAR','ERR_HTTP_HEADERS_SENT','ERR_SQLITE_ERROR'].includes(e.code)?e.code:'OTHER'}));
  if(res.headersSent){res.destroy();return}respond(res,e.status||422,{error:e.status?e.message:'Операция отклонена',...e.extra},e.status===429&&Number.isInteger(e.extra?.retryAfter)?{'Retry-After':String(e.extra.retryAfter)}:{})}});
server.listen(Number(process.env.RED01_PORT||18789),haIngress?'0.0.0.0':'127.0.0.1',()=>console.log('RED01 isolated test server ready'));
