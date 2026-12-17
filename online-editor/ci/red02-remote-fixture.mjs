// Test preload only. Replaces all external fetches with a temporary local Git
// repository and simulates the trusted HA proxy for loopback test requests.
import http from 'node:http';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const dir=process.env.RED02_FIXTURE_DIR, repo=process.env.RED02_FIXTURE_REPO;
if(!dir||!repo||!repo.startsWith(dir+'/'))throw Error('Missing private Git fixture');
const git=(args,input)=>execFileSync('git',['-c','core.hooksPath=/dev/null','-C',repo,...args],{input,stdio:['pipe','pipe','pipe'],maxBuffer:32*1024*1024});
const str=(...args)=>git(args).toString().trim();
const control=()=>JSON.parse(fs.readFileSync(dir+'/remote.json','utf8'));
const write=x=>fs.writeFileSync(dir+'/remote.json',JSON.stringify(x));
const response=(x,status=200)=>Response.json(x,{status});
const original=http.Server.prototype.emit, trustedSockets=new WeakSet();
http.Server.prototype.emit=function(kind,req,...rest){
 if(kind==='request'&&!trustedSockets.has(req.socket)){
  if(req.socket.remoteAddress!=='127.0.0.1'&&req.socket.remoteAddress!=='::ffff:127.0.0.1')return rest[0].destroy();
  Object.defineProperty(req.socket,'remoteAddress',{value:'172.30.32.2',configurable:true});trustedSockets.add(req.socket);
 }
 return Reflect.apply(original,this,[kind,req,...rest]);
};
globalThis.fetch=async (url,options)=>{
 const u=new URL(url),path=u.pathname,method=options.method??'GET',state=control();
 if(state.offline)throw Error('Simulated Git connection outage');
 if(u.hostname==='raw.githubusercontent.com'){
  const m=path.match(/^\/MarilenkusHA\/GNOME-Recipes\/([0-9a-f]{40})\/(.+)$/);
  if(!m)throw Error('Unexpected raw location');
  return new Response(git(['show',m[1]+':'+m[2]]));
 }
 if(u.hostname!=='api.github.com'||!path.startsWith('/repos/MarilenkusHA/GNOME-Recipes/'))throw Error('No external network in RED-02 fixture');
 const endpoint=path.slice('/repos/MarilenkusHA/GNOME-Recipes'.length),b=options.body?JSON.parse(options.body):null;
 if(endpoint.startsWith('/git/ref/heads/')&&method==='GET'){
  try{return response({object:{sha:str('rev-parse','--verify',endpoint.slice('/git/ref/'.length))}})}
  catch{return response({},404)}
 }
 if(/^\/git\/commits\/[0-9a-f]{40}$/.test(endpoint)){
  const [tree,...parents]=str('show','-s','--format=%T %P',endpoint.split('/').at(-1)).split(' ');
  return response({tree:{sha:tree},parents:parents.filter(Boolean).map(sha=>({sha}))});
 }
 if(/^\/git\/trees\/[0-9a-f]{40}$/.test(endpoint)){
  const tree=git(['ls-tree','-r','-z',endpoint.split('/').at(-1)]).toString().split('\0').filter(Boolean).map(line=>{
   const [meta,path]=line.split('\t'),[,type,sha]=meta.split(' ');return {type,sha,path};
  });
  return response({tree,truncated:false});
 }
 if(endpoint==='/git/blobs'&&method==='POST')return response({sha:git(['hash-object','-w','--stdin'],Buffer.from(b.content,'base64')).toString().trim()});
 if(endpoint==='/git/trees'&&method==='POST'){
  git(['read-tree',b.base_tree]);
  for(const entry of b.tree){
   const sha=entry.sha??git(['hash-object','-w','--stdin'],entry.content).toString().trim();
   git(['update-index','--add','--cacheinfo',entry.mode,sha,entry.path]);
  }
  return response({sha:str('write-tree')});
 }
 if(endpoint==='/git/commits'&&method==='POST'){state.commits++;write(state);return response({sha:str('commit-tree',b.tree,'-p',b.parents[0],'-m',b.message)})}
 if(endpoint==='/git/refs'&&method==='POST'){
  if(!/^refs\/heads\/editor-review\//.test(b.ref))throw Error('Prohibited ref write in fixture');
  git(['update-ref',b.ref,b.sha,'0'.repeat(40)]);return response({object:{sha:b.sha}});
 }
 if(endpoint.startsWith('/compare/')){
  const [before,after]=endpoint.slice(9).split('...');
  const sha=str('merge-base',before,after);
  return response({status:sha===before?'ahead':'diverged',merge_base_commit:{sha}});
 }
 if(endpoint==='/pulls'&&method==='GET'){
  const branch=u.searchParams.get('head')?.split(':').at(-1);
  return response(state.pulls.filter(p=>p.branch===branch&&(u.searchParams.get('state')==='all'||p.state==='open')));
 }
 if(endpoint==='/pulls'&&method==='POST'){
  if(state.beforePullDelay)await new Promise(r=>setTimeout(r,state.beforePullDelay));
  const number=state.pulls.length+1,pr={number,branch:b.head,html_url:'https://github.com/MarilenkusHA/GNOME-Recipes/pull/'+number,state:'open',merged:false,head:{sha:str('rev-parse','refs/heads/'+b.head)}};
  state.pulls.push(pr);const timeout=state.timeoutAfterPull;state.timeoutAfterPull=false;write(state);
  if(timeout)throw Error('Timeout after server created PR');
  return response(pr);
 }
 if(/^\/pulls\/\d+$/.test(endpoint))return response(state.pulls.find(p=>p.number===Number(endpoint.split('/').at(-1)))??{},state.pulls.some(p=>p.number===Number(endpoint.split('/').at(-1)))?200:404);
 throw Error('Unsupported request in private Git fixture: '+method+' '+endpoint);
};
