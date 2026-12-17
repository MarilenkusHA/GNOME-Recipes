// RED-02: compare the semantic author document with the currently published recipe.
const text = value => String(value ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
const category = value => {const normalized=text(value);return normalized==='Домашняя выпечка'?'Выпечка':normalized};
const ordered = value => Array.isArray(value) ? value : [];
const technical = new Set(['created','createdAt','updated','updatedAt','savedAt','modifiedAt']);
const stable = value => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).filter(key=>!technical.has(key)).sort().map(key => [key, stable(value[key])]));
  return value;
};
const equal = (a,b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
const normalizeTimer = timer => ({...stable(timer??{}),
  label:text(timer?.label),minSeconds:timer?.minSeconds??null,maxSeconds:timer?.maxSeconds??null
});
const normalizeAdvice = list => ordered(list).map(item => ({...stable(item??{}),type:item?.type??'tip',text:text(item?.text)}));
const normalizeStep = step => ({...stable(step??{}),
  id:step?.id??null,title:text(step?.title),text:text(step?.text),
  timers:ordered(step?.timers).map(normalizeTimer),
  advice:normalizeAdvice(step?.advice),
  image:step?.image??null
});
const normalizeIngredient = row => ({...stable(row??{}),
  group:text(row?.group||'Ингредиенты'),name:text(row?.name),quantity:text(row?.quantity),
  choiceGroup:row?.choiceGroup??null,image:row?.image??null
});
const projection = doc => ({
  meta:{
    title:text(doc?.meta?.title),category:category(doc?.meta?.category),
    cookingTime:text(doc?.meta?.cookingTime),catalogLabel:text(doc?.meta?.catalogLabel),
    catalogIcon:doc?.meta?.catalogIcon??null,yieldLabel:text(doc?.meta?.yieldLabel),
    basePortions:doc?.meta?.basePortions??null,difficulty:text(doc?.meta?.difficulty),
    cookingQuestion:text(doc?.meta?.cookingQuestion),kneadingQuestion:text(doc?.meta?.kneadingQuestion),
    recipeTip:text(doc?.meta?.recipeTip)
  },
  ingredients:ordered(doc?.ingredients).map(normalizeIngredient),
  stepGroups:ordered(doc?.stepGroups).map(group=>({...stable(group??{}),
    title:text(group?.title),alternative:!!group?.alternative,
    steps:ordered(group?.steps).map(normalizeStep)
  })),
  notes:text(doc?.notes),
  publishedAssets:{dishImage:doc?.publishedAssets?.dishImage??null,ingredientImage:doc?.publishedAssets?.ingredientImage??null},
  artwork:Object.fromEntries(Object.entries(doc?.artwork??{}).sort(([a],[b])=>a.localeCompare(b)))
});
const stepContent = groups => groups.map(group=>({
  title:group.title,alternative:group.alternative,
  steps:group.steps.map(({id,title,text})=>({id,title,text}))
}));
const stepTimers = groups => groups.map(group=>group.steps.map(step=>step.timers));
const stepAdvice = groups => groups.map(group=>group.steps.map(step=>step.advice));
const ingredientPhotos = rows => rows.map(({name,group,image})=>({name,group,image}));
const imageProjection = doc => ({
  ingredients:ingredientPhotos(doc.ingredients.filter(row=>row.image)).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),
  steps:doc.stepGroups.flatMap(group=>group.steps.filter(step=>step.image).map(step=>[step.id,step.image])),
  dish:doc.artwork.dish??doc.publishedAssets.dishImage,
  ingredientCollage:doc.artwork.ingredients??doc.publishedAssets.ingredientImage,
  uploaded:doc.artwork
});

export function describeAuthorChanges(baseline, candidate) {
  const before=projection(baseline),after=projection(candidate),changes=[];
  const {recipeTip:oldTip,...oldMeta}=before.meta,{recipeTip:newTip,...newMeta}=after.meta;
  if(!equal(oldMeta,newMeta))changes.push('Основные данные рецепта');
  if(!equal(before.ingredients,after.ingredients))changes.push('Ингредиенты, количества и варианты');
  if(!equal(stepContent(before.stepGroups),stepContent(after.stepGroups)) || !equal(before.stepGroups.map(({steps,...g})=>g),after.stepGroups.map(({steps,...g})=>g)))changes.push('Шаги и порядок приготовления');
  if(!equal(stepTimers(before.stepGroups),stepTimers(after.stepGroups)))changes.push('Таймеры');
  if(!equal(stepAdvice(before.stepGroups),stepAdvice(after.stepGroups))||oldTip!==newTip)changes.push('Советы Гнома');
  if(!equal(imageProjection(before),imageProjection(after)))changes.push('Фотографии и иллюстрации');
  if(before.notes!==after.notes)changes.push('Заметки редактора');
  return {changed:changes.length>0,changes};
}

export function resolveAuthorStatus({existing=true,currentExists=true,sourceChanged=false,changes={changed:false,changes:[]},review=null,operation=null,missing=[]}={}) {
  const finish=(state,label,explanation,extra={})=>({state,label,explanation,changes:changes.changes??[],missing:[...missing],...extra});
  if(operation&&['checking','submitting'].includes(operation.status)){
    return finish('publishing',operation.status==='checking'?'Проверяется':'Публикуется',
      operation.status==='checking'?'Проверяется актуальность книги и совместимость рецепта.':'Отправляется проверочная версия. Это ещё не подтверждение публикации.');
  }
  if(operation?.status==='unknown')return finish('unknown','Статус неизвестен','Связь прервалась во время отправки. Содержимое черновика сохранено; перед повтором проверьте статус операции.');
  if(review){
    if(review.merged)return finish('published','Опубликован','GitHub и актуальная книга подтвердили именно эту версию.',{published:true});
    if(review.remoteMerged)return finish('merge-pending','Слияние подтверждено, каталог обновляется','PR слит, но актуальная книга ещё не подтвердила содержимое и ресурсы.');
    if(review.state==='open')return finish('review','На проверке','Проверочный Pull Request открыт. Публикация ещё не подтверждена.');
    if(review.state==='closed')return finish('review-closed','Проверка закрыта без публикации','Черновик сохранён. После проверки закрытия PR его можно вернуть к редактированию.');
    return finish('unknown','Статус проверки неизвестен','Не удалось получить подтверждённое состояние Pull Request. Черновик сохранён.');
  }
  if(!existing)return finish('new-draft','Новый черновик',
    missing.length?'Для публикации заполните: '+missing.join(', '):'Новый рецепт сохранён; можно отправить его на проверку.',
    {canPublish:missing.length===0});
  if(!currentExists)return finish('conflict','Рецепта больше нет в книге','Сохранённый черновик не удалён. Сверьте его с основной книгой.');
  if(!changes.changed)return finish('published','Опубликован','Изменений нет. Содержимое совпадает с текущей опубликованной версией.',{published:true,canPublish:false});
  if(!currentExists||sourceChanged)return finish('conflict','Конфликт с основной книгой','Книга изменилась после открытия черновика. Нельзя отправлять устаревшую версию; сохранённые данные не потеряны.');
  return finish('waiting','Ожидает публикации','Сохранённая копия отличается от опубликованной версии.',{canPublish:missing.length===0,published:true});
}
