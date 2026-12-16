'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const book=require('../book.js');
test('exact, normalized aliases resolve verified shared artwork',()=>{
 const rules={beef:['Говядина'],beetroot:['Свёкла'],fresh_greens:['Свежая зелень']};
 assert.equal(book.sharedIconPath(' ГОВЯДИНА ',rules),'recipes/product-icons/beef.webp');
 assert.equal(book.sharedIconPath('Свекла',rules),'recipes/product-icons/beetroot.webp');
 assert.equal(book.sharedIconPath('Говяжья грудинка',rules),null);
 assert.equal(book.sharedIconPath('Свежая зелень',rules,'beef'),null);
});
test('ambiguous and unsafe registries never resolve',()=>{
 assert.equal(book.validIconRules({a:['Свёкла'],b:['свекла']}),false);
 assert.equal(book.sharedIconPath('Соль',{'../salt':['Соль']}),null);
 assert.equal(book.sharedIconPath('Соль',{salt:['Соль'],other:['соль']}),null);
});
