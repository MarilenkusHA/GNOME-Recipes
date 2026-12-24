'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const P=require('../pantry.js'),S=require('../storage.js'),R=require('../router.js');
test('pantry normalizes and excludes optional ingredients',()=>{
 assert.equal(P.key('  Ёжевика  (по желанию) '),'ежевика');
 const a={id:1,title:'Первый',ingredients:[{name:'Молоко'},{name:'Соль (по желанию)'}]},b={id:2,title:'Второй',ingredients:[{name:'Молоко'},{name:'Мука'}]};
 const m=P.match([b,a],['молоко']);assert.deepEqual(m.map(x=>x.r.id),[1,2]);assert.equal(m[0].score,1);assert.deepEqual(m[1].missing,['Мука']);assert.deepEqual(P.match([a],[]),[]);
});
test('pantry persists validated names and supports direct navigation',()=>{
 assert(S.valid('pantry',['молоко','мука']));assert(!S.valid('pantry',['молоко','молоко']));assert(!S.valid('pantry',[{}]));assert.equal(R.parseHash('#/pantry').route.page,'pantry');
});
