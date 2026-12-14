import {combinations,validateConditional,projectConditional} from './conditional.mjs';
import {iconAliases,iconFor} from './icons.mjs';
import {rows,draftRecipe,preview,quantityParts,quantityText,quantityUnits} from './core.mjs';
const clone=x=>JSON.parse(JSON.stringify(x));
const registry=[{id:'walnut',iconKey:'walnut',name:'Грецкие орехи',alias:'ingredients/walnuts'},{id:'fish',iconKey:'fish',name:'Красная рыба',alias:'ingredients/fish'},{id:'crab',iconKey:'crab',name:'Крабовые палочки',alias:'product_icons/crab_sticks'},{id:'cheese',iconKey:'cheese',name:'Сыр',alias:'ingredients/cheese'}];
const uid=()=>crypto.randomUUID();
const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x};
const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b};
const field=(label,value,tag='input')=>{const l=el('label',label),x=el(tag);x.value=value??'';l.append(x);return [l,x]};
const select=(label,items,current)=>{const [l,x]=field(label,'','select');for(const [v,t] of items){const o=el('option',t);o.value=v;x.append(o)}x.value=current;return [l,x]};
const actual=s=>({...draftRecipe(s.c.recipe,s.patch),...(s.ingredientChoices?{ingredientChoices:s.ingredientChoices}:{}),...(s.conditionalInstructions?{conditionalInstructions:s.conditionalInstructions}:{})});
function labelWhen(choices,w){return Object.entries(w).map(([id,v])=>{const g=choices.groups.find(x=>x.id===id);return v===null?'Без '+g.options[0].name:g.options.find(o=>o.id===v)?.name??id}).join(' / ')}
export function renderVariantForm(form,s,{mutate,render,note}){
 const section=el('section');section.id='variant-form';section.append(el('h2','Варианты продуктов и условные инструкции'),el('p','Приватный черновик. В приложении пока не изменено. Проверенные wire-иконки ограничены четырьмя тестовыми продуктами.'));
 const [il,iq]=field('Поиск иконки в справочнике','');const found=el('div');iq.oninput=()=>{const q=iq.value.toLowerCase().replace(/ё/g,'е').trim();found.replaceChildren();if(!q)return;const hits=Object.entries(iconAliases).filter(([a,b])=>a.includes(q)||b.includes(q)).slice(0,20);for(const [a,b] of hits)found.append(el('p',a+' · '+b));if(!hits.length)found.append(el('p','Иконка отсутствует или не подтверждена'))};section.append(il,found);
 const r=actual(s),choices=r.ingredientChoices;
 function apply(fn,key){if([...s.invalid].some(k=>k!==key)){note('Сначала примените или отмените остальные поля');return}if(key)clear(key);mutate(fn);render()}
 function watch(input,key){input.addEventListener('input',()=>{s.invalid.add(key);note('Ввод ещё не применён. Нажмите кнопку применения или отмены.')});input.addEventListener('change',()=>{s.invalid.add(key)})}
 function clear(key){s.invalid.delete(key)}
 if(!choices&&s.groups.length) section.append(button('Связать группы с постоянными ID',()=>{
  const existing=section.querySelector('#wire-mapping');if(existing){existing.remove();clear('wire-mapping');return}
  const mapping=el('section');mapping.id='wire-mapping';section.append(mapping);const list=rows(r),fields=[];
  for(const g of s.groups)for(const i of g.indices){const row=list.find(x=>x.index===i);const possible=registry.find(p=>p.alias===iconFor(row.name));const [l,x]=select('Продукт и иконка для '+row.name,[['','Не подтверждено'],...registry.map(p=>[p.id,p.name+' · '+p.iconKey])],possible?.id??'');mapping.append(l);fields.push({g,row,x})}
  s.invalid.add('wire-mapping');
  mapping.append(button('Подтвердить соответствия',()=>{
   try{const groups=s.groups.map(g=>{const options=fields.filter(x=>x.g.id===g.id).map(({row,x})=>{const p=registry.find(p=>p.id===x.value);if(!p)throw Error('Нет проверенной wire-иконки: '+row.name);return {id:uid(),productId:p.id,iconKey:p.iconKey,name:row.name,quantity:row.quantity,group:row.group||'Ингредиенты',shopping:true}});return {id:uid(),mode:g.mode,default:g.mode==='optional'?null:options[0].id,options}});
   const ids=groups.flatMap(g=>g.options.map(o=>o.productId));if(new Set(ids).size!==ids.length)throw Error('Повтор продукта');
   apply(()=>{s.ingredientChoices={version:1,recipeId:s.id,groups}},'wire-mapping');
   }catch(e){note(e.message)}
  }),button('Отменить соответствия',()=>{clear('wire-mapping');mapping.remove()}));
 }));
 if(choices){
  for(const g of choices.groups){
   const box=el('section');box.append(el('h3',g.mode==='optional'?'По желанию':'Один из вариантов'));
   for(const o of g.options){
    const row=el('div');row.className='wire-option';
    const [nl,n]=field('Название варианта',o.name);const parts=quantityParts(o.quantity),[ql,q]=field('Количество варианта',parts.amount),[ul,u]=select('Единица варианта',[['','—'],...quantityUnits.map(x=>[x,x])],parts.unit);u.disabled=parts.complex;const taste=el('input');taste.type='checkbox';taste.checked=parts.taste;taste.disabled=parts.complex;const tl=el('label','По вкусу (вариант)');tl.prepend(taste);
    const [gl,group]=field('Раздел',o.group);
    const [pl,p]=select('Проверенная иконка',registry.map(p=>[p.id,p.name+' · '+p.iconKey]),o.productId);
    p.disabled=true; // identity changes require explicit migration
    const dirtyKey='variant-'+o.id;for(const x of [n,q,u,taste,group])watch(x,dirtyKey);
    row.append(nl,ql,ul,tl,gl,pl,button('Применить вариант',()=>{
     try{const quantity=quantityText({...parts,amount:q.value,unit:u.value,taste:taste.checked});if(![n.value,quantity,group.value].every(v=>v.trim()&&[...v].length<=200))throw Error('Заполните все поля варианта');
     apply(()=>{s.ingredientChoices=clone(choices);const target=s.ingredientChoices.groups.find(x=>x.id===g.id).options.find(x=>x.id===o.id);Object.assign(target,{name:n.value,quantity,group:group.value})},dirtyKey);
     }catch(e){note(e.message)}
    }),button('Отменить вариант',()=>{if([...s.invalid].some(k=>k!==dirtyKey)){note('Сначала завершите другие поля');return}clear(dirtyKey);render()}),button('Выше',()=>{if(s.invalid.size){note('Примените или отмените ввод');return}apply(()=>{s.ingredientChoices=clone(choices);const a=s.ingredientChoices.groups.find(x=>x.id===g.id).options,i=a.findIndex(x=>x.id===o.id);if(i>0)[a[i-1],a[i]]=[a[i],a[i-1]]})}));
    box.append(row)
   }
   section.append(box)
  }
  const steps=r.stepGroups.flatMap(g=>g.steps);
  for(const step of steps){
   const box=el('section');box.className='conditional-step';box.dataset.stepId=step.id;
   box.append(el('h3',step.title),el('p','Базовая инструкция: '+step.text),el('p','Краткий текст: '+step.title),el('p','Базовый совет / предупреждения: '+(Array.isArray(step.advice)?step.advice.map(a=>a.text).join(' · '):step.advice?.text??step.tip??'Нет')));
   box.append(button('Зависит от выбора продуктов',()=>{
    const old=r.conditionalInstructions?.steps.find(x=>x.stepId===step.id);
    const dirtyKey='conditional-'+step.id;const existing=box.querySelector('.conditional-editor');if(existing){note('Сначала примените или отмените открытый ввод');return}const editor=el('section');editor.className='conditional-editor';box.append(editor);s.invalid.add(dirtyKey);editor.append(button('Закрыть без изменений',()=>{clear(dirtyKey);editor.remove()}));
    const refs=[];for(const g of choices.groups){const l=el('label',g.options.map(o=>o.name).join(' / ')),c=el('input');c.type='checkbox';c.checked=old?.groups.includes(g.id)??false;c.value=g.id;l.prepend(c);editor.append(l);refs.push(c)}
    const att=el('label','Подтверждаю безопасную базовую инструкцию, Markdown, предупреждения и совместимость всех вариантов');const safe=el('input');safe.type='checkbox';safe.checked=false;att.prepend(safe);editor.append(att);
    const variants=el('div');editor.append(button('Построить варианты',()=>{
     try{
      const ids=refs.filter(c=>c.checked).map(c=>c.value),ws=combinations(choices,ids);if(variants.children.length){note('Чтобы изменить состав комбинаций, отмените текущий ввод и откройте шаг заново.');return}variants.replaceChildren();const edits=[];
      for(const w of ws){const b=old?.branches.find(b=>Object.keys(b.when).length===ids.length&&ids.every(id=>b.when[id]===w[id]));const item=el('fieldset');item.append(el('legend',labelWhen(choices,w)));const [ol,o]=field('Краткий текст варианта',b?.overview),[tl,t]=field('Инструкция варианта',b?.text,'textarea'),[pl,p]=field('Дополнительный совет',b?.tip,'textarea');const absent=el('input');absent.type='checkbox';absent.checked=b?.tip===null;const al=el('label','Без дополнительного совета');al.prepend(absent);p.disabled=absent.checked;absent.onchange=()=>p.disabled=absent.checked;item.append(ol,tl,pl,al);variants.append(item);edits.push({w,o,t,p,absent})}
      variants.append(button('Сохранить условный шаг',()=>{
       try{const ext=clone(r.conditionalInstructions??{version:1,recipeId:s.id,safeBase:false,steps:[]});ext.safeBase=safe.checked;const rule={stepId:step.id,groups:ids,branches:edits.map(e=>({when:e.w,overview:e.o.value,text:e.t.value,tip:e.absent.checked?null:e.p.value}))};ext.steps=ext.steps.filter(x=>x.stepId!==step.id);ext.steps.push(rule);validateConditional({...r,conditionalInstructions:ext});apply(()=>{s.ingredientChoices=clone(choices);s.conditionalInstructions=ext},dirtyKey)}catch(e){note(e.message)}
      }),button('Отменить ввод',()=>{clear(dirtyKey);editor.remove()}))
     }catch(e){note(e.message)}
    }),variants);
   }));section.append(box);
  }
 }
 form.append(section);
}
export function appendWirePreview(panel,s){
 const r=actual(s);if(!r.ingredientChoices)return;
 const box=el('section');box.id='wire-preview';box.append(el('h3','Предпросмотр вариантов по ID'));
 s.wireSelected??={};
 for(const g of r.ingredientChoices.groups){const opts=g.options.map(o=>[o.id,o.name+' — '+o.quantity]);if(g.mode==='optional')opts.unshift(['','Без добавки']);const [l,x]=select('Выбор '+g.options.map(o=>o.name).join(' / '),opts,s.wireSelected[g.id]??g.default??'');x.onchange=()=>{s.wireSelected[g.id]=x.value||null;panel.querySelector('#wire-preview')?.remove();appendWirePreview(panel,s)};box.append(l)}
 const excluded=new Set(s.groups.flatMap(g=>g.indices));for(const row of preview(r,[],{},s.portions).filter(x=>!excluded.has(x.index)))box.append(el('p','Покупки: '+row.name+' — '+row.quantity));for(const g of r.ingredientChoices.groups){const v=Object.hasOwn(s.wireSelected,g.id)?s.wireSelected[g.id]:g.default;const o=g.options.find(x=>x.id===v);if(o?.shopping)box.append(el('p','Покупки: '+o.name+' — '+o.quantity))}
 for(const step of r.stepGroups.flatMap(g=>g.steps)){try{const p=projectConditional(r,step,s.wireSelected);const b=el('section');b.append(el('strong',p.overview),el('p',p.step.text));if(p.tip!==null)b.append(el('p','Дополнительный совет: '+p.tip));box.append(b)}catch(e){box.append(el('p',e.message))}}
 panel.append(box);
}
