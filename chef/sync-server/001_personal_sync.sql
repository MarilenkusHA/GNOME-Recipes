-- Candidate only. Apply exclusively to a disposable database for verification.
-- No service-role key is exposed to clients.
begin;
create schema if not exists chef_sync_private;
revoke all on schema chef_sync_private from public, anon, authenticated;
create table if not exists chef_sync_private.records (
 owner_id uuid not null, record_key text not null, revision bigint not null check(revision>0),
 value jsonb, deleted boolean not null, updated_at timestamptz not null default now(),
 primary key(owner_id,record_key), check ((deleted and value is null) or (not deleted and value is not null))
);
create table if not exists chef_sync_private.receipts (
 owner_id uuid not null, operation_id uuid not null, request jsonb not null, result jsonb not null,
 created_at timestamptz not null default now(), primary key(owner_id,operation_id)
);
alter table chef_sync_private.records enable row level security;
alter table chef_sync_private.receipts enable row level security;
revoke all on all tables in schema chef_sync_private from public, anon, authenticated;

create or replace function public.chef_personal_sync_pull(p_after text default '')
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare u uuid:=auth.uid(); result jsonb;
begin
 if u is null then raise insufficient_privilege using message='Authentication required'; end if;
 if length(coalesce(p_after,''))>160 then raise invalid_parameter_value; end if;
 select coalesce(jsonb_agg(jsonb_build_object('key',record_key,'rev',revision,'deleted',deleted,'value',value) order by record_key collate "C"),'[]'::jsonb)
 into result from (select record_key,revision,deleted,value from chef_sync_private.records
  where owner_id=u and record_key collate "C">coalesce(p_after,'') collate "C"
  order by record_key collate "C" limit 8) x;
 return result;
end $$;

create or replace function public.chef_personal_sync_push(p_id uuid,p_key text,p_expected bigint,p_deleted boolean,p_value jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare u uuid:=auth.uid(); old chef_sync_private.records%rowtype;
 receipt chef_sync_private.receipts%rowtype; req jsonb; result jsonb; n bigint;
begin
 if u is null then raise insufficient_privilege using message='Authentication required'; end if;
 if p_id is null or p_key is null or p_key !~ '^[a-z][a-z0-9:-]{0,159}$' or p_expected is null or p_expected<0
    or p_deleted is null or (p_deleted and p_value is not null and p_value<>'null'::jsonb)
    or (not p_deleted and (p_value is null or p_value='null'::jsonb or octet_length(p_value::text)>2000000)) then
   raise invalid_parameter_value using message='Invalid sync record';
 end if;
 -- Serialize writes per account. The same lock also protects receipt creation.
 perform pg_advisory_xact_lock(hashtextextended(u::text, 742104));
 req:=jsonb_build_object('key',p_key,'expected',p_expected,'deleted',p_deleted,'value',p_value);
 select * into receipt from chef_sync_private.receipts where owner_id=u and operation_id=p_id;
 if found then
   if receipt.request<>req then raise invalid_parameter_value using message='Operation ID reused'; end if;
   return receipt.result;
 end if;
 select * into old from chef_sync_private.records where owner_id=u and record_key=p_key;
 if coalesce(old.revision,0)<>p_expected then
   result:=jsonb_build_object('status','conflict','record',case when old.revision is null then null else
    jsonb_build_object('key',old.record_key,'rev',old.revision,'deleted',old.deleted,'value',old.value) end);
 else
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
 insert into chef_sync_private.receipts(owner_id,operation_id,request,result) values(u,p_id,req,result);
 return result;
end $$;
revoke all on function public.chef_personal_sync_pull(text) from public,anon;
revoke all on function public.chef_personal_sync_push(uuid,text,bigint,boolean,jsonb) from public,anon;
grant execute on function public.chef_personal_sync_pull(text) to authenticated;
grant execute on function public.chef_personal_sync_push(uuid,text,bigint,boolean,jsonb) to authenticated;
commit;
