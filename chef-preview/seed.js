'use strict';
const button=document.getElementById('seed'),result=document.getElementById('result');
function exists(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('gnome-chef-web-v1');
    let fresh=false;
    req.onupgradeneeded=()=>{fresh=true;req.transaction.abort()};
    req.onsuccess=()=>{req.result.close();resolve(true)};
    req.onerror=()=>fresh?resolve(false):reject(req.error);
    req.onblocked=()=>reject(Error('Закройте остальные окна тестового приложения.'));
  });
}
button.onclick=async()=>{
  button.disabled=true;
  const written=[];
  try{
    if(location.hostname==='marilenkusha.github.io'||!isSecureContext)throw Error('Разрешено только на отдельном HTTPS-стенде.');
    if(await exists()||Object.keys(localStorage).some(k=>k.startsWith('gnome-chef-web:')))throw Error('Хранилище уже используется. Ничего не изменено.');
    const res=await fetch('./data.json',{cache:'no-store'});if(!res.ok)throw Error('Каталог недоступен.');
    const list=await res.json(),r=list.find(x=>x.id===12)||list[0],step=r?.stepGroups?.flatMap(g=>g.steps||[])[0];
    if(!r||!step)throw Error('Нет подходящего тестового рецепта.');
    if(await exists()||Object.keys(localStorage).some(k=>k.startsWith('gnome-chef-web:')))throw Error('Хранилище уже используется. Ничего не изменено.');
    const values={'favorites':[String(r.id),'999'],'catalog-cache':list,'plan':[{date:'2026-12-14',id:String(r.id),title:r.title}],'shopping':[{title:'ТЕСТ — мука',checked:true}],['ingredients:'+r.id]:{'0':true},['steps:'+r.id]:{[String(step.id)]:true}};
    for(const [k,v] of Object.entries(values)){const key='gnome-chef-web:'+k;localStorage.setItem(key,JSON.stringify(v));written.push(key)}
    result.textContent='Готово: избранное, план, покупки, ингредиент и шаг. Откройте тестовое приложение и проверьте перенос.';
  }catch(e){for(const k of written)try{localStorage.removeItem(k)}catch{}result.textContent=e.message||'Не удалось подготовить данные.';button.disabled=false}
};
