'use strict';
// CORE is the routing allowlist and the install list. Build the integrity data
// from the actual deployment bytes, after running chef/tests/bundle.cjs.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const marker=/\/\* BEGIN CORE DIGESTS \*\/[\s\S]*?\/\* END CORE DIGESTS \*\//;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const cacheVersions=sw=>{
  const m=sw.match(/const CACHE='gnome-chef-pwa-shell-v(\d+)', PUBLIC='gnome-chef-pwa-public-v(\d+)'/);
  if(!m||m[1]!==m[2])throw Error('Shell and public cache versions must match');
  return Number(m[1]);
};
const core=sw=>{
  const spec=sw.match(/^const CORE=(\[[^\n]+\]);$/m);
  if(!spec)throw Error('Missing CORE');
  const files=JSON.parse(spec[1].replaceAll("'",'"'));
  if(new Set(files).size!==files.length||!files.includes('./')||!files.includes('./index.html')||
    files.some(x=>x!=='./'&&!/^\.\/(?:art\/)?[\w.-]+$|^\.\.\/download\/[\w.-]+$/.test(x)))throw Error('Invalid CORE paths');
  return files;
};
const canonical=(u)=>u==='./'?'./index.html':u;
function render(sw,dir){
  if(!marker.test(sw))throw Error('Missing digest section');
  const map=Object.fromEntries(core(sw).map(u=>[u,sha(fs.readFileSync(path.resolve(dir,canonical(u))))]));
  return sw.replace(marker,'/* BEGIN CORE DIGESTS */\nconst CORE_SHA256='+JSON.stringify(map,null,2)+';\n/* END CORE DIGESTS */');
}
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
function audit(sw,refs){
  const n=cacheVersions(sw),rendered=sw.trim(),versions=[];
  for(const ref of refs){
    const old=git('show',ref+':chef/sw.js'),m=old.match(/const CACHE='gnome-chef-pwa-shell-v(\d+)'/);
    if(!m)continue;
    versions.push({ref,version:Number(m[1]),swSha256:sha(old)});
    if(Number(m[1])===n&&old!==rendered)throw Error('Cache v'+n+' is already assigned different bytes at '+ref);
    if(Number(m[1])>n)throw Error('Cache v'+n+' is older than known v'+m[1]+' at '+ref);
  }
  return versions;
}
if(require.main===module){
  const [mode,...args]=process.argv.slice(2),file=path.join(root,'chef/sw.js'),sw=fs.readFileSync(file,'utf8');
  if(mode==='--write')fs.writeFileSync(file,render(sw,path.dirname(file)));
  else if(mode==='--check'){
    if(sw!==render(sw,path.dirname(file)))throw Error('Core bytes changed. Bump both cache names and regenerate with --write.');
    const retired=sw.match(/^const OLD=(.*);$/m)?.[1]||'',n=cacheVersions(sw);
    for(const prefix of ['shell','public'])if(retired.includes("'gnome-chef-pwa-"+prefix+'-v'+n+"'"))throw Error('Current cache must never be retired');
    const versions=audit(sw,args);
    console.log(JSON.stringify({version:n,entries:core(sw).length,swSha256:sha(sw),versions},null,2));
  }else throw Error('Use --write or --check [historical refs...]');
}
module.exports={sha,core,canonical,render,cacheVersions,audit,root};
