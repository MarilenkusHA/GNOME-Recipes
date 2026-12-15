'use strict';
// Synthetic recipes are never part of data.json or the deployment package.
const names=['Аэрогриль','Духовка','Сковорода','Новый способ «Камень»','Новый способ «Купол»'];
const images=['recipes/images/012/12-2-1.webp','recipes/images/012/12-3-1.webp','recipes/images/003/3-air-1.webp','recipes/images/003/3-oven.webp','recipes/images/012/12-1-4.webp'];
function recipe(id,n){
 const step=(key,title,image,seconds,advice)=>({id:id+'-'+key,title,text:'Полная инструкция: '+title,shortText:'Кратко: '+title,image,timing:{mode:'sequential',elapsedSeconds:{min:seconds,max:seconds}},timers:[],...(advice?{advice}: {})});
 return {id,title:n===3?'Шарлотка с карамелизированными яблоками':'QA пять способов',category:'Выпечка',basePortions:4,ingredients:[{name:'Яблоки',quantity:'400 г'},{name:'Мука',quantity:'150 г'}],advice:[{type:'tip',text:'Общий совет QA'},{type:'warning',text:'Общее обязательное предупреждение QA'}],stepGroups:[
 {title:'Общая подготовка яблок и теста',alternative:false,steps:[step('prep','Подготовить яблоки и тесто','recipes/images/012/12-1-1.webp',300)]},
 ...names.slice(0,n).map((name,i)=>{const s=step('route-'+i,'Приготовить: '+name,images[i],600+60*i,[{type:'tip',text:'Совет '+name},{type:'tip',text:'Второй совет '+name},{type:'warning',text:'Предупреждение '+name}]);s.timers=[{id:id+'-timer-'+i,label:'Таймер '+name,minSeconds:600+60*i,maxSeconds:600+60*i}];return {title:name,alternative:true,steps:[s]}}),
 {title:'Общее завершение',alternative:false,steps:[step('finish','Завершить приготовление','recipes/images/012/12-4-1.webp',120)]}
 ]};
}
module.exports={recipes:[recipe(170017,3),recipe(170018,5)],names,images};
