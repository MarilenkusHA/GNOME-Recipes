-- Draft for an isolated test database only. Not an applied migration.
-- Depends on the multi-family v2 schema; generate a formal migration after test/advisor review.
begin;
create table chef_private.family_codes_v3 (
 family_id uuid primary key references public.chef_families(id) on delete cascade,
 code text not null unique check (code ~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$'),
 updated_at timestamptz not null default now()
);
create table chef_private.family_code_attempts_v3 (
 user_id uuid primary key references auth.users(id) on delete cascade,
 window_start timestamptz not null,
 attempts integer not null check (attempts between 1 and 8)
);
alter table chef_private.family_codes_v3 enable row level security;
alter table chef_private.family_code_attempts_v3 enable row level security;
revoke all on chef_private.family_codes_v3,chef_private.family_code_attempts_v3 from public,anon,authenticated;

create function chef_private.new_family_code_v3() returns text
language plpgsql volatile set search_path='' as $$
declare bytes bytea:=uuid_send(gen_random_uuid()); result text:=''; i integer;
begin
 -- Skip the UUID version and variant bytes; use 12 unbiased random 5-bit groups.
 foreach i in array array[0,1,2,3,4,5,7,9,10,11,12,13] loop
  result:=result||substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ',1+(get_byte(bytes,i)%32),1);
 end loop;
 return result;
end $$;
revoke all on function chef_private.new_family_code_v3() from public,anon,authenticated;

create function chef_private.family_code_v3(p_family uuid,p_rotate boolean) returns text
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c text; new_code text; attempt integer;
begin
 if u is null or not exists(select 1 from auth.users where id=u and email_confirmed_at is not null)
 or not exists(select 1 from public.chef_families f where f.id=p_family and f.owner_id=u)
 or not chef_private.is_owner(p_family) then raise exception 'owner required' using errcode='42501'; end if;
 perform 1 from public.chef_families where id=p_family and owner_id=u for update;
 if not found then raise exception 'owner required' using errcode='42501'; end if;
 select code into c from chef_private.family_codes_v3 where family_id=p_family;
 if c is not null and not coalesce(p_rotate,false) then
  return substr(c,1,4)||'-'||substr(c,5,4)||'-'||substr(c,9,4);
 end if;
 for attempt in 1..16 loop
  new_code:=chef_private.new_family_code_v3();
  if new_code=c then continue; end if;
  begin
   insert into chef_private.family_codes_v3(family_id,code) values(p_family,new_code)
   on conflict(family_id) do update set code=excluded.code,updated_at=now();
   return substr(new_code,1,4)||'-'||substr(new_code,5,4)||'-'||substr(new_code,9,4);
  exception when unique_violation then null;
  end;
 end loop;
 raise exception 'code creation unavailable' using errcode='55000';
end $$;

create function chef_private.join_by_code_v3(p_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c text; f uuid; cnt integer; started timestamptz;
begin
 perform chef_private.family_account_lock_v2(u);
 if not exists(select 1 from auth.users where id=u and email_confirmed_at is not null)
 then raise exception 'verified account required' using errcode='42501'; end if;
 select attempts,window_start into cnt,started from chef_private.family_code_attempts_v3 where user_id=u for update;
 if found and started>now()-interval '15 minutes' then
  if cnt>=8 then return jsonb_build_object('result','limited'); end if;
  update chef_private.family_code_attempts_v3 set attempts=cnt+1 where user_id=u;
 else
  insert into chef_private.family_code_attempts_v3 values(u,now(),1)
  on conflict(user_id) do update set window_start=excluded.window_start,attempts=1;
 end if;
 if p_code is null or length(p_code)>64 then return jsonb_build_object('result','invalid'); end if;
 c:=upper(regexp_replace(p_code,'[[:space:]-]','','g'));
 if c !~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$' then return jsonb_build_object('result','invalid'); end if;
 select family_id into f from chef_private.family_codes_v3 where code=c for share;
 if not found then return jsonb_build_object('result','invalid'); end if;
 if exists(select 1 from public.chef_members where family_id=f and user_id=u)
 then return jsonb_build_object('result','already_member','family_id',f); end if;
 begin
  perform chef_private.family_gate_v2(u);
  insert into public.chef_members(family_id,user_id,role) values(f,u,'member');
 exception when sqlstate '55000' then return jsonb_build_object('result','disabled');
 end;
 return jsonb_build_object('result','joined','family_id',f);
end $$;

-- Removing a member by the owner invalidates the previously shared secret.
-- A member leaving voluntarily does not rotate the family code.
create function chef_private.invalidate_family_code_on_exclusion_v3() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.role='member' and auth.uid() is not null and auth.uid()<>old.user_id
 and exists(select 1 from public.chef_families f where f.id=old.family_id and f.owner_id=auth.uid())
 then delete from chef_private.family_codes_v3 where family_id=old.family_id; end if;
 return old;
end $$;
create trigger chef_family_code_exclusion_v3 after delete on public.chef_members
for each row execute function chef_private.invalidate_family_code_on_exclusion_v3();

create function public.chef_family_code_v3(p_family uuid,p_rotate boolean default false) returns text
language sql security invoker set search_path='' as $$ select chef_private.family_code_v3(p_family,p_rotate) $$;
create function public.chef_join_by_code_v3(p_code text) returns jsonb
language sql security invoker set search_path='' as $$ select chef_private.join_by_code_v3(p_code) $$;
revoke all on function chef_private.family_code_v3(uuid,boolean),chef_private.join_by_code_v3(text),chef_private.invalidate_family_code_on_exclusion_v3(),public.chef_family_code_v3(uuid,boolean),public.chef_join_by_code_v3(text) from public,anon,authenticated;
grant execute on function chef_private.family_code_v3(uuid,boolean),chef_private.join_by_code_v3(text),public.chef_family_code_v3(uuid,boolean),public.chef_join_by_code_v3(text) to authenticated;
commit;
