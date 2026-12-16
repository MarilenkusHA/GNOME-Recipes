-- TZ 15-4B. Forward-only. Requires deployed multi_family_v2 and permanent code candidate.
-- Stop existing worker before applying. No persistent sessions or push deliveries are recreated here.
begin;
set local lock_timeout = '5s';
do $$
begin
 if to_regprocedure('public.chef_join_by_code_v3(text)') is null then
   raise exception '15-4B: permanent family code contract missing';
 end if;
 if not pg_try_advisory_xact_lock(871209001) then
   raise exception '15-4B: push worker active';
 end if;
 -- Do not overwrite another out-of-band server hotfix.
 if exists (
   select from (values
     ('public.chef_my_families_v2()', 'ec17823fcc02589b2feba5ae015398c9'),
     ('public.chef_set_family_alias_v2(uuid,text,bigint)', 'c9e1c3fb1d8e54ab57c4d1a2c75d1608'),
     ('public.chef_reset_family_alias_v2(uuid,bigint)', 'bedc314e451211e6a75ab60f894685fa'),
     ('public.chef_device(uuid,text)', '20712fe404a31cf3d01ed1a5fd36e02a'),
     ('chef_private.claim_push()', 'f327b294588760fc29d4d75865789402'),
     ('chef_private.finish_push(uuid,uuid,text,boolean)', '0a74cd5535b4326e7962d27006a65724')
   ) as requirements(signature, body_hash)
   left join pg_proc p on p.oid=to_regprocedure(requirements.signature)
   where md5(p.prosrc) is distinct from requirements.body_hash
 ) then raise exception '15-4B: unexpected prior RPC definitions; review schema before upgrade'; end if;
end $$;

-- Keep a null alias as versioned state. Retain the tombstone across membership
-- changes (not family/account deletion). Existing alias versions remain unchanged.
alter table chef_private.family_aliases
 alter column alias drop not null,
 drop constraint family_aliases_family_id_user_id_fkey,
 add foreign key (family_id) references public.chef_families on delete cascade,
 add foreign key (user_id) references auth.users on delete cascade;

create function chef_private.clear_family_alias_15b() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.chef_families where id=old.family_id)
    and exists(select from auth.users where id=old.user_id) then
   insert into chef_private.family_aliases(family_id,user_id,alias)
   values(old.family_id,old.user_id,null)
   on conflict(family_id,user_id) do update set alias=null,version=excluded.version;
 end if;
 return old;
end $$;
revoke all on function chef_private.clear_family_alias_15b() from public,anon,authenticated;
create trigger chef_member_clear_alias_15b after delete on public.chef_members
 for each row execute function chef_private.clear_family_alias_15b();

-- Keep the legacy null/null pair so old decoders can still read families.
-- New clients read alias_revision and submit it as p_version.
create or replace function public.chef_my_families_v2() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'name_version',f.name_version,'alias',a.alias,'alias_version',case when a.alias is not null then a.version end,'alias_revision',a.version,'role',m.role,'owner_id',f.owner_id,
 'owner_name',coalesce(nullif(left(btrim(u.raw_user_meta_data->>'display_name'),32),''),p.display_name,'Участник семьи'),
 'member_count',(select count(*) from public.chef_members x where x.family_id=f.id)) order by f.created_at,f.id),'[]'::jsonb)
 from public.chef_members m join public.chef_families f on f.id=m.family_id
 join auth.users u on u.id=f.owner_id left join public.chef_profiles p on p.user_id=f.owner_id
 left join chef_private.family_aliases a on a.family_id=m.family_id and a.user_id=m.user_id where m.user_id=auth.uid()
$$;
create or replace function public.chef_set_family_alias_v2(p_family uuid,p_alias text,p_version bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a chef_private.family_aliases; n text; ver bigint;
begin
 perform chef_private.family_account_lock_v2(u);
 perform 1 from public.chef_members where family_id=p_family and user_id=u for key share;
 if not found then raise exception 'membership required' using errcode='42501'; end if;
 n:=chef_private.family_name_v2(p_alias);
 select * into a from chef_private.family_aliases where family_id=p_family and user_id=u;
 if a.version is distinct from p_version then return jsonb_build_object('result','conflict','alias',a.alias,'alias_version',case when a.alias is not null then a.version end,'alias_revision',a.version); end if;
 insert into chef_private.family_aliases(family_id,user_id,alias) values(p_family,u,n)
 on conflict(family_id,user_id) do update set alias=excluded.alias,version=excluded.version returning version into ver;
 return jsonb_build_object('result','ok','alias',n,'alias_version',ver,'alias_revision',ver);
end $$;
create or replace function public.chef_reset_family_alias_v2(p_family uuid,p_version bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a chef_private.family_aliases;
begin
 perform chef_private.family_account_lock_v2(u);
 perform 1 from public.chef_members where family_id=p_family and user_id=u for key share;
 if not found then raise exception 'membership required' using errcode='42501'; end if;
 select * into a from chef_private.family_aliases where family_id=p_family and user_id=u;
 if a.version is distinct from p_version then
   return jsonb_build_object('result','conflict','alias',a.alias,'alias_version',case when a.alias is not null then a.version end,'alias_revision',a.version);
 end if;
 -- A matching repeat reset is idempotent; a first reset establishes a version.
 if a.version is null or a.alias is not null then
   insert into chef_private.family_aliases(family_id,user_id,alias) values(p_family,u,null)
   on conflict(family_id,user_id) do update set alias=null,version=excluded.version
   returning * into a;
 end if;
 return jsonb_build_object('result','ok','alias',null,'alias_version',null,'alias_revision',a.version);
end $$;

alter table chef_private.devices add column registration uuid not null default gen_random_uuid();
alter table chef_private.push_attempts add column claim_id uuid, add column registration uuid;
-- Old pending retries keep their timing; new claims stamp both values.
-- Old completed attempts remain complete. Old receipts cannot touch either.

create or replace function public.chef_device(p_device uuid,p_token text)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s uuid; prev chef_private.devices; claimed_device uuid;
begin
 -- Keep the boolean contract; do not reveal who owns a colliding registration.
 begin s:=(auth.jwt()->>'session_id')::uuid;
 exception when invalid_text_representation then return false; end;
 if u is null or s is null or p_device is null
    or (p_token is not null and length(p_token) not between 32 and 4096) then return false; end if;
 -- Serialize app mutations across both unique keys, including initially absent rows.
 perform pg_advisory_xact_lock(871209002);
 perform 1 from auth.sessions where user_id=u and id=s for key share;
 if not found then return false; end if;
 select * into prev from chef_private.devices where device=p_device for update;
 if prev.device is not null and (prev.user_id<>u or prev.session_id<>s) then return false; end if;
 if p_token is null then
   if prev.device is not null then delete from chef_private.devices where device=p_device; end if;
   return true;
 end if;
 select device into claimed_device from chef_private.devices where token=p_token;
 if claimed_device is not null and claimed_device<>p_device then return false; end if;
 if prev.device is null then
   insert into chef_private.devices(device,user_id,token,session_id,refreshed)
   values(p_device,u,p_token,s,clock_timestamp());
 elsif prev.token=p_token then
   update chef_private.devices set refreshed=clock_timestamp() where device=p_device;
 else
   update chef_private.devices set token=p_token,refreshed=clock_timestamp(),registration=default
    where device=p_device;
   -- Keep already acknowledged deliveries completed; only pending work must
   -- become eligible for the replacement registration.
   delete from chef_private.push_attempts where device=p_device and retry_at is not null;
 end if;
 return true;
end $$;

-- Single source of permission/freshness checks used by both claim and just-before-send.
create function chef_private.push_allowed_15b(d chef_private.deliveries,t chef_private.devices)
returns boolean language sql stable set search_path='' as $$
 select d.recipient_id=t.user_id and d.read_at is null
   and d.created_at>statement_timestamp()-interval '24 hours'
   and t.refreshed>statement_timestamp()-interval '30 days'
   and exists(select from auth.sessions s where s.id=t.session_id and s.user_id=t.user_id)
   and exists(select from public.chef_members m where m.family_id=d.family_id and m.user_id=d.recipient_id)
   and exists(select from public.chef_members m where m.family_id=d.family_id and m.user_id=d.sender_id)
$$;
create function chef_private.claim_push_v2()
returns table(delivery_id uuid,device_id uuid,fcm text,claim_id uuid,registration uuid)
language sql security definer set search_path='' as $$
 with candidate as (
   select d.id,t.device,t.token,t.registration from chef_private.deliveries d
   join chef_private.devices t on t.user_id=d.recipient_id
   left join chef_private.push_attempts a on a.delivery=d.id and a.device=t.device
   where chef_private.push_allowed_15b(d,t)
   and (a.delivery is null or (a.attempts<6 and a.retry_at<=statement_timestamp()))
   order by d.created_at,d.id,t.device limit 1 for update of d,t skip locked
 ), claimed as (
   insert into chef_private.push_attempts as a(delivery,device,retry_at,claim_id,registration)
   select c.id,c.device,statement_timestamp()+interval '2 minutes',gen_random_uuid(),c.registration
   from candidate c
   on conflict(delivery,device) do update set attempts=a.attempts+1,
     retry_at=statement_timestamp()+interval '2 minutes'*a.attempts,
     claim_id=excluded.claim_id,registration=excluded.registration
   where a.retry_at<=statement_timestamp() and a.attempts<6
   returning a.delivery,a.device,a.claim_id,a.registration
 )
 select c.id,c.device,c.token,a.claim_id,a.registration from candidate c
 join claimed a on c.id=a.delivery and c.device=a.device
$$;
create function chef_private.confirm_push_v2(p_delivery uuid,p_device uuid,p_token text,p_claim uuid,p_registration uuid)
returns boolean language sql security definer set search_path='' as $$
 select exists(
 select from chef_private.deliveries d join chef_private.push_attempts a on a.delivery=d.id
 join chef_private.devices t on a.device=t.device
 where d.id=p_delivery and t.device=p_device and t.token=p_token
 and a.claim_id=p_claim and a.registration=p_registration and t.registration=p_registration
 and a.retry_at>statement_timestamp() and chef_private.push_allowed_15b(d,t))
$$;
create function chef_private.finish_push_v2(p_delivery uuid,p_device uuid,p_token text,p_claim uuid,p_registration uuid,p_invalid boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 -- Serialize with acknowledgement/exclusion, then lock device before attempt,
 -- as registration does. Recheck the concrete attempt and session under locks.
 perform 1 from chef_private.deliveries where id=p_delivery and read_at is null for update;
 if not found then return false; end if;
 perform 1 from chef_private.devices where device=p_device for update;
 if not found or p_invalid is null or not chef_private.confirm_push_v2(p_delivery,p_device,p_token,p_claim,p_registration)
 then return false; end if;
 if p_invalid then
   -- Consume the matching live attempt atomically before invalidating registration.
   -- If membership/read changed after confirmation, do not invalidate on that receipt.
   update chef_private.push_attempts a set retry_at=null
    from chef_private.deliveries d
    where a.delivery=p_delivery and a.device=p_device and a.claim_id=p_claim
    and a.registration=p_registration and a.retry_at>statement_timestamp()
    and d.id=a.delivery and d.read_at is null;
   if not found then return false; end if;
   delete from chef_private.devices where device=p_device and registration=p_registration;
   return found;
 end if;
 update chef_private.push_attempts a set retry_at=null
  from chef_private.deliveries d
  where a.delivery=p_delivery and a.device=p_device and a.claim_id=p_claim
  and a.registration=p_registration and a.retry_at>statement_timestamp()
  and d.id=a.delivery and d.read_at is null;
 return found;
end $$;

-- Old signatures deliberately fail closed even if an explicit grant survives on
-- an unknown role. The new worker additionally verifies its effective ACL.
create or replace function chef_private.claim_push()
returns table(delivery_id uuid,device_id uuid,fcm text)
language plpgsql security definer set search_path='' as $$
begin raise exception 'push worker upgrade required' using errcode='55000'; end $$;
create or replace function chef_private.finish_push(d uuid,t uuid,old_token text,invalid boolean)
returns void language plpgsql security definer set search_path='' as $$
begin raise exception 'push worker upgrade required' using errcode='55000'; end $$;
revoke all on function chef_private.claim_push(),chef_private.finish_push(uuid,uuid,text,boolean),
 chef_private.push_allowed_15b(chef_private.deliveries,chef_private.devices),
 chef_private.claim_push_v2(),chef_private.confirm_push_v2(uuid,uuid,text,uuid,uuid),
 chef_private.finish_push_v2(uuid,uuid,text,uuid,uuid,boolean) from public,anon,authenticated;
do $$
begin
 if exists(select from pg_roles where rolname='chef_push_worker') then
   revoke all on function chef_private.claim_push(),chef_private.finish_push(uuid,uuid,text,boolean)
    from chef_push_worker;
   grant execute on function chef_private.claim_push_v2(),
     chef_private.confirm_push_v2(uuid,uuid,text,uuid,uuid),
     chef_private.finish_push_v2(uuid,uuid,text,uuid,uuid,boolean) to chef_push_worker;
 end if;
end $$;
notify pgrst,'reload schema';
commit;
