// Manual repairs only: cannot create or expand a quota exception in the editor.
const need=(ok,message)=>{if(!ok)throw Error(message)};
export function repairArtwork(original,recipe,assets){
 const old=original?.artworkException;
 if(!old){need(!Object.hasOwn(recipe,'artworkException'),'Новое исключение графики запрещено в редакторе');return new Map()}
 const n=String(original.id).padStart(3,'0'),before=original.stepGroups.flatMap(g=>g.steps),after=recipe.stepGroups.flatMap(g=>g.steps);
 need(JSON.stringify(before.map(s=>s.id))===JSON.stringify(after.map(s=>s.id)),'Сначала завершите недостающую графику без изменения структуры шагов');
 const pending=[],repairs=new Map();
 function slot(oldValue,value,path,kind){
  if(oldValue!=null){need(value===oldValue,'Нельзя удалить существующее изображение');return}
  need(old.missingPaths.includes(path),'Неверный список недостающих изображений');
  if(value==null)pending.push(path);
  else {need(value===path&&assets.has(path),'Нужно загрузить оригинал: '+path);repairs.set(path,kind)}
 }
 slot(original.dishImage,recipe.dishImage,'recipes/photos/'+n+'.webp','dish');
 slot(original.ingredientImage,recipe.ingredientImage,'recipes/ingredients/'+n+'.webp','still');
 for(let i=0;i<before.length;i++)slot(before[i].image,after[i].image,'recipes/images/'+n+'/'+before[i].id+'.webp','step');
 const remainingIcons=[];
 if(old.missingIngredientIcons?.length){
  need(JSON.stringify(original.ingredients.map(({name,quantity,group})=>[name,quantity,group]))===JSON.stringify(recipe.ingredients.map(({name,quantity,group})=>[name,quantity,group])),'Сначала дополните иконки без перестановки ингредиентов');
  for(const row of old.missingIngredientIcons){const image=recipe.ingredients[row.row].image;if(!image)remainingIcons.push(row);else {need(new RegExp('^recipes/images/'+n+'/ingredient-[a-f0-9]{64}\\.webp$').test(image)&&assets.has(image),'Нужно загрузить оригинал ингредиента');repairs.set(image,'icon')}}
 }
 if(!pending.length&&!remainingIcons.length)delete recipe.artworkException;
 else {recipe.artworkException={...old,missingPaths:pending.sort()};if(remainingIcons.length)recipe.artworkException.missingIngredientIcons=remainingIcons;else delete recipe.artworkException.missingIngredientIcons}
 return repairs;
}
