// Production review bridge: no direct main write, no credentials sent to the browser.
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {apply,rows,replaceRecord,existingGroups} from './core.mjs';
import {androidFields} from './compat.mjs';
import {authorReadiness,authorMarkdown,makeAuthor,emptyAuthor,validateAuthor} from './authoring.mjs';
import {iconFor} from './icons.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const API='https://api.github.com/repos/MarilenkusHA/GNOME-Recipes';
const PUBLIC='https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes';
const clone=x=>JSON.parse(JSON.stringify(x));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const requireThat=(v,m)=>{if(!v)throw Error(m)};
const shaOk=s=>typeof s==='string'&&/^[0-9a-f]{40}$/.test(s);
const allowedAsset=p=>/^recipes\/(?:photos|ingredients|images)\/[A-Za-z0-9_/-]+\.webp$/.test(p)&&!p.includes('..');
export const gitBlobSha=b=>{const bytes=Buffer.from(b);return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')};
export const recordHash=r=>createHash('sha256').update(JSON.stringify(r)).digest('hex');
export function reviewMatches(review,snapshot,status){
 if(!review||!snapshot||!status?.merged||status.sha!==review.sha||!review.asset_proof)return false;
 const record=snapshot.catalog.find(r=>r.id===review.real_id);if(!record||recordHash(record)!==review.record_hash)return false;
 const proof=JSON.parse(review.asset_proof);return Object.entries(proof).every(([p,sha])=>allowedAsset(p)&&shaOk(sha)&&snapshot.entries.get(p)===sha)
}
const stepIds=groups=>groups.map(g=>[g.title,g.alternative,g.steps.map(s=>s.id)]);
const cleanRows=rs=>rs.map(({name,quantity,group})=>({name,quantity,group}));
const pathFor=(rid,key)=>key==='dish'?'recipes/photos/'+String(rid).padStart(3,'0')+'.webp':key==='ingredients'?'recipes/ingredients/'+String(rid).padStart(3,'0')+'.webp':'recipes/images/'+String(rid).padStart(3,'0')+'/'+key+'.webp';
// Rebase author edits onto the current canonical document, not the old full record.
export function rebaseAuthor(source,doc,current){
 const base=makeAuthor(source,existingGroups(source)),latest=makeAuthor(current,existingGroups(current));
 validateAuthor(doc,base);
 const copy=v=>v===undefined?undefined:clone(v);
 const merge=(b,d,c,label)=>{
  if(equal(b,d))return copy(c);
  if(equal(b,c)||equal(d,c))return copy(d);
  if(b&&d&&c&&[b,d,c].every(x=>typeof x==='object'&&!Array.isArray(x))){
   const out={};for(const k of new Set([...Object.keys(b),...Object.keys(d),...Object.keys(c)])){
    const v=merge(b[k],d[k],c[k],label+'.'+k);if(v!==undefined)out[k]=v;
   }return out;
  }
  // Existing step IDs remain stable even when main adds or reorders steps.
  if([b,d,c].every(Array.isArray)&&[b,d,c].every(a=>a.every(x=>x&&typeof x.id==='string'))&&equal(b.map(x=>x.id),d.map(x=>x.id))){
   const byId=new Map(b.map((x,i)=>[x.id,[x,d[i]]]));
   for(const [id,[old,edit]] of byId)requireThat(c.some(x=>x.id===id)||equal(old,edit),'Шаг удалён из книги; правки сохранены: '+id);
   return c.map(x=>byId.has(x.id)?merge(...byId.get(x.id),x,label+'.'+x.id):copy(x));
  }
  if(label==='recipe.stepGroups'&&[b,d,c].every(Array.isArray)&&b.length===d.length&&b.length===c.length&&b.every((g,i)=>g.title===d[i].title&&g.title===c[i].title&&g.alternative===d[i].alternative&&g.alternative===c[i].alternative))return c.map((g,i)=>merge(b[i],d[i],g,label+'.'+i));
  throw Error('Одно и то же поле изменено в книге и черновике. Правки сохранены: '+label);
 };
 return merge(base,doc,latest,'recipe');
}
export function preparePublication({raw,doc,source,assetFor,productFor,compose}){
 const catalog=JSON.parse(raw);requireThat(Array.isArray(catalog)&&catalog.every(r=>Number.isInteger(r.id))&&new Set(catalog.map(r=>r.id)).size===catalog.length,'Неверный основной каталог');
 const existing=source!==null;
 const original=existing?catalog.find(r=>r.id===doc.id):null;
 if(existing){requireThat(original,'Рецепт удалён из основной книги; черновик сохранён.');if(!equal(source,original))doc=rebaseAuthor(source,doc,original);}
 validateAuthor(doc,existing?makeAuthor(original,existingGroups(original)):emptyAuthor(doc.id));
 const missing=authorReadiness(doc);requireThat(!missing.length,'Заполните: '+missing.join(', '));
 requireThat(/[\d].*(мин|ч)/.test(doc.meta.cookingTime),'Время приготовления должно содержать число и мин или ч');
 const id=existing?doc.id:Math.max(0,...catalog.map(r=>r.id))+1;requireThat(id>0&&id<=999,'Закончились ID, поддерживаемые текущими клиентами');
 const assets=new Map();const getUpload=key=>{const b=doc.artwork[key]&&assetFor(doc.artwork[key]);requireThat(!doc.artwork[key]||b,'Загруженное изображение недоступно: '+key);return b};
 const assign=(key,dest)=>{const b=getUpload(key);if(b)assets.set(dest,Buffer.from(b));return b?dest:null};
 let recipe;
 if(existing){
  recipe=androidFields(original);
  const oldRows=rows(original);
  requireThat(oldRows.length===doc.ingredients.length&&oldRows.every((r,i)=>r.group===doc.ingredients[i].group),'Добавление, удаление, перестановка или смена группы ингредиентов старого рецепта пока требует ручной сверки Markdown.');
  requireThat(equal(stepIds(original.stepGroups),stepIds(doc.stepGroups)),'Изменение структуры старых шагов пока требует ручной сверки Markdown.');
  const patches=[];
  for(const [i,r] of doc.ingredients.entries()){const old=oldRows[i];if(r.name!==old.name||r.quantity!==old.quantity)patches.push({kind:'row',index:old.index,oldName:old.name,oldQuantity:old.quantity,name:r.name,quantity:r.quantity})}
  const oldSteps=original.stepGroups.flatMap(g=>g.steps),newSteps=doc.stepGroups.flatMap(g=>g.steps);
  for(const [i,s] of newSteps.entries())if(s.text!==oldSteps[i].text)patches.push({kind:'step',id:s.id,oldText:oldSteps[i].text,text:s.text});
  if(patches.length)recipe=apply(recipe,patches);
  if(doc.meta.title!==original.title){const first=recipe.markdown.split('\n')[0];requireThat(first==='# '+original.title,'Заголовок Markdown требует ручной сверки');recipe.markdown='# '+doc.meta.title+recipe.markdown.slice(first.length)}
  Object.assign(recipe,doc.meta);recipe.stepGroups=clone(doc.stepGroups);
  if(doc.meta.recipeTip!==original.recipeTip){const section=/^## Совет Гнома[ \t]*\r?\n[\s\S]*?(?=^#{1,2} |(?![\s\S]))/m;const replacement=doc.meta.recipeTip.trim()?'## Совет Гнома\n\n'+doc.meta.recipeTip+'\n\n':'';if(section.test(recipe.markdown))recipe.markdown=recipe.markdown.replace(section,()=>replacement);else if(replacement)recipe.markdown=recipe.markdown.trimEnd()+'\n\n'+replacement}
  if(doc.notes.trim()){recipe.notes=[...recipe.notes,{title:'Заметки редактора',text:doc.notes}];recipe.markdown=recipe.markdown.trimEnd()+'\n\n## Заметки редактора\n\n'+doc.notes+'\n'}
 }else{
  recipe={id,...doc.meta,markdown:authorMarkdown(doc),ingredients:cleanRows(doc.ingredients),notes:doc.notes.trim()?[{title:'Заметки',text:doc.notes}]:[],stepGroups:clone(doc.stepGroups)};
  for(const g of recipe.stepGroups)for(const s of g.steps)s.id=id+s.id.slice(String(doc.id).length);
 }
 const dish=assign('dish',pathFor(id,'dish'));if(dish)recipe.dishImage=dish;
 if(!existing)requireThat(recipe.dishImage,'Загрузите фотографию блюда');
 const oldStepIds=doc.stepGroups.flatMap(g=>g.steps.map(s=>s.id)),steps=recipe.stepGroups.flatMap(g=>g.steps);
 for(const [i,s] of steps.entries()){const dest=assign(oldStepIds[i],pathFor(id,s.id));if(dest)s.image=dest;if(!existing)requireThat(s.image,'Загрузите иллюстрацию шага: '+s.title)}
 // A content-addressed image is scoped to the real recipe ID and uses the existing sync path family.
 for(const row of doc.ingredients){
  const matches=recipe.ingredients.filter(r=>r.name===row.name&&r.quantity===row.quantity&&r.group===row.group);
  if(matches.length!==1){requireThat(!row.image,'Неоднозначная привязка фото: '+row.name);continue}
  const target=matches[0];
  if(!row.image){delete target.image;continue}
  if(row.image==='canonical:'+target.image)continue;
  const bytes=productFor(row.image);requireThat(bytes,'Недоступна фотография: '+row.name);
  const buffer=Buffer.from(bytes),digest=createHash('sha256').update(buffer).digest('hex'),dest=pathFor(id,'ingredient-'+digest);
  target.image=dest;assets.set(dest,buffer)
 }
 // Legacy collage stays intact when present. New recipes need only a dish and their step illustrations.
 if(doc.artwork.ingredients){const dest=assign('ingredients',pathFor(id,'ingredients'));if(dest)recipe.ingredientImage=dest}
 requireThat(Array.isArray(recipe.ingredients)&&Array.isArray(recipe.notes),'Структурированные ингредиенты и заметки обязательны');
 const output=existing?replaceRecord(raw,id,recipe):raw.slice(0,raw.lastIndexOf(']')).trimEnd()+(catalog.length?',':'')+'\n  '+JSON.stringify(recipe,null,2).split('\n').join('\n  ')+'\n]\n';
 const after=JSON.parse(output);requireThat(after.filter(r=>r.id===id).length===1&&catalog.every(r=>r.id===id||equal(after.find(a=>a.id===r.id),r)),'Посторонние рецепты изменены');
 requireThat(output!==raw||assets.size,'Нет изменений для публикации');
 return {id,recipe,raw:output,assets};
}
export function composeProductCollage(parts){
 const dir=mkdtempSync(path.join(tmpdir(),'red01-collage-'));
 try{
  for(const [i,p] of parts.entries())writeFileSync(path.join(dir,i+'.webp'),p.bytes);
  const script="from PIL import Image,ImageOps\nimport sys,math,pathlib\np=pathlib.Path(sys.argv[1]); n=int(sys.argv[2]); cols=min(5,max(1,math.ceil(math.sqrt(n)))); rows=math.ceil(n/cols); cell=min(220,1800//max(rows,cols)); out=Image.new('RGB',(cols*cell,rows*cell),(248,243,231))\nfor i in range(n):\n im=Image.open(p/(str(i)+'.webp')); assert im.width*im.height<=20000000; im.thumbnail((cell-16,cell-16)); im=im.convert('RGBA'); out.paste(im,((i%cols)*cell+(cell-im.width)//2,(i//cols)*cell+(cell-im.height)//2),im)\nout.save(p/'out.webp','WEBP',quality=90)\n";
  execFileSync('python3',['-c',script,dir,String(parts.length)],{timeout:15000,stdio:'pipe'});return readFileSync(path.join(dir,'out.webp'));
 }finally{rmSync(dir,{recursive:true,force:true})}
}
export function makeGitHub({token='',fetcher=fetch}={}){
 async function request(endpoint,method='GET',body){
  const res=await fetcher(API+endpoint,{method,headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'GNOME-CHEF-EDITOR',...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(25000)});
  if(!res.ok)throw Object.assign(Error('GitHub: HTTP '+res.status+'; проверьте доступ и состояние репозитория'),{status:res.status});
  return res.json()
 }
 const head=async()=>{const r=await request('/git/ref/heads/main');requireThat(shaOk(r.object?.sha),'Неверный HEAD основной книги');return r.object.sha};
 async function readAt(ref,p,expected,limit=4*1024*1024){
  requireThat(shaOk(ref)&&(p==='data.json'||p==='recipes/validate.py'||p==='recipes/editor-contract.json'||allowedAsset(p)),'Недопустимый путь чтения');
  const res=await fetcher(PUBLIC+'/'+ref+'/'+p,{redirect:'error',signal:AbortSignal.timeout(25000)});
  requireThat(res.ok,'Не удалось прочитать файл основной книги: '+p);const len=Number(res.headers.get('content-length'));requireThat(!len||len<=limit,'Файл превышает лимит');
  const bytes=Buffer.from(await res.arrayBuffer());requireThat(bytes.length<=limit&&(!expected||gitBlobSha(bytes)===expected),'Файл основной книги не совпадает с Git SHA: '+p);return bytes
 }
 async function snapshot(){
  const ref=await head(),commit=await request('/git/commits/'+ref);requireThat(shaOk(commit.tree?.sha),'Неверное дерево основной книги');
  const tree=await request('/git/trees/'+commit.tree.sha+'?recursive=1');requireThat(!tree.truncated&&Array.isArray(tree.tree),'Неполное дерево основной книги');
  const entries=new Map(tree.tree.filter(x=>x.type==='blob').map(x=>[x.path,x.sha]));requireThat(entries.has('data.json'),'Нет каталога');
  const raw=(await readAt(ref,'data.json',entries.get('data.json'))).toString('utf8'),catalog=JSON.parse(raw);requireThat(Array.isArray(catalog)&&catalog.every(r=>Number.isInteger(r.id)),'Неверная книга GitHub');
  return {ref,tree:commit.tree.sha,entries,raw,catalog}
 }
 async function submit(snap,candidate,branch){
  requireThat(token&&/^editor-review\/recipe-[0-9]+-[0-9a-f]{24}$/.test(branch),'Публикация не настроена');
  const previous=await request('/pulls?state=open&head=MarilenkusHA%3A'+encodeURIComponent(branch)+'&base=main');
  requireThat(await head()===snap.ref,'Основная книга изменилась во время проверки; повторите с новой версией');
  const entries=[{path:'data.json',mode:'100644',type:'blob',content:candidate.raw}];
  for(const [p,bytes] of candidate.assets){requireThat(allowedAsset(p),'Недопустимый путь записи');const blob=await request('/git/blobs','POST',{content:bytes.toString('base64'),encoding:'base64'});requireThat(blob.sha===gitBlobSha(bytes),'GitHub вернул другой blob');entries.push({path:p,mode:'100644',type:'blob',sha:blob.sha})}
  const tree=await request('/git/trees','POST',{base_tree:snap.tree,tree:entries});requireThat(shaOk(tree.sha),'Неверное дерево публикации');
  if(previous.length){const p=previous[0],c=await request('/git/commits/'+p.head.sha);requireThat(c.tree.sha===tree.sha&&c.parents.length===1&&c.parents[0].sha===snap.ref,'Предыдущий Pull Request имеет другую базу или содержимое; необходима сверка');return {number:p.number,url:p.html_url,sha:p.head.sha}}
  let existing;try{existing=await request('/git/ref/heads/'+branch)}catch(e){if(e.status!==404)throw e}
  let sha;if(existing){const c=await request('/git/commits/'+existing.object.sha);requireThat(c.tree.sha===tree.sha&&c.parents.length===1&&c.parents[0].sha===snap.ref,'Ветка публикации уже содержит другие изменения');sha=existing.object.sha}
  else{const c=await request('/git/commits','POST',{message:'GNOME CHEF: recipe '+candidate.id,tree:tree.sha,parents:[snap.ref]});sha=c.sha;requireThat(shaOk(sha),'Неверный коммит');requireThat(await head()===snap.ref,'Основная книга изменилась во время проверки');await request('/git/refs','POST',{ref:'refs/heads/'+branch,sha})}
  const pr=await request('/pulls','POST',{title:'GNOME CHEF — рецепт '+candidate.id+': '+candidate.recipe.title,head:branch,base:'main',body:'Подготовлено GNOME CHEF EDITOR. Проверьте изменения и CI перед слиянием. Основная книга не изменена автоматически.'});requireThat(Number.isInteger(pr.number)&&pr.head?.sha===sha,'Не удалось подтвердить Pull Request');return {number:pr.number,url:pr.html_url,sha}
 }
 async function pull(number){requireThat(Number.isInteger(number)&&number>0,'Неверный номер Pull Request');const p=await request('/pulls/'+number);return {state:p.state,merged:p.merged===true,sha:p.head.sha}}
 async function publish(snap,candidate){
  requireThat(token,'Публикация не настроена');
  requireThat(await head()===snap.ref,'Основная книга обновилась; повторите публикацию');
  const entries=[{path:'data.json',mode:'100644',type:'blob',content:candidate.raw}];
  for(const [p,bytes] of candidate.assets){requireThat(allowedAsset(p),'Недопустимый путь записи');const blob=await request('/git/blobs','POST',{content:bytes.toString('base64'),encoding:'base64'});requireThat(blob.sha===gitBlobSha(bytes),'GitHub вернул другой blob');entries.push({path:p,mode:'100644',type:'blob',sha:blob.sha})}
  const tree=await request('/git/trees','POST',{base_tree:snap.tree,tree:entries});requireThat(shaOk(tree.sha),'Неверное дерево публикации');
  const c=await request('/git/commits','POST',{message:'GNOME CHEF: recipe '+candidate.id,tree:tree.sha,parents:[snap.ref]});requireThat(shaOk(c.sha),'Неверный коммит');
  // Never force: an intervening main update rejects this sibling commit.
  requireThat(await head()===snap.ref,'Основная книга обновилась; повторите публикацию');
  const result=await request('/git/refs/heads/main','PATCH',{sha:c.sha,force:false});requireThat(result.object?.sha===c.sha,'GitHub не подтвердил публикацию');
  return {sha:c.sha,url:'https://github.com/MarilenkusHA/GNOME-Recipes/commit/'+c.sha};
 }
 return {head,readAt,snapshot,submit,pull,publish}
}
export async function validateProduction(snap,candidate,github,localRoot){
 const dir=mkdtempSync(path.join(tmpdir(),'red01-publish-'));
 const put=(p,b)=>{mkdirSync(path.dirname(path.join(dir,p)),{recursive:true});writeFileSync(path.join(dir,p),b)};
 try{
  const validator=readFileSync(path.join(root,'recipes/validate.py'));requireThat(snap.entries.get('recipes/validate.py')===gitBlobSha(validator),'Валидатор основной книги изменился; сначала обновите редактор');
  put('recipes/validate.py',validator);put('data.json',candidate.raw);
  const needed=new Set();for(const r of JSON.parse(candidate.raw)){if(r.id>10)needed.add(r.dishImage);if(r.ingredientImage)needed.add(r.ingredientImage);for(const item of r.ingredients??[])if(item.image)needed.add(item.image);for(const g of r.stepGroups)for(const s of g.steps)if(s.image)needed.add(s.image)}
  for(const p of needed){requireThat(typeof p==='string'&&allowedAsset(p),'Отсутствует обязательная иллюстрация');let bytes=candidate.assets.get(p);if(!bytes){const local=path.join(localRoot,p),sha=snap.entries.get(p);requireThat(sha,'Отсутствует файл основной книги: '+p);if(existsSync(local)){const b=readFileSync(local);if(gitBlobSha(b)===sha)bytes=b}if(!bytes)bytes=await github.readAt(snap.ref,p,sha)}put(p,bytes)}
  for(const [p,b] of candidate.assets){put(p,b);requireThat(b.length<=2*1024*1024,'Изображение больше 2 МБ')}
  if(candidate.assets.size)execFileSync('python3',['-c',"from PIL import Image\nimport sys\nfor p in sys.argv[1:]:\n im=Image.open(p); assert im.format=='WEBP' and im.width>0 and im.height>0 and im.width*im.height<=20000000; im.verify()",...[...candidate.assets.keys()].map(p=>path.join(dir,p))],{timeout:20000,stdio:'pipe'});
  execFileSync('python3',[path.join(dir,'recipes/validate.py')],{cwd:dir,timeout:20000,stdio:'pipe'});
 }catch(e){if(e.stderr)throw Error('Проверка каталога или WebP не пройдена: '+String(e.stderr).slice(0,1000));throw e}finally{rmSync(dir,{recursive:true,force:true})}
}
