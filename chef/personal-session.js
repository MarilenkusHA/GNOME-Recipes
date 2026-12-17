'use strict';
// Device-only session vault. Tokens never enter the sync journal or server records.
(function(root){
 const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
 function valid(s){return !!s&&uuid(s.user?.id)&&!!s.user.email_confirmed_at&&typeof s.access_token==='string'&&typeof s.refresh_token==='string'&&Number.isFinite(s.expires_at)}
 function vault(idb){
  let db;
  async function open(){if(db)return db;db=await new Promise((resolve,reject)=>{
   const q=idb.open('gnome-chef-device-session-v1',1);q.onupgradeneeded=()=>q.result.createObjectStore('session');
   q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);q.onblocked=()=>reject(Error('Хранилище занято.'))
  });return db}
  async function run(action,value){const d=await open();return new Promise((resolve,reject)=>{
   const t=d.transaction('session',action==='get'?'readonly':'readwrite'),os=t.objectStore('session'),q=os.get('current');let out;
   q.onsuccess=()=>{const old=q.result;if(action==='get')out=valid(old?.session)&&Date.now()-old.saved<30*86400000?old:null;
    else if(action==='put'){if(!valid(value.session))throw Error('Некорректная сессия.');os.put({...value,saved:Date.now()},'current');out=true}
    else if(action==='clear'){if(!value||old?.session?.user?.id===value)os.delete('current');out=true}};
   t.oncomplete=()=>resolve(out);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Ошибка сессии.'))
  })}
  return {get:()=>run('get'),put:(session,marker)=>run('put',{session,marker}),clear:id=>run('clear',id)}
 }
 root.ChefPersonalSession={valid,vault};if(typeof module!=='undefined')module.exports=root.ChefPersonalSession;
})(globalThis);
