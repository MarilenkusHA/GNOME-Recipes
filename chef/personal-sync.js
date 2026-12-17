'use strict';
// Account-scoped, revisioned synchronization. Transport and storage are injected.
(function(root){
 const copy=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
 const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
 const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
 const keyOK=k=>typeof k==='string'&&/^[a-z][a-z0-9:-]{0,159}$/.test(k);
 const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
 const empty=()=>({version:1,base:{},pending:{},conflicts:{},imports:{},archive:[],draft:{}});
 const content=r=>!r||r.deleted?undefined:r.value;
 const record=(key,value,rev=0)=>({key,rev,deleted:value===undefined,value:value===undefined?null:copy(value)});
 const validRecord=r=>!!r&&keyOK(r.key)&&Number.isSafeInteger(r.rev)&&r.rev>=0&&typeof r.deleted==='boolean'&&(r.deleted?r.value===null:r.value!==null&&r.value!==undefined);
 function create({journal,transport,capture,apply,lock=async(_name,fn)=>fn(),random=()=>root.crypto.randomUUID(),guard=()=>true}){
  let running=null;
  const check=()=>{if(!guard())throw Error('Аккаунт изменился.')};
  async function all(){
   const out={};let after='';
   for(let page=0;page<=126;page++){
    check();const rows=await transport.pull(after);check();
    if(!Array.isArray(rows)||rows.length>8)throw Error('Некорректный ответ синхронизации.');
    for(const r of rows){if(!validRecord(r)||r.rev<1||r.key<=after||out[r.key])throw Error('Некорректная запись синхронизации.');out[r.key]=r;after=r.key}
    if(rows.length<8)return out
   }throw Error('Превышен размер книги.');
  }
  async function run(){
   check();let s=await journal.get()||empty();let local=await capture();check();
   // Persist the latest local state even when the network is unavailable.
   s.draft=copy(local);await journal.put(s);
   const remote=await all();
   // Replay durable operations before comparing new edits.
   for(const [k,op] of Object.entries(s.pending)){
    check();const result=await transport.push(op);check();
    if(!['ok','conflict'].includes(result?.status)||result.record!==null&&!validRecord(result.record))throw Error('Некорректное подтверждение.');
    if(result.status==='ok'){s.base[k]=result.record;delete s.pending[k]}
    else{delete s.pending[k];s.conflicts[k]={local:copy(local[k]),remote:result.record||record(k,undefined,0)};}
    await journal.put(s)
   }
   // Pull again after replay so a concurrent writer is included.
   const latest=await all();local=await capture();check();
   const keys=new Set([...Object.keys(s.base),...Object.keys(local),...Object.keys(remote),...Object.keys(latest),...Object.keys(s.conflicts)]);
   for(const k of [...keys].sort()){
    if(!keyOK(k))throw Error('Недопустимый ключ.');
    check();const base=s.base[k],r=latest[k],l=local[k],b=content(base),rv=content(r);
    if(equal(l,rv)){if(r)s.base[k]=r;else delete s.base[k];delete s.conflicts[k];continue}
    if(equal(l,b)){
     if(await apply(k,copy(rv),copy(l))){if(r)s.base[k]=r;else delete s.base[k];delete s.conflicts[k]}
     continue
    }
    if(!equal(rv,b)){
     s.conflicts[k]={local:copy(l),remote:r||record(k,undefined,0)};continue
    }
    // A changed revision with identical content can be used as the new base.
    const op={id:random(),key:k,expected:r?.rev||0,deleted:l===undefined,value:l===undefined?null:copy(l)};
    if(!uuid(op.id))throw Error('Некорректный идентификатор операции.');
    s.pending[k]=op;await journal.put(s);check();
    const result=await transport.push(op);check();
    if(!['ok','conflict'].includes(result?.status)||result.record!==null&&!validRecord(result.record))throw Error('Некорректное подтверждение.');
    if(result.status==='ok'){s.base[k]=result.record;delete s.conflicts[k]}
    else s.conflicts[k]={local:copy(l),remote:result.record||record(k,undefined,0)};
    delete s.pending[k];await journal.put(s)
   }
   s.draft=await capture();await journal.put(s);
   return {conflicts:copy(s.conflicts),imports:copy(s.imports),pending:Object.keys(s.pending).length}
  }
  function sync(){
   if(running)return running;
   running=lock('personal-sync',run).finally(()=>{running=null});return running
  }
  async function resolve(k,choice){
   return lock('personal-sync',async()=>{
    check();if(!keyOK(k)||!['local','remote'].includes(choice))throw Error('Некорректный выбор.');
    const s=await journal.get()||empty(),c=s.conflicts[k];if(!c)return false;
    const remote=(await all())[k]||record(k,undefined,0),local=(await capture())[k];check();
    if(!equal(remote,c.remote)||!equal(local,c.local)){s.conflicts[k]={local:copy(local),remote};await journal.put(s);return false}
    s.archive.push({key:k,local:copy(local),remote:copy(remote),at:Date.now()});
    if(choice==='remote'){
     if(!await apply(k,copy(content(remote)),copy(local)))return false;
     s.base[k]=remote
    }else{
     // Accept the observed remote revision as base. The next sync sends local with CAS.
     s.base[k]=remote
    }
    delete s.conflicts[k];await journal.put(s);return true
   })
  }
  async function importGuest(values){
   return lock('personal-sync',async()=>{
    check();const s=await journal.get()||empty(),local=await capture();
    for(const [k,v] of Object.entries(values)){
     if(!keyOK(k)||v===undefined||equal(local[k],v))continue;
     if(local[k]===undefined){if(!await apply(k,copy(v),undefined))throw Error('Не удалось перенести данные.')}
     else s.imports[k]={guest:copy(v),local:copy(local[k])};
     await journal.put(s)
    }return copy(s.imports)
   })
  }
  async function resolveImport(k,choice){
   return lock('personal-sync',async()=>{
    check();const s=await journal.get()||empty(),c=s.imports[k];if(!c||!['local','guest'].includes(choice))return false;
    const local=(await capture())[k];if(!equal(local,c.local)){c.local=copy(local);await journal.put(s);return false}
    s.archive.push({key:k,local:copy(local),guest:copy(c.guest),at:Date.now()});await journal.put(s);
    if(choice==='guest'&&!await apply(k,copy(c.guest),copy(local)))return false;
    delete s.imports[k];await journal.put(s);return true
   })
  }
  return {sync,resolve,importGuest,resolveImport,status:()=>journal.get().then(s=>s||empty())}
 }
 function idbJournal(idb,owner){
  if(!uuid(owner))throw Error('Некорректный аккаунт.');
  let db;
  async function open(){if(db)return db;db=await new Promise((resolve,reject)=>{
   const q=idb.open('gnome-chef-personal-sync-v1',1);q.onupgradeneeded=()=>q.result.createObjectStore('accounts');
   q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);q.onblocked=()=>reject(Error('Хранилище занято.'))
  });return db}
  async function tx(write,value){const d=await open();return new Promise((resolve,reject)=>{
   const t=d.transaction('accounts',write?'readwrite':'readonly'),os=t.objectStore('accounts'),q=write?os.put(value,owner.toLowerCase()):os.get(owner.toLowerCase());
   t.oncomplete=()=>resolve(write?true:q.result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Ошибка хранилища.'))
  })}
  return {get:()=>tx(false),put:v=>tx(true,v)}
 }
 root.ChefPersonalSync={create,idbJournal,equal,keyOK,content,record,empty};
 if(typeof module!=='undefined')module.exports=root.ChefPersonalSync;
})(globalThis);
