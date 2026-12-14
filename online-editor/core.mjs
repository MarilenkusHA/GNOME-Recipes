function normalize(s){return String(s).toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ").trim()}

function rows(r){let group="",table=false;return r.markdown.split("\n").flatMap((line,index)=>{if(/^#{1,6}\s/.test(line)){group=line.replace(/^#+\s+/,"");table=false}const b=line.match(/^-\s+(.+?)\s+—\s+(.+)$/);if(b&&/^ингредиент/i.test(group))return [{index,group,name:b[1],quantity:b[2],type:"bullet"}];const m=line.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/);if(!m){if(line.trim())table=false;return []}const [,name,quantity]=m;if(/^(продукт|ингредиент|название)$/i.test(name)&&/количество/i.test(quantity)){table=true;return []}if(!table||/^:?-+:?$/.test(name))return [];return [{index,group,name,quantity,type:"table"}]})}

function search(book,q){const t=normalize(q);return book.flatMap(r=>{const hits=rows(r).filter(x=>normalize(x.name).includes(t));return !t||normalize(r.title).includes(t)||String(r.id)===t||String(r.id).padStart(3,"0")===t||hits.length?[{id:r.id,title:r.title,category:r.category,dishImage:r.dishImage??null,hits}]:[]})}

function stepList(r){return (r.stepGroups??[]).flatMap(g=>g.steps.map(s=>({id:s.id,text:s.text,title:s.title,group:g.title,mirrors:r.markdown.split("\n").flatMap((l,i)=>l.replace(/^\d+\.\s+/,"")===s.text&&/^\d+\.\s+/.test(l)?[i]:[])})))}

function safeText(s,max=500){if(typeof s!=="string"||!s.trim()||s.length>max||/[\r\n|<>\\\x00-\x1f]/.test(s))throw Error("Недопустимый текст поля");return s.trim()}

function apply(r,patch){if(!Array.isArray(patch)||patch.length>100)throw Error("Неверный список изменений");const result=JSON.parse(JSON.stringify(r)),lines=result.markdown.split("\n"),used=new Set();for(const p of patch){if(!p||typeof p!=="object")throw Error("Неверная правка");if(p.kind==="row"){const row=rows(r).find(x=>x.index===p.index);if(!row||row.name!==p.oldName||row.quantity!==p.oldQuantity||used.has("r"+p.index))throw Error("Конфликт строки");used.add("r"+p.index);const name=safeText(p.name),quantity=safeText(p.quantity);if(Array.isArray(r.ingredients)){const matches=result.ingredients.filter(x=>x.name===row.name&&x.quantity===row.quantity&&x.group===row.group);if(matches.length!==1)throw Error("Несовпадение структурированного списка и Markdown");matches[0].name=name;matches[0].quantity=quantity}lines[p.index]=row.type==="bullet"?"- "+name+" — "+quantity:lines[p.index].replace(/^(\|\s*)([^|]+?)(\s*\|\s*)([^|]+?)(\s*\|\s*)$/,(_,a,b,c,d,e)=>a+name+c+quantity+e)}else if(p.kind==="step"){const s=stepList(r).find(x=>x.id===p.id);if(!s||s.text!==p.oldText||used.has("s"+p.id))throw Error("Конфликт шага");used.add("s"+p.id);const v=safeText(p.text,3000);if(s.mirrors.length!==1)throw Error("Неоднозначная синхронная копия шага");for(const g of result.stepGroups)for(const step of g.steps)if(step.id===p.id)step.text=v;for(const i of s.mirrors)lines[i]=lines[i].replace(/^(\d+\.\s+).+$/,(_,prefix)=>prefix+v)}else throw Error("Неизвестный тип правки")}result.markdown=lines.join("\n");return result}

function preview(r,groups=[],selected={},portions=r.basePortions){
  const list=rows(r),excluded=new Set(),added=[];
  for(const g of groups){
    if(!["optional","one"].includes(g.mode)||!Array.isArray(g.indices)||g.indices.length!==(g.mode==="optional"?1:2)||new Set(g.indices).size!==g.indices.length)throw Error("Неверная группа выбора");
    for(const i of g.indices){if(excluded.has(i)||!list.some(x=>x.index===i))throw Error("Пересечение групп");excluded.add(i)}
    const choice=Object.hasOwn(selected,g.id)?selected[g.id]:(g.mode==="one"?g.indices[0]:null);
    if(choice!==null&&!g.indices.includes(choice)||g.mode==="one"&&choice===null)throw Error("Недопустимый выбор");
    if(choice!==null)added.push(list.find(x=>x.index===choice));
  }
  const factor=r.basePortions>0&&Number.isFinite(portions)&&portions>0?portions/r.basePortions:1;
  return [...list.filter(x=>!excluded.has(x.index)),...added].flatMap(x=>{
    const taste=normalize(x.quantity).includes("по вкусу");
    const name=normalize(x.name);
    const names=taste&&name==="соль, перец"?["Соль","Перец"]:taste&&name==="соль, черный перец"?["Соль","Чёрный перец"]:[x.name];
    const quantity=taste||factor===1?x.quantity:x.quantity.replace(/^(\d+(?:[,.]\d+)?)(?:([–-])(\d+(?:[,.]\d+)?))?(\s+(?:г|кг|мл|л|шт\.?|ч\. л\.|ст\. л\.|зубчик(?:а|ов)?))$/i,(_,a,sep,b,unit)=>[a,b].filter(Boolean).map(n=>String(Math.round(Number(n.replace(",","."))*factor*100)/100).replace(".",",")).join(sep??"")+unit);
    return names.map(n=>({...x,name:n,quantity}));
  });
}

function replaceRecord(raw,id,record){const book=JSON.parse(raw);if(!Array.isArray(book)||book.filter(r=>r.id===id).length!==1||record.id!==id)throw Error("Неверный каталог");let depth=0,start=-1,quoted=false,escaped=false;for(let i=0;i<raw.length;i++){const ch=raw[i];if(quoted){if(escaped)escaped=false;else if(ch==="\\")escaped=true;else if(ch==='"')quoted=false;continue}if(ch==='"'){quoted=true;continue}if(ch==="{"||ch==="["){if(depth===1&&ch==="{")start=i;depth++}else if(ch==="}"||ch==="]"){depth--;if(depth===1&&ch==="}"&&start>=0){const old=JSON.parse(raw.slice(start,i+1));if(old.id===id){if(JSON.stringify(old)===JSON.stringify(record))return raw;const indent=raw.slice(raw.lastIndexOf("\n",start)+1,start);const replacement=JSON.stringify(record,null,2).split("\n").map((l,j)=>j?indent+l:l).join("\n");const output=raw.slice(0,start)+replacement+raw.slice(i+1);const after=JSON.parse(output);if(after.length!==book.length||after.some((x,j)=>x.id!==id&&JSON.stringify(x)!==JSON.stringify(book[j])))throw Error("Изменены посторонние рецепты");return output}start=-1}}}throw Error("Запись не найдена")}
export {normalize,rows,search,stepList,apply,preview,replaceRecord};
