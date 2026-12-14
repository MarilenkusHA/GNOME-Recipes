import {categories,icons,authorReadiness,authorMarkdown} from './authoring.mjs';
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x};
const clone=x=>JSON.parse(JSON.stringify(x));
export function showAuthor(app,result,{api,note,onDirty,onBack,onLegacy,error}){
 let d=clone(result.doc),revision=result.revision,dirty=false,saving=false;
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
 function render(){
  app.replaceChildren();
  const bar=el('div',undefined,'actions');bar.append(btn('← К книге',()=>safeLeave(onBack)),btn('Сохранить черновик',save,'primary'));
  if(result.existing&&revision===0)bar.append(btn('Прежний редактор вариантов',()=>{if(dirty){note('Вернуться без сохранения можно только после отмены правок; после сохранения используется полный черновик.');return}onDirty(false);onLegacy()}));
  app.append(bar,el('h1',d.meta.title||'Новый рецепт'),el('p','Полный авторский черновик · '+(result.existing?'ID '+d.id:'Временный ID '+d.id)+' · публикация отключена.','warning'));
  if(d.legacyLocked)app.append(el('p','В этом рецепте есть связанные варианты. Название и основные данные доступны; ингредиенты и шаги защищены, чтобы не потерять условия.','warning'));
  const meta=el('section');meta.append(el('h2','Основные данные'));
  for(const [k,t,o] of [['title','Название рецепта',{max:200}],['category','Категория',{options:categories}],['cookingTime','Время приготовления',{max:80}],['catalogLabel','Подпись каталога',{max:22}],['catalogIcon','Иконка категории',{options:icons}],['yieldLabel','Выход блюда',{max:100}],['basePortions','Базовое количество порций (0 — без пересчёта)',{type:'number'}],['difficulty','Сложность',{options:['Легко','Средне','Сложно']}],['recipeTip','Общий совет Гнома',{tag:'textarea',max:2000}]]){
   meta.append(field(t,d.meta[k],v=>d.meta[k]=v,o))
  }
  app.append(meta,imagePicker('dish','Фотография блюда',result.original?.dishImage),imagePicker('ingredients','Иллюстрация ингредиентов',result.original?.ingredientImage));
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
    for(const [ai,a] of (s.advice??[]).entries()){
     const ab=el('div');ab.append(field('Тип совета',a.type,v=>a.type=v,{options:[...new Set(['tip','warning',a.type])],disabled:d.legacyLocked}),field(a.type==='warning'?'Предупреждение':'Совет Гнома',a.text,v=>a.text=v,{tag:'textarea',max:2000,disabled:d.legacyLocked}),actions(s.advice,ai,d.legacyLocked));sb.append(ab)
    }
    if(!d.legacyLocked)sb.append(btn('+ Совет Гнома',()=>add(s.advice??=[],{type:'tip',text:''})),btn('+ Предупреждение',()=>add(s.advice??=[],{type:'warning',text:''})));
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
