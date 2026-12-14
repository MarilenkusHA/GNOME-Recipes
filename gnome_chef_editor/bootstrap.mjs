// Read only this app's options; run the editor unprivileged with an empty inherited environment.
import fs from 'node:fs';
import {spawnSync,spawn,execFileSync} from 'node:child_process';
const base='5ba51a6a2fefc7072ac063ef32a089cb81bc48db';
const data='/data',privateDir='/data/red01-private',state=privateDir+'/state',credential=privateDir+'/password',source='/opt/red01/source',server=source+'/online-editor/server.mjs';
function fail(message){console.error('RED01 configuration: '+message);process.exit(1)}
function isRealDir(p){return fs.existsSync(p)&&fs.lstatSync(p).isDirectory()&&!fs.lstatSync(p).isSymbolicLink()}
let options;
try{
  if(!isRealDir(data)||!fs.lstatSync(data+'/options.json').isFile()||fs.lstatSync(data+'/options.json').isSymbolicLink())throw Error();
  options=JSON.parse(fs.readFileSync(data+'/options.json','utf8'));
}catch{fail('Missing valid HA App options')}
let url;
try{url=new URL(options.https_origin);if(url.protocol!=='https:'||url.origin!==options.https_origin||url.username||url.password)throw Error()}catch{fail('Set the exact trusted HTTPS Home Assistant origin (no path or trailing slash). HTTP is not supported.')}
if(typeof options.owner!=='string'||!/^[a-zA-Z0-9._-]{1,80}$/.test(options.owner))fail('Use a separate test username (Latin letters, digits, dot, underscore or hyphen)');
if(typeof options.password!=='string'||options.password.length<20||options.password.length>256||/[\r\n\x00]/.test(options.password)||options.password!==options.password.trim())fail('Set a unique 20–256 character test password, without surrounding whitespace');
try{
  // /data is the exclusive HA App volume, not /config or a shared mount.
  fs.chownSync(data,0,1000);fs.chmodSync(data,0o750);
  fs.chownSync(data+'/options.json',0,0);fs.chmodSync(data+'/options.json',0o600);
  if(!fs.existsSync(privateDir))fs.mkdirSync(privateDir,{mode:0o700});
  if(!isRealDir(privateDir))fail('Invalid private state directory');
  fs.chownSync(privateDir,1000,1000);fs.chmodSync(privateDir,0o700);
  const tmp=credential+'.new';
  if(fs.existsSync(tmp)){if(!fs.lstatSync(tmp).isFile()||fs.lstatSync(tmp).isSymbolicLink())fail('Invalid credential temporary file');fs.unlinkSync(tmp)}
  fs.writeFileSync(tmp,options.password+'\n',{mode:0o600,flag:'wx'});
  fs.chownSync(tmp,1000,1000);fs.renameSync(tmp,credential);
}catch{fail('Cannot prepare dedicated private volume')}
const githubCredential=privateDir+'/github-token';
if(options.live_catalog===true&&options.github_token){if(typeof options.github_token!=='string'||!/^github_pat_[A-Za-z0-9_]{20,250}$/.test(options.github_token))fail('Use a fine-grained GitHub PAT scoped to GNOME-Recipes');const tmp=githubCredential+'.new';if(fs.existsSync(tmp))fs.unlinkSync(tmp);fs.writeFileSync(tmp,options.github_token+'\n',{mode:0o600,flag:'wx'});fs.chownSync(tmp,1000,1000);fs.renameSync(tmp,githubCredential)}else if(fs.existsSync(githubCredential))fs.unlinkSync(githubCredential);
const env={...(options.live_catalog===true?{RED01_LIVE_CATALOG:'1',...(fs.existsSync(githubCredential)?{RED01_GITHUB_TOKEN_FILE:githubCredential}:{})}:{}),PATH:'/usr/local/bin:/usr/bin:/bin',HOME:privateDir,LANG:'C.UTF-8',NODE_ENV:'production',NODE_OPTIONS:'--max-old-space-size=256',RED01_STATE:state,RED01_OWNER:options.owner,RED01_PASSWORD_FILE:credential,RED01_ORIGIN:url.origin,RED01_PORT:'8099',RED01_HA_INGRESS:'1'};
if(fs.existsSync(state)&&!isRealDir(state))fail('Invalid existing state directory; do not overwrite');
if(!fs.existsSync(state)){
  const result=spawnSync(process.execPath,[server,'init',source,base],{env,uid:1000,gid:1000,stdio:'inherit'});
  if(result.status!==0)fail('Isolated initialization failed. Preserve the state for inspection; do not use production.')
}
// Safe diagnostic: the fixed, public source revision only (no options, URL or credentials).
try{const revision=execFileSync('git',['-c','safe.directory='+source,'-C',source,'rev-parse','HEAD'],{encoding:'utf8',env}).trim();if(!/^[a-f0-9]{40}$/.test(revision))throw Error();console.log('RED01 image source '+revision)}catch{fail('Cannot verify image source revision')}
// Replace process with non-root service. flock rejects simultaneous instances using the same volume.
// Supervisor token and all other original environment variables are deliberately not passed.
const child=spawn('/usr/bin/setpriv',['--reuid=1000','--regid=1000','--clear-groups','--no-new-privs','/usr/bin/flock','-n','--no-fork',privateDir+'/worker.lock',process.execPath,server],{env,stdio:'inherit'});
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>child.kill(sig));
child.on('error',()=>fail('Unable to start unprivileged editor'));
child.on('exit',(code,signal)=>process.exit(code??(signal==='SIGTERM'?0:1)));
