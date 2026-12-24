'use strict';
/* Versioned local snapshot. All writes and the migration marker commit in IDB transactions.
   The original localStorage keys are never removed or overwritten. */
(function(root){
  const PREFIX='gnome-chef-web:', DB='gnome-chef-web-v1', KEY='snapshot';
  const copy=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
  const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
  const own=(v,k)=>Object.prototype.hasOwnProperty.call(v,k);
  const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const publicId=v=>typeof v==='string'&&/^[1-9]\d*$/.test(v)&&Number.isSafeInteger(Number(v));
  const recipeId=v=>publicId(v)||(typeof v==='string'&&v.startsWith('family-')&&uuid(v.slice(7)));
  const boolMap=v=>object(v)&&Object.entries(v).every(([k,x])=>k!=='__proto__'&&k!=='constructor'&&k!=='prototype'&&typeof x==='boolean');
  function legacyCatalogValid(v){
    return Array.isArray(v)&&v.length>0&&new Set(v.map(r=>r?.id)).size===v.length&&v.every(r=>object(r)&&Number.isSafeInteger(r.id)&&r.id>0&&typeof r.title==='string'&&r.title.trim()&&(Array.isArray(r.stepGroups??r.groups)&&(r.stepGroups??r.groups).every(g=>object(g)&&(!own(g,'steps')||Array.isArray(g.steps)&&g.steps.every(object)))||typeof(r.markdown??r.sourceMarkdown)==='string'));
  }
  const Book=typeof module!=='undefined'?require('./book.js'):root.ChefBook;
  const catalogValid=Book.catalogValid;
  const FamilyCooking=typeof module!=='undefined'?require('./family-cooking.js'):root.ChefFamilyCooking;
  const Personal=typeof module!=='undefined'?require('./personal-recipe.js'):root.ChefPersonal;
  function choiceEvidence(rows,source,icons){const used=rows.flatMap(r=>Book.choiceGroups(r).flatMap(g=>g.options.map(o=>o.iconKey)));return !used.length||source==='manifest-verified'&&Array.isArray(icons)&&used.every(i=>icons.includes(i))}
  function valid(k,v){
    if(k==='catalog-cache')return legacyCatalogValid(v);
    if(k==='family-data')return FamilyCooking.validData(v);
    if(k==='favorites')return Array.isArray(v)&&v.every(recipeId);
    if(k==='personal-recipes')return Array.isArray(v)&&v.length<=200&&new Set(v.map(r=>r?.id)).size===v.length&&v.every(r=>{try{return object(r)&&r.personal===true&&Number.isSafeInteger(r.id)&&r.id>=1000000000&&r.id<2000000000&&Book.validateRecipe(r)&&Personal.valid(r)}catch{return false}});
    if(k==='plan')return Array.isArray(v)&&v.every(x=>object(x)&&recipeId(x.id)&&typeof x.title==='string'&&typeof x.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.date));
    if(k==='pantry')return Array.isArray(v)&&v.length<=2000&&v.every(x=>typeof x==='string'&&x.length>0&&x.length<=300)&&new Set(v).size===v.length;
    if(k==='shopping')return Array.isArray(v)&&v.every(x=>object(x)&&typeof x.title==='string'&&typeof x.checked==='boolean');
    if(k.startsWith('recipe-products:'))return publicId(k.slice(16))&&object(v)&&Object.keys(v).every(k=>['legacy','wire'].includes(k))&&['legacy','wire'].every(k=>object(v[k])&&Object.keys(v[k]).length<=150&&Object.entries(v[k]).every(([id,x])=>/^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/.test(id)&&!['constructor','prototype'].includes(id)&&(x===null||typeof x==='string'&&x.length<=200))); 
    if(k.startsWith('recipe-note:'))return recipeId(k.slice(12))&&typeof v==='string'&&v.length<=10000;
    if(k==='timer-sound')return typeof v==='boolean';
    if(k==='notification-settings')return object(v)&&typeof v.timers==='boolean'&&Object.keys(v).length===1;
    if(k.startsWith('ingredients:'))return recipeId(k.slice(12))&&boolMap(v)&&Object.keys(v).every(i=>/^\d+$/.test(i));
    if(k.startsWith('steps:'))return recipeId(k.slice(6))&&boolMap(v);
    return false;
  }
  function scanLegacy(local){
    const raw=Object.create(null);
    if(local)for(let i=0;i<local.length;i++){const k=local.key(i);if(k&&k.startsWith(PREFIX))raw[k]=local.getItem(k)}
    return raw;
  }
  function prepare(raw){
    const guest={},quarantine={},catalog={rev:0,data:{}};
    for(const [full,txt] of Object.entries(raw)){
      const k=full.slice(PREFIX.length);let v;
      try{v=JSON.parse(txt)}catch{quarantine[full]='invalid JSON';continue}
      if(k==='family-data'||!valid(k,v)){quarantine[full]='invalid or unknown';continue}
      if(k==='catalog-cache'){catalog.data[k]=v;continue}
      // No legacy owner exists. Family records remain in the raw backup, never assigned to a guest/account.
      if(k==='favorites'||k==='plan'){
        const kept=v.filter(x=>publicId(k==='plan'?x.id:x));
        if(kept.length!==v.length)quarantine[full]='legacy private IDs: raw preserved';
        guest[k]=kept;continue;
      }
      if(/^(ingredients|steps|recipe-note):family-/.test(k)){quarantine[full]='legacy private ID: raw preserved';continue}
      guest[k]=v;
    }
    return {schema:1,migration:{complete:false,keys:Object.keys(raw).length,quarantine},legacy:copy(raw),catalog,scopes:{guest:{rev:0,data:guest}}};
  }
  function catalogMetaValid(c){
    if(c.issued!=null&&(!Number.isSafeInteger(c.issued)||c.issued<0))return false;
    if(c.accepted==null)return true;
    return Number.isSafeInteger(c.accepted)&&c.accepted>0&&c.accepted<=c.issued&&/^[a-f0-9]{64}$/.test(c.version)&&Number.isFinite(c.checkedAt)&&c.checkedAt>0&&['same-origin','manifest-verified'].includes(c.source)&&catalogValid(c.data['catalog-cache'])&&choiceEvidence(c.data['catalog-cache'],c.source,c.choiceIcons)&&(c.source==='same-origin'?c.manifest==null:object(c.manifest)&&/^[a-f0-9]{40}$/.test(c.manifest.ref)&&/^[a-f0-9]{40}$/.test(c.manifest.blob));
  }
  function snapshotValid(s){
    return object(s)&&s.schema===1&&s.migration?.complete===true&&object(s.legacy)&&object(s.scopes)&&object(s.scopes.guest)&&Number.isSafeInteger(s.catalog?.rev)&&s.catalog.rev>=0&&object(s.catalog?.data)&&catalogMetaValid(s.catalog)&&Object.entries(s.catalog.data).every(([k,v])=>k==='catalog-cache'&&valid(k,v))&&Object.entries(s.scopes).every(([owner,rec])=>(owner==='guest'||owner.startsWith('user:')&&uuid(owner.slice(5)))&&Number.isSafeInteger(rec?.rev)&&rec.rev>=0&&object(rec.data)&&Object.entries(rec.data).every(([k,v])=>k!=='catalog-cache'&&!(owner==='guest'&&(k==='family-data'||k.startsWith('recipe-note:family-')))&&valid(k,v)));
  }
  function safeLocal(){try{return root.localStorage}catch{return null}}
  function createStore({idb=root.indexedDB,local=safeLocal(),name=DB,fault=()=>{}}={}){
    let db=null,state=null,owner='guest',mode='loading',queue=Promise.resolve(),problem=null;
    const record=(s,who)=>s.scopes[who]||{rev:0,data:{}};
    function transact(mode,fn){
      return new Promise((resolve,reject)=>{
        let tx,output,err;
        try{tx=db.transaction('records',mode)}catch(e){reject(e);return}
        const os=tx.objectStore('records');
        const fail=e=>{err=e;try{tx.abort()}catch{}};
        tx.oncomplete=()=>resolve(output);
        tx.onabort=()=>reject(err||tx.error||new Error('transaction aborted'));
        tx.onerror=()=>{};
        const req=os.get(KEY);
        req.onsuccess=()=>{try{fn(req.result,os,v=>{output=v},fail)}catch(e){fail(e)}};
      });
    }
    function openDB(){
      return new Promise((resolve,reject)=>{
        if(!idb){reject(new Error('IndexedDB unavailable'));return}
        const req=idb.open(name,1);
        req.onupgradeneeded=()=>req.result.createObjectStore('records');
        req.onerror=()=>reject(req.error);
        req.onblocked=()=>reject(new Error('database upgrade blocked'));
        req.onsuccess=()=>{db=req.result;db.onversionchange=()=>{db.close();mode='readonly'};resolve()};
      });
    }
    async function init(){
      let raw={};
      try{
        raw=scanLegacy(local);
        await openDB();
        state=await transact('readwrite',(old,os,done,fail)=>{
          if(old!==undefined){
            if(!snapshotValid(old))throw Error('invalid existing snapshot');
            // A legacy tab might have written after the first migration. Keep both copies.
            if(JSON.stringify(old.legacy)!==JSON.stringify(raw)&&JSON.stringify(old.legacyAfterMigration||{})!==JSON.stringify(raw)){
              old.legacyAfterMigration=copy(raw);old.migration.legacyChanged=true;os.put(old,KEY);
            }
            done(old);return
          }
          const draft=prepare(raw),expected=JSON.stringify(draft);
          os.put(draft,KEY);
          const verify=os.get(KEY);
          verify.onsuccess=()=>{try{
            if(JSON.stringify(verify.result)!==expected)throw Error('migration verification failed');
            fault('migration-before-commit');
            draft.migration.complete=true;os.put(draft,KEY);done(draft);
          }catch(e){fail(e)}};
        });
        mode='ready';
      }catch(e){
        problem=e;mode='readonly';
        // Never overwrite an unreadable or previously migrated snapshot, nor the old keys.
        state=prepare(raw);state.migration.complete=false;
        if(db){db.close();db=null}
      }
      return mode;
    }
    async function readScope(id){
      const who=id===null?'guest':uuid(id)?'user:'+id.toLowerCase():null;if(!who||mode!=='ready')throw Error('Хранилище недоступно.');
      return enqueue(()=>transact('readonly',(s,os,done)=>{if(!snapshotValid(s))throw Error('invalid snapshot');done(copy(record(s,who).data))}));
    }
    function exportData(){return copy(state?record(state,owner).data:{})}
    function get(k,fallback){
      const bag=k==='catalog-cache'?state?.catalog?.data:state&&record(state,owner).data;
      return copy(bag&&own(bag,k)?bag[k]:fallback);
    }
    function enqueue(fn){const p=queue.then(fn);queue=p.catch(()=>{});return p}
    function write(entries){
      const who=owner,items=copy(entries);
      return enqueue(async()=>{
        if(mode!=='ready'||who!==owner)return false;
        const keys=Object.keys(items);
        if(!keys.length||keys.some(k=>!valid(k,items[k])||who==='guest'&&(k==='family-data'||k.startsWith('recipe-note:family-'))))return false;
        const isCatalog=keys.includes('catalog-cache');
        if(isCatalog&&(keys.length!==1||!catalogValid(items['catalog-cache'])||!choiceEvidence(items['catalog-cache'],'same-origin',null)))return false;
        const expected=(isCatalog?state.catalog:record(state,who)).rev;
        try{
          const next=await transact('readwrite',(old,os,done)=>{
            if(!snapshotValid(old))throw Error('invalid snapshot');
            const cur=isCatalog?old.catalog:record(old,who);
            if(cur.rev!==expected)throw Error('stale revision');
            if(isCatalog&&cur.accepted)throw Error('catalog requires ordered commit');
            const target={...cur,rev:cur.rev+1,data:{...cur.data,...items}};
            if(isCatalog)old.catalog=target;else old.scopes[who]=target;
            os.put(old,KEY);fault('write-before-commit');done(old);
          });
          // Catalog writes must not silently advance the observed private-data revision.
          if(isCatalog)state={...state,catalog:next.catalog};
          else state={...state,scopes:{...state.scopes,[who]:next.scopes[who]}};
          return true;
        }catch(e){problem=e;return false}
      });
    }
    function beginBook(){
      return enqueue(async()=>{
        if(mode!=='ready')return null;
        try{return await transact('readwrite',(old,os,done)=>{
          if(!snapshotValid(old))throw Error('invalid snapshot');
          const ticket=(old.catalog.issued||0)+1;
          if(!Number.isSafeInteger(ticket))throw Error('ticket overflow');
          old.catalog.issued=ticket;os.put(old,KEY);done(ticket);
        })}catch(e){problem=e;return null}
      })
    }
    function commitBook(ticket,candidate){
      let items;try{items=copy(candidate);if(!catalogValid(items.rows)||!Array.isArray(items.rows)||!choiceEvidence(items.rows,items.source,items.choiceIcons)||!/^[a-f0-9]{64}$/.test(items.hash)||!['same-origin','manifest-verified'].includes(items.source)||(items.source==='manifest-verified'&&(!object(items.manifest)||!/^[a-f0-9]{40}$/.test(items.manifest.ref)||!/^[a-f0-9]{40}$/.test(items.manifest.blob)))||(items.source==='same-origin'&&items.manifest!=null))return Promise.resolve('invalid')}catch{return Promise.resolve('invalid')}
      return enqueue(async()=>{
        if(mode!=='ready'||!Number.isSafeInteger(ticket)||ticket<1)return 'failed';
        try{
          const next=await transact('readwrite',(old,os,done)=>{
            if(!snapshotValid(old))throw Error('invalid snapshot');
            const cur=old.catalog;
            if(ticket>(cur.issued||0)||ticket<=(cur.accepted||0)){done({status:'stale',catalog:cur});return}
            const changed=cur.version!==items.hash||JSON.stringify(cur.data['catalog-cache'])!==JSON.stringify(items.rows);
            const target={...cur,rev:cur.rev+(changed?1:0),accepted:ticket,version:items.hash,source:items.source,manifest:items.manifest??null,choiceIcons:items.choiceIcons??null,checkedAt:Date.now(),data:{'catalog-cache':items.rows}};
            old.catalog=target;os.put(old,KEY);fault('book-before-commit');done({status:changed?'updated':'unchanged',catalog:target});
          });
          state={...state,catalog:next.catalog};return next.status
        }catch(e){problem=e;return 'failed'}
      })
    }
    function refresh(){
      return enqueue(async()=>{
        if(mode!=='ready')return false;
        try{const next=await transact('readonly',(s,os,done)=>{if(!snapshotValid(s))throw Error('invalid snapshot');done(s)});
          state=next;return true;
        }catch(e){problem=e;return false}
      });
    }
    function switchOwner(id){
      if(id!==null&&!uuid(id))return Promise.reject(Error('invalid account'));
      return enqueue(async()=>{
        const nextOwner=id===null?'guest':'user:'+id.toLowerCase();
        if(mode==='ready'){
          try{state=await transact('readonly',(s,os,done)=>{if(!snapshotValid(s))throw Error('invalid snapshot');done(s)})}
          catch(e){problem=e;if(id===null){owner='guest';mode='readonly'}return false}
        }
        if(mode!=='ready'&&id!==null)return false;
        owner=nextOwner;return true;
      });
    }
    return {init,get,write,readScope,exportData,beginBook,commitBook,refresh,switchOwner,whenIdle:()=>queue,get book(){const c=state?.catalog;return c?{version:c.version??null,source:c.source??'legacy',checkedAt:c.checkedAt??null,manifestRef:c.manifest?.ref??null,accepted:c.accepted??0}:null},get mode(){return mode},get owner(){return owner},get problem(){return problem},get report(){return copy(state?.migration)},close(){db?.close();db=null;mode='readonly'}};
  }
  root.ChefStore={createStore,prepare,scanLegacy,valid,catalogValid,legacyCatalogValid,snapshotValid,publicId,uuid};
  if(typeof module!=='undefined')module.exports=root.ChefStore;
})(globalThis);
