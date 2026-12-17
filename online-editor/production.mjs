import {photoAlias,bookIcons,validateIngredientChoices} from './choice-validator.mjs';
// Production review bridge: no direct main write, no credentials sent to the browser.
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {apply,rows,replaceRecord,existingGroups} from './core.mjs';
import {androidFields} from './compat.mjs';
import {questionFields,isOptionalIngredient,authorReadiness,authorMarkdown,authorIngredientMarkdown,authorChoiceGroups,canEditAuthorIngredients,migrateAuthorChoices,makeAuthor,emptyAuthor,validateAuthor} from './authoring.mjs';
import {iconFor} from './icons.mjs';
import {repairArtwork} from './artwork-repair.mjs';
import {describeAuthorChanges} from './status.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const API='https://api.github.com/repos/MarilenkusHA/GNOME-Recipes';
const PUBLIC='https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes';
const clone=x=>JSON.parse(JSON.stringify(x));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const requireThat=(v,m)=>{if(!v)throw Error(m)};
const shaOk=s=>typeof s==='string'&&/^[0-9a-f]{40}$/.test(s);
const allowedAsset=p=>/^recipes\/(?:photos|ingredients|images|product-icons)\/[A-Za-z0-9_/-]+\.webp$/.test(p)&&!p.includes('..');
export const gitBlobSha=b=>{const bytes=Buffer.from(b);return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')};
export const recordHash=r=>createHash('sha256').update(JSON.stringify(r)).digest('hex');
export function hasPublicationChanges(snap,candidate){
 if(candidate.raw!==snap.raw)return true;
 for(const [p,content] of candidate.textFiles??[])if(snap.entries.get(p)!==gitBlobSha(Buffer.from(content)))return true;
 for(const [p,bytes] of candidate.assets??[])if(snap.entries.get(p)!==gitBlobSha(bytes))return true;
 return false;
}
export function reviewMatches(review,snapshot,status){
 if(!review||!snapshot||!status?.merged||!shaOk(review.sha)||(status.sha!==review.sha&&status.verifiedAncestor!==review.sha)||!review.asset_proof)return false;
 const record=snapshot.catalog.find(r=>r.id===review.real_id);if(!record||recordHash(record)!==review.record_hash)return false;
 const proof=JSON.parse(review.asset_proof);return Object.entries(proof).every(([p,sha])=>allowedAsset(p)&&shaOk(sha)&&snapshot.entries.get(p)===sha)
}
const stepIds=groups=>groups.map(g=>[g.title,g.alternative,g.steps.map(s=>s.id)]);
const cleanRows=rs=>rs.map(({name,quantity,group})=>({name,quantity,group}));
const pathFor=(rid,key)=>key==='dish'?'recipes/photos/'+String(rid).padStart(3,'0')+'.webp':key==='ingredients'?'recipes/ingredients/'+String(rid).padStart(3,'0')+'.webp':'recipes/images/'+String(rid).padStart(3,'0')+'/'+key+'.webp';
// Three-way merge for the entire author document. Explicit edits win true
// scalar conflicts; untouched data comes from the current book. Array identity
// is stable step ID where available, otherwise unique semantic key.
export function mergeAuthorValue(base,edit,current,label='recipe'){
 const copy=v=>v===undefined?undefined:clone(v);
 if(equal(base,edit))return copy(current);
 if(equal(base,current)||equal(edit,current))return copy(edit);
 if([base,edit,current].every(v=>v&&typeof v==='object'&&!Array.isArray(v))){
  const out={};for(const k of new Set([...Object.keys(base),...Object.keys(edit),...Object.keys(current)])){
   const v=mergeAuthorValue(base[k],edit[k],current[k],label+'.'+k);if(v!==undefined)out[k]=v;
  }return out;
 }
 if([base,edit,current].every(Array.isArray)){
  const key=x=>x?.id?'id:'+x.id:label.endsWith('.ingredients')?'ingredient:'+x.group+'|'+x.name:label.endsWith('.stepGroups')?'group:'+x.title+'|'+x.alternative:label.endsWith('.timers')?'timer:'+x.label:label.endsWith('.advice')?'advice:'+x.type+'|'+x.text:null;
  // Match exact identity first, then a single unmatched item as a rename/edit.
  const identify=(list,side)=>{
   const ids=list.map(key),old=base.map(key),unique=ids.every(Boolean)&&old.every(Boolean)&&new Set(ids).size===ids.length&&new Set(old).size===old.length;
   if(!unique)return null;
   const missing=old.filter(k=>!ids.includes(k)),added=ids.filter(k=>!old.includes(k));
   if(missing.length===1&&added.length===1&&list.length===base.length)ids[ids.indexOf(added[0])]=missing[0];
   return ids;
  };
  const bi=base.map(key),di=identify(edit,'draft'),ci=identify(current,'main');
  if(di&&ci){
   const bm=new Map(bi.map((k,i)=>[k,base[i]])),dm=new Map(di.map((k,i)=>[k,edit[i]])),cm=new Map(ci.map((k,i)=>[k,current[i]]));
   const draftOrderChanged=!equal(di,bi),order=draftOrderChanged?[...di,...ci.filter(k=>!di.includes(k)&&!bm.has(k))]:ci;
   return order.flatMap(k=>{
    if(bm.has(k)&&!dm.has(k))return []; // explicit deletion
    if(!cm.has(k)&&bm.has(k)&&equal(bm.get(k),dm.get(k)))return [];
    const v=mergeAuthorValue(bm.get(k),dm.get(k),cm.get(k),label+'.'+k);return v===undefined?[]:[v];
   });
  }
  // Old drafts have no row IDs. Equal-length lists can be merged by position
  // only when there is no evidence of a move (exact item at a different index).
  if(base.length===edit.length&&base.length===current.length&&[edit,current].every(list=>list.every((v,i)=>!base.some((o,j)=>j!==i&&equal(o,v)&&!equal(base[i],v)))))return base.map((v,i)=>mergeAuthorValue(v,edit[i],current[i],label+'.'+i));
  // Ambiguous structural collision: keep the user's explicit list, never
  // guess identities. The old draft and Git history remain recoverable.
  return copy(edit);
 }
 return copy(edit);
}
export function rebaseAuthor(source,doc,current){
 const base=makeAuthor(source,existingGroups(source)),latest=makeAuthor(current,existingGroups(current));
 validateAuthor(doc,base,source);
 const merged=mergeAuthorValue(base,doc,latest);
 merged.legacyLocked=latest.legacyLocked;
 return merged;
}
function choiceRows(doc,prior=[]){
 const groups=authorChoiceGroups(doc),seen=new Set(),out=[];
 for(const r of doc.ingredients){
  if(!r.choiceGroup){out.push({...prior.find(x=>x.name===r.name&&x.group===r.group)??{},name:r.name,quantity:r.quantity,group:r.group});continue}
  if(seen.has(r.choiceGroup))continue;seen.add(r.choiceGroup);
  const options=groups.get(r.choiceGroup),name=options.map(x=>x.name).join(' или ');
  const original=prior.find(x=>x.choiceGroupId===r.choiceGroup||x.name.toLocaleLowerCase('ru')===name.toLocaleLowerCase('ru')&&/\(один вариант\)/iu.test(x.quantity));
  const quantity=original&&options.every(x=>original.choiceOptions?.some(o=>o.name===x.name&&o.quantity===x.quantity))?original.quantity:options[0].quantity+' (один вариант)';
  out.push({name,quantity,group:r.group,choiceGroupId:r.choiceGroup,choiceOptions:options.map(x=>({name:x.name,quantity:x.quantity}))})
 }
 return out
}
// Keep structured options out of the base list, including when a user
// switches a regular row to optional or turns it into an alternative.
function writeChoiceRows(recipe,doc,icons,attach){
 const prior=recipe.ingredientChoices.groups,groups=new Map(),base=[];
 const norm=s=>s.trim().toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ');
 for(const row of doc.ingredients){
  if(!row.choiceGroup&&!isOptionalIngredient(row)){base.push(row);continue}
  // Reuse identities after a round trip through required mode.
  const matches=o=>row.optionId?o.id===row.optionId:o.name===row.name&&o.group===row.group;
  const previous=prior.find(g=>g.options.some(matches));
  let option=previous?.options.find(matches);
  if(!option){
   const name=row.name.replace(/\s*\(по желанию\)$/iu,'').trim();
   const keys=[...(icons??[])].filter(([,names])=>[...names].some(n=>norm(n)===norm(name)));
   requireThat(row.image||keys.length===1,'Для «'+name+'» нужна однозначная иконка из справочника книги.');
   const iconKey=keys[0]?.[0],key=createHash('sha256').update(norm(name)).digest('hex').slice(0,20);
   option={id:'opt_'+key,productId:'product_'+key,iconKey,name,shopping:true};
  }
  option=attach(row,option);
  const id=row.choiceGroup||(previous?.mode==='optional'?previous.id:'extra_'+option.id.slice(-40));
  if(!groups.has(id))groups.set(id,{id,mode:row.choiceGroup?'one':'optional',default:null,options:[]});
  groups.get(id).options.push({...option,quantity:row.quantity,group:row.group});
 }
 for(const g of groups.values())if(g.mode==='one'){
  const old=prior.find(x=>x.id===g.id)?.default;
  g.default=g.options.some(o=>o.id===old)?old:g.options[0].id;
 }
 recipe.ingredients=choiceRows({...doc,ingredients:base},recipe.ingredients);
 if(groups.size)recipe.ingredientChoices.groups=[...groups.values()];
 else delete recipe.ingredientChoices;
 if(groups.size)validateIngredientChoices(recipe,icons);

}
function replaceIngredientSection(recipe,doc){
 const list=rows(recipe),lines=recipe.markdown.split('\n');requireThat(list.length,'Нет исходного списка ингредиентов');
 let start=list[0].index;while(start>0&&!/^#{1,6}\s/.test(lines[start]))start--;
 requireThat(/^#{1,6}\s/.test(lines[start]),'Не найден заголовок ингредиентов');
 const end=list.at(-1).index+1,indices=new Set(list.map(r=>r.index));
 for(let i=start;i<end;i++)requireThat(indices.has(i)||/^\s*$|^#{1,6}\s|^\|/.test(lines[i]),'Неоднозначная область ингредиентов: изменения не опубликованы');
 return [...lines.slice(0,start),...authorIngredientMarkdown(doc).trimEnd().split('\n'),...lines.slice(end)].join('\n')
}
export function preparePublication({raw,doc,source,legacyPatch,choiceIcons,assetFor,productFor,compose}){
 const catalog=JSON.parse(raw);requireThat(Array.isArray(catalog)&&catalog.every(r=>Number.isInteger(r.id))&&new Set(catalog.map(r=>r.id)).size===catalog.length,'Неверный основной каталог');
 const existing=source!==null;
 const published=existing?catalog.find(r=>r.id===doc.id):null;
 // Replay the validated legacy edits against the current book before locking
 // conditional rows in the full form. Compare changes against the unedited book.
 const original=legacyPatch?apply(published,legacyPatch):published;
 if(legacyPatch)requireThat(equal(source,original),'Исходная версия прежнего черновика изменилась');
 if(existing){requireThat(original,'Рецепт удалён из основной книги; черновик сохранён.');doc=migrateAuthorChoices(clone(doc),source);if(!equal(source,original))doc=rebaseAuthor(source,doc,original);}
 validateAuthor(doc,existing?makeAuthor(original,existingGroups(original)):emptyAuthor(doc.id),original);
 if(existing){const baseline=makeAuthor(published,existingGroups(published)),assetsBaseline={dishImage:original.dishImage??null,ingredientImage:original.ingredientImage??null};const changes=describeAuthorChanges({...baseline,publishedAssets:assetsBaseline},{...doc,publishedAssets:assetsBaseline});requireThat(changes.changed,'Нет изменений: рецепт уже совпадает с опубликованной версией.');}
 // The old category remains readable in saved drafts, but newly published records use the canonical name.
 if(doc.meta.category==='Домашняя выпечка')doc={...doc,meta:{...doc.meta,category:'Выпечка'}};
 const missing=authorReadiness(doc);requireThat(!missing.length,'Заполните: '+missing.join(', '));
 requireThat(/[\d].*(мин|ч)/.test(doc.meta.cookingTime),'Время приготовления должно содержать число и мин или ч');
 const id=existing?doc.id:Math.max(0,...catalog.map(r=>r.id))+1;requireThat(id>0&&id<=999,'Закончились ID, поддерживаемые текущими клиентами');
 const textFiles=new Map(),icons=new Map(choiceIcons);
 const attach=(row,option)=>{
  if(!row.image||row.image==='canonical:recipes/product-icons/'+option.iconKey+'.webp')return option;
  const bytes=productFor(row.image);requireThat(bytes,'Недоступна фотография: '+row.name);
  const buffer=Buffer.from(bytes),alias=photoAlias(id,option.name);
  const iconKey='photo_'+createHash('sha256').update(alias).update('\0').update(buffer).digest('hex').slice(0,48);
  assets.set('recipes/product-icons/'+iconKey+'.webp',buffer);
  icons.set(iconKey,new Set([alias]));
  return {...option,iconKey};
 };
 const assets=new Map();const getUpload=key=>{const b=doc.artwork[key]&&assetFor(doc.artwork[key]);requireThat(!doc.artwork[key]||b,'Загруженное изображение недоступно: '+key);return b};
 const assign=(key,dest)=>{const b=getUpload(key);if(b)assets.set(dest,Buffer.from(b));return b?dest:null};
 let recipe;
 if(existing){
  recipe=androidFields(original);
  const oldRows=rows(original),oldDoc=makeAuthor(original,existingGroups(original));
  const rowShape=oldRows.length===doc.ingredients.length&&oldRows.every((r,i)=>r.group===doc.ingredients[i].group);
  const stepShape=equal(stepIds(original.stepGroups),stepIds(doc.stepGroups));
  const rowContent=x=>x.map(({name,quantity,group})=>({name,quantity,group}));
  const rowChanged=!equal(rowContent(oldDoc.ingredients),rowContent(doc.ingredients));
  const grouped=authorChoiceGroups(oldDoc).size||authorChoiceGroups(doc).size;
  const choiceChanged=!!grouped&&!equal(oldDoc.ingredients,doc.ingredients);
  const stepChanged=!equal(oldDoc.stepGroups.map(g=>g.steps.map(s=>s.text)),doc.stepGroups.map(g=>g.steps.map(s=>s.text)));
  // Patch existing mirrors when possible; if structure changes, regenerate
  // the canonical Markdown from the editor document while retaining notes.
  const patches=[];
  // Compare editor values with editor values. A legacy Markdown suffix
  // hidden by makeAuthor is not a request to rename an ingredient.
  if(rowShape&&rowChanged)for(const [i,r] of doc.ingredients.entries()){const old=oldRows[i],before=oldDoc.ingredients[i];if(r.name!==before.name||r.quantity!==before.quantity)patches.push({kind:'row',index:old.index,oldName:old.name,oldQuantity:old.quantity,name:r.name,quantity:r.quantity})}
  if(stepShape){const oldSteps=original.stepGroups.flatMap(g=>g.steps),newSteps=doc.stepGroups.flatMap(g=>g.steps);for(const [i,s] of newSteps.entries())if(s.text!==oldSteps[i].text)patches.push({kind:'step',id:s.id,oldText:oldSteps[i].text,text:s.text})}
  const rowOrderChanged=rowShape&&rowChanged&&doc.ingredients.some((r,i)=>oldDoc.ingredients.some((o,j)=>j!==i&&o.name===r.name&&o.group===r.group&&oldDoc.ingredients[i].name!==r.name));
  let rebuild=!rowShape||!stepShape||rowOrderChanged||choiceChanged;
  const withoutPhotos=rows=>rows.map(({image,...rest})=>rest);
  if(original.ingredientChoices&&equal(withoutPhotos(oldDoc.ingredients),withoutPhotos(doc.ingredients))&&!equal(oldDoc.ingredients,doc.ingredients)){
   for(const g of recipe.ingredientChoices.groups)g.options=g.options.map(o=>{
    const row=doc.ingredients.find(r=>r.optionId===o.id);
    return row?attach(row,o):o;
   });
   validateIngredientChoices(recipe,icons);
  }
  else if(original.ingredientChoices&&canEditAuthorIngredients(oldDoc,original)&&!equal(oldDoc.ingredients,doc.ingredients)){
   writeChoiceRows(recipe,doc,icons,attach);
   recipe.markdown=replaceIngredientSection(recipe,doc);
   rebuild=false;patches.length=0;
  }
  else if(choiceChanged&&stepShape&&!stepChanged){recipe.ingredients=choiceRows(doc,recipe.ingredients);recipe.markdown=replaceIngredientSection(recipe,doc);rebuild=false;patches.length=0;}
  if(!rebuild&&patches.length){try{recipe=apply(recipe,patches)}catch(e){if(doc.legacyLocked)throw e;rebuild=true}}
  if(rebuild){
   requireThat(!doc.legacyLocked||canEditAuthorIngredients(oldDoc),'Связанные варианты требуют совместимого формата');
   // Retain structured metadata for matching rows rather than regenerating IDs.
   if(grouped){recipe.ingredients=choiceRows(doc,recipe.ingredients)}else if(rowChanged){
    const prior=recipe.ingredients,used=new Set();
    recipe.ingredients=doc.ingredients.map((r,i)=>{
     let j=prior.findIndex((x,k)=>!used.has(k)&&x.name===r.name&&x.group===r.group&&x.quantity===r.quantity);
     if(j<0)j=prior.findIndex((x,k)=>!used.has(k)&&x.name===r.name&&x.group===r.group);
     if(j>=0)used.add(j);
     return {...(j>=0?prior[j]:{}),name:r.name,quantity:r.quantity,group:r.group};
    });
   }
   const retainedNotes=recipe.notes.map(n=>'## '+(n.title||'Заметки')+'\n\n'+n.text).join('\n\n');
   recipe.markdown=authorMarkdown({...doc,notes:''})+(retainedNotes?'\n'+retainedNotes+'\n':'');
  }
  if(!rebuild&&doc.meta.title!==original.title){const first=recipe.markdown.split('\n')[0];requireThat(first==='# '+original.title,'Заголовок Markdown требует ручной сверки');recipe.markdown='# '+doc.meta.title+recipe.markdown.slice(first.length)}
  Object.assign(recipe,doc.meta);recipe.stepGroups=clone(doc.stepGroups);
  if(!rebuild&&doc.meta.recipeTip!==original.recipeTip){const section=/^## Совет Гнома[ \t]*\r?\n[\s\S]*?(?=^#{1,2} |(?![\s\S]))/m;const replacement=doc.meta.recipeTip.trim()?'## Совет Гнома\n\n'+doc.meta.recipeTip+'\n\n':'';if(section.test(recipe.markdown))recipe.markdown=recipe.markdown.replace(section,()=>replacement);else if(replacement)recipe.markdown=recipe.markdown.trimEnd()+'\n\n'+replacement}
  if(doc.notes.trim()){recipe.notes=[...recipe.notes,{title:'Заметки редактора',text:doc.notes}];recipe.markdown=recipe.markdown.trimEnd()+'\n\n## Заметки редактора\n\n'+doc.notes+'\n'}
 }else{
  recipe={id,...doc.meta,markdown:authorMarkdown(doc),ingredients:authorChoiceGroups(doc).size?choiceRows(doc):cleanRows(doc.ingredients),notes:doc.notes.trim()?[{title:'Заметки',text:doc.notes}]:[],stepGroups:clone(doc.stepGroups)};
  for(const g of recipe.stepGroups)for(const s of g.steps)s.id=id+s.id.slice(String(doc.id).length);
 }
 for(const key of questionFields){
  const value=doc.meta[key]?.trim();
  if(value)recipe[key]=value;
  else if(Object.hasOwn(doc.meta,key))delete recipe[key];
 }
 const dish=assign('dish',pathFor(id,'dish'));if(dish)recipe.dishImage=dish;
 if(!existing)requireThat(recipe.dishImage,'Загрузите фотографию блюда');
 const oldStepIds=doc.stepGroups.flatMap(g=>g.steps.map(s=>s.id)),steps=recipe.stepGroups.flatMap(g=>g.steps);
 for(const [i,s] of steps.entries()){const dest=assign(oldStepIds[i],pathFor(id,s.id));if(dest)s.image=dest;if(!existing||!original.stepGroups.some(g=>g.steps.some(o=>o.id===s.id)))requireThat(s.image,'Загрузите иллюстрацию шага: '+s.title)}
 // A content-addressed image is scoped to the real recipe ID and uses the existing sync path family.
 for(const row of doc.ingredients){
  if(original?.ingredientChoices&&(row.choiceGroup||isOptionalIngredient(row)))continue;
  const matches=row.choiceGroup?recipe.ingredients.filter(r=>r.choiceGroupId===row.choiceGroup).flatMap(r=>r.choiceOptions??[]).filter(r=>r.name===row.name&&r.quantity===row.quantity):recipe.ingredients.filter(r=>r.name===row.name&&r.quantity===row.quantity&&r.group===row.group);
  if(matches.length!==1){requireThat(!row.image,'Неоднозначная привязка фото: '+row.name);continue}
  const target=matches[0];
  if(!row.image){delete target.image;continue}
  if(row.image==='canonical:'+target.image)continue;
  if(row.image.startsWith('canonical:')){const originalPath=row.image.slice(10);if(originalPath.startsWith('recipes/images/'+String(id).padStart(3,'0')+'/ingredient-')){target.image=originalPath;continue}}
  const bytes=productFor(row.image);requireThat(bytes,'Недоступна фотография: '+row.name);
  const buffer=Buffer.from(bytes),digest=createHash('sha256').update(buffer).digest('hex'),dest=pathFor(id,'ingredient-'+digest);
  target.image=dest;assets.set(dest,buffer)
 }
 // Legacy collage stays intact when present. New recipes need only a dish and their step illustrations.
 if(doc.artwork.ingredients){const dest=assign('ingredients',pathFor(id,'ingredients'));if(dest)recipe.ingredientImage=dest}
 const quotaRepairs=repairArtwork(original,recipe,assets);
 requireThat(Array.isArray(recipe.ingredients)&&Array.isArray(recipe.notes),'Структурированные ингредиенты и заметки обязательны');
 const output=existing?replaceRecord(raw,id,recipe):raw.slice(0,raw.lastIndexOf(']')).trimEnd()+(catalog.length?',':'')+'\n  '+JSON.stringify(recipe,null,2).split('\n').join('\n  ')+'\n]\n';
 const after=JSON.parse(output);requireThat(after.filter(r=>r.id===id).length===1&&catalog.every(r=>r.id===id||equal(after.find(a=>a.id===r.id),r)),'Посторонние рецепты изменены');
 requireThat(output!==raw||assets.size,'Нет изменений для публикации');
 if(icons.size>choiceIcons?.size){
  const index=choiceIcons.indexRaw?JSON.parse(choiceIcons.indexRaw):Object.fromEntries([...choiceIcons].map(([k,v])=>[k,[...v]]));
  for(const [k,v] of icons)if(!choiceIcons.has(k))index[k]=[...v];
  textFiles.set('recipes/product-icons/index.json',JSON.stringify(index,null,2)+'\n');
 }
 return {id,recipe,raw:output,assets,textFiles,quotaRepairs};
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
  requireThat(shaOk(ref)&&(p==='data.json'||p==='recipes/validate.py'||p==='recipes/editor-contract.json'||p==='recipes/product-icons/index.json'||allowedAsset(p)),'Недопустимый путь чтения');
  const res=await fetcher(PUBLIC+'/'+ref+'/'+p,{redirect:'error',signal:AbortSignal.timeout(25000)});
  requireThat(res.ok,'Не удалось прочитать файл основной книги: '+p);const len=Number(res.headers.get('content-length'));requireThat(!len||len<=limit,'Файл превышает лимит');
  const bytes=Buffer.from(await res.arrayBuffer());requireThat(bytes.length<=limit&&(!expected||gitBlobSha(bytes)===expected),'Файл основной книги не совпадает с Git SHA: '+p);return bytes
 }
 async function snapshotAt(ref){
  requireThat(shaOk(ref),'Неверный ref');const commit=await request('/git/commits/'+ref);requireThat(shaOk(commit.tree?.sha),'Неверное дерево основной книги');
  const tree=await request('/git/trees/'+commit.tree.sha+'?recursive=1');requireThat(!tree.truncated&&Array.isArray(tree.tree),'Неполное дерево основной книги');
  const entries=new Map(tree.tree.filter(x=>x.type==='blob').map(x=>[x.path,x.sha]));requireThat(entries.has('data.json'),'Нет каталога');
  const raw=(await readAt(ref,'data.json',entries.get('data.json'))).toString('utf8'),catalog=JSON.parse(raw);requireThat(Array.isArray(catalog)&&catalog.every(r=>Number.isInteger(r.id)),'Неверная книга GitHub');
  return {ref,tree:commit.tree.sha,parents:commit.parents.map(x=>x.sha),entries,raw,catalog}
 }
 async function snapshot(){return snapshotAt(await head())}
 async function agentRefs(){
  const refs=await request('/git/matching-refs/heads/recipe/agent-');
  requireThat(Array.isArray(refs),'Неверный список черновиков');
  return refs.filter(r=>/^refs\/heads\/recipe\/agent-\d{3}-[a-z0-9][a-z0-9-]{0,80}$/.test(r.ref)&&shaOk(r.object?.sha)).map(r=>({branch:r.ref.slice(11),sha:r.object.sha}));
 }
 async function agentRef(branch){
  requireThat(/^recipe\/agent-\d{3}-[a-z0-9][a-z0-9-]{0,80}$/.test(branch),'Неверная ветка черновика');
  const r=await request('/git/ref/heads/'+branch);requireThat(shaOk(r.object?.sha),'Неверный SHA черновика');return r.object.sha;
 }
 async function agentBase(mainRef,draftRef){
  requireThat(shaOk(mainRef)&&shaOk(draftRef),'Неверная история черновика');
  const r=await request('/compare/'+mainRef+'...'+draftRef);
  requireThat(shaOk(r.merge_base_commit?.sha)&&['ahead','diverged'].includes(r.status)&&r.ahead_by>0,'Черновик не содержит новых коммитов');
  return r.merge_base_commit.sha;
 }
 async function agentReady(ref,branch){
  requireThat(shaOk(ref),'Неверный SHA черновика');
  const runs=await request('/actions/workflows/agent-recipe-preflight.yml/runs?head_sha='+ref+'&branch='+encodeURIComponent(branch)+'&per_page=5');
  return runs.workflow_runs?.some(r=>r.head_sha===ref&&r.head_branch===branch&&r.status==='completed'&&r.conclusion==='success')===true;
 }
 async function submit(snap,candidate,branch){
  requireThat(token&&/^editor-review\/recipe-[0-9]+-[0-9a-f]{24}$/.test(branch),'Публикация не настроена');
  const previous=await request('/pulls?state=open&head=MarilenkusHA%3A'+encodeURIComponent(branch)+'&base=main');
  requireThat(await head()===snap.ref,'Основная книга изменилась во время проверки; повторите с новой версией');
  const entries=[{path:'data.json',mode:'100644',type:'blob',content:candidate.raw}];
  for(const [path,content] of candidate.textFiles??[]){requireThat(path==='recipes/product-icons/index.json'&&typeof content==='string','Недопустимый текстовый файл');entries.push({path,mode:'100644',type:'blob',content})}
  for(const [p,bytes] of candidate.assets){requireThat(allowedAsset(p),'Недопустимый путь записи');const blob=await request('/git/blobs','POST',{content:bytes.toString('base64'),encoding:'base64'});requireThat(blob.sha===gitBlobSha(bytes),'GitHub вернул другой blob');entries.push({path:p,mode:'100644',type:'blob',sha:blob.sha})}
  const tree=await request('/git/trees','POST',{base_tree:snap.tree,tree:entries});requireThat(shaOk(tree.sha),'Неверное дерево публикации');
  if(previous.length){const p=previous[0],c=await request('/git/commits/'+p.head.sha);requireThat(c.tree.sha===tree.sha&&c.parents.length===1&&c.parents[0].sha===snap.ref,'Предыдущий Pull Request имеет другую базу или содержимое; необходима сверка');return {number:p.number,url:p.html_url,sha:p.head.sha}}
  let existing;try{existing=await request('/git/ref/heads/'+branch)}catch(e){if(e.status!==404)throw e}
  let sha;if(existing){const c=await request('/git/commits/'+existing.object.sha);requireThat(c.tree.sha===tree.sha&&c.parents.length===1&&c.parents[0].sha===snap.ref,'Ветка публикации уже содержит другие изменения');sha=existing.object.sha}
  else{const c=await request('/git/commits','POST',{message:'GNOME CHEF: recipe '+candidate.id,tree:tree.sha,parents:[snap.ref]});sha=c.sha;requireThat(shaOk(sha),'Неверный коммит');requireThat(await head()===snap.ref,'Основная книга изменилась во время проверки');await request('/git/refs','POST',{ref:'refs/heads/'+branch,sha})}
  const pr=await request('/pulls','POST',{title:'GNOME CHEF — рецепт '+candidate.id+': '+candidate.recipe.title,head:branch,base:'main',body:'Подготовлено GNOME CHEF EDITOR. Проверьте изменения и CI перед слиянием. Основная книга не изменена автоматически.'});requireThat(Number.isInteger(pr.number)&&pr.head?.sha===sha,'Не удалось подтвердить Pull Request');return {number:pr.number,url:pr.html_url,sha}
 }
 // Read-only recovery after a timed-out request or server restart. Verify the
 // exact submitted Git payload, not just a matching branch name or PR number.
 async function recoverSubmission(branch,proof){
  requireThat(/^editor-review\/recipe-[0-9]+-[0-9a-f]{24}$/.test(branch),'Неверная ветка проверки');
  const matches=await request('/pulls?state=all&head=MarilenkusHA%3A'+encodeURIComponent(branch)+'&base=main');
  if(matches.length===0)return null;
  requireThat(matches.length===1,'Найдено несколько Pull Request; требуется сверка');
  const p=matches[0],base=await snapshotAt(proof.base),sent=await snapshotAt(p.head.sha);
  requireThat(sent.parents.length===1&&sent.parents[0]===proof.base,'Не совпадает база отправки');
  const allowed=new Map([['data.json',proof.dataSha],...Object.entries(proof.assets)]);
  for(const [name,sha] of allowed)requireThat(sent.entries.get(name)===sha,'Не совпадает содержимое отправки');
  for(const [name,sha] of sent.entries)if(!allowed.has(name))requireThat(base.entries.get(name)===sha,'В PR есть посторонние файлы');
  for(const [name] of base.entries)requireThat(sent.entries.has(name),'В PR удалены посторонние файлы');
  return {number:p.number,url:p.html_url,sha:p.head.sha};
 }
 async function pull(number,submitted){requireThat(Number.isInteger(number)&&number>0,'Неверный номер Pull Request');const p=await request('/pulls/'+number);
  const status={state:p.state,merged:p.merged===true,sha:p.head.sha};
  // CI fixes can advance the PR after submission. Require the exact submitted
  // ancestor as well as the separate live record and asset checks.
  if(status.merged&&shaOk(submitted)&&shaOk(status.sha)&&status.sha!==submitted){
   const diff=await request('/compare/'+submitted+'...'+status.sha+'?per_page=1');
   if(diff.status==='ahead'&&diff.merge_base_commit?.sha===submitted)status.verifiedAncestor=submitted;
  }
  return status
 }
 async function publish(snap,candidate){
  requireThat(token,'Публикация не настроена');
  requireThat(await head()===snap.ref,'Основная книга обновилась; повторите публикацию');
  const entries=[{path:'data.json',mode:'100644',type:'blob',content:candidate.raw}];
  for(const [path,content] of candidate.textFiles??[]){requireThat(path==='recipes/product-icons/index.json'&&typeof content==='string','Недопустимый текстовый файл');entries.push({path,mode:'100644',type:'blob',content})}
  for(const [p,bytes] of candidate.assets){requireThat(allowedAsset(p),'Недопустимый путь записи');const blob=await request('/git/blobs','POST',{content:bytes.toString('base64'),encoding:'base64'});requireThat(blob.sha===gitBlobSha(bytes),'GitHub вернул другой blob');entries.push({path:p,mode:'100644',type:'blob',sha:blob.sha})}
  const tree=await request('/git/trees','POST',{base_tree:snap.tree,tree:entries});requireThat(shaOk(tree.sha),'Неверное дерево публикации');
  const c=await request('/git/commits','POST',{message:'GNOME CHEF: recipe '+candidate.id,tree:tree.sha,parents:[snap.ref]});requireThat(shaOk(c.sha),'Неверный коммит');
  // Never force: an intervening main update rejects this sibling commit.
  requireThat(await head()===snap.ref,'Основная книга обновилась; повторите публикацию');
  const result=await request('/git/refs/heads/main','PATCH',{sha:c.sha,force:false});requireThat(result.object?.sha===c.sha,'GitHub не подтвердил публикацию');
  return {sha:c.sha,url:'https://github.com/MarilenkusHA/GNOME-Recipes/commit/'+c.sha};
 }
 return {head,readAt,snapshot,snapshotAt,agentRefs,agentRef,agentBase,agentReady,submit,recoverSubmission,pull,publish}
}
export async function validateProduction(snap,candidate,github,localRoot){
 const dir=mkdtempSync(path.join(tmpdir(),'red01-publish-'));
 const put=(p,b)=>{mkdirSync(path.dirname(path.join(dir,p)),{recursive:true});writeFileSync(path.join(dir,p),b)};
 try{
  const approvedValidators=['recipes/validate.py','online-editor/validate-art04.py','online-editor/validate-main-20261215.py','online-editor/validate-main-art09.py'].map(p=>readFileSync(path.join(root,p)));
  const validator=approvedValidators.find(b=>snap.entries.get('recipes/validate.py')===gitBlobSha(b));
  requireThat(validator,'Валидатор основной книги изменился; сначала обновите редактор');
  put('recipes/validate.py',validator);put('data.json',candidate.raw);
  const needed=new Set();
  if(validator===approvedValidators.at(-1)){
   const choices=readFileSync(path.join(root,'online-editor/ingredient_choices.py'));
   requireThat(snap.entries.get('recipes/ingredient_choices.py')===gitBlobSha(choices),'Обновите редактор для проверки вариантов ингредиентов');
   put('recipes/ingredient_choices.py',choices);
   const recipes=JSON.parse(candidate.raw).filter(r=>Object.hasOwn(r,'ingredientChoices'));
   if(recipes.length){
    const icons=await bookIcons(snap,github,candidate);
    put('recipes/product-icons/index.json',icons.raw);
    for(const recipe of recipes){
     for(const group of validateIngredientChoices(recipe,icons.keys)){
      for(const option of group.options)needed.add('recipes/product-icons/'+option.iconKey+'.webp');
     }
    }
   }
  }
  for(const r of JSON.parse(candidate.raw)){if(r.id>10&&(!r.artworkException||r.dishImage!=null))needed.add(r.dishImage);if(r.ingredientImage)needed.add(r.ingredientImage);for(const item of r.ingredients??[]){if(item.image)needed.add(item.image);for(const option of item.choiceOptions??[])if(option.image)needed.add(option.image)}for(const g of r.stepGroups)for(const s of g.steps)if(s.image)needed.add(s.image);for(const p of [...(r.artworkException?.missingPaths??[]),...(r.artworkException?.missingIngredientIcons??[]).map(x=>x.path)])requireThat(!snap.entries.has(p)&&!candidate.assets.has(p),'Отсутствующее изображение уже есть в книге: '+p)}
  for(const p of needed){requireThat(typeof p==='string'&&allowedAsset(p),'Отсутствует обязательная иллюстрация');let bytes=candidate.assets.get(p);if(!bytes){const local=path.join(localRoot,p),sha=snap.entries.get(p);requireThat(sha,'Отсутствует файл основной книги: '+p);if(existsSync(local)){const b=readFileSync(local);if(gitBlobSha(b)===sha)bytes=b}if(!bytes)bytes=await github.readAt(snap.ref,p,sha)}put(p,bytes)}
  for(const [p,b] of candidate.assets){put(p,b);requireThat(b.length<=2*1024*1024,'Изображение больше 2 МБ')}
  if(candidate.assets.size)execFileSync('python3',['-c',"from PIL import Image\nimport sys\nfor p in sys.argv[1:]:\n im=Image.open(p); assert im.format=='WEBP' and im.width>0 and im.height>0 and im.width*im.height<=20000000; im.verify()",...[...candidate.assets.keys()].map(p=>path.join(dir,p))],{timeout:20000,stdio:'pipe'});
  if(candidate.quotaRepairs?.size){
   const spec=JSON.stringify([...candidate.quotaRepairs].map(([p,k])=>[path.join(dir,p),k]));
   execFileSync('python3',['-c',"from PIL import Image\nimport json,sys\nfor p,k in json.loads(sys.argv[1]):\n im=Image.open(p); im.load(); w,h=im.size; assert im.format=='WEBP' and getattr(im,'n_frames',1)==1; assert (w>=1200 and h>=600 and w==2*h) if k=='step' else (w>=1000 and abs(w/h-16/9)<=.12) if k=='dish' else ('A' in im.getbands() and im.getchannel('A').getextrema()[0]==0 and ((w==h and w>=600) if k=='icon' else .8<=w/h<=1.25))",spec],{timeout:20000,stdio:'pipe'});
  }
  execFileSync('python3',[path.join(dir,'recipes/validate.py')],{cwd:dir,timeout:20000,stdio:'pipe'});
 }catch(e){if(e.stderr)throw Error('Проверка каталога или WebP не пройдена: '+String(e.stderr).slice(0,1000));throw e}finally{rmSync(dir,{recursive:true,force:true})}
}
