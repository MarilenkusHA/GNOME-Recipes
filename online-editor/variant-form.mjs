import {combinations,validateConditional,projectConditional} from './conditional.mjs';
import {iconAliases,iconFor} from './icons.mjs';
import {rows,draftRecipe} from './core.mjs';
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
 function apply(fn){mutate(fn);render()}
 if(!choices&&s.groups.length) section.append(button('Связать группы с постоянными ID',()=>{
  try{
   const list=rows(r),groups=s.groups.map(g=>{
    const options=g.indices.map(i=>{const row=list.find(x=>x.index===i),p=registry.find(p=>p.alias===iconFor(row.name));if(!p)throw Error('Нет проверенной wire-иконки: '+row.name);return {id:uid(),productId:p.id,iconKey:p.iconKey,name:row.name,quantity:row.quantity,group:row.group||'Ингредиенты',shopping:true}});
    return {id:uid(),mode:g.mode,default:g.mode==='optional'?null:options[0].id,options};
   });if(new Set(groups.flatMap(g=>g.options.map(o=>o.productId))).size!==groups.flatMap(g=>g.options).length)throw Error('Повтор продукта');
   apply(()=>{s.ingredientChoices={version:1,recipeId:s.id,groups}});
  }catch(e){note(e.message)}
 }));
 if(choices){
  for(const g of choices.groups){
   const box=el('section');box.append(el('h3',g.mode==='optional'?'По желанию':'Один из вариантов'));
   for(const o of g.options){
    const row=el('div');row.className='wire-option';
    const [nl,n]=field('Название варианта',o.name),[ql,q]=field('Количество варианта (с единицей)',o.quantity);
    const [gl,group]=field('Раздел',o.group);
    const [pl,p]=select('Проверенная иконка',registry.map(p=>[p.id,p.name+' · '+p.iconKey]),o.productId);
    p.disabled=true; // identity changes require explicit migration, not arbitrary substitution
    row.append(nl,ql,gl,pl,button('Применить вариант',()=>{
     if(![n.value,q.value,group.value].every(v=>v.trim()&&[...v].length<=200)){note('Заполните все поля варианта');return}
     apply(()=>{s.ingredientChoices=clone(choices);const target=s.ingredientChoices.groups.find(x=>x.id===g.id).options.find(x=>x.id===o.id);Object.assign(target,{name:n.value,quantity:q.value,group:group.value})});
    }),button('Выше',()=>apply(()=>{s.ingredientChoices=clone(choices);const a=s.ingredientChoices.groups.find(x=>x.id===g.id).options,i=a.findIndex(x=>x.id===o.id);if(i>0)[a[i-1],a[i]]=[a[i],a[i-1]]})));
    box.append(row)
   }
   section.append(box)
  }
  const steps=r.stepGroups.flatMap(g=>g.steps);
  for(const step of steps){
   const box=el('section');box.className='conditional-step';box.dataset.stepId=step.id;
   box.append(el('h3',step.title),el('p','Базовая инструкция: '+step.text),el('p','Краткий текст: '+step.title),el('p','Базовый совет / предупреждения: '+JSON.stringify(step.advice??step.tip??'Нет')));
   box.append(button('Зависит от выбора продуктов',()=>{
    const old=r.conditionalInstructions?.steps.find(x=>x.stepId===step.id);
    const editor=el('section');editor.className='conditional-editor';box.querySelector('.conditional-editor')?.remove();box.append(editor);
    const refs=[];for(const g of choices.groups){const l=el('label',g.options.map(o=>o.name).join(' / ')),c=el('input');c.type='checkbox';c.checked=old?.groups.includes(g.id)??false;c.value=g.id;l.prepend(c);editor.append(l);refs.push(c)}
    const att=el('label','Подтверждаю безопасную базовую инструкцию, Markdown, предупреждения и совместимость всех вариантов');const safe=el('input');safe.type='checkbox';safe.checked=false;att.prepend(safe);editor.append(att);
    const variants=el('div');editor.append(button('Построить варианты',()=>{
     try{
      const ids=refs.filter(c=>c.checked).map(c=>c.value),ws=combinations(choices,ids);variants.replaceChildren();const edits=[];
      for(const w of ws){const b=old?.branches.find(b=>Object.keys(b.when).length===ids.length&&ids.every(id=>b.when[id]===w[id]));const item=el('fieldset');item.append(el('legend',labelWhen(choices,w)));const [ol,o]=field('Краткий текст варианта',b?.overview),[tl,t]=field('Инструкция варианта',b?.text,'textarea'),[pl,p]=field('Дополнительный совет',b?.tip,'textarea');const absent=el('input');absent.type='checkbox';absent.checked=b?.tip===null;const al=el('label','Без дополнительного совета');al.prepend(absent);p.disabled=absent.checked;absent.onchange=()=>p.disabled=absent.checked;item.append(ol,tl,pl,al);variants.append(item);edits.push({w,o,t,p,absent})}
      variants.append(button('Сохранить условный шаг',()=>{
       try{const ext=clone(r.conditionalInstructions??{version:1,recipeId:s.id,safeBase:true,steps:[]});ext.safeBase=safe.checked;const rule={stepId:step.id,groups:ids,branches:edits.map(e=>({when:e.w,overview:e.o.value,text:e.t.value,tip:e.absent.checked?null:e.p.value}))};ext.steps=ext.steps.filter(x=>x.stepId!==step.id);ext.steps.push(rule);validateConditional({...r,conditionalInstructions:ext});apply(()=>{s.ingredientChoices=clone(choices);s.conditionalInstructions=ext})}catch(e){note(e.message)}
      }),button('Отменить ввод',()=>editor.remove()))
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
 for(const g of r.ingredientChoices.groups){const v=Object.hasOwn(s.wireSelected,g.id)?s.wireSelected[g.id]:g.default;const o=g.options.find(x=>x.id===v);if(o?.shopping)box.append(el('p','Покупки: '+o.name+' — '+o.quantity))}
 for(const step of r.stepGroups.flatMap(g=>g.steps)){try{const p=projectConditional(r,step,s.wireSelected);const b=el('section');b.append(el('strong',p.overview),el('p',p.step.text));if(p.tip!==null)b.append(el('p','Дополнительный совет: '+p.tip));box.append(b)}catch(e){box.append(el('p',e.message))}}
 panel.append(box);
}
