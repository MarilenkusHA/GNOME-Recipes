const assert=require('node:assert/strict');
const path=require('node:path');
const F=require(path.join(process.env.AUDIT_SOURCES,'pwa/family-v2.js'));
globalThis.ChefFamilyV2=F;require(path.join(process.env.AUDIT_SOURCES,'pwa/family-ui.js'));
const rows=[];const ok=(n,v)=>{assert.ok(v,n);rows.push({case:n,result:'PASS'})};
const uid=n=>process.env['AUDIT_UID_'+n],jwt=n=>process.env['AUDIT_JWT_'+n];
const wire=(n,origin='http://127.0.0.1:54331')=>F.transport({origin,access:async()=>jwt(n),apikey:'synthetic-local-only'});
const make=(n,api=wire(n))=>{const m=new Map();const st=F.state({api,storage:{getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)},random:()=>require('node:crypto').randomUUID()});st.bind(uid(n));return st};
(async()=>{
 const phase=process.argv[2];const a=make('a');
 if(phase==='pre'){
   const v=await a.refresh();ok('real PGRST202 legacy list',v.mode==='legacy'&&v.rows.length===1&&v.selected.id===v.rows[0].id);
   let failed=false;try{await a.preview('10000000-0000-0000-0000-000000000001')}catch(e){failed=e.kind==='gate'}
   ok('legacy additional invite rejected',failed);
 }else{
   const xa=wire('pa'),ya=wire('pb'),x=make('pa',xa),y=make('pb',ya);
   await x.refresh();await y.refresh();
   const f=(await x.create('SYNTHETIC same')).selected.id,g=(await y.create('SYNTHETIC same')).selected.id;
   ok('real create two owners',f!==g);
   const token=await y.scoped(g,'chef_invite',{p_email:'audit-pa@example.invalid'});
   let snap=await x.refresh();ok('pending independent',snap.pending.length===1&&snap.rows.length===1);
   const invite=await x.preview(token);ok('preview no private family ID',invite.family_id===null&&!invite.already_member);
   snap=await x.join(invite);ok('join explicit',snap.selected.id===g&&snap.rows.length===2);
   const fresh=make('pa');snap=await fresh.refresh();ok('two families without saved ID requires selection',snap.selected===null);
   const renamed=await x.rename(f,'SYNTHETIC renamed');ok('common CAS',renamed.result==='ok');
   let alias=await x.rename(g,'private alias',{alias:true});ok('alias own only',alias.result==='ok'&&(await y.refresh()).rows.find(r=>r.id===g).alias===null);
   ok('alias reset',(await x.rename(g,'',{alias:true,reset:true})).alias===null);
   const people=await x.scoped(g,'chef_people_v2');ok('people explicit',people.family===g&&people.people.some(r=>r.id===uid('pb')));
   const request=require('node:crypto').randomUUID();
   ok('send explicit family',await x.scoped(g,'chef_send',{p_to:uid('pb'),p_kind:'public',p_id:'1',p_request:request})==='sent');
   const ui=globalThis.ChefFamilyUI.create({state:y,api:ya});
   const inbox=await ui.inbox();ok('actual PWA inbox adapter',inbox.sourceFamily===g&&inbox.sourceObject==='1');
   ok('ack real RPC',await ya.rpc('chef_ack',{p_delivery:inbox.delivery})===true);
   await x.leave(g);ok('leave preserves own',x.snapshot().rows.length===1);
   ok('v2 original account',(await a.refresh()).rows.length===2);
   let fails=false,legacy=0,offline=false;const actual=F.transport({origin:'http://127.0.0.1:54331',access:async()=>jwt('a'),apikey:'synthetic-local-only',fetcher:(url,opts)=>fetch(offline?'http://127.0.0.1:1'+new URL(url).pathname:url,opts)});
   const off=make('a',{rpc:actual.rpc,request:async(...args)=>{legacy++;return actual.request(...args)}});
   const online=await off.refresh();off.select(online.rows[0].id);
   ok('confirmed selected family before actual network loss',off.snapshot().selected!==null);
   offline=true;
   try{await off.refresh()}catch(e){fails=e.kind==='network'}
   ok('offline no downgrade, no confirmed state',fails&&legacy===0&&off.snapshot().rows.length===0&&off.snapshot().selected===null);
   let blocked=false;try{F.transport({origin:'https://example.invalid',access:async()=>jwt('a'),apikey:'synthetic-local-only'})}catch(e){blocked=e.kind==='configuration'}
   ok('real transport non-loopback rejected before network',blocked);
 }
 console.log(JSON.stringify(rows));
})().catch(e=>{console.error(e.stack);process.exitCode=1});
