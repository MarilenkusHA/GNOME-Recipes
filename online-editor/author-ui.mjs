import {categories,icons,authorReadiness,authorMarkdown} from './authoring.mjs';
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x};
const clone=x=>JSON.parse(JSON.stringify(x));
export function showAuthor(app,result,{api,note,onDirty,onBack,onLegacy,error}){
 let d=clone(result.doc),revision=result.revision,dirty=false,saving=false,adviceTarget='';
 const mark=()=>{dirty=true;onDirty(true);note('Авторский черновик: есть несохранённые изменения')};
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
  if(saving)return false;saving=true;const snapshot=clone(d);note('Сохраняю авторский черновик…');try{
   const r=await api('author/'+d.id,{revision,sourceBase:result.sourceBase,legacyRevision:result.legacyRevision,doc:snapshot});revision=r.revision;
   dirty=JSON.stringify(snapshot)!==JSON.stringify(d);onDirty(dirty);note(dirty?'Сохранена предыдущая версия; есть более свежие правки':'Авторский черновик сохранён · '+new Date(r.updated).toLocaleTimeString());return !dirty;
  }finally{saving=false}
 }
 function imagePicker(key,label,originalPath){
  const box=el('section');box.append(el('h3',label));
  if(d.artwork[key]||originalPath){const img=el('img');img.className='author-image';img.alt=label;img.src=d.artwork[key]?'./api/author/'+d.id+'/asset/'+d.artwork[key]:'./api/author/'+d.id+'/image?key='+encodeURIComponent(key);img.onerror=()=>img.remove();box.append(img)}
  const input=el('input');input.type='file';input.accept='image/webp,.webp';input.setAttribute('aria-label',label+' — загрузить WebP');
  input.onchange=async()=>{try{const file=input.files?.[0];if(!file)return;if(file.size>2*1024*1024)throw Error('Максимальный размер WebP — 2 МБ');const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));const r=await api('author/'+d.id+'/asset',{data:btoa(binary),sourceBase:result.sourceBase,legacyRevision:result.legacyRevision});d.artwork[key]=r.asset;mark();render()}catch(e){error(e)}};
  box.append(input,el('p','WebP, до 2 МБ. Изображение сохраняется только в личном черновике.','muted'));
  if(d.artwork[key])box.append(btn('Убрать загруженное изображение',()=>{delete d.artwork[key];mark();render()}));
  return box;
 }
 const safeLeave=async(fn)=>{if(dirty&&!await save())return;onDirty(false);fn()};
 function adviceSection(){
  const sec=el('section');sec.id='author-advice';sec.append(el('h2','Советы Гнома'),el('p','Общий совет относится ко всему рецепту. Советы и предупреждения шагов сохраняются отдельно.','muted'));
  const general=el('section');general.id='author-recipe-tip';general.append(el('h3','Ко всему рецепту'));
  if(d.meta.recipeTip){
   const f=field('Общий совет Гнома',d.meta.recipeTip,v=>d.meta.recipeTip=v,{tag:'textarea',max:2000});
   general.append(f);const controls=el('div',undefined,'actions');
   controls.append(btn('Редактировать общий совет',()=>f.querySelector('textarea').focus()),btn('Удалить общий совет',()=>{if(confirm('Удалить общий совет Гнома из черновика?')){d.meta.recipeTip='';mark();render()}}));general.append(controls)
  }else{
   general.append(el('p','Общий совет отсутствует.','muted'),btn('+ Общий совет Гнома',()=>{
    general.replaceChildren(el('h3','Ко всему рецепту'));const f=field('Общий совет Гнома','',v=>d.meta.recipeTip=v,{tag:'textarea',max:2000});general.append(f,btn('Готово',()=>render()));f.querySelector('textarea').focus()
   }))
  }
  sec.append(general);
  const targets=d.stepGroups.flatMap((g,gi)=>g.steps.map((s,si)=>({s,label:(g.title||'Группа '+(gi+1))+' · Шаг '+(si+1)+' — '+(s.title||'Без названия')})));
  const list=el('div');list.id='author-step-advice';list.append(el('h3','К шагам приготовления'));
  if(!targets.some(({s})=>s.advice?.length))list.append(el('p','Советов и предупреждений к шагам пока нет.','muted'));
  for(const {s,label} of targets){
   if(!s.advice?.length)continue;
   const group=el('section');group.append(el('h4',label));
   for(const [ai,a] of s.advice.entries()){
    const ab=el('div',undefined,'ingredient');const f=field(a.type==='warning'?'Предупреждение':'Совет Гнома',a.text,v=>a.text=v,{tag:'textarea',max:2000,disabled:d.legacyLocked});
    const type=field('Тип совета',a.type,v=>{a.type=v;mark();render()},{options:[...new Set(['tip','warning',a.type])],disabled:d.legacyLocked});
    const controls=el('div',undefined,'actions');const edit=btn('Редактировать совет',()=>f.querySelector('textarea').focus());edit.disabled=d.legacyLocked;
    const del=btn('Удалить совет',()=>remove(s.advice,ai));del.disabled=d.legacyLocked;
    controls.append(edit,del);for(const [t,n] of [['↑',-1],['↓',1]]){const b=btn(t,()=>move(s.advice,ai,n));b.disabled=d.legacyLocked||ai+n<0||ai+n>=s.advice.length;controls.append(b)}
    ab.append(type,f,controls);group.append(ab)
   }
   list.append(group)
  }
  if(d.legacyLocked)list.append(el('p','Советы связанных шагов защищены вместе с условиями. Для условных ветвей используйте прежний редактор вариантов до сохранения полного черновика.','warning'));
  else if(targets.length){
   if(!targets.some(({s})=>s.id===adviceTarget))adviceTarget=targets[0].s.id;
   const label=el('label','Шаг для нового совета'),select=el('select');for(const {s,label:caption} of targets){const o=el('option',caption);o.value=s.id;select.append(o)}select.setAttribute('aria-label','Шаг для нового совета');select.value=adviceTarget;select.onchange=()=>{adviceTarget=select.value};label.append(select);list.append(label);
   const addToStep=type=>{const target=targets.find(({s})=>s.id===adviceTarget)?.s;if(!target)return;const a=target.advice??=[];if(a.length>=20)throw Error('Не более 20 советов на шаг');add(a,{type,text:''});const fields=app.querySelectorAll('#author-step-advice textarea');const pos=d.stepGroups.flatMap(g=>g.steps).filter(s=>s.advice?.length);let offset=0;for(const s of pos){offset+=s.advice.length;if(s.id===target.id)break}fields[offset-1]?.focus()};
   const controls=el('div',undefined,'actions');controls.append(btn('+ Совет Гнома',()=>addToStep('tip')),btn('+ Предупреждение',()=>addToStep('warning')));list.append(controls)
  }
  sec.append(list);return sec
 }
 function render(){
  app.replaceChildren();
  const bar=el('div',undefined,'actions');bar.append(btn('← К книге',()=>safeLeave(onBack)),btn('Сохранить черновик',save,'primary'));
  if(result.existing&&revision===0)bar.append(btn('Прежний редактор вариантов',()=>{if(dirty){note('Вернуться без сохранения можно только после отмены правок; после сохранения используется полный черновик.');return}onDirty(false);onLegacy()}));
  app.append(bar,el('h1',d.meta.title||'Новый рецепт'),el('p','Полный авторский черновик · '+(result.existing?'ID '+d.id:'Временный ID '+d.id)+' · публикация отключена.','warning'));
  if(d.legacyLocked)app.append(el('p','В этом рецепте есть связанные варианты. Название и основные данные доступны; ингредиенты и шаги защищены, чтобы не потерять условия.','warning'));
  const meta=el('section');meta.append(el('h2','Основные данные'));
  for(const [k,t,o] of [['title','Название рецепта',{max:200}],['category','Категория',{options:categories}],['cookingTime','Время приготовления',{max:80}],['catalogLabel','Подпись каталога',{max:22}],['catalogIcon','Иконка категории',{options:icons}],['yieldLabel','Выход блюда',{max:100}],['basePortions','Базовое количество порций (0 — без пересчёта)',{type:'number'}],['difficulty','Сложность',{options:['Легко','Средне','Сложно']}]]){
   meta.append(field(t,d.meta[k],v=>d.meta[k]=v,o))
  }
  app.append(meta,adviceSection(),imagePicker('dish','Фотография блюда',result.original?.dishImage),imagePicker('ingredients','Иллюстрация ингредиентов',result.original?.ingredientImage));
  const ing=el('section');ing.append(el('h2','Ингредиенты'));
  for(const [i,r] of d.ingredients.entries()){
   const box=el('div',undefined,'ingredient');box.append(field('Название продукта',r.name,v=>r.name=v,{max:200,disabled:d.legacyLocked}),field('Количество и единица',r.quantity,v=>r.quantity=v,{max:120,disabled:d.legacyLocked}),field('Группа ингредиентов',r.group,v=>r.group=v,{max:120,disabled:d.legacyLocked}),actions(d.ingredients,i,d.legacyLocked));ing.append(box)
  }
  if(!d.legacyLocked)ing.append(btn('+ Добавить ингредиент',()=>add(d.ingredients,{name:'',quantity:'',group:'Ингредиенты'})));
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
    sb.append(imagePicker(s.id,'Иллюстрация шага',s.image));gb.append(sb)
   }
   if(!d.legacyLocked)gb.append(btn('+ Добавить шаг',()=>add(g.steps,{id:d.id+'-'+crypto.randomUUID(),title:'',text:'',timers:[]})));
   steps.append(gb)
  }
  if(!d.legacyLocked)steps.append(btn('+ Добавить группу шагов',()=>add(d.stepGroups,{title:'Приготовление',alternative:false,steps:[]})));
  app.append(steps);
  const notes=el('section');notes.append(el('h2','Заметки'),field('Дополнительные заметки',d.notes,v=>d.notes=v,{tag:'textarea',max:12000}));if(result.original?.markdown){const details=el('details');details.append(el('summary','Исходный Markdown (сохранён без изменений)'),el('pre',result.original.markdown));notes.append(details)}app.append(notes);
  const preview=el('section');preview.append(el('h2','Предпросмотр'),btn('Проверить заполнение и показать рецепт',()=>{const p=authorReadiness(d);preview.querySelector('pre')?.remove();preview.append(el('pre',(p.length?'Не заполнено: '+p.join(', ')+'\n\n':'Основные поля заполнены; требуется проверка совместимости и иллюстраций.\n\n')+authorMarkdown(d)))}),btn('Сохранить черновик',save,'primary'));app.append(preview);
 }
 render();onDirty(false);note(result.revision?'Открыт сохранённый авторский черновик':'Открыта копия рецепта; сохраните черновик');
}
