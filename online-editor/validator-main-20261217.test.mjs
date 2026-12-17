import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {validateProduction,gitBlobSha} from './production.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ref='e843c32ba1c9389003e234e9b0ec2d1db0a582e2';
const git=(...args)=>execFileSync('git',['-C',root,...args],{maxBuffer:16*1024*1024});
function snapshot(){
 const entries=new Map(git('ls-tree','-r',ref).toString().trim().split('\n').map(line=>{const [meta,p]=line.split('\t');return [p,meta.split(' ')[2]]}));
 const raw=git('show',ref+':data.json').toString('utf8');
 const github={readAt:async (sha,p,expected)=>{assert.equal(sha,ref);const b=git('show',sha+':'+p);assert.equal(gitBlobSha(b),expected);return b}};
 return {snap:{ref,entries},candidate:{raw,assets:new Map()},github};
}
test('validate actual published catalog with its pinned validator and icons',async()=>{
 const {snap,candidate,github}=snapshot();
 assert.ok(JSON.parse(candidate.raw).some(r=>r.id===14));
 await validateProduction(snap,candidate,github,root);
});
test('reject a changed choice validator even when canonical validator matches',async()=>{
 const {snap,candidate,github}=snapshot();
 snap.entries.set('recipes/ingredient_choices.py','0'.repeat(40));
 await assert.rejects(validateProduction(snap,candidate,github,root),/Проверка вариантов основной книги изменилась/);
});
test('reject missing choice icon',async()=>{
 const {snap,candidate,github}=snapshot();
 const icon=JSON.parse(candidate.raw).flatMap(r=>r.ingredientChoices?.groups??[]).flatMap(g=>g.options).find(o=>o.iconKey).iconKey;
 snap.entries.delete('recipes/product-icons/'+icon+'.webp');
 await assert.rejects(validateProduction(snap,candidate,github,root),/Нет иконки основной книги/);
});
