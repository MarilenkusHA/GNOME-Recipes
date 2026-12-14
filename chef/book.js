'use strict';
/* Original JSON is never mutated. Derived model, pure choice and routing functions. */
(function(root){
 const copy=v=>JSON.parse(JSON.stringify(v)), obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v), own=(v,k)=>Object.prototype.hasOwnProperty.call(v,k), text=v=>typeof v==='string'&&v.trim().length>0;
 const ident=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v)&&!['constructor','prototype'].includes(v);
 const fail=m=>{throw Error(m)}, check=(v,m)=>{if(!v)fail(m)};
 const md=r=>typeof(r.markdown??r.sourceMarkdown)==='string'?(r.markdown??r.sourceMarkdown):'', rawGroups=r=>r.stepGroups??r.groups??[], groups=r=>Array.isArray(rawGroups(r))?rawGroups(r).filter(obj).map(g=>({...g,steps:Array.isArray(g.steps)?g.steps.filter(obj):[]})):[];
 const aliases={"Белый хлеб на молоке в Kenwood BM450":1,"Китайские паровые булочки маньтоу (馒头)":2,"Куриная грудка с черносливом, сыром и сметаной":3,"Куриные рулетики с черносливом, сливочным сыром и орехами":4,"Ленивые хачапури на сковороде":5,"Московские плюшки в форме сердечек":6,"Сочная свинина в аэрогриле с чесноком и горчицей":7,"Цельнозерновой хлеб в Kenwood BM450":8,"Паста с креветками в сливочно-пармезановом соусе":9,"Свиные рёбра в горчично-терияки соусе с рисом басмати":10,"Ролл-торт в аэрогриле":11};
 const num=String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?|[½¼¾⅓⅔⅛⅜⅝⅞])`;
 const qtyRE=new RegExp('^('+num+')(?:\\s*[–—-]\\s*('+num+'))?\\s*(г|кг|мл|л|ч\\.\\s*л\\.|ст\\.\\s*л\\.|шт\\.|зубчик(?:а|ов)?)(\\s+без горки)?$','iu');
 function number(v){const frac={'½':.5,'¼':.25,'¾':.75,'⅓':1/3,'⅔':2/3,'⅛':1/8,'⅜':3/8,'⅝':5/8,'⅞':7/8};if(own(frac,v))return frac[v];const m=v.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);return m?Number(m[1]||0)+Number(m[2])/Number(m[3]):Number(v.replace(',','.'))}
 function quantity(v){if(typeof v!=='string')return null;const m=v.trim().match(qtyRE);if(!m)return null;const low=number(m[1]),high=m[2]?number(m[2]):low;if(!Number.isFinite(low)||!Number.isFinite(high)||low<=0||high<low)return null;return {low,high,unit:m[3],suffix:m[4]||''}}
 const fmt=n=>String(Math.round(n*1000)/1000).replace('.',',');
 function scale(v,factor){const q=quantity(v);if(!q||!Number.isFinite(factor)||factor<.1||factor>10||factor===1)return v;return fmt(q.low*factor)+(q.high!==q.low?'–'+fmt(q.high*factor):'')+' '+q.unit+q.suffix}
 function difficulty(label){const k=String(label||'').toLowerCase().replaceAll('ё','е').trim();return /^(легк|прост)/.test(k)||k==='easy'?1:/^средн/.test(k)||k==='medium'?2:/^(сложн|трудн)/.test(k)||k==='hard'?3:null}
 function markdownIngredients(source){
  const out=[];let section=false,group='';
  for(const raw of String(source||'').split(/\r?\n/)){
   const line=raw.trim(),head=line.match(/^#{1,6}\s+(.+)$/);
   if(head){group=head[1];section=/^(ингредиент|продукт|начинк)/iu.test(group);continue}
   if(!section)continue;
   if(line.startsWith('|')){const cells=line.replace(/^\||\|$/g,'').split('|').map(s=>s.trim());if(cells.length>=2&&text(cells[0])&&!/^(ингредиент|продукт|[-: ]+)$/iu.test(cells[0]))out.push({name:cells[0],quantity:cells[1],group})}
   else if(/^[-*]\s+/.test(line)){const [name,...q]=line.replace(/^[-*]\s+/,'').replace(/\*\*/g,'').split(/\s+[—–]\s+/);if(text(name))out.push({name,quantity:q.join(' — '),group})}
  }return out
 }
 function ingredients(r){if(Array.isArray(r.ingredients))return r.ingredients.filter(obj).map(i=>({...i,name:i.name??i.product??i.title??'',quantity:i.quantity??i.amount??''})).filter(i=>text(i.name));return markdownIngredients(md(r))}
 function markdownRoute(r){let inside=false;for(const line of String(md(r)).split(/\r?\n/)){const h=line.match(/^#{1,6}\s+(.+)/);if(h){inside=/^(приготовлен|подготов|замес|формов|расстой|выпеч|в духовке|в аэрогриле|завершен|шаг)/iu.test(h[1]);continue}if(inside&&line.trim()&&!/^[|#]|^[-: ]+$/.test(line.trim()))return true}return false}
 function instruction(s){return [s?.text,s?.instruction,s?.details,s?.description,s?.shortText].find(text)||''}
 function productImagePath(id,value){return typeof value==='string'&&Number.isInteger(id)&&id>0&&id<1000&&new RegExp('^recipes/images/'+String(id).padStart(3,'0')+'/ingredient-[a-f0-9]{64}\\.webp
  if(typeof value!=='string'||!value.trim()||/[\\?#\u0000-\u001f]/.test(value))return null;
  try{
   const book=new URL('../',base),raw=value.replace(/^\.\//,'').replace(/^\.\.\//,'');
   const u=new URL(raw,book);if(u.origin!==book.origin||!u.pathname.startsWith(book.pathname)||u.username||u.password||u.search||u.hash)return null;
   // Reject path traversal even when URL normalizes it, and encoded separators.
   if(value.split('/').some(s=>{const d=decodeURIComponent(s);return (d==='..'&&s!=='..')||d.includes('/')||d.includes('\\')}))return null;
   if(raw.split('/').some(s=>{const d=decodeURIComponent(s);return d==='..'||d==='.'}))return null;
   const parts=u.pathname.slice(book.pathname.length).split('/').map(decodeURIComponent);
   if(parts.length<3||parts[0]!=='recipes'||!['photos','ingredients','images','product-icons'].includes(parts[1])||parts.some(s=>!s||s==='.'||s==='..'||/[\\/?#\u0000-\u001f]/.test(s))||!/\.(webp|png|jpe?g)$/i.test(parts.at(-1)))return null;
   return u.href
  }catch{return null}
 }
 const validAsset=(v,base)=>base?assetPath(v,base)!==null:root.location?.href?assetPath(v,root.location.href)!==null:assetPath(v,'https://chef.invalid/GNOME-Recipes/chef/')!==null||assetPath(v,'https://chef.invalid/chef/')!==null;
 const choiceId=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v)&&!/[\r\n]/.test(v)&&!['constructor','prototype'].includes(v);
 const choiceIcon=v=>typeof v==='string'&&/^[a-z][a-z0-9_]{0,63}$/.test(v)&&!/[\r\n]/.test(v);
 const choiceText=v=>text(v)&&Array.from(v).length<=200;
 function choiceGroups(r,registry=null){
  if(!own(r,'ingredientChoices'))return [];
  const c=r.ingredientChoices;
  check(obj(c)&&c.version===1&&Number.isSafeInteger(r.id)&&r.id>0&&c.recipeId===r.id&&Array.isArray(c.groups)&&c.groups.length>=1&&c.groups.length<=40,'unsupported ingredientChoices');
  const keys=(o,allowed)=>Object.keys(o).every(k=>allowed.includes(k));
  check(keys(c,['version','recipeId','groups']),'unagreed choice links');
  const seen=new Set(),optionIds=new Set(),products=new Set(),base=ingredients(r);
  for(const g of c.groups){
   check(obj(g)&&keys(g,['id','mode','default','options'])&&choiceId(g.id)&&!seen.has(g.id),'choice group ID');seen.add(g.id);
   check(Array.isArray(g.options)&&(g.mode==='optional'?g.options.length===1&&g.default===null:g.mode==='one'&&g.options.length>=2&&g.options.length<=20),'choice mode/cardinality');
   for(const o of g.options){
    check(obj(o)&&keys(o,['id','productId','iconKey','name','quantity','group','shopping'])&&choiceId(o.id)&&!optionIds.has(o.id)&&choiceId(o.productId)&&choiceIcon(o.iconKey)&&choiceText(o.name)&&choiceText(o.quantity)&&choiceText(o.group)&&typeof o.shopping==='boolean','choice option');
    optionIds.add(o.id);check(!products.has(o.productId),'ambiguous product contribution');products.add(o.productId);
    const bare=s=>s.trim().toLowerCase().replace(/\s*\([^)]*\)\s*$/u,'').trim();check(!base.some(i=>i.productId===o.productId||bare(i.name)===bare(o.name)),'ambiguous legacy row; explicit mapping needed');
    if(registry)check(own(registry,o.productId)&&registry[o.productId].iconKey===o.iconKey,'unknown product/icon');
   }
   if(g.mode==='one')check(g.options.some(o=>o.id===g.default),'unknown default');
  }return copy(c.groups)
 }
 function choiceSelection(r,saved={},registry=null){
  const gs=choiceGroups(r,registry),out=Object.create(null);check(obj(saved),'invalid choice selection');
  for(const g of gs){const v=own(saved,g.id)?saved[g.id]:g.default;check((g.mode==='optional'&&v===null)||g.options.some(o=>o.id===v),'invalid choice value');out[g.id]=v}
  check(Object.keys(saved).every(k=>gs.some(g=>g.id===k)),'unknown choice group');return out
 }
 function projectIngredients(r,saved={},portions=null,registry=null){
  const base=Number.isFinite(r.basePortions)&&r.basePortions>0?r.basePortions:null;
  const factor=base&&Number.isFinite(portions)&&portions>0?portions/base:1;
  const selected=choiceSelection(r,saved,registry),gs=choiceGroups(r,registry),rows=ingredients(r).map(i=>({...i,quantity:scale(i.quantity,factor),originalQuantity:i.quantity}));
  for(const g of gs){const o=g.options.find(o=>o.id===selected[g.id]);if(o)rows.push({...o,choiceGroupId:g.id,quantity:scale(o.quantity,factor),originalQuantity:o.quantity})}
  return rows
 }
 // Source-tagged rows are a pure projection for later shopping UI. Existing manual/legacy rows are not guessed.
 function replaceContribution(existing,r,saved={},portions=null,registry=null){
  const rid=String(r.id),prior=existing.filter(x=>x.recipeContribution===rid),rows=projectIngredients(r,saved,portions,registry).filter(x=>x.shopping!==false);
  return [...copy(existing.filter(x=>x.recipeContribution!==rid)),...rows.map((x,i)=>{const title=[x.name,x.quantity].filter(Boolean).join(' — '),key=x.choiceGroupId?'choice:'+x.choiceGroupId+':'+x.id:x.id?'ingredient:'+x.id:'legacy:'+i;return {title,checked:!key.startsWith('legacy:')&&prior.some(p=>p.contributionKey===key&&p.title===title&&p.checked),recipeContribution:rid,contributionKey:key}})]
 }
 function methodGroups(r){
  const old=r.methods??[],actual=r.methodGroups??[];check(Array.isArray(old)&&Array.isArray(actual),'methods');
  return [...(old.length?[{id:'legacy-method',required:true,defaultOptionId:old[0]?.id,options:old.map(m=>({id:m.id,title:m.title}))}]:[]),...actual]
 }
 function methodSelection(r,saved={}){
  const gs=methodGroups(r),sel=Object.create(null);check(obj(saved),'method selection');
  for(const g of gs){let v=own(saved,g.id)?saved[g.id]:g.defaultOptionId??null;if(g.required&&g.options.length===1&&!g.options.some(o=>o.id===v))v=g.options[0].id;check(v===null?!g.required:g.options.some(o=>o.id===v),'method selection incomplete');sel[g.id]=v}
  check(Object.keys(saved).every(k=>gs.some(g=>g.id===k)),'unknown method group');
  for(const g of gs){const o=g.options.find(o=>o.id===sel[g.id]);for(const x of o?.excludes??[])check(sel[x.groupId]!==x.optionId,'excluded methods')}
  return sel
 }
 function matches(e,sel){return e.conditions==null||e.conditions.length===0||e.conditions.some(c=>Object.entries(c).every(([k,vs])=>own(sel,k)&&vs.includes(sel[k])))}
 function methodSteps(r,saved={}){
  const sel=methodSelection(r,saved),old=r.methods??[],legacy=old.find(m=>m.id===sel['legacy-method']);
  return groups(r).flatMap(g=>matches(g,sel)&&(g.methodId==null||g.methodId===sel['legacy-method'])?g.steps.filter(s=>matches(s,sel)&&(!old.length||legacy?.routeStepIds.includes(s.id))):[])
 }
 function unique(items,label){const ids=new Set();for(const x of items){check(obj(x)&&ident(x.id)&&!ids.has(x.id),label);ids.add(x.id)}return ids}
 function validateRecipe(r,base){
  check(obj(r)&&Number.isSafeInteger(r.id)&&r.id>0&&text(r.title),'recipe ID/title');
  for(const k of ['markdown','sourceMarkdown','category','cookingTime','yieldLabel','difficulty','recipeTip','tip','file'])if(r[k]!=null)check(typeof r[k]==='string',k);
  if(r.basePortions!=null)check(Number.isFinite(r.basePortions)&&r.basePortions>=0,'portions');
  if(r.ingredients!=null){check(Array.isArray(r.ingredients),'ingredients');for(const i of r.ingredients)check(obj(i)&&text(i.name??i.product??i.title)&&typeof(i.quantity??i.amount??'')==='string','ingredient');for(const i of r.ingredients)if(own(i,'image'))check(productImagePath(r.id,i.image),'ingredient image path')}
  if(r.ingredientDetails!=null)check(Array.isArray(r.ingredientDetails),'ingredientDetails');
  const detailIds=unique(r.ingredientDetails??[],'ingredientDetails ID'),baseIds=new Set();
  for(const i of r.ingredients??[])if(i.id!=null){check(ident(i.id)&&!baseIds.has(i.id),'ingredient ID');baseIds.add(i.id)}
  choiceGroups(r);
  const gs=methodGroups(r),gids=unique(gs,'method group ID'),opts=new Map();
  for(const g of gs){check(Array.isArray(g.options)&&g.options.length&&typeof g.required==='boolean','method options');opts.set(g.id,unique(g.options,'method option ID'));check(g.defaultOptionId==null||opts.get(g.id).has(g.defaultOptionId),'method default')}
  for(const g of gs)for(const o of g.options){if(o.excludes!=null){check(Array.isArray(o.excludes),'exclusions');for(const e of o.excludes)check(obj(e)&&opts.get(e.groupId)?.has(e.optionId),'exclusion reference')}}
  function conditions(x){if(Array.isArray(x)){x.forEach(conditions);return}if(!obj(x))return;if(x.conditions!=null){check(Array.isArray(x.conditions),'conditions');for(const c of x.conditions){check(obj(c)&&Object.keys(c).length,'condition clause');for(const [k,v] of Object.entries(c))check(gids.has(k)&&Array.isArray(v)&&v.length&&new Set(v).size===v.length&&v.every(y=>y===null?!gs.find(g=>g.id===k).required:opts.get(k).has(y)),'condition reference')}}for(const [k,v] of Object.entries(x))if(k!=='conditions')conditions(v)}
  conditions(r);
  const all=rawGroups(r);check(Array.isArray(all),'stepGroups');
  const stepIds=new Set(),groupIds=new Set(),timerIds=new Set();
  let structured=all.length>0;
  for(const g of all){
   check(obj(g),'group object');if(g.id!=null){check(ident(g.id)&&!groupIds.has(g.id),'group ID');groupIds.add(g.id)}
   if(g.methodId!=null)check(opts.get('legacy-method')?.has(g.methodId),'method reference');
   if(g.steps!=null)check(Array.isArray(g.steps),'group steps');if(!g.steps?.length){structured=false;continue}
   for(const s of g.steps){
    check(obj(s),'step object');if(s.id!=null){check(ident(s.id)&&!stepIds.has(s.id),'step ID');stepIds.add(s.id)}else structured=false;
    if(!instruction(s))structured=false;
    if(s.image!=null&&s.image!=='')check(validAsset(s.image,base),'step image path');
    if(s.ingredientIds!=null)check(Array.isArray(s.ingredientIds)&&s.ingredientIds.every(i=>detailIds.has(i)||baseIds.has(i)),'step ingredient reference');
    if(s.timers!=null){check(Array.isArray(s.timers),'timers');for(const t of s.timers){check(obj(t)&&Number.isFinite(t.minSeconds)&&t.minSeconds>0&&(t.maxSeconds==null||Number.isFinite(t.maxSeconds)&&t.maxSeconds>=t.minSeconds),'timer range');if(t.id!=null){check(ident(t.id)&&!timerIds.has(t.id),'timer ID');timerIds.add(t.id)}}}
   }
  }
  for(const m of r.methods??[])check(Array.isArray(m.routeStepIds)&&m.routeStepIds.length&&new Set(m.routeStepIds).size===m.routeStepIds.length&&m.routeStepIds.every(id=>stepIds.has(id)),'method step reference');
  for(const g of all)for(const s of g.steps??[])if(s.timing?.mode==='included')check(stepIds.has(s.timing.includedIn),'included step reference');
  if(r.overview!=null){check(Array.isArray(r.overview),'overview');for(const o of r.overview)check(obj(o)&&Array.isArray(o.stepIds)&&o.stepIds.every(id=>stepIds.has(id)),'overview reference')}
  for(const k of ['dishImage','ingredientImage'])if(r[k]!=null&&r[k]!=='')check(validAsset(r[k],base),k);
  check(structured||markdownRoute(r),'no available instruction');
  if(gs.length&&structured){let visited=0,usable=0;const walk=(i,sel)=>{check(++visited<=10000,'method combinations exceed validation limit');if(i===gs.length){let steps;try{steps=methodSteps(r,sel)}catch{return}check(steps.some(s=>instruction(s)&&s.timing?.mode!=='included'),'empty method route');usable++;return}const g=gs[i];for(const v of [...(!g.required?[null]:[]),...g.options.map(o=>o.id)])walk(i+1,{...sel,[g.id]:v})};walk(0,{});check(usable>0,'no compatible method route')}
  return {structured,markdown:markdownRoute(r)}
 }
 function unpack(v){if(Array.isArray(v))return v;if(obj(v)&&v.schemaVersion===1&&Array.isArray(v.recipes))return v.recipes;fail('unknown catalog schema')}
 function validate(v,base){
  const rows=unpack(v);check(rows.length>0&&rows.length<=9999,'empty or excessive catalog');const ids=new Set(),steps=new Set();
  for(const r of rows){validateRecipe(r,base);check(!ids.has(r.id),'duplicate recipe ID');ids.add(r.id);for(const g of groups(r))for(const s of g.steps)if(s.id!=null){check(!steps.has(s.id),'duplicate global step ID');steps.add(s.id)}}return rows
 }
 function catalogValid(v,base){try{validate(v,base);return true}catch{return false}}
 function methodQuantity(item,selection){
  const variants=(item.quantityVariants??[]).filter(v=>matches(v,selection));check(variants.length<=1,'ambiguous quantity');return copy(variants.length?variants[0].quantity:item.quantity??null)
 }
 function methodProjection(r,saved={}){
  const selection=methodSelection(r,saved),logical=methodSteps(r,selection),active=logical.filter(s=>s.timing?.mode!=='included');
  const equipment=[...new Set([...(r.commonEquipment32??[]),...methodGroups(r).flatMap(g=>g.options.find(o=>o.id===selection[g.id])?.equipment??[]),...logical.flatMap(s=>s.equipment??[])])];
  const items=(r.ingredientDetails??[]).filter(i=>matches(i,selection)).map(i=>({...copy(i),calculatedQuantity:methodQuantity(i,selection),alternatives:(i.alternatives32??i.alternatives??[]).filter(o=>matches(o,selection)).map(o=>({...copy(o),calculatedQuantity:methodQuantity(o,selection)}))}));
  const estimate=(r.routeEstimates32??[]).find(e=>Object.keys(selection).every(k=>e.selectedMethods?.[k]===selection[k]));
  let time=estimate?.time?copy(estimate.time):null;
  if(!time&&active.length&&active.every(s=>s.timing?.mode==='sequential'&&Number.isFinite(s.timing.elapsedSeconds?.min)&&Number.isFinite(s.timing.elapsedSeconds?.max)&&s.timing.elapsedSeconds.min>=0&&s.timing.elapsedSeconds.max>=s.timing.elapsedSeconds.min))time={minMinutes:active.reduce((a,s)=>a+s.timing.elapsedSeconds.min,0)/60,maxMinutes:active.reduce((a,s)=>a+s.timing.elapsedSeconds.max,0)/60,estimated:true};
  return {selection,logical:copy(logical),active:copy(active),equipment,items,time}
 }
 function model(r){const original=copy(r),route=validateRecipe(r);
  return {original,id:r.id,title:r.title,basePortions:r.basePortions>0?r.basePortions:null,difficulty:difficulty(r.difficulty),cookingTime:r.cookingTime??null,time:r.time??timeRange(r.cookingTime),yieldLabel:r.yieldLabel??null,ingredients:ingredients(r),groups:copy(groups(r)),methods:copy(methodGroups(r)),choices:choiceGroups(r),route,notes:copy(r.notes??[]),tip:r.recipeTip??r.tip??null,equipment:copy(r.equipment??r.commonEquipment32??[]),overview:copy(r.overview??[]),sourceMarkdown:md(r),source:r.file??null,dishImage:r.dishImage??null,ingredientImage:r.ingredientImage??null}
 }
 function timeRange(label){
  if(typeof label!=='string')return null;
  const s=label.trim(),approx=/^[≈~]|^около\s+/iu.test(s),clean=s.replace(/^[≈~]\s*|^около\s+/iu,'');
  const m=clean.match(/^(\d+(?:[,.]\d+)?)\s*(?:[–—-]\s*(\d+(?:[,.]\d+)?)\s*)?(мин(?:ут[аы]?)?\.?|ч(?:ас(?:а|ов)?)?\.?)$/iu);
  if(m){const factor=/^ч/iu.test(m[3])?60:1,low=number(m[1])*factor,high=m[2]?number(m[2])*factor:low;return low>0&&high>=low?{minMinutes:low,maxMinutes:high,estimated:approx||low!==high}:null}
  const h=clean.match(/^(\d+)\s*ч\.?\s*(\d+)\s*мин\.?$/iu);if(h){const n=Number(h[1])*60+Number(h[2]);return n>0?{minMinutes:n,maxMinutes:n,estimated:approx}:null}
  return null
 }
 function pinRecipe(r,{stepId=null,methods={},choices={}}={}){return {recipe:copy(r),stepId,methods:copy(methods),choices:copy(choices)}}
 function legacyPhotos(html,rows){
  const data=html.match(/\bDATA\s*=\s*(\[.*?\])\s*,META\s*=/s),images=html.match(/\bPHOTOS\s*=\s*(\{[^}]+\})\s*,ICONS\s*=/),out=new Map();
  if(!data||!images)return out;const list=JSON.parse(data[1]),p=JSON.parse(images[1]);if(!Array.isArray(list)||!obj(p))return out;
  list.forEach((v,i)=>{if(!obj(v)||!text(v.title)||typeof p[i]!=='string'||!/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(p[i]))return;
   const matches=rows.filter(r=>r.title===v.title),id=Number.isSafeInteger(v.id)?v.id:own(aliases,v.title)?aliases[v.title]:matches.length===1?matches[0].id:null;
   if(id!=null&&!out.has(String(id)))out.set(String(id),p[i])
  });return out
 }
 async function digest(algorithm,bytes){const out=await root.crypto.subtle.digest(algorithm,bytes);return [...new Uint8Array(out)].map(x=>x.toString(16).padStart(2,'0')).join('')}
 async function blobSHA(bytes){const prefix=new TextEncoder().encode('blob '+bytes.byteLength+'\0'),all=new Uint8Array(prefix.length+bytes.byteLength);all.set(prefix);all.set(new Uint8Array(bytes),prefix.length);return digest('SHA-1',all)}
 async function bounded(fetcher,url,options,timeout,consume){
  const controller=new AbortController();let timer;
  try{return await Promise.race([(async()=>{const r=await fetcher(url,{...options,signal:controller.signal});return consume(r)})(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('book request timeout'))},timeout)})])}
  finally{clearTimeout(timer)}
 }
 async function fetchBook(fetcher,base,{timeout=20000}={}){
  const options={cache:'no-store',credentials:'omit',redirect:'error'};
  const bytes=await bounded(fetcher,new URL('../data.json',base).href,options,timeout,async r=>{check(r.ok,'catalog HTTP '+r.status);const n=await r.arrayBuffer();check(n.byteLength>0&&n.byteLength<=16*1024*1024,'catalog size');return n});
  const rows=validate(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),base);
  const hash=await digest('SHA-256',bytes);let manifest=null,source='same-origin',res;const choiceIcons=new Set();
  try{res=await bounded(fetcher,new URL('../recipes/sync-manifest.json',base).href,options,timeout,async r=>({ok:r.ok,status:r.status,body:r.ok?await r.text():null}))}catch{}
  if(res?.ok){check(res.body.length<=2*1024*1024,'manifest size');const m=JSON.parse(res.body);check(obj(m)&&m.schema===1&&/^[a-f0-9]{40}$/.test(m.ref)&&obj(m.files)&&obj(m.files['data.json']),'manifest schema');
   const d=m.files['data.json'];check(d.size===bytes.byteLength&&d.sha===await blobSHA(bytes),'manifest/data mismatch');
   for(const row of rows)for(const g of choiceGroups(row))for(const o of g.options){check(obj(m.iconRules)&&own(m.iconRules,o.iconKey)&&obj(m.files['recipes/product-icons/'+o.iconKey+'.webp']),'unverified choice icon');choiceIcons.add(o.iconKey)}
   for(const row of rows)for(const i of row.ingredients??[])if(own(i,'image'))check(obj(m.files[i.image])&&/^[a-f0-9]{40}$/.test(m.files[i.image].sha)&&Number.isSafeInteger(m.files[i.image].size)&&m.files[i.image].size>0,'unverified ingredient image');
    manifest={ref:m.ref,blob:d.sha};source='manifest-verified'
  }else if(res&&![404,403,401,503,502,504].includes(res.status))fail('manifest HTTP '+res.status);
  if(!manifest)check(rows.every(r=>!own(r,'ingredientChoices')&&!(r.ingredients??[]).some(i=>own(i,'image'))),'choice or ingredient image registry unavailable');
  return {rows,hash,source,manifest,...(choiceIcons.size?{choiceIcons:[...choiceIcons]}:{})}
 }
 root.ChefBook={productImagePath,adviceFor,methodQuantity,methodProjection,timeRange,validate,catalogValid,validateRecipe,unpack,model,ingredients,markdownIngredients,markdownRoute,instruction,groups,quantity,scale,difficulty,assetPath,choiceGroups,choiceSelection,projectIngredients,replaceContribution,methodGroups,methodSelection,methodSteps,pinRecipe,legacyPhotos,digest,blobSHA,fetchBook};
 if(typeof module!=='undefined')module.exports=root.ChefBook;
})(globalThis);
).test(value)?value:null}
 function adviceFor(recipe,step,methods={}){
  const read=(src,key)=>{const out=[],matches=o=>!Array.isArray(o.conditions)||!o.conditions.length||o.conditions.some(c=>Object.entries(c).every(([k,vs])=>Array.isArray(vs)&&vs.includes(methods[k])));if(!src)return out;if(own(src,'advice')){for(const a of Array.isArray(src.advice)?src.advice:[src.advice])if(a&&!a.disabled&&matches(a)&&['tip','warning','waiting'].includes(a.type)&&text(a.text)&&!out.some(t=>t.type===a.type&&t.text===a.text.trim()))out.push({...a,text:a.text.trim()})}else{const v=src[key]||(src===recipe?src.tip:null);if(text(v))out.push({type:'tip',text:v.trim()})}return out};
  const tips=read(step,'tip'),individual=tips.some(a=>a.type==='tip');
  for(const a of read(recipe,'recipeTip'))if((!individual||a.type!=='tip')&&!tips.some(t=>t.type===a.type&&t.text===a.text))tips.push(a);
  return tips.sort((a,b)=>['warning','tip','waiting'].indexOf(a.type)-['warning','tip','waiting'].indexOf(b.type))
 }
 function assetPath(value,base){
  if(typeof value!=='string'||!value.trim()||/[\\?#\u0000-\u001f]/.test(value))return null;
  try{
   const book=new URL('../',base),raw=value.replace(/^\.\//,'').replace(/^\.\.\//,'');
   const u=new URL(raw,book);if(u.origin!==book.origin||!u.pathname.startsWith(book.pathname)||u.username||u.password||u.search||u.hash)return null;
   // Reject path traversal even when URL normalizes it, and encoded separators.
   if(value.split('/').some(s=>{const d=decodeURIComponent(s);return (d==='..'&&s!=='..')||d.includes('/')||d.includes('\\')}))return null;
   if(raw.split('/').some(s=>{const d=decodeURIComponent(s);return d==='..'||d==='.'}))return null;
   const parts=u.pathname.slice(book.pathname.length).split('/').map(decodeURIComponent);
   if(parts.length<3||parts[0]!=='recipes'||!['photos','ingredients','images','product-icons'].includes(parts[1])||parts.some(s=>!s||s==='.'||s==='..'||/[\\/?#\u0000-\u001f]/.test(s))||!/\.(webp|png|jpe?g)$/i.test(parts.at(-1)))return null;
   return u.href
  }catch{return null}
 }
 const validAsset=(v,base)=>base?assetPath(v,base)!==null:root.location?.href?assetPath(v,root.location.href)!==null:assetPath(v,'https://chef.invalid/GNOME-Recipes/chef/')!==null||assetPath(v,'https://chef.invalid/chef/')!==null;
 const choiceId=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v)&&!/[\r\n]/.test(v)&&!['constructor','prototype'].includes(v);
 const choiceIcon=v=>typeof v==='string'&&/^[a-z][a-z0-9_]{0,63}$/.test(v)&&!/[\r\n]/.test(v);
 const choiceText=v=>text(v)&&Array.from(v).length<=200;
 function choiceGroups(r,registry=null){
  if(!own(r,'ingredientChoices'))return [];
  const c=r.ingredientChoices;
  check(obj(c)&&c.version===1&&Number.isSafeInteger(r.id)&&r.id>0&&c.recipeId===r.id&&Array.isArray(c.groups)&&c.groups.length>=1&&c.groups.length<=40,'unsupported ingredientChoices');
  const keys=(o,allowed)=>Object.keys(o).every(k=>allowed.includes(k));
  check(keys(c,['version','recipeId','groups']),'unagreed choice links');
  const seen=new Set(),optionIds=new Set(),products=new Set(),base=ingredients(r);
  for(const g of c.groups){
   check(obj(g)&&keys(g,['id','mode','default','options'])&&choiceId(g.id)&&!seen.has(g.id),'choice group ID');seen.add(g.id);
   check(Array.isArray(g.options)&&(g.mode==='optional'?g.options.length===1&&g.default===null:g.mode==='one'&&g.options.length>=2&&g.options.length<=20),'choice mode/cardinality');
   for(const o of g.options){
    check(obj(o)&&keys(o,['id','productId','iconKey','name','quantity','group','shopping'])&&choiceId(o.id)&&!optionIds.has(o.id)&&choiceId(o.productId)&&choiceIcon(o.iconKey)&&choiceText(o.name)&&choiceText(o.quantity)&&choiceText(o.group)&&typeof o.shopping==='boolean','choice option');
    optionIds.add(o.id);check(!products.has(o.productId),'ambiguous product contribution');products.add(o.productId);
    const bare=s=>s.trim().toLowerCase().replace(/\s*\([^)]*\)\s*$/u,'').trim();check(!base.some(i=>i.productId===o.productId||bare(i.name)===bare(o.name)),'ambiguous legacy row; explicit mapping needed');
    if(registry)check(own(registry,o.productId)&&registry[o.productId].iconKey===o.iconKey,'unknown product/icon');
   }
   if(g.mode==='one')check(g.options.some(o=>o.id===g.default),'unknown default');
  }return copy(c.groups)
 }
 function choiceSelection(r,saved={},registry=null){
  const gs=choiceGroups(r,registry),out=Object.create(null);check(obj(saved),'invalid choice selection');
  for(const g of gs){const v=own(saved,g.id)?saved[g.id]:g.default;check((g.mode==='optional'&&v===null)||g.options.some(o=>o.id===v),'invalid choice value');out[g.id]=v}
  check(Object.keys(saved).every(k=>gs.some(g=>g.id===k)),'unknown choice group');return out
 }
 function projectIngredients(r,saved={},portions=null,registry=null){
  const base=Number.isFinite(r.basePortions)&&r.basePortions>0?r.basePortions:null;
  const factor=base&&Number.isFinite(portions)&&portions>0?portions/base:1;
  const selected=choiceSelection(r,saved,registry),gs=choiceGroups(r,registry),rows=ingredients(r).map(i=>({...i,quantity:scale(i.quantity,factor),originalQuantity:i.quantity}));
  for(const g of gs){const o=g.options.find(o=>o.id===selected[g.id]);if(o)rows.push({...o,choiceGroupId:g.id,quantity:scale(o.quantity,factor),originalQuantity:o.quantity})}
  return rows
 }
 // Source-tagged rows are a pure projection for later shopping UI. Existing manual/legacy rows are not guessed.
 function replaceContribution(existing,r,saved={},portions=null,registry=null){
  const rid=String(r.id),prior=existing.filter(x=>x.recipeContribution===rid),rows=projectIngredients(r,saved,portions,registry).filter(x=>x.shopping!==false);
  return [...copy(existing.filter(x=>x.recipeContribution!==rid)),...rows.map((x,i)=>{const title=[x.name,x.quantity].filter(Boolean).join(' — '),key=x.choiceGroupId?'choice:'+x.choiceGroupId+':'+x.id:x.id?'ingredient:'+x.id:'legacy:'+i;return {title,checked:!key.startsWith('legacy:')&&prior.some(p=>p.contributionKey===key&&p.title===title&&p.checked),recipeContribution:rid,contributionKey:key}})]
 }
 function methodGroups(r){
  const old=r.methods??[],actual=r.methodGroups??[];check(Array.isArray(old)&&Array.isArray(actual),'methods');
  return [...(old.length?[{id:'legacy-method',required:true,defaultOptionId:old[0]?.id,options:old.map(m=>({id:m.id,title:m.title}))}]:[]),...actual]
 }
 function methodSelection(r,saved={}){
  const gs=methodGroups(r),sel=Object.create(null);check(obj(saved),'method selection');
  for(const g of gs){let v=own(saved,g.id)?saved[g.id]:g.defaultOptionId??null;if(g.required&&g.options.length===1&&!g.options.some(o=>o.id===v))v=g.options[0].id;check(v===null?!g.required:g.options.some(o=>o.id===v),'method selection incomplete');sel[g.id]=v}
  check(Object.keys(saved).every(k=>gs.some(g=>g.id===k)),'unknown method group');
  for(const g of gs){const o=g.options.find(o=>o.id===sel[g.id]);for(const x of o?.excludes??[])check(sel[x.groupId]!==x.optionId,'excluded methods')}
  return sel
 }
 function matches(e,sel){return e.conditions==null||e.conditions.length===0||e.conditions.some(c=>Object.entries(c).every(([k,vs])=>own(sel,k)&&vs.includes(sel[k])))}
 function methodSteps(r,saved={}){
  const sel=methodSelection(r,saved),old=r.methods??[],legacy=old.find(m=>m.id===sel['legacy-method']);
  return groups(r).flatMap(g=>matches(g,sel)&&(g.methodId==null||g.methodId===sel['legacy-method'])?g.steps.filter(s=>matches(s,sel)&&(!old.length||legacy?.routeStepIds.includes(s.id))):[])
 }
 function unique(items,label){const ids=new Set();for(const x of items){check(obj(x)&&ident(x.id)&&!ids.has(x.id),label);ids.add(x.id)}return ids}
 function validateRecipe(r,base){
  check(obj(r)&&Number.isSafeInteger(r.id)&&r.id>0&&text(r.title),'recipe ID/title');
  for(const k of ['markdown','sourceMarkdown','category','cookingTime','yieldLabel','difficulty','recipeTip','tip','file'])if(r[k]!=null)check(typeof r[k]==='string',k);
  if(r.basePortions!=null)check(Number.isFinite(r.basePortions)&&r.basePortions>=0,'portions');
  if(r.ingredients!=null){check(Array.isArray(r.ingredients),'ingredients');for(const i of r.ingredients)check(obj(i)&&text(i.name??i.product??i.title)&&typeof(i.quantity??i.amount??'')==='string','ingredient')}
  if(r.ingredientDetails!=null)check(Array.isArray(r.ingredientDetails),'ingredientDetails');
  const detailIds=unique(r.ingredientDetails??[],'ingredientDetails ID'),baseIds=new Set();
  for(const i of r.ingredients??[])if(i.id!=null){check(ident(i.id)&&!baseIds.has(i.id),'ingredient ID');baseIds.add(i.id)}
  choiceGroups(r);
  const gs=methodGroups(r),gids=unique(gs,'method group ID'),opts=new Map();
  for(const g of gs){check(Array.isArray(g.options)&&g.options.length&&typeof g.required==='boolean','method options');opts.set(g.id,unique(g.options,'method option ID'));check(g.defaultOptionId==null||opts.get(g.id).has(g.defaultOptionId),'method default')}
  for(const g of gs)for(const o of g.options){if(o.excludes!=null){check(Array.isArray(o.excludes),'exclusions');for(const e of o.excludes)check(obj(e)&&opts.get(e.groupId)?.has(e.optionId),'exclusion reference')}}
  function conditions(x){if(Array.isArray(x)){x.forEach(conditions);return}if(!obj(x))return;if(x.conditions!=null){check(Array.isArray(x.conditions),'conditions');for(const c of x.conditions){check(obj(c)&&Object.keys(c).length,'condition clause');for(const [k,v] of Object.entries(c))check(gids.has(k)&&Array.isArray(v)&&v.length&&new Set(v).size===v.length&&v.every(y=>y===null?!gs.find(g=>g.id===k).required:opts.get(k).has(y)),'condition reference')}}for(const [k,v] of Object.entries(x))if(k!=='conditions')conditions(v)}
  conditions(r);
  const all=rawGroups(r);check(Array.isArray(all),'stepGroups');
  const stepIds=new Set(),groupIds=new Set(),timerIds=new Set();
  let structured=all.length>0;
  for(const g of all){
   check(obj(g),'group object');if(g.id!=null){check(ident(g.id)&&!groupIds.has(g.id),'group ID');groupIds.add(g.id)}
   if(g.methodId!=null)check(opts.get('legacy-method')?.has(g.methodId),'method reference');
   if(g.steps!=null)check(Array.isArray(g.steps),'group steps');if(!g.steps?.length){structured=false;continue}
   for(const s of g.steps){
    check(obj(s),'step object');if(s.id!=null){check(ident(s.id)&&!stepIds.has(s.id),'step ID');stepIds.add(s.id)}else structured=false;
    if(!instruction(s))structured=false;
    if(s.image!=null&&s.image!=='')check(validAsset(s.image,base),'step image path');
    if(s.ingredientIds!=null)check(Array.isArray(s.ingredientIds)&&s.ingredientIds.every(i=>detailIds.has(i)||baseIds.has(i)),'step ingredient reference');
    if(s.timers!=null){check(Array.isArray(s.timers),'timers');for(const t of s.timers){check(obj(t)&&Number.isFinite(t.minSeconds)&&t.minSeconds>0&&(t.maxSeconds==null||Number.isFinite(t.maxSeconds)&&t.maxSeconds>=t.minSeconds),'timer range');if(t.id!=null){check(ident(t.id)&&!timerIds.has(t.id),'timer ID');timerIds.add(t.id)}}}
   }
  }
  for(const m of r.methods??[])check(Array.isArray(m.routeStepIds)&&m.routeStepIds.length&&new Set(m.routeStepIds).size===m.routeStepIds.length&&m.routeStepIds.every(id=>stepIds.has(id)),'method step reference');
  for(const g of all)for(const s of g.steps??[])if(s.timing?.mode==='included')check(stepIds.has(s.timing.includedIn),'included step reference');
  if(r.overview!=null){check(Array.isArray(r.overview),'overview');for(const o of r.overview)check(obj(o)&&Array.isArray(o.stepIds)&&o.stepIds.every(id=>stepIds.has(id)),'overview reference')}
  for(const k of ['dishImage','ingredientImage'])if(r[k]!=null&&r[k]!=='')check(validAsset(r[k],base),k);
  check(structured||markdownRoute(r),'no available instruction');
  if(gs.length&&structured){let visited=0,usable=0;const walk=(i,sel)=>{check(++visited<=10000,'method combinations exceed validation limit');if(i===gs.length){let steps;try{steps=methodSteps(r,sel)}catch{return}check(steps.some(s=>instruction(s)&&s.timing?.mode!=='included'),'empty method route');usable++;return}const g=gs[i];for(const v of [...(!g.required?[null]:[]),...g.options.map(o=>o.id)])walk(i+1,{...sel,[g.id]:v})};walk(0,{});check(usable>0,'no compatible method route')}
  return {structured,markdown:markdownRoute(r)}
 }
 function unpack(v){if(Array.isArray(v))return v;if(obj(v)&&v.schemaVersion===1&&Array.isArray(v.recipes))return v.recipes;fail('unknown catalog schema')}
 function validate(v,base){
  const rows=unpack(v);check(rows.length>0&&rows.length<=9999,'empty or excessive catalog');const ids=new Set(),steps=new Set();
  for(const r of rows){validateRecipe(r,base);check(!ids.has(r.id),'duplicate recipe ID');ids.add(r.id);for(const g of groups(r))for(const s of g.steps)if(s.id!=null){check(!steps.has(s.id),'duplicate global step ID');steps.add(s.id)}}return rows
 }
 function catalogValid(v,base){try{validate(v,base);return true}catch{return false}}
 function methodQuantity(item,selection){
  const variants=(item.quantityVariants??[]).filter(v=>matches(v,selection));check(variants.length<=1,'ambiguous quantity');return copy(variants.length?variants[0].quantity:item.quantity??null)
 }
 function methodProjection(r,saved={}){
  const selection=methodSelection(r,saved),logical=methodSteps(r,selection),active=logical.filter(s=>s.timing?.mode!=='included');
  const equipment=[...new Set([...(r.commonEquipment32??[]),...methodGroups(r).flatMap(g=>g.options.find(o=>o.id===selection[g.id])?.equipment??[]),...logical.flatMap(s=>s.equipment??[])])];
  const items=(r.ingredientDetails??[]).filter(i=>matches(i,selection)).map(i=>({...copy(i),calculatedQuantity:methodQuantity(i,selection),alternatives:(i.alternatives32??i.alternatives??[]).filter(o=>matches(o,selection)).map(o=>({...copy(o),calculatedQuantity:methodQuantity(o,selection)}))}));
  const estimate=(r.routeEstimates32??[]).find(e=>Object.keys(selection).every(k=>e.selectedMethods?.[k]===selection[k]));
  let time=estimate?.time?copy(estimate.time):null;
  if(!time&&active.length&&active.every(s=>s.timing?.mode==='sequential'&&Number.isFinite(s.timing.elapsedSeconds?.min)&&Number.isFinite(s.timing.elapsedSeconds?.max)&&s.timing.elapsedSeconds.min>=0&&s.timing.elapsedSeconds.max>=s.timing.elapsedSeconds.min))time={minMinutes:active.reduce((a,s)=>a+s.timing.elapsedSeconds.min,0)/60,maxMinutes:active.reduce((a,s)=>a+s.timing.elapsedSeconds.max,0)/60,estimated:true};
  return {selection,logical:copy(logical),active:copy(active),equipment,items,time}
 }
 function model(r){const original=copy(r),route=validateRecipe(r);
  return {original,id:r.id,title:r.title,basePortions:r.basePortions>0?r.basePortions:null,difficulty:difficulty(r.difficulty),cookingTime:r.cookingTime??null,time:r.time??timeRange(r.cookingTime),yieldLabel:r.yieldLabel??null,ingredients:ingredients(r),groups:copy(groups(r)),methods:copy(methodGroups(r)),choices:choiceGroups(r),route,notes:copy(r.notes??[]),tip:r.recipeTip??r.tip??null,equipment:copy(r.equipment??r.commonEquipment32??[]),overview:copy(r.overview??[]),sourceMarkdown:md(r),source:r.file??null,dishImage:r.dishImage??null,ingredientImage:r.ingredientImage??null}
 }
 function timeRange(label){
  if(typeof label!=='string')return null;
  const s=label.trim(),approx=/^[≈~]|^около\s+/iu.test(s),clean=s.replace(/^[≈~]\s*|^около\s+/iu,'');
  const m=clean.match(/^(\d+(?:[,.]\d+)?)\s*(?:[–—-]\s*(\d+(?:[,.]\d+)?)\s*)?(мин(?:ут[аы]?)?\.?|ч(?:ас(?:а|ов)?)?\.?)$/iu);
  if(m){const factor=/^ч/iu.test(m[3])?60:1,low=number(m[1])*factor,high=m[2]?number(m[2])*factor:low;return low>0&&high>=low?{minMinutes:low,maxMinutes:high,estimated:approx||low!==high}:null}
  const h=clean.match(/^(\d+)\s*ч\.?\s*(\d+)\s*мин\.?$/iu);if(h){const n=Number(h[1])*60+Number(h[2]);return n>0?{minMinutes:n,maxMinutes:n,estimated:approx}:null}
  return null
 }
 function pinRecipe(r,{stepId=null,methods={},choices={}}={}){return {recipe:copy(r),stepId,methods:copy(methods),choices:copy(choices)}}
 function legacyPhotos(html,rows){
  const data=html.match(/\bDATA\s*=\s*(\[.*?\])\s*,META\s*=/s),images=html.match(/\bPHOTOS\s*=\s*(\{[^}]+\})\s*,ICONS\s*=/),out=new Map();
  if(!data||!images)return out;const list=JSON.parse(data[1]),p=JSON.parse(images[1]);if(!Array.isArray(list)||!obj(p))return out;
  list.forEach((v,i)=>{if(!obj(v)||!text(v.title)||typeof p[i]!=='string'||!/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(p[i]))return;
   const matches=rows.filter(r=>r.title===v.title),id=Number.isSafeInteger(v.id)?v.id:own(aliases,v.title)?aliases[v.title]:matches.length===1?matches[0].id:null;
   if(id!=null&&!out.has(String(id)))out.set(String(id),p[i])
  });return out
 }
 async function digest(algorithm,bytes){const out=await root.crypto.subtle.digest(algorithm,bytes);return [...new Uint8Array(out)].map(x=>x.toString(16).padStart(2,'0')).join('')}
 async function blobSHA(bytes){const prefix=new TextEncoder().encode('blob '+bytes.byteLength+'\0'),all=new Uint8Array(prefix.length+bytes.byteLength);all.set(prefix);all.set(new Uint8Array(bytes),prefix.length);return digest('SHA-1',all)}
 async function bounded(fetcher,url,options,timeout,consume){
  const controller=new AbortController();let timer;
  try{return await Promise.race([(async()=>{const r=await fetcher(url,{...options,signal:controller.signal});return consume(r)})(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('book request timeout'))},timeout)})])}
  finally{clearTimeout(timer)}
 }
 async function fetchBook(fetcher,base,{timeout=20000}={}){
  const options={cache:'no-store',credentials:'omit',redirect:'error'};
  const bytes=await bounded(fetcher,new URL('../data.json',base).href,options,timeout,async r=>{check(r.ok,'catalog HTTP '+r.status);const n=await r.arrayBuffer();check(n.byteLength>0&&n.byteLength<=16*1024*1024,'catalog size');return n});
  const rows=validate(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),base);
  const hash=await digest('SHA-256',bytes);let manifest=null,source='same-origin',res;const choiceIcons=new Set();
  try{res=await bounded(fetcher,new URL('../recipes/sync-manifest.json',base).href,options,timeout,async r=>({ok:r.ok,status:r.status,body:r.ok?await r.text():null}))}catch{}
  if(res?.ok){check(res.body.length<=2*1024*1024,'manifest size');const m=JSON.parse(res.body);check(obj(m)&&m.schema===1&&/^[a-f0-9]{40}$/.test(m.ref)&&obj(m.files)&&obj(m.files['data.json']),'manifest schema');
   const d=m.files['data.json'];check(d.size===bytes.byteLength&&d.sha===await blobSHA(bytes),'manifest/data mismatch');
   for(const row of rows)for(const g of choiceGroups(row))for(const o of g.options){check(obj(m.iconRules)&&own(m.iconRules,o.iconKey)&&obj(m.files['recipes/product-icons/'+o.iconKey+'.webp']),'unverified choice icon');choiceIcons.add(o.iconKey)}
   manifest={ref:m.ref,blob:d.sha};source='manifest-verified'
  }else if(res&&![404,403,401,503,502,504].includes(res.status))fail('manifest HTTP '+res.status);
  if(!manifest)check(rows.every(r=>!own(r,'ingredientChoices')),'choice registry unavailable');
  return {rows,hash,source,manifest,...(choiceIcons.size?{choiceIcons:[...choiceIcons]}:{})}
 }
 root.ChefBook={methodQuantity,methodProjection,timeRange,validate,catalogValid,validateRecipe,unpack,model,ingredients,markdownIngredients,markdownRoute,instruction,groups,quantity,scale,difficulty,assetPath,choiceGroups,choiceSelection,projectIngredients,replaceContribution,methodGroups,methodSelection,methodSteps,pinRecipe,legacyPhotos,digest,blobSHA,fetchBook};
 if(typeof module!=='undefined')module.exports=root.ChefBook;
})(globalThis);
