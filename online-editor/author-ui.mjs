import {categories,icons,authorReadiness,authorMarkdown,isOptionalIngredient,setOptionalIngredient,canEditAuthorIngredients,authorChoiceGroups,makeAuthor,emptyAuthor,existingGroups} from './authoring.mjs';
import {describeAuthorChanges} from './status.mjs';
import {iconFor} from './icons.mjs';
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x};
const clone=x=>JSON.parse(JSON.stringify(x));
export function showAuthor(app,result,{api,note,onDirty,onBack,onLegacy,error}){
 let d=clone(result.doc),savedDoc=clone(result.doc),revision=result.revision,dirty=false,saving=false,uploading=0,productImages=result.productImages??[],review=result.review??null;
 const ingredientsLocked=!canEditAuthorIngredients(result.doc);
 const baselineDoc=result.existing&&result.original?makeAuthor(result.original,existingGroups(result.original)):emptyAuthor(result.doc.id);
 const publishedAssets={dishImage:result.original?.dishImage??null,ingredientImage:result.original?.ingredientImage??null};
 const withPublishedAssets=doc=>({...doc,publishedAssets});
 const compare=(before,after)=>describeAuthorChanges(withPublishedAssets(before),withPublishedAssets(after));
 const localComparison=()=>compare(baselineDoc,d);
 const unsavedComparison=()=>compare(savedDoc,d);
 const statusView=()=>{
  const pending=unsavedComparison(),effective=localComparison(),base=result.status??{state:result.existing?'published':'new-draft',label:result.existing?'Опубликован':'Новый черновик',explanation:'Статус сервера пока не получен.',changes:[],missing:[]};
  const authoritative=['conflict','unknown','publishing','review','review-closed','merge-pending'];
  if(pending.changed&&authoritative.includes(base.state))return {...base,explanation:(base.explanation||'')+' В этой вкладке также есть несохранённые правки; они не отправлялись.',unsaved:true,localChanges:effective.changes};
  if(pending.changed){
   if(!effective.changed)return {...base,label:base.label||'Опубликован',explanation:'В форме есть несохранённый возврат к опубликованным значениям. Сохраните или отмените правки; новая публикация не требуется.',changes:[],unsavedRevert:true};
   return {...base,state:'unsaved',label:'Есть несохранённые изменения',explanation:'Изменения ещё не сохранены. Публикация отправит только успешно сохранённую ревизию.',changes:effective.changes,unsaved:true};
  }
  return {...base,changes:effective.changes};
 };
 const syncDirty=()=>{dirty=!equalDoc(d,savedDoc);onDirty(dirty||saving||uploading>0);refreshStatus()};
 const equalDoc=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const mark=()=>{syncDirty();note(dirty?'Есть несохранённые изменения в авторском черновике':'Изменения отменены')};
 const busy=()=>{if(saving||uploading){note('Дождитесь завершения сохранения или загрузки изображения.');return true}return false};
 const btn=(t,fn,cls)=>{const b=el('button',t,cls);b.type='button';b.onclick=()=>Promise.resolve().then(fn).catch(error);return b};
 const field=(title,value,set,{tag='input',options=null,type='text',max=4000,disabled=false}={})=>{
  const l=el('label',title),i=el(options?'select':tag);if(options)for(const v of options){const o=el('option',v);o.value=v;i.append(o)}else if(tag==='input')i.type=type;
  i.value=value??'';i.maxLength=max;i.disabled=disabled;i.oninput=()=>{set(type==='number'?Number(i.value):i.value);mark()};l.append(i);return l;
 };
 const move=(a,i,n)=>{if(i+n<0||i+n>=a.length)return;[a[i],a[i+n]]=[a[i+n],a[i]];mark();render()};
 const remove=(a,i)=>{if(!confirm('Удалить этот элемент из черновика?'))return;const x=a[i];if(x?.id)delete d.artwork[x.id];if(Array.isArray(x?.steps))for(const s of x.steps)delete d.artwork[s.id];a.splice(i,1);mark();render()};
 const actions=(a,i,locked=false)=>{const x=el('div',undefined,'actions');for(const [t,fn] of [['↑',()=>move(a,i,-1)],['↓',()=>move(a,i,1)],['Удалить',()=>remove(a,i)]]){const b=btn(t,fn);b.disabled=locked;x.append(b)}return x};
 const add=(a,x)=>{a.push(x);mark();render()};
 async function save(){
  if(busy())return false;if(review){note('Черновик отправлен на проверку. Сначала завершите или закройте Pull Request.');return false}
  syncDirty();if(!dirty)return true;
  saving=true;syncDirty();const snapshot=clone(d);note('Сохраняю авторский черновик…');try{
   const r=await api('author/'+d.id,{revision,sourceBase:result.sourceBase,legacyRevision:result.legacyRevision,doc:snapshot});
   const editedDuringSave=!equalDoc(d,snapshot);Object.assign(result,r);revision=r.revision;savedDoc=clone(r.doc??snapshot);if(!editedDuringSave)d=clone(savedDoc);review=r.review??null;productImages=r.productImages??productImages;
   syncDirty();note(dirty?'Сохранена предыдущая версия; есть более свежие правки':r.revision?'Авторский черновик сохранён':'Содержимое совпадает с опубликованной версией. Лишняя копия черновика удалена.');return !dirty;
  }catch(e){if(!e.status||e.status===409||e.status>=500){result.status={state:e.status===409?'conflict':'unknown',label:e.status===409?'Конфликт версий':'Статус неизвестен',explanation:'Сервер не подтвердил сохранение. Ввод остаётся в этой вкладке; повторите проверку связи перед продолжением.',changes:result.status?.changes??[],missing:authorReadiness(d)};result.canSubmit=false;refreshStatus()}throw e
  }finally{saving=false;syncDirty()}
 }
 function imagePicker(key,label,originalPath){
  const box=el('section');box.append(el('h3',label));
  if(result.original?.artworkException&&!originalPath&&!d.artwork[key])box.append(el('p','Иллюстрация отсутствует из-за исчерпания квоты. Загрузите оригинал.','muted'));
  if(d.artwork[key]||originalPath){const img=el('img');img.className='author-image';img.alt=label;img.src=d.artwork[key]?'./api/author/'+d.id+'/asset/'+d.artwork[key]:'./api/author/'+d.id+'/image?key='+encodeURIComponent(key);img.onerror=()=>img.remove();box.append(img)}
  const input=el('input');input.type='file';input.accept='image/webp,.webp';input.setAttribute('aria-label',label+' — загрузить WebP');
  input.onchange=async()=>{const file=input.files?.[0];if(!file)return;if(busy())return;uploading++;syncDirty();try{if(file.size>2*1024*1024)throw Error('Максимальный размер WebP — 2 МБ');const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));const r=await api('author/'+d.id+'/asset',{data:btoa(binary),sourceBase:result.sourceBase,legacyRevision:result.legacyRevision});d.artwork[key]=r.asset;mark();render()}catch(e){error(e)}finally{uploading--;syncDirty()}};
  box.append(input,el('p','WebP, до 2 МБ. Изображение сохраняется только в личном черновике.','muted'));
  if(d.artwork[key])box.append(btn('Убрать загруженное изображение',()=>{delete d.artwork[key];mark();render()}));
  return box;
 }
 const discardChanges=()=>{
  if(busy())return false;
  if(dirty&&!confirm('Отменить все несохранённые изменения? Последний сохранённый черновик останется без изменений.'))return false;
  d=clone(savedDoc);syncDirty();return true
 };
 const cancelChanges=()=>{if(discardChanges()){render();note('Несохранённые изменения отменены. Последняя сохранённая версия восстановлена.')}};
 const leaveWithoutSave=fn=>{if(busy())return;if(dirty&&!confirm('Выйти без сохранения? Все несохранённые изменения будут потеряны.'))return;d=clone(savedDoc);syncDirty();fn()};
 const backToBook=()=>{if(busy())return;if(!dirty){onBack();return}
  const choice=el('section');choice.id='author-exit-choice';choice.setAttribute('role','group');choice.setAttribute('aria-label','Несохранённые изменения');
  choice.append(el('h3','У вас есть несохранённые изменения'),el('p','Сохранить их перед выходом или вернуться к последней сохранённой версии?'));
  const buttons=el('div',undefined,'actions');buttons.append(btn('Сохранить и выйти',async()=>{if(await save())onBack()},'primary'),btn('Выйти без сохранения',()=>leaveWithoutSave(onBack)),btn('Продолжить редактирование',()=>choice.remove()));choice.append(buttons);
  app.querySelector('#author-exit-choice')?.remove();app.prepend(choice);choice.scrollIntoView({block:'nearest'});buttons.querySelector('button').focus()
 };
 const editControls=()=>{const bar=el('div',undefined,'actions');bar.append(btn('← К книге',backToBook),btn('Сохранить черновик',save,'primary'),btn('Отменить изменения',cancelChanges),btn('Выйти без сохранения',()=>leaveWithoutSave(onBack)));return bar};
 function generalAdvice(){
  const general=el('section');general.id='author-recipe-tip';general.append(el('h2','Совет Гнома — общий для всего рецепта'),el('p','Используется как общий совет, если у шага нет своего совета. Необязательное поле.','muted'));
  if(d.meta.recipeTip){
   const f=field('Общий совет Гнома',d.meta.recipeTip,v=>d.meta.recipeTip=v,{tag:'textarea',max:2000});
   general.append(f);const controls=el('div',undefined,'actions');
   controls.append(btn('Редактировать общий совет',()=>f.querySelector('textarea').focus()),btn('Удалить общий совет',()=>{if(confirm('Удалить общий совет Гнома из черновика?')){d.meta.recipeTip='';mark();render()}}));general.append(controls)
  }else{
   general.append(el('p','Общий совет отсутствует.','muted'),btn('+ Общий совет Гнома',()=>{
    general.replaceChildren(el('h2','Совет Гнома — общий для всего рецепта'));const f=field('Общий совет Гнома','',v=>d.meta.recipeTip=v,{tag:'textarea',max:2000});general.append(f,btn('Готово',()=>render()));f.querySelector('textarea').focus()
   }))
  }
  return general
 }
 function stepAdvice(s){
  const box=el('section',undefined,'author-step-advice');box.dataset.stepId=s.id;box.append(el('h4','Совет Гнома к этому шагу'));
  if(!s.advice?.length)box.append(el('p','Отдельного совета нет. При наличии используется общий совет рецепта.','muted'));
  for(const [ai,a] of (s.advice??[]).entries()){
   const ab=el('div',undefined,'ingredient');const f=field(a.type==='warning'?'Предупреждение':'Совет Гнома',a.text,v=>a.text=v,{tag:'textarea',max:2000});
   const type=field('Тип совета',a.type,v=>{a.type=v;mark();render()},{options:[...new Set(['tip','warning',a.type])]});
   const controls=el('div',undefined,'actions');controls.append(btn('Редактировать совет',()=>f.querySelector('textarea').focus()),btn('Удалить совет',()=>remove(s.advice,ai)));
   for(const [t,n] of [['↑',-1],['↓',1]]){const b=btn(t,()=>move(s.advice,ai,n));b.disabled=ai+n<0||ai+n>=s.advice.length;controls.append(b)}
   ab.append(type,f,controls);box.append(ab)
  }
  const addAdvice=type=>{const a=s.advice??=[];if(a.length>=20)throw Error('Не более 20 советов на шаг');add(a,{type,text:''});[...app.querySelectorAll('.author-step-advice')].find(x=>x.dataset.stepId===s.id)?.querySelectorAll('textarea')[a.length-1]?.focus()};
  const controls=el('div',undefined,'actions');controls.append(btn('+ Совет Гнома',()=>addAdvice('tip')),btn('+ Предупреждение',()=>addAdvice('warning')));box.append(controls);return box
 }
 const normalizeName=s=>String(s).toLowerCase().replace(/ё/g,'е').trim().replace(/\s+/g,' ');
 const productRef=r=>r.image??productImages.find(p=>p.ref.startsWith('asset:')&&p.names.some(n=>normalizeName(n)===normalizeName(r.name)))?.ref??productImages.find(p=>p.ref==='library:'+iconFor(r.name))?.ref;
 const productUrl=ref=>'./api/author/'+d.id+'/product-image?ref='+encodeURIComponent(ref);
 function ingredientPhoto(r){
  const box=el('section',undefined,'author-product-photo');box.append(el('h4','Фотография ингредиента'));
  const current=productRef(r);
  if(current){const img=el('img');img.className='author-product-image';img.alt='Фото ингредиента: '+r.name;img.src=productUrl(current);img.onerror=()=>{img.replaceWith(el('p','Не удалось загрузить фото','muted'))};box.append(img)}
  else box.append(el('p','Фотография отсутствует','muted'));
  const choose=el('details');choose.append(el('summary',current?'Выбрать другое фото':'Выбрать из существующих'));
  const filter=el('input');filter.placeholder='Поиск изображения';filter.setAttribute('aria-label','Поиск фотографии продукта');const list=el('div',undefined,'author-product-library');
  function populate(){const term=normalizeName(filter.value);const found=productImages.filter(p=>!term||p.names.some(n=>normalizeName(n).includes(term)));list.replaceChildren();if(!found.length)list.append(el('p','Нет подходящих фотографий','muted'));for(const p of found){const choice=btn(p.names[0],()=>{r.image=p.ref;mark();render()});choice.setAttribute('aria-label','Выбрать фото: '+p.names[0]);const img=el('img');img.src=productUrl(p.ref);img.alt='';img.loading='lazy';choice.prepend(img);list.append(choice)}}
  filter.oninput=populate;choose.ontoggle=()=>{if(choose.open)populate()};choose.append(filter,list);box.append(choose);
  const input=el('input');input.type='file';input.accept='image/webp,.webp';input.setAttribute('aria-label','Загрузить фотографию ингредиента');input.onchange=async()=>{const file=input.files?.[0];if(!file||busy())return;uploading++;syncDirty();try{if(file.size>2*1024*1024)throw Error('Максимальный размер WebP — 2 МБ');const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));const uploaded=await api('author/'+d.id+'/asset',{data:btoa(binary),sourceBase:result.sourceBase,legacyRevision:result.legacyRevision});r.image='asset:'+uploaded.asset;mark();render()}catch(e){error(e)}finally{uploading--;syncDirty()}};
  box.append(input,el('p','Загрузить новую фотографию: WebP, до 2 МБ.','muted'));if(r.image)box.append(btn('Вернуть автоматический выбор',()=>{delete r.image;mark();render()}));return box
 }
 function render(){
  app.replaceChildren();
  if(result.original?.artworkException)app.append(el('p','Графика требует дозаполнения: '+(result.original.artworkException.missingPaths.length+(result.original.artworkException.missingIngredientIcons?.length??0))+' файлов в опубликованной версии.','muted'));
  const bar=editControls();
  if(result.existing&&revision===0)bar.append(btn('На выбор — редактор вариантов',()=>{if(busy())return;if(dirty){leaveWithoutSave(onLegacy);return}onDirty(false);onLegacy()}));
  app.append(bar,el('h1',d.meta.title||'Новый рецепт'));
  const statusPanel=el('section',undefined,'recipe-status');statusPanel.setAttribute('aria-live','polite');
  app.append(statusPanel,el('p','Полный авторский черновик · '+(result.existing?'ID '+d.id:'Временный ID '+d.id)+(result.liveMode?' · актуальная книга GitHub.':' · публикация отключена.'),'muted'));
  refreshStatus();
  if(d.legacyLocked)app.append(el('p',ingredientsLocked?'В этом рецепте есть связанные условия. Ингредиенты, инструкции и структура шагов защищены, чтобы не потерять условия.':'Варианты продуктов можно редактировать здесь. Инструкции и структура шагов защищены от случайного изменения.','warning'));
  const meta=el('section');meta.append(el('h2','Основные данные'));
  for(const [k,t,o] of [['title','Название рецепта',{max:200}],['category','Категория',{options:categories}],['cookingTime','Время приготовления',{max:80}],['catalogLabel','Подпись каталога',{max:22}],['catalogIcon','Иконка категории',{options:icons}],['yieldLabel','Выход блюда',{max:100}],['basePortions','Базовое количество порций (0 — без пересчёта)',{type:'number'}],['difficulty','Сложность',{options:['Легко','Средне','Сложно']}]]){
   meta.append(field(t,d.meta[k],v=>d.meta[k]=v,o))
  }
  app.append(meta,imagePicker('dish','Фотография блюда',result.original?.dishImage));
  const ing=el('section');ing.append(el('h2','Ингредиенты'),el('p','Укажите режим каждого продукта: обязательный, по желанию или на выбор. Альтернативы объединяются в группы; шаги приготовления автоматически не изменяются.','muted'));
  for(const [i,r] of d.ingredients.entries()){
   const box=el('div',undefined,'ingredient author-ingredient');const fields=el('div');let photo=ingredientPhoto(r);
   const mode=field('Режим продукта',r.choiceGroup?'На выбор':isOptionalIngredient(r)?'По желанию':'Обязательный',v=>{
    if(v==='На выбор'){setOptionalIngredient(r,false);r.choiceGroup??='choice-'+crypto.randomUUID()}
    else {r.choiceGroup=null;setOptionalIngredient(r,v==='По желанию')}
    mark();render()
   },{options:['Обязательный','По желанию','На выбор'],disabled:ingredientsLocked});
   mode.querySelector('select').setAttribute('aria-label','Режим продукта');
   const name=field('Название продукта',r.name,v=>{r.name=v;const next=ingredientPhoto(r);photo.replaceWith(next);photo=next},{max:200,disabled:ingredientsLocked});
   const qty=field('Количество и единица',r.quantity,v=>r.quantity=v,{max:120,disabled:ingredientsLocked});
   fields.append(name,qty,field('Группа ингредиентов',r.group,v=>r.group=v,{max:120,disabled:ingredientsLocked}),mode);
   if(r.choiceGroup){
    const l=el('label','Группа «На выбор»'),select=el('select');select.disabled=ingredientsLocked;select.setAttribute('aria-label','Группа «На выбор»');
    for(const [id,rs] of authorChoiceGroups(d)){const o=el('option',rs.map(x=>x.name||'Новый продукт').join(' / '));o.value=id;select.append(o)}
    const fresh=el('option','Создать отдельную группу');fresh.value='new';select.append(fresh);select.value=r.choiceGroup;
    select.onchange=()=>{r.choiceGroup=select.value==='new'?'choice-'+crypto.randomUUID():select.value;mark();render()};l.append(select);
    const addVariant=btn('+ Добавить альтернативу',()=>{add(d.ingredients,{name:'',quantity:'',group:r.group,choiceGroup:r.choiceGroup})});addVariant.disabled=ingredientsLocked;
    fields.append(l,addVariant)
   }
   fields.append(actions(d.ingredients,i,ingredientsLocked));box.append(fields,photo);ing.append(box)
  }
  if(!ingredientsLocked)ing.append(btn('+ Добавить ингредиент',()=>add(d.ingredients,{name:'',quantity:'',group:'Ингредиенты'})));
  app.append(ing);
  const steps=el('section');steps.append(el('h2','Приготовление'));
  for(const [gi,g] of d.stepGroups.entries()){
   const gb=el('section');gb.append(field('Заголовок группы',g.title,v=>g.title=v,{disabled:d.legacyLocked}),actions(d.stepGroups,gi,d.legacyLocked));
   const alt=el('label','Альтернативный способ'),ch=el('input');ch.type='checkbox';ch.checked=g.alternative;ch.disabled=d.legacyLocked;ch.onchange=()=>{g.alternative=ch.checked;mark()};alt.prepend(ch);gb.append(alt);
   for(const [si,s] of g.steps.entries()){
    const sb=el('section');sb.append(el('h3','Шаг '+(si+1)),field('Название шага',s.title,v=>s.title=v,{max:200,disabled:d.legacyLocked}),field('Инструкция приготовления',s.text,v=>s.text=v,{tag:'textarea',disabled:d.legacyLocked}),actions(g.steps,si,d.legacyLocked));
    for(const [ti,t] of s.timers.entries()){
     const tb=el('div');tb.append(field('Название таймера',t.label,v=>t.label=v,{max:200,disabled:d.legacyLocked}),field('Минимум (секунды)',t.minSeconds,v=>t.minSeconds=v,{type:'number',disabled:d.legacyLocked}),field('Максимум (секунды)',t.maxSeconds,v=>t.maxSeconds=v,{type:'number',disabled:d.legacyLocked}),actions(s.timers,ti,d.legacyLocked));sb.append(tb)
    }
    if(!d.legacyLocked)sb.append(btn('+ Таймер',()=>add(s.timers,{label:'',minSeconds:60,maxSeconds:60})));
    sb.append(imagePicker(s.id,'Иллюстрация шага',s.image),stepAdvice(s));gb.append(sb)
   }
   if(!d.legacyLocked)gb.append(btn('+ Добавить шаг',()=>add(g.steps,{id:d.id+'-'+crypto.randomUUID(),title:'',text:'',timers:[]})));
   steps.append(gb)
  }
  if(!d.legacyLocked)steps.append(btn('+ Добавить группу шагов',()=>add(d.stepGroups,{title:'Приготовление',alternative:false,steps:[]})));
  app.append(steps,generalAdvice());
  const notes=el('section');notes.append(el('h2','Заметки'),field('Дополнительные заметки',d.notes,v=>d.notes=v,{tag:'textarea',max:12000}));if(result.original?.markdown){const details=el('details');details.append(el('summary','Исходный Markdown (сохранён без изменений)'),el('pre',result.original.markdown));notes.append(details)}app.append(notes);
  const preview=el('section');preview.append(el('h2','Предпросмотр'),btn('Проверить заполнение и показать рецепт',()=>{const p=authorReadiness(d);preview.querySelector('pre')?.remove();preview.append(el('pre',(p.length?'Не заполнено: '+p.join(', ')+'\n\n':'Основные поля заполнены; требуется проверка совместимости и иллюстраций.\n\n')+authorMarkdown(d)))}),btn('Сохранить черновик',save,'primary'));if(result.liveMode){const release=el('section');release.id='author-publication';release.append(el('h2','Публикация в основную книгу'));
  if(review){const link=el('a','Открыть Pull Request №'+review.number);link.href=review.url;link.target='_blank';link.rel='noopener noreferrer';release.append(link);release.append(el('p',review.merged?'Изменения подтверждены в актуальной книге.':review.remoteMerged?'Слияние подтверждено GitHub. Проверяется новая версия основной книги.':review.state==='open'?'Pull Request открыт. Ожидается проверка; публикация ещё не подтверждена.':review.state==='closed'?'Pull Request закрыт без публикации. Черновик можно вернуть к редактированию.':'Статус Pull Request неизвестен. Черновик сохранён.','muted'));
   if(review.merged)release.append(btn('Начать новый черновик опубликованного рецепта',async()=>{if(busy()||dirty)return;if(!confirm('Сохранить прежний черновик в архив и открыть опубликованный рецепт?'))return;await api('live-refresh',{});const r=await api('author/'+d.id+'/archive',{revision});Object.assign(result,r);onDirty(false);location.hash='#/recipe/'+r.id+'/ingredients'}));
   else if(review.state==='closed'&&!review.remoteMerged)release.append(btn('Вернуть черновик после закрытия PR',async()=>{if(busy()||dirty)return;if(!confirm('Pull Request должен быть закрыт без слияния. Вернуть черновик к редактированию?'))return;const r=await api('author/'+d.id+'/release-review',{revision});Object.assign(result,r);d=clone(r.doc);savedDoc=clone(r.doc);revision=r.revision;review=null;render();note('Черновик снова доступен для редактирования')}));
   else release.append(btn('Проверить статус публикации',async()=>{if(busy()||dirty)return;note('Обновляю статус из GitHub и основной книги…');try{await api('live-refresh',{});const fresh=await api('author/'+d.id);Object.assign(result,fresh);d=clone(fresh.doc);savedDoc=clone(fresh.doc);revision=fresh.revision;review=fresh.review??null;productImages=fresh.productImages??productImages;render();note(fresh.status?.explanation||'Статус обновлён')}catch(e){result.status={state:'unknown',label:'Статус неизвестен',explanation:'GitHub или основная книга недоступны. Черновик остаётся сохранённым; публикация не подтверждена.',changes:result.status?.changes??[],missing:authorReadiness(d)};result.canSubmit=false;render();note('Статус неизвестен: '+e.message)}}));
  }else{
   const readiness=authorReadiness(d),effective=localComparison(),status=statusView();
   const submit=btn('Сохранить и отправить на проверку',async()=>{if(busy()||saving)return;if(review)return;const missing=authorReadiness(d);if(missing.length){note('Нельзя отправить рецепт: заполните '+missing.join(', '));refreshStatus();return}if(!localComparison().changed){note('Изменений нет. Рецепт уже опубликован; новая версия не создаётся.');refreshStatus();return}if(dirty){if(!await save())return}if(statusView().state==='conflict'||result.status?.state==='conflict'){note(result.status?.explanation||'Основная книга изменилась. Сначала разрешите конфликт.');return}if(!localComparison().changed){note('Изменений нет. Рецепт уже опубликован; публикация не запускалась.');refreshStatus();return}saving=true;result.status={state:'publishing',label:'Проверяется',explanation:'Сервер проверяет актуальность книги и готовит проверочную версию. Публикация ещё не подтверждена.',changes:localComparison().changes,missing:[]};result.canSubmit=false;syncDirty();note('Проверяю совместимость и отправляю версию на проверку…');try{const sent=await api('author/'+d.id+'/submit',{revision,sourceBase:result.sourceBase,legacyRevision:result.legacyRevision});if(sent.review){review=sent.review;result.status=sent.status??result.status;const fresh=await api('author/'+d.id);Object.assign(result,fresh);review=fresh.review??sent.review;note(fresh.status?.explanation||'Версия отправлена на проверку');render()}else{note('Публикация не подтверждена. Сервер не вернул состояние проверки.');const fresh=await api('author/'+d.id);Object.assign(result,fresh);review=fresh.review??null;render()}}catch(e){result.status={state:e.status===409?'conflict':'unknown',label:e.status===409?'Конфликт с основной книгой':'Статус неизвестен',explanation:e.message||'Запрос не подтверждён сервером. Сохранённый черновик не потерян.',changes:localComparison().changes,missing:authorReadiness(d)};result.canSubmit=false;refreshStatus();note(e.status===409?'Конфликт или изменения устарели: '+e.message:e.status===503?'Статус неизвестен: '+e.message:'Публикация не подтверждена: '+e.message);try{const fresh=await api('author/'+d.id);Object.assign(result,fresh);review=fresh.review??null;render()}catch{}}finally{saving=false;syncDirty()}},'primary');
   submit.disabled=!!review||!result.canSubmit||!effective.changed||readiness.length>0||status.state==='conflict'||status.state==='unknown'||status.state==='publishing';
   submit.title=!effective.changed?'Изменений нет':readiness.length?'Заполните обязательные поля':status.state==='conflict'?'Основная книга изменилась; требуется сверка':'Проверка перед созданием Pull Request';release.append(submit);
   if(!result.canSubmit)release.append(el('p','Для отправки подключите токен GitHub в настройках HA. Не передавайте его в браузер или чат.','warning'));
  }
  app.append(preview,release)}else app.append(preview);
  if(review)for(const e of app.querySelectorAll('input,textarea,select,button')){if(!e.closest('section')&&['← К книге','Выйти без сохранения','Отменить изменения'].includes(e.textContent))continue;if(e.tagName==='BUTTON'&&['Проверить статус публикации','Вернуть черновик после закрытия PR','Начать новый черновик опубликованного рецепта','Проверить заполнение и показать рецепт'].includes(e.textContent))continue;e.disabled=true}
 }
 function refreshStatus(){
  const panel=app.querySelector('.recipe-status');if(!panel)return;
  const view=statusView();view.missing=authorReadiness(d);panel.replaceChildren();panel.dataset.state=view.state??'unknown';
  panel.append(el('strong',view.label||'Статус неизвестен'),el('p',view.explanation||'Статус сервера пока не получен.'));
  if(view.changes?.length){const list=el('ul');for(const item of view.changes)list.append(el('li',item));panel.append(list)}
  if(view.localChanges?.length){panel.append(el('p','Несохранённые правки: '+view.localChanges.join(', '),'muted'))}
  if(view.missing?.length){panel.append(el('p','Для публикации осталось заполнить: '+view.missing.join(', '),'muted'))}
  const publication=app.querySelector('#author-publication');const submit=publication?.querySelector('button');if(submit&&submit.textContent==='Сохранить и отправить на проверку'){
   const readiness=authorReadiness(d),effective=localComparison(),blocked=!!review||!result.canSubmit||!effective.changed||readiness.length>0||view.state==='conflict'||view.state==='unknown'||view.state==='publishing';
   submit.disabled=blocked;submit.title=!effective.changed?'Изменений нет':readiness.length?'Заполните обязательные поля':view.state==='conflict'?'Основная книга изменилась; требуется сверка':'Проверка перед созданием Pull Request';
  }
 }
 window.addEventListener('offline',()=>{result.status={state:'unknown',label:'Статус неизвестен',explanation:'Нет связи с GitHub. Несохранённые правки остаются в этой вкладке; публикация не подтверждена.',changes:result.status?.changes??[],missing:authorReadiness(d)};result.canSubmit=false;refreshStatus();note('Нет связи. Статус публикации неизвестен; сохранение и отправка не подтверждены.')});
 window.addEventListener('online',async()=>{try{const fresh=await api('author/'+d.id);if(dirty)return;Object.assign(result,fresh);d=clone(fresh.doc);savedDoc=clone(fresh.doc);revision=fresh.revision;review=fresh.review??null;productImages=fresh.productImages??productImages;render();note(fresh.status?.explanation||'Статус обновлён')}catch(e){result.status={state:'unknown',label:'Статус неизвестен',explanation:'Не удалось подтвердить связь с книгой. Сохранённые и локальные данные не изменены.',changes:result.status?.changes??[],missing:authorReadiness(d)};result.canSubmit=false;refreshStatus();note('Статус остаётся неизвестным: '+e.message)}});
 render();onDirty(false);refreshStatus();note(result.status?.explanation|| (result.revision?'Открыт сохранённый авторский черновик':'Открыта копия рецепта; сохраните черновик'));
}
