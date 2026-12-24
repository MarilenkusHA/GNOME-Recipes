'use strict';
(function(root){
 const B=typeof module!=='undefined'?require('./book.js'):root.ChefBook;
 const key=s=>B.optionalName(s).toLocaleLowerCase('ru').replaceAll('ё','е').trim().replace(/\s+/g,' ');
 function match(recipes,selected){
  const have=new Set(selected),out=[];
  for(const r of recipes){
   const required=[...new Map(B.ingredients(r).filter(i=>!B.optionalIngredient(i)).map(i=>[key(i.name),B.optionalName(i.name)])).entries()].filter(([k])=>k);
   const missing=required.filter(([k])=>!have.has(k)).map(([,v])=>v),n=required.length-missing.length;
   if(n>0)out.push({r,missing,score:n/required.length});
  }
  return out.sort((a,b)=>b.score-a.score||String(a.r.title).localeCompare(String(b.r.title),'ru'));
 }
 root.ChefPantry={key,match};if(typeof module!=='undefined')module.exports=root.ChefPantry;
})(globalThis);
