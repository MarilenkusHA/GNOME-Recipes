'use strict';
// Local photos are bounded, decoded raster images. Remote book paths remain separate.
(function(root){
 const PHOTO_LIMIT=180000,RECIPE_LIMIT=1500000;
 const photo=v=>typeof v==='string'&&v.length<=PHOTO_LIMIT&&/^data:image\/(?:jpeg|webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
 const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).length;
 function valid(r){
  if(!r?.personal)return true;
  if(bytes(r)>RECIPE_LIMIT)return false;
  const photos=[r,...(r.stepGroups??r.groups??[]).flatMap(g=>g.steps??[])];
  return photos.every(p=>p.userPhoto==null||p.userPhoto===''||photo(p.userPhoto));
 }
 function move(rows,index,delta){
  const next=index+delta;if(index<0||next<0||index>=rows.length||next>=rows.length)return rows;
  const result=rows.slice();[result[index],result[next]]=[result[next],result[index]];return result
 }
 function timerMinutes(value){if(value==='')return 0;const n=Number(value);return Number.isInteger(n)&&n>=0&&n<=10080?n:null}
 function build(existing,id,form){
  const {title,category,difficulty,portions,minutes,cover,ingredients,steps,note,minutesChanged=true}=form;
  const n=Number(portions),m=timerMinutes(minutes);
  if(!title.trim()||!Number.isInteger(n)||n<1||n>10000||m===null||!ingredients.length||!steps.length||steps.some(s=>!s.text.trim()||timerMinutes(s.minutes)===null))throw Error('Заполните название, порции, ингредиенты и описания шагов.');
  const oldGroups=existing?.stepGroups??existing?.groups??[];
  const used=new Set([...oldGroups.flatMap(g=>(g.steps||[]).map(s=>s.id)),...steps.map(s=>s.original?.id)].filter(Boolean));
  const resultSteps=steps.map((s,i)=>{
   let sid=s.original?.id;if(!sid){let k=1;do{sid='p'+id+'-s'+k++}while(used.has(sid));used.add(sid)}
   const out={...s.original,id:sid,title:s.title.trim()||'Шаг '+(i+1),text:s.text.trim()};
   if(s.photo)out.userPhoto=s.photo;else delete out.userPhoto;
   const duration=timerMinutes(s.minutes),old=Array.isArray(out.timers)?out.timers:[];
   if(old.length&&String(s.minutes)===String(Math.ceil(old[0].minSeconds/60)))out.timers=old;
   else if(duration>0){const t={...(old[0]||{}),id:old[0]?.id||sid+'-t1',label:out.title,minSeconds:duration*60,maxSeconds:duration*60};out.timers=[t,...old.slice(1)]}
   else out.timers=old.slice(1);
   return out
  });
  const result={...existing,id,personal:true,title:title.trim(),category:category.trim()||'Семейные рецепты',difficulty:difficulty.trim(),basePortions:n,yieldLabel:n+' порц.',cookingTime:existing&&!minutesChanged?existing.cookingTime||'':m?m+' мин':'',
   ingredients:ingredients.map(x=>({...x.original,name:x.name.trim(),quantity:x.quantity.trim()})),
   stepGroups:[],
   notes:[...(existing?.notes??[]).filter(x=>x.title!=='Заметки автора'),...(note.trim()?[{title:'Заметки автора',text:note.trim()}]:[])]};
  // Preserve original group metadata and the user's new order.
  const seenGroups=new Set();let lastGroup=null;
  resultSteps.forEach((step,i)=>{
   const source=oldGroups.find(g=>(g.steps||[]).some(s=>s.id===steps[i].original?.id))||oldGroups[0]||null;
   if(lastGroup!==source||!result.stepGroups.length){
    const group={...(source||{}),title:source?.title||'Приготовление',steps:[]};
    if(seenGroups.has(source))delete group.id;
    seenGroups.add(source);result.stepGroups.push(group);lastGroup=source
   }
   result.stepGroups.at(-1).steps.push(step)
  });
  delete result.groups;
  if(cover)result.userPhoto=cover;else delete result.userPhoto;
  if(!valid(result))throw Error('Фотографии занимают слишком много места. Удалите часть фотографий.');
  return result
 }
 async function optimize(file){
  if(!file||!/^image\/(?:jpeg|png|webp|heic|heif|avif)$/i.test(file.type)||file.size>30*1024*1024)throw Error('Выберите фотографию JPEG, PNG или WebP до 30 МБ.');
  const url=URL.createObjectURL(file);
  try{
   const img=new Image();img.src=url;await img.decode();
   if(!img.naturalWidth||!img.naturalHeight)throw Error();
   let scale=Math.min(1,1000/Math.max(img.naturalWidth,img.naturalHeight));
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error();
   for(let pass=0;pass<8;pass++){
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL('image/jpeg',Math.max(.45,.86-pass*.06));
    if(photo(data))return data;
    scale*=.8
   }
   throw Error()
  }catch{throw Error('Не удалось обработать фотографию. Попробуйте другое изображение.')}finally{URL.revokeObjectURL(url)}
 }
 root.ChefPersonal={photo,valid,move,timerMinutes,build,optimize};
 if(typeof module!=='undefined')module.exports=root.ChefPersonal;
})(globalThis);
