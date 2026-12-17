'use strict';
// Local/CI only: generate a credential-free isolated shell in a new directory.
// No publisher, remote server, source files, or working catalog touched here.
const fs=require('node:fs'),path=require('node:path');
const {root,core,canonical,render,sha}=require('./shell-release.cjs');
const build=dir=>{
  const sw=fs.readFileSync(path.join(root,'chef/sw.js'),'utf8'),app=path.join(dir,'chef');
  for(const name of new Set(core(sw).map(canonical))){
    const source=path.resolve(root,'chef',name),dest=path.resolve(app,name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest);
  }
  const exact=(str,from,to)=>{if(!str.includes(from))throw Error('Missing isolation anchor '+from);return str.replace(from,to)};
  const apply=(name,fn)=>{const f=path.join(app,name);fs.writeFileSync(f,fn(fs.readFileSync(f,'utf8')))};
  apply('chef.js',js=>exact(js.replace(/^const BASE=.*;$/m,"const BASE='', KEY='';"),'function localFamilyConfig(){','function localFamilyConfig(){return null;'));
  const markup=render(sw,app);
  const namespace=sha(markup).slice(0,20);
  fs.writeFileSync(path.join(app,'sw.js'),markup.replace(/const CACHE=.*;/,"const CACHE='gnome-chef-test-shell-"+namespace+"', PUBLIC='gnome-chef-test-public-"+namespace+"';").replace(/^const OLD=.*;$/m,'const OLD=[];'));
  return {name:'Кулинарная книга Гнома',namespace,dir};
};
module.exports={build};
