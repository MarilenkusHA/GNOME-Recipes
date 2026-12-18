-- Production candidate. Apply only after the release gate and isolated checks.
-- No service-role key is exposed to clients.
begin;
create schema chef_sync_private;
revoke all on schema chef_sync_private from public, anon, authenticated;
create table chef_sync_private.records (
 owner_id uuid not null references auth.users(id) on delete cascade, record_key text not null, revision bigint not null check(revision>0),
 value jsonb, deleted boolean not null, updated_at timestamptz not null default now(),
 logical_bytes integer generated always as (coalesce(octet_length(value::text),0)) stored,
 primary key(owner_id,record_key), check ((deleted and value is null) or (not deleted and value is not null))
);
create table chef_sync_private.receipts (
 owner_id uuid not null references auth.users(id) on delete cascade, operation_id uuid not null, request_hash bytea not null check(octet_length(request_hash)=32), result jsonb not null,
 created_at timestamptz not null default now(),
 logical_bytes integer generated always as (octet_length(result::text)) stored,
 primary key(owner_id,operation_id)
);
create index chef_personal_sync_receipt_expiry on chef_sync_private.receipts(owner_id,created_at);
alter table chef_sync_private.records enable row level security;
alter table chef_sync_private.receipts enable row level security;
revoke all on all tables in schema chef_sync_private from public, anon, authenticated;

-- Check the wire envelope server-side; the client additionally checks the detailed
-- recipe and cooking model. No snapshots of family recipes in reference records.
create or replace function chef_sync_private.valid_value(k text,v jsonb)
returns boolean language plpgsql immutable set search_path=pg_catalog as $guard$
declare kind text:=split_part(k,':',1); item jsonb; field text;
begin
 case kind
 when 'favorites' then
   if jsonb_typeof(v) is distinct from 'array' then return false; end if;
   return jsonb_array_length(v)<=2000 and not exists
    (select from jsonb_array_elements(v) x where jsonb_typeof(x)<>'string'
     or (x#>>'{}') !~ '^(?:[1-9][0-9]{0,15}|family-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$');
 when 'plan','shopping' then
   if jsonb_typeof(v) is distinct from 'array' then return false; end if;
   return jsonb_array_length(v)<=2000 and not exists
    (select from jsonb_array_elements(v) x where jsonb_typeof(x)<>'object'
     or jsonb_typeof(x->'title') is distinct from 'string'
     or case when kind='plan' then jsonb_typeof(x->'id') is distinct from 'string'
          or coalesce(x->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        else jsonb_typeof(x->'checked') is distinct from 'boolean' end);
 when 'note' then
   return jsonb_typeof(v)='string' and length(v#>>'{}')<=10000;
 when 'ingredients','steps' then
   if jsonb_typeof(v) is distinct from 'object' then return false; end if;
   return not exists (select from jsonb_each(v) e where jsonb_typeof(e.value)<>'boolean'
    or e.key in ('__proto__','constructor','prototype') or (kind='ingredients' and e.key !~ '^[0-9]+$'));
 when 'products' then
   if jsonb_typeof(v) is distinct from 'object' then return false; end if;
   if v - 'legacy' - 'wire' <> '{}'::jsonb then return false; end if;
   foreach field in array array['legacy','wire'] loop
     if jsonb_typeof(v->field) is distinct from 'object' then return false; end if;
     if (select count(*) from jsonb_each(v->field))>150 or exists
        (select from jsonb_each(v->field) e where e.key !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$'
         or e.key in ('constructor','prototype') or (jsonb_typeof(e.value)<>'null'
         and (jsonb_typeof(e.value)<>'string' or length(e.value#>>'{}')>200))) then return false; end if;
   end loop;
   return true;
 when 'recipe' then
   return jsonb_typeof(v)='object' and v->'personal'='true'::jsonb and not (v ? 'familyRef')
    and jsonb_typeof(v->'id')='number' and v->>'id'=split_part(k,':',2)
    and jsonb_typeof(v->'title')='string' and length(trim(v->>'title'))>0;
 when 'family-data' then
   if jsonb_typeof(v) is distinct from 'object' or v-'progress'-'plan'-'shopping'<>'{}'::jsonb then return false; end if;
   foreach field in array array['progress','plan','shopping'] loop
      if jsonb_typeof(v->field) is distinct from 'array' then return false; end if;
      if jsonb_array_length(v->field)>(case when field='progress' then 200 else 500 end) then return false; end if;
      for item in select value from jsonb_array_elements(v->field) loop
        if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'ref') is distinct from 'object'
         or (item->'ref')-'family'-'id'<>'{}'::jsonb or coalesce(item#>>'{ref,family}','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
         or coalesce(item#>>'{ref,id}','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return false; end if;
        if (case field when 'progress' then item-'run'-'ref'-'version'-'stepId'-'created'-'updated'-'settings'-'checked'-'timers'
             when 'plan' then item-'uid'-'ref'-'date'-'meal'-'portions'-'products'
             else item-'uid'-'ref'-'source'-'portions'-'products'-'checked' end) <> '{}'::jsonb then return false; end if;
        if jsonb_path_exists(item,'strict $.** ? (@.type() == "object").keyvalue() ? (@.key == "recipe" || @.key == "familyRef" || @.key == "userPhoto" || @.key == "stepGroups" || @.key == "markdown")') then return false; end if;
      end loop;
   end loop;
   return true;
 when 'cook' then
   return jsonb_typeof(v)='object' and v-'session'-'timers'='{}'::jsonb
    and jsonb_typeof(v->'session')='object' and v#>>'{session,run}'=split_part(k,':',2)
    and jsonb_typeof(v#>'{session,recipe}')='object' and not ((v#>'{session,recipe}') ? 'familyRef')
    and jsonb_typeof(v->'timers')='array';
 when 'timer' then
   return jsonb_typeof(v)='object' and v->>'run'=split_part(k,':',2) and v->'session'='null'::jsonb;
 else return false;
 end case;
end $guard$;
revoke all on function chef_sync_private.valid_value(text,jsonb) from public,anon,authenticated;

-- Live session, authenticated ownership, and no anonymous Supabase account.
create or replace function chef_sync_private.active_owner()
returns uuid language plpgsql stable set search_path=pg_catalog as $owner$
declare u uuid:=auth.uid(); claims jsonb:=auth.jwt(); sid text:=claims->>'session_id';
begin
 if u is null or coalesce(claims->>'is_anonymous','false')<>'false'
    or coalesce(sid,'') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
   raise insufficient_privilege using message='Authentication required';
 end if;
 if not exists (select from auth.sessions s where s.id=sid::uuid and s.user_id=u
                and (s.not_after is null or s.not_after>now())) then
   raise insufficient_privilege using message='Session no longer active';
 end if;
 return u;
end $owner$;
revoke all on function chef_sync_private.active_owner() from public,anon,authenticated;

create function public.chef_personal_sync_pull(p_after text default '')
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=chef_sync_private.active_owner(); result jsonb;
begin
 if length(coalesce(p_after,''))>160 then raise invalid_parameter_value; end if;
 select coalesce(jsonb_agg(jsonb_build_object('key',record_key,'rev',revision,'deleted',deleted,'value',value) order by record_key collate "C"),'[]'::jsonb)
 into result from (select record_key,revision,deleted,value from chef_sync_private.records
  where owner_id=u and record_key collate "C">coalesce(p_after,'') collate "C"
  order by record_key collate "C" limit 8) x;
 return result;
end $$;

create function public.chef_personal_sync_push(p_id uuid,p_key text,p_expected bigint,p_deleted boolean,p_value jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=chef_sync_private.active_owner(); old chef_sync_private.records%rowtype;
 receipt chef_sync_private.receipts%rowtype; req_hash bytea; result jsonb; n bigint; used_bytes bigint;
 uuid_pattern constant text:='[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}';
begin
 if p_id is null or p_key is null or length(p_key)>160 or not (p_key in ('favorites','plan','shopping','family-data')
    or p_key ~ '^(ingredients|steps|products|note):[1-9][0-9]{0,15}$'
    or p_key ~ '^recipe:1[0-9]{9}$'
    or p_key ~ ('^(cook:|timer:|note:family-)'||uuid_pattern||'$'))
    or p_expected is null or p_expected<0 or p_expected>=9007199254740991
    or p_deleted is null or (p_deleted and p_value is not null and p_value<>'null'::jsonb)
    or (not p_deleted and (p_value is null or p_value='null'::jsonb or octet_length(p_value::text)>2000000
    or not coalesce(chef_sync_private.valid_value(p_key,p_value),false))) then
   raise invalid_parameter_value using message='Invalid sync record';
 end if;
 -- Serialize writes per account. The same lock also protects receipt creation.
 perform pg_advisory_xact_lock(hashtextextended(u::text, 742104));
 req_hash:=sha256(convert_to(jsonb_build_array(p_key,p_expected,p_deleted,p_value)::text,'UTF8'));
 -- Retain exact replies for 30 days. Older successful operations cannot overwrite
 -- a record: revision comparison still sees their original revision or tombstone.
 delete from chef_sync_private.receipts where owner_id=u and created_at<now()-interval '30 days';
 select * into receipt from chef_sync_private.receipts where owner_id=u and operation_id=p_id;
 if found then
   if receipt.request_hash<>req_hash then raise invalid_parameter_value using message='Operation ID reused'; end if;
   return receipt.result;
 end if;
 -- Stop new sync writes well below the project's 500 MB database quota.
 -- Serialize the quota decision across accounts; family operations never take this lock.
 perform pg_advisory_xact_lock(742104,1);
 if pg_database_size(current_database())>314572800 then
   raise program_limit_exceeded using message='Personal sync temporarily unavailable: database storage limit';
 end if;
 select * into old from chef_sync_private.records where owner_id=u and record_key=p_key;
 if coalesce(old.revision,0)<>p_expected then
   result:=jsonb_build_object('status','conflict','record',case when old.revision is null then null else
    jsonb_build_object('key',old.record_key,'rev',old.revision,'deleted',old.deleted,'value',old.value) end);
 else
   if not p_deleted and octet_length(p_value::text)>coalesce(octet_length(old.value::text),0) then
     select coalesce(sum(logical_bytes),0) into used_bytes from chef_sync_private.records where owner_id=u;
     if used_bytes-coalesce(octet_length(old.value::text),0)+octet_length(p_value::text)>134217728 then
       raise program_limit_exceeded using message='Personal sync storage limit';
     end if;
   end if;
   if old.revision is null then
    select count(*) into n from chef_sync_private.records where owner_id=u;
    if n>=1000 then raise program_limit_exceeded using message='Record limit reached'; end if;
   end if;
   insert into chef_sync_private.records(owner_id,record_key,revision,value,deleted)
   values(u,p_key,p_expected+1,case when p_deleted then null else p_value end,p_deleted)
   on conflict(owner_id,record_key) do update set revision=excluded.revision,value=excluded.value,
    deleted=excluded.deleted,updated_at=now();
   result:=jsonb_build_object('status','ok','record',jsonb_build_object('key',p_key,'rev',p_expected+1,
     'deleted',p_deleted,'value',case when p_deleted then null else p_value end));
 end if;
 -- Limits bound durable response history even when edits repeatedly conflict.
 select count(*),coalesce(sum(r.logical_bytes),0) into n,used_bytes
 from chef_sync_private.receipts r where r.owner_id=u;
 if n>=20000 or used_bytes+octet_length(result::text)>134217728 then
    raise program_limit_exceeded using message='Personal sync history limit';
 end if;
 insert into chef_sync_private.receipts(owner_id,operation_id,request_hash,result) values(u,p_id,req_hash,result);
 return result;
end $$;
revoke all on function public.chef_personal_sync_pull(text) from public,anon;
revoke all on function public.chef_personal_sync_push(uuid,text,bigint,boolean,jsonb) from public,anon;
grant execute on function public.chef_personal_sync_pull(text) to authenticated;
grant execute on function public.chef_personal_sync_push(uuid,text,bigint,boolean,jsonb) to authenticated;
commit;
