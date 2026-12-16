import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyAuthor,makeAuthor,validateAuthor,authorMarkdown,authorReadiness,isOptionalIngredient,setOptionalIngredient,authorChoiceGroups,authorChoiceErrors,canEditAuthorIngredients} from './authoring.mjs';
import {readFileSync} from 'node:fs';
test('new private recipe: editable title, recipeTip, ingredients, step advice and timer',()=>{
 const original=emptyAuthor(1000),d=structuredClone(original);d.meta.title='Новый хлеб';d.meta.recipeTip='Совет Гнома';d.ingredients[0]={name:'Мука',quantity:'300 г',group:'Ингредиенты'};Object.assign(d.stepGroups[0].steps[0],{title:'Замес',text:'Замесить тесто',advice:[{type:'tip',text:'Проверьте тесто'},{type:'warning',text:'Осторожно'}],timers:[{label:'Замес',minSeconds:600,maxSeconds:900}]});
 assert.deepEqual(validateAuthor(d,original),d);assert.match(authorMarkdown(d),/Новый хлеб/);assert.match(authorMarkdown(d),/Мука/);assert.ok(authorReadiness(d).includes('Время'));
 const bad=structuredClone(d);bad.stepGroups[0].steps[0].timers[0].maxSeconds=1;assert.throws(()=>validateAuthor(bad,original),/таймера/);
 bad.stepGroups[0].steps[0].timers=[];bad.id=999;assert.throws(()=>validateAuthor(bad,original));
});
test('existing recipe keeps original ID, photo and original data; linked groups cannot be silently changed',()=>{
 const book=JSON.parse(readFileSync(new URL('../data.json',import.meta.url)));const r=book[0],a=makeAuthor(r),d=structuredClone(a);d.meta.title='Новое название';d.meta.recipeTip='Другой совет';d.stepGroups[0].steps[0].advice=[{type:'tip',text:'Совет шага'}];assert.deepEqual(validateAuthor(d,a),d);assert.equal(r.title,a.meta.title);
 const bad=structuredClone(d);bad.stepGroups[0].steps[0].image='other';assert.throws(()=>validateAuthor(bad,a),/поле шага/);
 const locked=makeAuthor(r,[{}]),l=structuredClone(locked);l.ingredients.pop();assert.throws(()=>validateAuthor(l,locked),/условные группы/);
});

test('original recipe advice is loaded, can be edited or deleted without changing source; preview reflects current draft',()=>{
 const r=JSON.parse(readFileSync(new URL('../data.json',import.meta.url)))[0],fixture=structuredClone(r);
 fixture.stepGroups[0].steps[0].advice=[{type:'tip',text:'Исходный совет шага'},{type:'warning',text:'Исходное предупреждение'}];
 const original=makeAuthor(fixture),d=structuredClone(original);
 assert.equal(d.meta.recipeTip,r.recipeTip);assert.match(authorMarkdown(d),/Исходный совет шага/);
 d.meta.recipeTip='Изменённый общий совет';d.stepGroups[0].steps[0].advice[0].text='Изменённый совет шага';
 d.stepGroups[0].steps[0].advice.splice(1,1);
 assert.deepEqual(validateAuthor(d,original),d);assert.match(authorMarkdown(d),/Изменённый общий совет/);assert.match(authorMarkdown(d),/Изменённый совет шага/);assert.doesNotMatch(authorMarkdown(d),/Исходное предупреждение/);
 d.meta.recipeTip='';d.stepGroups[0].steps[0].advice=[];
 assert.deepEqual(validateAuthor(d,original),d);assert.doesNotMatch(authorMarkdown(d),/Совет Гнома:|Предупреждение:/);
 assert.equal(fixture.recipeTip,r.recipeTip);assert.equal(fixture.stepGroups[0].steps[0].advice.length,2);
});
test('linked recipe still allows clearing its general advice but protects conditional step structure',()=>{
 const r=JSON.parse(readFileSync(new URL('../data.json',import.meta.url)))[0],original=makeAuthor(r,[{}]),d=structuredClone(original);
 d.meta.recipeTip='';assert.deepEqual(validateAuthor(d,original),d);
 const step=d.stepGroups[0].steps[0];step.advice=[{type:'tip',text:'Совет связанного шага'}];assert.deepEqual(validateAuthor(d,original),d);
 step.advice[0].text='Изменённый совет';assert.deepEqual(validateAuthor(d,original),d);
 step.advice=[];assert.deepEqual(validateAuthor(d,original),d);
 const invalid=structuredClone(d);invalid.stepGroups[0].steps[0].advice=[{type:'tip',text:'<bad>'}];assert.throws(()=>validateAuthor(invalid,original),/Неверный совет/);
 const changed=structuredClone(d);changed.stepGroups[0].steps[0].text+=' Изменение инструкции';assert.throws(()=>validateAuthor(changed,original),/условные группы/);
 const reordered=structuredClone(d);reordered.stepGroups[0].steps.reverse();if(reordered.stepGroups[0].steps.length>1)assert.throws(()=>validateAuthor(reordered,original),/условные группы/);
 const deleted=structuredClone(d);deleted.stepGroups[0].steps.pop();assert.throws(()=>validateAuthor(deleted,original),/условные группы/);
});

test('ingredient images are optional, move with rows and remain editable in linked recipes',()=>{
 const original=makeAuthor(JSON.parse(readFileSync(new URL('../data.json',import.meta.url)))[0],[{}]);const d=structuredClone(original);
 d.ingredients[0].image='library:ingredients/flour';assert.deepEqual(validateAuthor(d,original),d);
 d.ingredients[0].image='asset:'+'a'.repeat(32);assert.deepEqual(validateAuthor(d,original),d);
 d.ingredients[0].image='../secret';assert.throws(()=>validateAuthor(d,original),/фотографию/);
 d.ingredients[0].image='library:ingredients/flour';d.ingredients[0].name='Other';assert.throws(()=>validateAuthor(d,original),/условные группы/);
 const free=emptyAuthor(1000),draft=structuredClone(free);draft.ingredients=[{name:'Мука',quantity:'1 г',group:'Ингредиенты',image:'library:ingredients/flour'},{name:'Вода',quantity:'2 мл',group:'Ингредиенты'}];draft.ingredients.reverse();assert.equal(validateAuthor(draft,free).ingredients[1].image,'library:ingredients/flour');assert.ok(!authorReadiness(draft).includes('Общий совет Гнома'));
});

test('optional product marker round-trips with amount, photo and Markdown; taste is not optional',()=>{
 const original=emptyAuthor(1000),d=structuredClone(original),r=d.ingredients[0];Object.assign(r,{name:'Мёд',quantity:'1 ч. л.',image:'library:ingredients/honey'});
 assert.equal(isOptionalIngredient(r),false);setOptionalIngredient(r,true);assert.equal(r.name,'Мёд (по желанию)');assert.equal(r.quantity,'1 ч. л.');assert.equal(r.image,'library:ingredients/honey');assert.equal(isOptionalIngredient(r),true);assert.deepEqual(validateAuthor(d,original),d);assert.match(authorMarkdown(d),/Мёд \(по желанию\)/);
 setOptionalIngredient(r,true);assert.equal(r.name,'Мёд (по желанию)');setOptionalIngredient(r,false);assert.equal(r.name,'Мёд');assert.equal(r.quantity,'1 ч. л.');
 r.quantity='по желанию';assert.equal(isOptionalIngredient(r),true);setOptionalIngredient(r,false);assert.equal(r.quantity,'');assert.ok(authorReadiness(d).includes('Заполненные ингредиенты'));r.quantity='по вкусу';assert.equal(isOptionalIngredient(r),false);
});

test('author can edit existing choice group and build independent alternatives without step changes',()=>{
 const r=JSON.parse(readFileSync(new URL('../data.json',import.meta.url)))[10],original=makeAuthor(r),d=structuredClone(original);
 assert.equal(canEditAuthorIngredients(original),true);assert.equal(authorChoiceGroups(d).size,1);const alternatives=[...authorChoiceGroups(d).values()][0];assert.equal(alternatives.length,2);alternatives[1].quantity='150 г';assert.deepEqual(validateAuthor(d,original),d);assert.deepEqual(authorChoiceErrors(d),[]);
 d.ingredients=d.ingredients.filter(x=>x!==alternatives[0]);assert.match(authorChoiceErrors(d)[0],/2 до 20/);
});

test('Author form resolves book WebP without mutating saved rows',async()=>{
 const {bookProductRef}=await import('./authoring.mjs');
 const row={name:' Свекла '},ref='canonical:recipes/product-icons/beetroot.webp';
 const library=[{ref,names:['Свёкла']}];
 assert.equal(bookProductRef(row,library),ref);
 assert.deepEqual(row,{name:' Свекла '});
 assert.equal(bookProductRef({name:'Свёкла (по желанию)'},library),ref);
 assert.equal(bookProductRef({name:'Свёкла',image:'library:ingredients/salt'},library),'library:ingredients/salt');
 assert.equal(bookProductRef({name:'Свёкла сушёная'},library),undefined);
 assert.equal(bookProductRef(row,[...library,...library]),undefined);
 const choices={groups:[{options:[{name:'Шампиньоны',iconKey:'mushrooms'}]}]};
 const shared='canonical:recipes/product-icons/mushrooms.webp';
 assert.equal(bookProductRef({name:'Шампиньоны или вешенки'},[{ref:shared,names:['Шампиньоны']}],choices),shared);
 const base=emptyAuthor(1000),doc=structuredClone(base);
 doc.ingredients[0].image=ref;
 assert.doesNotThrow(()=>validateAuthor(doc,base));
 doc.ingredients[0].image='canonical:recipes/product-icons/../secret.webp';
 assert.throws(()=>validateAuthor(doc,base));
});
