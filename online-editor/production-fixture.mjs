// Isolated release fixture. Never modifies the public catalog or makes external requests.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {emptyAuthor} from './authoring.mjs';
import {preparePublication,gitBlobSha,validateProduction} from './production.mjs';
const root=resolve('.'),out=resolve(process.argv[2]||'.compat-qa'),raw=readFileSync('data.json','utf8');
if(out===root||out===resolve('recipes'))throw Error('Use isolated fixture directory');
const art=readFileSync('online-editor/product-images/ingredients-flour.webp'),d=emptyAuthor(1000);
Object.assign(d.meta,{title:'QA контроль публикации',catalogLabel:'QA хлеб',category:'Выпечка',cookingTime:'30 мин',yieldLabel:'2 порции',basePortions:2,recipeTip:'QA общий совет'});
d.ingredients=[{name:'Мука',quantity:'100 г',group:'Ингредиенты',image:'asset:'+'c'.repeat(32)},{name:'Вода',quantity:'50 мл',group:'Ингредиенты'}];
d.stepGroups[0].steps=[{id:'1000-1-1',title:'Замес',text:'Замесить тесто',timers:[],advice:[{type:'tip',text:'QA совет шага'},{type:'warning',text:'QA предупреждение'}]},{id:'1000-1-2',title:'Отдых',text:'Оставить тесто',timers:[]}];
d.artwork={dish:'a'.repeat(32),'1000-1-1':'b'.repeat(32),'1000-1-2':'d'.repeat(32)};
const candidate=preparePublication({raw,doc:d,source:null,assetFor:()=>art,productFor:()=>art});
const entries=new Map(),files={};
for(const line of execFileSync('git',['ls-files'],{encoding:'utf8'}).trim().split('\n'))if(/^(?:data\.json|recipes\/(?:images|ingredients|photos|product-icons)\/[A-Za-z0-9_/-]+\.webp|recipes\/validate\.py)$/.test(line)){const b=readFileSync(line);entries.set(line,gitBlobSha(b));files[line]={sha:gitBlobSha(b),size:b.length}}
await validateProduction({entries,ref:'a'.repeat(40)},candidate,{readAt:()=>{throw Error('Unexpected network')}},root);
const put=(p,b)=>{const f=resolve(out,p);if(!f.startsWith(out+'/'))throw Error('path');mkdirSync(dirname(f),{recursive:true});writeFileSync(f,b);files[p]={sha:gitBlobSha(b),size:Buffer.byteLength(b)}};
put('data.json',candidate.raw);for(const [p,b] of candidate.assets)put(p,b);
delete files['recipes/validate.py'];const iconRules=JSON.parse(readFileSync('recipes/product-icons/index.json','utf8'));
writeFileSync(resolve(out,'manifest.json'),JSON.stringify({schema:1,ref:'a'.repeat(40),files,iconRules}));writeFileSync(resolve(out,'recipe.json'),JSON.stringify(candidate.recipe));
console.log('Verified actual editor publication candidate '+candidate.id+' in isolated fixture');
