/* Family UI candidate. Isolated DOM, no demo families or credentials. */
(function(root){
 'use strict';
 const F=root.ChefFamilyV2;
 function create({state,api,notify=()=>{},redraw=()=>{},openFamily=()=>{},openPublic=()=>false,isPublicOpen=()=>false,personalNote=()=>{}}){
  let active=null,editing=null,serial=0,receiptAccount=null;const sendReceipts=new Map();
  const n=(tag,text='',cls='')=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
  const b=(text,action,cls='')=>{const e=n('button',text,cls);e.type='button';e.addEventListener('click',async()=>{if(e.disabled||!e.isConnected||e.closest('[inert]'))return;e.disabled=true;try{await action()}catch(error){if(error.kind!=='stale')notify(error.message||'Ошибка семейного сервера.')}finally{e.disabled=false}});return e};
  const p=text=>n('p',text);
  const title=row=>F.display(row);
  const count=row=>row.member_count===null?'Число участников недоступно':row.member_count+' участн.';
  function summary(row){const div=n('div','','family-v2-copy');div.append(n('strong',title(row)));if(row.alias&&row.alias!==row.name)div.append(n('small','Общее: '+row.name));div.append(n('small',(row.role==='owner'?'Владелец':'Участник')+' · '+count(row)));return div}
  function label(text,value='',type='text'){const l=n('label',text),i=n(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;i.value=value;i.autocomplete='off';l.append(i);return [l,i]}
  function close({force=false}={}){
   if(editing&&!force&&!active?.protection){confirmDraft(()=>close({force:true}));return false}
   serial++;const prev=active;active=null;editing=null;if(prev){prev.dialog.close();prev.dialog.remove();if(prev.focus?.isConnected)prev.focus.focus({preventScroll:true});}return true;
  }
  function modal(heading,render,{privateId=null,footer=[],keepEditing=false,frame='v11'}={}){
   const focus=active?.focus||document.activeElement;
   if(!keepEditing)editing=null;
   if(active){active.dialog.close();active.dialog.remove();active=null}
   const dialog=n('dialog','','family-v2-dialog frame-'+frame),head=n('header','','family-v2-head'),body=n('div','','family-v2-body'),foot=n('footer','','family-v2-foot');
   const h=n('h2',heading);h.id='family-v2-heading-'+(++serial);dialog.setAttribute('aria-labelledby',h.id);head.append(h,b('Закрыть',()=>close(),'secondary'));
   dialog.append(head,body,foot);foot.append(...footer);document.body.append(dialog);
   const token=serial;active={dialog,head,body,foot,focus,privateId,token,account:current().account,rights:rights(current()),protection:null};dialog.addEventListener('cancel',e=>{e.preventDefault();close()});render(body,foot);dialog.showModal();head.querySelector('button').focus();return active;
  }
  function valid(view){return active&&active.token===view.token}
  const rights=s=>s.rows.map(r=>r.id+':'+r.role).sort().join('|');
  function current(){return state.snapshot()}
  function available(){return current().status==='ready'}
  function statusText(s){return {loading:'Проверяем членства…',checking:'Перепроверяем членства…',network:'Нет связи с семейным сервером.',session:'Войдите снова.',denied:'Нет доступа к семейным данным.',protocol:'Не удалось подтвердить членства.',server:'Семейный сервер недоступен.'}[s.status]||'Семейный раздел пока недоступен.'}
  const profileArt=(name)=>{const img=n('img');img.src='./profile-'+name+'.webp';img.alt='';return img};
  function profileButton(text,action,icon,cls=''){
   const button=b('',action,'profile-action '+cls);if(icon)button.append(profileArt(icon));button.append(n('span',text));return button
  }
  function profile(host){
   const s=current(),section=n('section','','family-v2-card');
   if(!available()){section.append(p(statusText(s)),b('Повторить',()=>state.refresh()));host.append(section);return}
   if(!s.rows.length){
    section.classList.add('profile-auth');section.append(profileButton('Присоединиться к семье',joinCode,'invite'));
    if(s.canCreate)section.append(profileButton('Создать семью',createFamily,'house'));host.append(section);return
   }
   section.classList.add('profile-parchment','profile-family-card');
   const head=n('div','','profile-ribbon'),title=n('h3',s.rows.length>1?'Мои семьи':'Моя семья');
   head.append(profileArt('olive-left'),title,profileArt('olive-right'));section.append(head);
   const body=n('div','','profile-family-body'),copy=n('div','','profile-family-copy');body.append(profileArt('family-art'),copy);section.append(body);
   const row=s.selected;
   if(!row){copy.append(profileButton('Мои семьи',()=>picker(),'house'),profileButton('Добавить семью',addFamily,'invite'));host.append(section);return}
   if(title.textContent.toLowerCase()!==F.display(row).trim().toLowerCase())copy.append(n('strong',F.display(row)));
   copy.append(p((row.member_count===null?'Число участников недоступно':'Участников: '+row.member_count)+' · '+(row.role==='owner'?'Вы — администратор':'Вы — участник')));
   if(s.rows.length>1)copy.append(b('Сменить семью',()=>picker(),'secondary'));
   const members=n('div','','profile-members');members.hidden=true;section.append(members);
   const manageRow=n('div','','profile-family-actions');
   manageRow.append(profileButton('Управление семьёй',()=>manage(row.id),'account'));
   if(row.role==='owner')manageRow.append(profileButton('Пригласить',()=>showCode(row.id),'invite','profile-add-recipe'));
   section.append(manageRow);
   const extras=n('div','','profile-family-actions');extras.append(b('Семейные рецепты',()=>sharedRecipes(row.id),'secondary'),b('Семейные секреты',()=>notebook(row.id),'secondary'),b('Добавить семью',addFamily,'secondary'));section.append(extras);host.append(section);
   // No roster on guest/loading/error and no late roster painted across family or account switches.
   const scope=state.scope(row.id);peopleData(row.id).then(people=>{
    if(!section.isConnected||current().selected?.id!==row.id)return;
    state.guard(scope,true);
    for(const person of people){
     if(!F.uuid(person.id))continue;
     const name=(typeof person.name==='string'&&person.name.trim().slice(0,60))||(person.id===s.account?'Вы':'Участник');
     const button=b('',()=>memberRecipes(row.id,person.id,name),'profile-member');
     button.setAttribute('aria-label','Рецепты: '+name);
     button.append(n('span',Array.from(name)[0].toLocaleUpperCase('ru'),'profile-member-avatar'),n('span',name));members.append(button)
    }
    members.hidden=!members.childElementCount
   }).catch(()=>{});
  }
  async function memberRecipes(id,member,name,offset=0){
   const scope=state.scope(id),v=modal('Рецепты: '+name,(body)=>body.append(p('Загрузка…')),{privateId:id});
   try{
    const rows=await state.scoped(id,'chef_member_recipes',{p_member:member,p_offset:offset});
    if(!valid(v))return;
    state.guard(scope,true);
    if(!Array.isArray(rows)||rows.length>40)throw Error('Список рецептов не подтверждён.');
    v.body.replaceChildren();
    for(const row of rows){
     if(!F.uuid(row?.id)||typeof row.title!=='string')continue;
     if(row.kind==='shared')v.body.append(b(row.title,()=>{state.guard(scope,true);return notebook(id,{id:row.id,kind:'recipe',index:0},true)},'secondary'));
     else if(row.kind==='family')v.body.append(b(row.title,()=>{state.guard(scope,true);return memberFamilyResult(id,row.id,row.title)},'secondary'))
    }
    if(!v.body.childElementCount)v.body.append(p(offset?'Больше рецептов нет.':'Здесь пока нет рецептов.'));
    if(offset)v.foot.append(b('Предыдущие',()=>memberRecipes(id,member,name,offset-40)));
    if(rows.length===40)v.foot.append(b('Ещё рецепты',()=>memberRecipes(id,member,name,offset+40)))
   }catch(e){if(valid(v)&&e.kind!=='stale')v.body.replaceChildren(p('Не удалось загрузить рецепты участника.'),b('Повторить',()=>memberRecipes(id,member,name,offset)))}
  }
  async function memberFamilyResult(id,recipeId,title){
   const scope=state.scope(id),v=modal(title,body=>body.append(p('Загрузка…')),{privateId:id});
   try{
    const rows=await state.scoped(id,'chef_family_results',{p_id:recipeId});
    if(!valid(v))return;
    state.guard(scope,true);
    const item=Array.isArray(rows)&&rows.find(r=>r?.id===recipeId),recipe=item?.recipe;
    if(!recipe||typeof recipe!=='object')throw Error('Рецепт недоступен.');
    const card=n('article','','family-v2-notebook');
    const ingredients=Array.isArray(recipe.ingredients)?recipe.ingredients:[];
    const groups=Array.isArray(recipe.stepGroups)?recipe.stepGroups:Array.isArray(recipe.groups)?recipe.groups:[];
    if(ingredients.length)card.append(n('h3','Ингредиенты'));
    for(const x of ingredients.slice(0,150))if(typeof x?.name==='string')card.append(p([x.name,typeof x.quantity==='string'?x.quantity:''].filter(Boolean).join(' · ')));
    if(groups.length)card.append(n('h3','Приготовление'));
    for(const g of groups.slice(0,30)){
     if(typeof g?.title==='string')card.append(n('h4',g.title));
     for(const step of (Array.isArray(g?.steps)?g.steps:[]).slice(0,100)){
      const text=typeof step?.text==='string'?step.text:typeof step?.instruction==='string'?step.instruction:'';
      if(typeof step?.title==='string')card.append(n('strong',step.title));if(text)card.append(p(text))
     }
    }
    if(!card.childElementCount)card.append(p('Откройте этот рецепт на Android, чтобы посмотреть его полностью.'));
    v.body.replaceChildren(card)
   }catch(e){if(valid(v)&&e.kind!=='stale')v.body.replaceChildren(p('Семейный рецепт сейчас недоступен.'))}
  }
  function addFamily(){
   const s=current();if(!available()){notify(statusText(s));return}
   if(!s.canCreate){joinCode();return}
   modal('Семья',(body,foot)=>{foot.append(b('Создать семью',createFamily,'primary'),b('Присоединиться к семье',joinCode))});
  }
  function picker(after=null){
   if(!available()){notify(statusText(current()));return}
   if(editing){confirmDraft(()=>picker(after));return}
   const s=current();
   modal(s.rows.length>1?'Мои семьи':s.rows.length===1?'Моя семья':'Семья',(body,foot)=>{
    if(!s.rows.length)body.append(p('Вы пока не состоите в семье'));
    for(const row of s.rows){
     const line=n('div','','family-v2-row'+(row.id===s.selected?.id?' is-selected':''));
     const choose=b('',async()=>{state.select(row.id);close({force:true});redraw();if(after)await after(row.id)},'family-v2-choose');
     choose.append(summary(row));if(s.rows.some(r=>r.id!==row.id&&title(r)===title(row)))choose.append(n('small',(row.owner_name&&!row.owner_name.includes('@')?row.owner_name:'Владелец')+' · '+row.id.slice(0,6)));
     if(row.id===s.selected?.id){choose.setAttribute('aria-current','true');choose.append(n('span','✓','family-v2-check'))}
     line.append(choose,b('Управление',()=>manage(row.id),'secondary'));body.append(line);
    }
    if(s.canCreate)foot.append(b('Создать семью',createFamily,'primary'));foot.append(b('Присоединиться к семье',joinCode));
   },{frame:'v1'});
  }
  function createFamily(){
   modal('Создать семью',(body,foot)=>{const [l,i]=label('Название семьи');i.placeholder='Мамина кухня';body.append(l);foot.append(b('Создать',async()=>{const ticket=serial;await state.create(i.value);if(ticket===serial)close({force:true});redraw()},'primary'))});
  }
  function manage(id){
   const row=state.item(id);
   modal('Управление семьёй',(body,foot)=>{
    body.append(summary(row),p('Общее название: '+row.name));
    if(current().mode==='v2'){
     if(row.role==='owner')body.append(b('Переименовать для всех',()=>rename(id,false),'primary'),p('Общее название изменится у всех участников'));
     body.append(b('Назвать для себя',()=>rename(id,true)),p('Это название видите только вы'));
     if(row.alias!==null)body.append(b('Вернуть общее название',async()=>{const ticket=serial,result=await state.rename(id,'',{alias:true,reset:true,version:F.aliasRevision(row)});if(ticket!==serial)return;if(result.result==='conflict')notify('Название изменено на другом устройстве. Сейчас: '+title(state.item(id))+'. Проверьте и повторите действие.');manage(id);redraw()}));
    }
    body.append(b('Участники семьи',()=>people(id)),b('Семейные рецепты',()=>sharedRecipes(id)),b('Семейные секреты',()=>notebook(id)));
    if(row.role==='owner'){body.append(b('Пригласить в семью',()=>showCode(id)),b('Управление участниками',()=>roster(id)),p('Выход владельца из собственной семьи пока недоступен.'))}
    else body.append(b('Выйти из семьи',()=>confirmLeave(id),'secondary'));
    foot.append(b('К списку семей',()=>picker()));
   },{privateId:id});
  }
  function rename(id,alias,initial,conflict=''){
   const row=state.item(id),version=alias?F.aliasRevision(row):row.name_version;
   modal(alias?'Назвать для себя':'Переименовать для всех',(body,foot)=>{
    body.append(p(alias?'Это название видите только вы':'Общее название изменится у всех участников'));
    if(conflict)body.append(p(conflict));const [l,i]=label('Название семьи',initial??(alias?title(row):row.name));body.append(l);
    foot.append(b('Сохранить',async()=>{const ticket=serial,value=i.value,result=await state.rename(id,value,{alias,version});if(ticket!==serial)return;redraw();if(result.result==='conflict'){const fresh=state.item(id),latest=alias?title(fresh):fresh.name;rename(id,alias,value,'Название изменено на другом устройстве. Сейчас: '+latest+'. Проверьте и повторите сохранение.')}else manage(id)},'primary'));
   },{privateId:id});
  }
  function joinCode(){
   modal('Присоединиться к семье',(body,foot)=>{const [l,i]=label('Код приглашения');i.placeholder='XXXX-XXXX-XXXX';i.maxLength=32;i.autocapitalize='characters';i.spellcheck=false;body.append(l);foot.append(b('Присоединиться',async()=>{const ticket=serial;await state.joinCode(i.value);if(ticket===serial)close({force:true});redraw()},'primary'))});
  }
  async function showCode(id,rotate=false){
   const v=modal('Пригласить в семью',(body)=>body.append(p('Загрузка…')),{privateId:id});
   const code=await state.familyCode(id,rotate);if(!valid(v))return;
   const [l,i]=label('Код вашей семьи',code);i.readOnly=true;
   v.body.replaceChildren(l,p('Передайте этот код родственнику. Он вводится после входа в аккаунт.'));
   v.foot.append(b('Копировать код',async()=>{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(code);notify('Код скопирован')}else{i.select();notify('Скопируйте выделенный код.')}},'primary'),b('Заменить код',()=>modal('Заменить код?',(body,foot)=>{body.append(p('Старый код перестанет действовать. Состав семьи сохранится.'));foot.append(b('Заменить',()=>showCode(id,true),'primary'))},{privateId:id})));
  }
  function confirmLeave(id){
   const row=state.item(id);
   modal('Выйти из семьи',(body,foot)=>{body.append(p('Вы действительно хотите выйти из семьи «'+row.name+'»?'));foot.append(b('Выйти',async()=>{await state.leave(id);close({force:true});redraw();if(current().rows.length>1&&!current().selected)picker()},'primary'),b('Отмена',()=>manage(id)))},{privateId:id});
  }
  async function peopleData(id){const c=state.scope(id),s=current();let result=s.mode==='legacy'?await api.rpc('chef_people',{}):await state.scoped(id,'chef_people_v2');state.guard(c);if(!result||!Array.isArray(result.people)||result.family!==id)throw Error('Список участников не подтверждён.');return result.people}
  async function people(id){
   const row=state.item(id),v=modal('Участники семьи',(body)=>body.append(p('Загрузка…')),{privateId:id});
   const list=await peopleData(id);if(!valid(v))return;
   v.body.replaceChildren(p(row.name),p('Вы'));for(const person of list)v.body.append(p(person.name||'Участник семьи'));
  }
  async function roster(id){
   const row=state.item(id);if(row.role!=='owner')throw Error('Только владелец управляет приглашениями.');
   const v=modal('Управление участниками',(body)=>body.append(p('Загрузка…')),{privateId:id});
   const data=await state.scoped(id,'chef_admin_roster');if(!valid(v))return;
   v.body.replaceChildren(p('Семья «'+row.name+'»'));
   v.body.append(b('Пригласить в семью',()=>showCode(id),'primary'));
   for(const person of data?.members||[]){const item=n('div','','family-v2-row');item.append(p(person.name||person.display_name||'Участник'));if(person.role!=='owner'&&F.uuid(person.id||person.user_id))item.append(b('Исключить',()=>modal('Исключить участника',(body,foot)=>{body.append(p('Семья «'+row.name+'»'),p(person.name||person.display_name||'Участник'));foot.append(b('Исключить',async()=>{const ticket=serial;await state.scoped(id,'chef_remove_member',{p_user:person.id||person.user_id});if(ticket===serial)await roster(id)},'primary'))},{privateId:id})));v.body.append(item)}
  }
  const posKey=(account,id)=>'gnome-chef-family-v2:position:'+account+':'+id;
  function position(id){try{return JSON.parse(localStorage.getItem(posKey(current().account,id))||'null')||{index:0}}catch{return {index:0}}}
  function remember(id,x){try{localStorage.setItem(posKey(current().account,id),JSON.stringify(x))}catch{}}
  async function sharedRecipes(id){
   const v=modal('Семейные рецепты',body=>body.append(p('Загрузка…')),{privateId:id});
   v.sharedId=id;await fillShared(v,id)
  }
  async function fillShared(v,id){
   const scope=state.scope(id),ticket=v.sharedTicket=(v.sharedTicket||0)+1;
   v.body.replaceChildren(p('Проверяем доступ…'));
   try{
    const rows=[];for(let offset=0;;offset+=100){
     const batch=await api.request('/rest/v1/chef_shared_recipes?select=id,title&order=created_at.desc,id.asc&limit=100&offset='+offset+'&family_id=eq.'+encodeURIComponent(id));
     state.guard(scope);if(!valid(v)||ticket!==v.sharedTicket)return;if(!Array.isArray(batch))throw Error('Не удалось загрузить семейные рецепты.');
     rows.push(...batch);if(batch.length<100)break
    }
    v.body.replaceChildren();if(!rows.length)v.body.append(p('Семья пока не добавила рецепты.'));
    for(const row of rows)if(F.uuid(row.id)&&typeof row.title==='string'){
     const line=n('div','','family-v2-row');
     line.append(b(row.title,async()=>{state.guard(scope,true);close({force:true});await openFamily({family:id,id:row.id})}));
     if(state.item(id).role==='owner')line.append(b('Удалить из семьи',async()=>{
      state.guard(scope,true);if(!window.confirm('Удалить «'+row.title+'» из семьи?'))return;
      await api.removePrivate({family:id,id:row.id});notify('Рецепт удалён из семьи');if(valid(v))await fillShared(v,id)
     },'secondary'));
     v.body.append(line)
    }
   }catch(e){if(valid(v)&&ticket===v.sharedTicket)v.body.replaceChildren(p('Не удалось загрузить семейные рецепты.'),b('Повторить',()=>fillShared(v,id)));throw e}
  }
  function sharePersonal(recipe){
   const s=current();if(s.status!=='ready'||!s.rows.length){notify('Сначала подтвердите членство в семье.');return}
   modal('Передать рецепт семье',(body,foot)=>{
    const label=n('label','Семья'),select=n('select');label.append(select);body.append(label);
    for(const row of s.rows){const option=n('option',title(row));option.value=row.id;select.append(option)}
    if(s.selected)select.value=s.selected.id;
    foot.append(b('Передать',async()=>{
     const id=select.value,row=state.item(id),scope=state.scope(id);
     if(!window.confirm('Передать «'+recipe.title+'» участникам семьи «'+row.name+'»?'))return;
     const payload=JSON.parse(JSON.stringify(recipe));delete payload.personal;
     await api.sharePrivate(id,payload);state.guard(scope);notify('Рецепт передан семье');close({force:true});
    },'primary'));
   });
  }
  function notebookSelector(v){
   if(!valid(v)||!v.notebook)return;
   const box=v.notebook.selector,s=current();box.replaceChildren();box.hidden=v.notebook.temporary||s.status!=='ready'||s.rows.length<2;
   if(box.hidden)return;
   const row=s.rows.find(r=>r.id===v.privateId);if(!row){box.hidden=true;return}
   const select=n('select');select.setAttribute('aria-label','Сменить семью');select.disabled=!!v.notebook.loading;
   for(const family of s.rows){const option=n('option',title(family));option.value=family.id;select.append(option)}
   select.value=row.id;select.onchange=async()=>{if(!valid(v)||v.notebook.loading)return;const next=select.value;select.value=v.privateId;if(next!==v.privateId)try{await loadNotebook(v,next,null,true)}catch(e){if(e.kind!=='stale')notify(e.message||'Ошибка семейного сервера.')}};box.append(select)
  }
  async function loadNotebook(v,id,where=null,switchFamily=false){
   if(!valid(v))return;
   const temporary=v.notebook.temporary,loc=where||position(id),ticket=++v.notebook.ticket;
   const scope=state.scope(id);v.notebook.loading=true;v.notebook.add.disabled=true;notebookSelector(v);
   for(const button of v.body.querySelectorAll('button'))button.disabled=true;
   try{
    let result=await state.scoped(id,'chef_notebook_page',{p_index:Number.isInteger(loc.index)?loc.index:0,p_id:loc.id||null,p_kind:loc.kind||null},{selected:!temporary&&!switchFamily});
    if(result?.total>0&&!result.item&&loc.id)result=await state.scoped(id,'chef_notebook_page',{p_index:0,p_id:null,p_kind:null},{selected:!temporary&&!switchFamily});
    if(!valid(v)||v.notebook.ticket!==ticket)return;
    state.guard(scope,true);
    if(!result||!Number.isInteger(result.total)||result.total<0||!Number.isInteger(result.index)||result.index<0||result.total>0&&!result.item)throw Error('Страница не подтверждена сервером.');
    const row=state.item(id);
    if(switchFamily){v.privateId=id;v.rights=rights(current());state.select(id)}
    const item=result.item;v.body.replaceChildren();
    if(!item){const sheet=n('article','','family-v2-notebook notebook-empty');const art=n('img','','notebook-illustration');art.src='./profile-notebook.webp';art.alt='';sheet.append(art,n('h3','Семейный блокнот'),p('Здесь пока нет записей.'));v.body.append(sheet);}
    else{
     const sheet=n('article','','family-v2-notebook');sheet.append(n('h3',item.title||'Записка'));if(item.ingredients)sheet.append(p(item.ingredients));sheet.append(p(item.preparation||item.body||''));if(typeof item.photo==='string'&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(item.photo)){const img=n('img');img.src=item.photo;img.alt='Семейная фотография';sheet.append(img)}
     v.body.append(sheet);v.body.append(b('Отправить участнику семьи',()=>share({family:id,kind:item.kind||'note',id:item.id})));
     if(F.uuid(item.id))v.body.append(b('Личная заметка',()=>personalNote(id,item.id,item.title||'Семейная запись')));
     if(item.kind==='note'&&item.author_id===current().account)v.body.append(b('Редактировать записку',()=>note(id,item)));
    }
    if(!temporary)remember(id,{index:result.index,id:item?.id||null,kind:item?.kind||null});
    const nav=n('div','','family-v2-actions notebook-navigation');if(result.total>0)nav.append(n('span',(result.index+1)+' / '+result.total,'notebook-page-number'));if(result.index>0)nav.append(b('← Предыдущая',()=>loadNotebook(v,id,{index:result.index-1})));if(result.index+1<result.total)nav.append(b('Следующая →',()=>loadNotebook(v,id,{index:result.index+1})));v.body.append(nav);
    v.notebook.add.replaceWith(v.notebook.add=b('Добавить записку',()=>note(id),'primary'));v.body.scrollTop=0;
   }finally{
    if(valid(v)&&v.notebook.ticket===ticket){v.notebook.loading=false;v.notebook.add.disabled=false;notebookSelector(v);for(const button of v.body.querySelectorAll('button'))button.disabled=false}
   }
  }
  async function notebook(id,where=null,temporary=false){
   state.item(id);
   if(!temporary&&current().selected?.id!==id)state.select(id);
   const v=modal('Семейные секреты',(body,foot)=>{body.append(p('Загрузка…'))},{privateId:id});
   v.dialog.classList.add('family-notebook-book');
   const selector=n('div','','family-v2-notebook-selector'),add=b('Добавить записку',()=>note(id),'primary');v.foot.append(selector,add);
   v.notebook={selector,add,temporary,ticket:0,loading:false};notebookSelector(v);
   try{await loadNotebook(v,id,where)}catch(e){if(valid(v)&&!v.body.querySelector('article')){v.body.replaceChildren(p('Не удалось загрузить записки.'),b('Повторить',()=>loadNotebook(v,id,where)))}throw e}
  }
  function note(id,item=null){
   const row=state.item(id),draftKey=item?.id||'new',old=state.draft(id,draftKey),data=old||{id:item?.id||crypto.randomUUID(),expected:item?.updated_at||null,title:item?.title||'',ingredients:item?.ingredients||'',preparation:item?.preparation||item?.body||'',photo:item?.photo||''};
   modal('Кулинарная записка',(body,foot)=>{
    body.append(p('Семья «'+row.name+'»'));const [tl,t]=label('Название',data.title),[il,i]=label('Ингредиенты',data.ingredients,'textarea'),[pl,prep]=label('Приготовление',data.preparation,'textarea');body.append(tl,il,pl);
    function capture(){data.title=t.value;data.ingredients=i.value;data.preparation=prep.value;state.draft(id,draftKey,{...data})}
    for(const input of [t,i,prep])input.addEventListener('input',capture);
    async function save(){const ticket=serial;capture();if(!data.title.trim()||!data.preparation.trim()||data.ingredients.length+data.preparation.length+40>30000)throw Error('Заполните название и текст.');const ok=await state.scoped(id,'chef_notebook_save',{p_id:data.id,p_expected_updated:data.expected,p_title:data.title,p_ingredients:data.ingredients,p_preparation:data.preparation,p_photo:data.photo});if(ok!==true)throw Error('Записка изменена или недоступна. Черновик сохранён.');state.draft(id,draftKey,null);if(ticket===serial)editing=null;}
    editing={id,name:row.name,save,discard:()=>{state.draft(id,draftKey,null);editing=null},reopen:()=>note(id,item)};
    foot.append(b('Сохранить для семьи',async()=>{const ticket=serial;await save();if(ticket===serial)await notebook(id,{id:data.id,kind:'note',index:0})},'primary'));if(current().rows.length>1)foot.append(b('Сменить семью',()=>confirmDraft(()=>picker(next=>notebook(next)))));
   },{privateId:id,frame:'paper'});
  }
  function confirmDraft(next){
   const draft=editing;if(!draft){next();return}
   modal('Несохранённая записка',(body,foot)=>{body.append(p('Семья «'+draft.name+'»'));foot.append(b('Сохранить в «'+draft.name+'»',async()=>{const ticket=serial;await draft.save();if(ticket===serial)await next()},'primary'),b('Не сохранять',async()=>{draft.discard();await next()}),b('Остаться',()=>draft.reopen()))},{privateId:draft.id,keepEditing:true});
  }
  function share(source){
   if(!['public','recipe','note'].includes(source?.kind))throw Error('Тип доставки недоступен.');
   const s=current();if(s.status!=='ready')throw Error('Сначала подтвердите членства.');
   const fixed=source.family||null;let family=fixed||s.selected?.id||null,recipient=null,choice=0,people=[],sending=false;
   const v=modal('Отправить участнику семьи',(body,foot)=>{
    const familySelect=n('select'),personSelect=n('select'),familyLabel=n('label','Семья'),personLabel=n('label','Получатель');familyLabel.append(familySelect);personLabel.append(personSelect);body.append(familyLabel,personLabel);
    function option(select,text,value){const opt=n('option',text);opt.value=value;select.append(opt)}
    option(familySelect,'Выберите семью','');for(const r of s.rows.filter(r=>!fixed||r.id===fixed))option(familySelect,title(r)+(r.alias&&r.alias!==r.name?' · '+r.name:''),r.id);familySelect.value=family||'';familySelect.disabled=!!fixed;
    async function load(){const ticket=++choice;recipient=null;people=[];personSelect.replaceChildren();option(personSelect,'Выберите получателя','');if(!family)return;const id=family,rows=await peopleData(id);if(ticket!==choice||!valid(v))return;people=rows;for(const person of rows)option(personSelect,person.name||'Участник',person.id)}
    familySelect.onchange=()=>{family=familySelect.value||null;load().catch(e=>notify(e.message))};personSelect.onchange=()=>{recipient=personSelect.value||null};
    foot.append(b('Отправить',async()=>{if(sending||!family||!recipient||!people.some(r=>r.id===recipient))throw Error('Выберите семью и получателя.');const id=family,to=recipient,r=state.item(id);const target=people.find(p=>p.id===to);const operation={id,to,kind:source.kind,object:String(source.id)};const key=JSON.stringify({account:s.account,...operation});if(!sendReceipts.has(key))sendReceipts.set(key,crypto.randomUUID());const receipt=sendReceipts.get(key);sending=true;familySelect.disabled=true;personSelect.disabled=true;try{if(!window.confirm('Семья: '+r.name+'\nПолучатель: '+target.name))return;const result=await state.scoped(id,'chef_send',{p_to:to,p_kind:operation.kind,p_id:operation.object,p_request:receipt});if(result==='sent'){sendReceipts.delete(key);if(valid(v)){notify('Отправлено');close({force:true})}}else if(result==='busy')notify('У получателя уже есть непрочитанная доставка.');else throw Error('Отправка не подтверждена.')}finally{sending=false;familySelect.disabled=!!fixed;personSelect.disabled=false}},'primary'));
    queueMicrotask(()=>load().catch(e=>notify(e.message)));
   },{privateId:fixed});
  }
  async function inbox(delivery=null){
   const s=current(),c=state.scope(),result=await api.rpc(s.mode==='v2'?'chef_inbox_v2':'chef_inbox',{p_delivery:delivery});state.guard(c);
   if(!result)return null;
   const id=result.family_id||result.family,object=result.object_id||result.id,kind=result.kind;
   if(!F.uuid(id)||!current().rows.some(r=>r.id===id))return null;
   return {...result,sourceFamily:id,sourceObject:object,sourceKind:kind};
  }
  async function openInbox(delivery){
   if(!F.uuid(delivery))throw Error('Доставка недоступна.');
   const ticket=serial,result=await inbox(delivery);if(ticket!==serial)return;if(!result||result.delivery!==delivery)throw Error('Доставка недоступна.');
   const id=result.sourceFamily,c=state.scope(id),kind=result.sourceKind;
   if(kind==='public'){
    if(!openPublic(result.sourceObject))throw Error('Рецепт недоступен.');
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));state.guard(c);if(!isPublicOpen(result.sourceObject))return;
   }else{
    if(!['recipe','note'].includes(kind)||typeof result.body!=='string'||!result.body.trim())throw Error('Содержание доставки недоступно.');
    const row=state.item(id),view=modal(result.title||'Семейная запись',(body,foot)=>{
     body.append(p('Семья: '+title(row)+(row.alias&&row.alias!==row.name?' · '+row.name:'')),n('article',result.body,'family-v2-notebook'));
     foot.append(b('Назад',()=>close({force:true})));
    },{privateId:id});
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));if(!valid(view))return;state.guard(c);
   }
   const ack=await api.rpc('chef_ack',{p_delivery:delivery});state.guard(c);if(ack!==true)throw Error('Прочтение не подтверждено.');
  }
  function suspend(){close({force:true});editing=null;}
  function protect(message='Проверяем доступ к семейным данным…'){
   const v=active;if(!v)return;
   if(v.protection){v.protection.message.textContent=message;return}
   const focus=document.activeElement,scroll=v.body.scrollTop,selection=typeof focus?.selectionStart==='number'?[focus.selectionStart,focus.selectionEnd,focus.selectionDirection]:null;
   const overlay=n('section','','family-v2-protection'),msg=p(message);msg.setAttribute('role','status');
   overlay.append(msg,b('Повторить проверку',()=>state.refresh()),b('Закрыть',()=>suspend(),'secondary'));
   v.protection={overlay,message:msg,focus,scroll,selection};v.dialog.classList.add('family-v2-protected');
   for(const node of [v.head,v.body,v.foot]){node.inert=true;node.setAttribute('aria-hidden','true')}
   v.dialog.append(overlay);overlay.querySelector('button').focus({preventScroll:true});
  }
  function unprotect(){
   const v=active,p=v?.protection;if(!p)return;
   p.overlay.remove();v.protection=null;v.dialog.classList.remove('family-v2-protected');
   for(const node of [v.head,v.body,v.foot]){node.inert=false;node.removeAttribute('aria-hidden')}
   if(p.focus?.isConnected){p.focus.focus({preventScroll:true});if(p.selection&&p.focus.setSelectionRange)p.focus.setSelectionRange(...p.selection)}v.body.scrollTop=p.scroll;
  }
  function reconcile(s){
   if(receiptAccount!==s.account){sendReceipts.clear();receiptAccount=s.account;}
   if(!active)return;
   if(active.account!==s.account||['signed-out','session','denied'].includes(s.status)){suspend();return}
   if(s.status!=='ready'){protect(statusText(s));return}
   if(active.privateId&&!s.rows.some(r=>r.id===active.privateId&&active.rights.split('|').includes(r.id+':'+r.role))||!active.privateId&&active.rights!==rights(s)){suspend();return}
   unprotect();if(active?.notebook)notebookSelector(active);if(active?.sharedId&&s.selected?.id===active.sharedId)fillShared(active,active.sharedId).catch(()=>{});
  }
  return {profile,picker,manage,notebook,share,sharePersonal,sharedRecipes,inbox,openInbox,suspend,reconcile,close,protect,isOpen:()=>!!active};
 }
 root.ChefFamilyUI={create};
})(globalThis);
