/* Account-scoped family protocol; only the known production API and isolated loopback QA. */
(function(root,factory){
 const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ChefFamilyV2=api;
})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 const fail=(kind,message)=>Object.assign(new Error(message),{kind});
 const stale=()=>fail('stale','Данные семьи изменились. Обновите экран.');
 function name(value){
  if(typeof value!=='string'||/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value))throw fail('input','Название не должно содержать управляющие символы или переносы строк.');
  const n=value.trim();if(!n||Array.from(n).length>80)throw fail('input','Введите название от 1 до 80 символов.');return n;
 }
 function httpFailure(status,data){
  const code=data?.code, message=String(data?.message||'');
  // Never interpret authentication, an ordinary 404 or a network failure as missing v2.
  if((status===404||status===400)&&['PGRST202','42883'].includes(code))return fail('missing-rpc','Не удалось открыть семейный раздел. Попробуйте ещё раз.');
  if(status===401)return fail('session','Войдите снова.');
  if(status===403||code==='42501')return fail('denied','Нет доступа или приглашение недействительно.');
  if(code==='55000')return fail('gate',/update required/i.test(message)?'Обновите приложение, чтобы продолжить.':'Сейчас это действие недоступно.');
  if(code==='23505')return fail('owner','У вас уже есть своя семья.');
  if(code==='22023')return fail('input','Проверьте введённые данные.');
  return fail('server','Не удалось выполнить действие. Попробуйте ещё раз.');
 }
 function transport({origin,access,apikey,fetcher=globalThis.fetch}){
  const base=new URL(origin);
  const local=['127.0.0.1','localhost','[::1]'].includes(base.hostname)&&['http:','https:'].includes(base.protocol),production=base.origin==='https://xekbzeeiohkuboxveezn.supabase.co'&&typeof apikey==='string'&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(apikey);
  if(!(local||production)||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw fail('configuration','Вход временно недоступен.');
  if(typeof access!=='function'||typeof apikey!=='string'||!apikey)throw fail('configuration','Вход временно недоступен.');
  async function request(path,body,options={}){
   if(!/^\/rest\/v1\/(?:rpc\/[a-z0-9_]+|chef_[a-z0-9_]+)(?:\?[^#]*)?$/.test(path))throw fail('configuration','Не удалось выполнить действие.');
   const token=await access();if(!token)throw fail('session','Войдите снова.');
   let response;try{response=await fetcher(new URL(path,base),{method:options.method||(body===undefined?'GET':'POST'),headers:{apikey,Authorization:'Bearer '+token,Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'}),...(options.prefer?{Prefer:options.prefer}:{})},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:options.signal})}catch(e){if(e?.name==='AbortError')throw stale();throw fail('network','Нет связи. Проверьте интернет и попробуйте ещё раз.')}
   let data=null;const raw=await response.text();if(raw){try{data=JSON.parse(raw)}catch{if(!response.ok)throw httpFailure(response.status,null);throw fail('protocol','Не удалось получить данные семьи. Попробуйте ещё раз.');}}
   if(!response.ok)throw httpFailure(response.status,data);return data;
  }
  return {request,rpc:(n,p={},options={})=>request('/rest/v1/rpc/'+n,p,options)};
 }
 function rows(value,account,legacy=false){
  if(!Array.isArray(value)||legacy&&value.length>1)throw fail('protocol','Не удалось подтвердить данные семьи. Попробуйте ещё раз.');
  const seen=new Set();let owners=0;
  return value.map(r=>{
   if(!r||!uuid(r.id)||seen.has(r.id)||typeof r.name!=='string'||!uuid(r.owner_id))throw fail('protocol','Не удалось получить список семей. Попробуйте ещё раз.');
   seen.add(r.id);const role=legacy?(r.owner_id===account?'owner':'member'):r.role;
   if(!['owner','member'].includes(role)||(role==='owner')!==(r.owner_id===account)||role==='owner'&&++owners>1)throw fail('protocol','Не удалось подтвердить права в семье. Обновите экран.');
   if(!legacy&&(!Number.isSafeInteger(r.member_count)||r.member_count<1||!Number.isSafeInteger(r.name_version)||r.name_version<1))throw fail('protocol','Не удалось получить данные семьи. Попробуйте ещё раз.');
   if(!legacy)aliasRevision(r);
   return Object.freeze({id:r.id,name:r.name,owner_id:r.owner_id,owner_name:typeof r.owner_name==='string'?r.owner_name:'',role,member_count:legacy?null:r.member_count,name_version:legacy?null:r.name_version,alias:legacy?null:r.alias,alias_version:legacy?null:r.alias_version,...(!legacy&&Object.hasOwn(r,'alias_revision')?{alias_revision:r.alias_revision}:{})});
  });
 }
 // New servers keep a CAS tombstone independently of the visible alias.
 const positiveVersion=v=>Number.isSafeInteger(v)&&v>0;
 function aliasRevision(row){
  const {alias,alias_version:version}=row;
  const revision=Object.hasOwn(row,'alias_revision')?row.alias_revision:version;
  if(!(alias===null&&version===null&&(revision===null||positiveVersion(revision))||typeof alias==='string'&&positiveVersion(version)&&revision===version))
   throw fail('protocol','Не удалось проверить название семьи. Обновите экран.');
  return revision;
 }
 const display=r=>r.alias||r.name;
 function state({api,storage,onChange=()=>{},random=()=>globalThis.crypto.randomUUID()}){
  let account=null,epoch=0,selectionEpoch=0,refreshEpoch=0,list=[],selected=null,status='signed-out',mode=null,pending=[],createReceipt=null;
  const drafts=new Map();
  const key=id=>'gnome-chef-family-v2:selected:'+id;
  function saved(){try{return storage?.getItem(key(account))||null}catch{return null}}
  function persist(){try{if(selected)storage?.setItem(key(account),selected);else storage?.removeItem(key(account))}catch{}}
  const snapshot=()=>({account,epoch,selectionEpoch,status,mode,rows:status==='ready'?[...list]:[],selected:status==='ready'?list.find(r=>r.id===selected)||null:null,pending:status==='ready'?[...pending]:[],canCreate:status==='ready'&&!list.some(r=>r.role==='owner')&&(mode==='v2'||list.length===0)});
  function emit(){onChange(snapshot());}
  function bind(id){if(id!==null&&!uuid(id))throw fail('session','Не удалось открыть профиль. Войдите снова.');epoch++;selectionEpoch++;refreshEpoch++;account=id;list=[];selected=null;status=id?'loading':'signed-out';mode=null;pending=[];createReceipt=null;drafts.clear();emit();}
  function scope(id=null){if(!account||status!=='ready'||id&&!list.some(r=>r.id===id))throw fail('denied','Нет доступа к этой семье.');return {account,epoch,selectionEpoch,id}}
  function guard(c,selection=false){if(c.account!==account||c.epoch!==epoch||selection&&c.selectionEpoch!==selectionEpoch)throw stale();if(c.id&&(status!=='ready'||!list.some(r=>r.id===c.id)))throw fail('denied','Доступ к семье изменился. Обновите экран.');}
  async function refresh(){
   if(!account)throw fail('session','Войдите снова.');
   const c={account,epoch}, ticket=++refreshEpoch;status=mode?'checking':'loading';pending=[];selectionEpoch++;emit();
   try{
    let next,kind='v2';
    try{next=await api.rpc('chef_my_families_v2')}catch(e){if(e.kind!=='missing-rpc')throw e;kind='legacy';next=await api.request('/rest/v1/chef_families?select=id,name,owner_id');}
    guard(c);if(ticket!==refreshEpoch)throw stale();
    next=rows(next,account,kind==='legacy');
    let invites=[];
    if(kind==='v2'){invites=await api.rpc('chef_pending_invites_v2');guard(c);if(ticket!==refreshEpoch)throw stale();if(!Array.isArray(invites)||invites.some(i=>!i||!uuid(i.token)||typeof i.name!=='string'||!Number.isFinite(Date.parse(i.expires_at))))throw fail('protocol','Не удалось проверить приглашения. Попробуйте ещё раз.');invites=invites.filter(i=>Date.parse(i.expires_at)>Date.now());}
    const previous=selected||saved();for(const k of drafts.keys()){const id=k.split(':')[1];if(!next.some(r=>r.id===id))drafts.delete(k)}list=next;mode=kind;pending=invites;selected=next.some(r=>r.id===previous)?previous:next.length===1?next[0].id:null;status='ready';persist();emit();return snapshot();
   }catch(e){if(c.account===account&&c.epoch===epoch&&ticket===refreshEpoch){pending=[];status=e.kind||'server';if(['session','denied'].includes(status)){list=[];selected=null;mode=null;drafts.clear()}emit();}throw e;}
  }
  function select(id){scope(id);if(!id)throw fail('input','Выберите семью.');if(selected!==id){selected=id;selectionEpoch++;persist();emit()}return snapshot();}
  function item(id){scope(id);const r=list.find(r=>r.id===id);if(!r)throw fail('denied','Доступ к семье не подтверждён.');return r}
  async function mutate(id,rpc,args){const c=scope(id);try{const result=await api.rpc(rpc,args);guard(c);return result}catch(e){if(e.kind==='denied'&&c.account===account&&c.epoch===epoch){try{await refresh()}catch{};}throw e}}
  async function create(value){
   const n=name(value),s=snapshot();if(!s.canCreate)throw fail('owner','Создание семьи сейчас недоступно.');
   const c=scope();if(createReceipt&&createReceipt.name!==n)throw fail('conflict','Сначала проверьте результат предыдущего создания.');
   if(!createReceipt)createReceipt={name:n,id:random()};
   let id;
   try{id=await mutate(null,s.mode==='v2'?'chef_create_family_v2':'chef_create_family',s.mode==='v2'?{p_name:n,p_request:createReceipt.id}:{p_name:n});guard(c);}
   catch(e){if(!['network','server'].includes(e.kind))createReceipt=null;throw e}
   await refresh();guard(c);if(!uuid(id)&&s.mode==='legacy'&&list.length===1)id=list[0].id;if(!uuid(id)||!list.some(r=>r.id===id&&r.role==='owner'))throw fail('denied','Не удалось подтвердить создание семьи. Попробуйте ещё раз.');createReceipt=null;return select(id);
  }
  async function preview(token){
   if(!uuid(token))throw fail('input','Код приглашения недействителен.');
   const c=scope();if(mode==='legacy'){if(list.length)throw fail('gate','В этой версии можно состоять только в одной семье.');return {token,name:null,legacy:true,account:c.account,epoch:c.epoch}}
   const result=await api.rpc('chef_preview_invite_v2',{p_token:token});guard(c);
   if(!result||typeof result.name!=='string'||typeof result.already_member!=='boolean'||result.already_member&&!uuid(result.family_id)||!result.already_member&&result.family_id!==null||!result.already_member&&!(Date.parse(result.expires_at)>Date.now()))throw fail('denied','Приглашение недействительно.');
   return {...result,token,account:c.account,epoch:c.epoch};
  }
  async function join(invite){
   if(!invite||invite.account!==account||invite.epoch!==epoch||!uuid(invite.token))throw stale();
   const confirmed=await preview(invite.token),c=scope(),legacy=mode==='legacy';
   if(confirmed.already_member){await refresh();guard(c);return select(confirmed.family_id)}
   let id=await mutate(null,legacy?'chef_join':'chef_join_v2',{p_token:invite.token});guard(c);await refresh();guard(c);
   if(!uuid(id)&&legacy&&list.length===1)id=list[0].id;
   if(!uuid(id)||!list.some(r=>r.id===id))throw fail('denied','Не удалось подтвердить вступление в семью. Попробуйте ещё раз.');return select(id)
  }
  async function joinCode(value){
   const code=String(value??'').replace(/[\s-]/g,'').toUpperCase();
   if(!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/.test(code))throw fail('input','Введите 12 символов кода семьи.');
   const c=scope(),result=await mutate(null,'chef_join_by_code_v3',{p_code:code});guard(c);
   if(result?.result==='invalid')throw fail('input','Код приглашения недействителен.');
   if(result?.result==='limited')throw fail('rate','Слишком много попыток. Повторите через 15 минут.');
   if(result?.result==='disabled')throw fail('gate','Дополнительные членства пока недоступны.');
   if(!['joined','already_member'].includes(result?.result)||!uuid(result.family_id))throw fail('protocol','Не удалось подтвердить вступление в семью. Попробуйте ещё раз.');
   await refresh();guard(c);if(!list.some(r=>r.id===result.family_id))throw fail('denied','Нет доступа к этой семье.');return select(result.family_id);
  }
  async function familyCode(id,rotate=false){
   if(item(id).role!=='owner')throw fail('denied','Код семьи доступен только администратору.');
   const code=await mutate(id,'chef_family_code_v3',{p_family:id,p_rotate:rotate});
   if(typeof code!=='string'||!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}(?:-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}){2}$/.test(code))throw fail('protocol','Код семьи не подтверждён.');
   return code;
  }
  async function rename(id,value,{alias=false,reset=false,version}={}){
   const row=item(id),c=scope(id);if(mode!=='v2')throw fail('gate','В этой версии переименование пока недоступно.');
   if(!alias&&row.role!=='owner')throw fail('denied','Общее название изменяет только владелец.');
   const args=alias?{p_family:id,p_version:version===undefined?aliasRevision(row):version,...(reset?{}:{p_alias:name(value)})}:{p_family:id,p_name:name(value),p_version:version===undefined?row.name_version:version};
   const result=await mutate(id,alias?(reset?'chef_reset_family_alias_v2':'chef_set_family_alias_v2'):'chef_rename_family_v2',args);guard(c);
   if(!result||!['ok','conflict'].includes(result.result))throw fail('protocol','Не удалось сохранить название. Попробуйте ещё раз.');
   if(alias)aliasRevision(result);
   await refresh();guard(c);return result;
  }
  async function leave(id){const row=item(id),c=scope(id);if(row.role==='owner')throw fail('denied','Владелец пока не может выйти из своей семьи.');await mutate(id,mode==='v2'?'chef_leave_family_v2':'chef_leave_family',mode==='v2'?{p_family:id}:{});guard(c);list=list.filter(r=>r.id!==id);if(selected===id){selected=null;persist();selectionEpoch++;}for(const k of drafts.keys())if(k.startsWith(account+':'+id+':'))drafts.delete(k);emit();await refresh();return snapshot()}
  async function scoped(id,rpc,args={},options={}){const c=scope(id);try{const result=await api.rpc(rpc,{...args,p_family:id});guard(c,options.selected===true);return result}catch(e){if(e.kind==='denied'&&c.account===account&&c.epoch===epoch){try{await refresh()}catch{}}throw e}}
  function draft(id,object,value){scope(id);const k=account+':'+id+':'+object;if(value===undefined)return drafts.get(k);if(value===null)drafts.delete(k);else drafts.set(k,value);}
  return {bind,refresh,select,snapshot,scope,guard,item,create,preview,join,joinCode,familyCode,rename,leave,scoped,draft};
 }
 return {uuid,name,httpFailure,transport,rows,aliasRevision,display,state};
});
