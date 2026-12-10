
begin;
create schema if not exists chef_private;
revoke all on schema chef_private from public, anon, authenticated;
grant usage on schema chef_private to authenticated;

create table public.chef_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 32),
  updated_at timestamptz not null default now()
);
create table public.chef_families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  owner_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create table public.chef_members (
  family_id uuid not null references public.chef_families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','member')),
  primary key(family_id,user_id),
  unique(user_id)
);
create table chef_private.invites (
  token uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.chef_families(id) on delete cascade,
  email text not null check (char_length(email) between 3 and 254),
  expires_at timestamptz not null default now()+interval '48 hours'
);
create table public.chef_backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  schema_version integer not null check(schema_version=1),
  payload jsonb not null check(jsonb_typeof(payload)='object' and pg_column_size(payload)<=2097152)
);
create index chef_backups_user_time on public.chef_backups(user_id,created_at desc);
create table public.chef_shared_recipes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.chef_families(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check(char_length(btrim(title)) between 1 and 200),
  recipe jsonb not null check(jsonb_typeof(recipe)='object' and pg_column_size(recipe)<=262144),
  created_at timestamptz not null default now()
);
create index chef_shared_recipes_family on public.chef_shared_recipes(family_id);
alter table public.chef_profiles enable row level security;
alter table public.chef_families enable row level security;
alter table public.chef_members enable row level security;
alter table public.chef_backups enable row level security;
alter table public.chef_shared_recipes enable row level security;
alter table chef_private.invites enable row level security;
revoke all on public.chef_profiles,public.chef_families,public.chef_members,public.chef_backups,public.chef_shared_recipes from public,anon,authenticated;
revoke all on chef_private.invites from public,anon,authenticated;
grant select,insert,update on public.chef_profiles to authenticated;
grant select on public.chef_families,public.chef_members to authenticated;
grant select,insert,delete on public.chef_backups to authenticated;
grant select,insert,delete on public.chef_shared_recipes to authenticated;

create function chef_private.is_member(f uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.chef_members m where m.family_id=f and m.user_id=auth.uid())
$$;
create function chef_private.is_owner(f uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.chef_members m where m.family_id=f and m.user_id=auth.uid() and m.role='owner')
$$;
revoke all on function chef_private.is_member(uuid),chef_private.is_owner(uuid) from public,anon,authenticated;
grant execute on function chef_private.is_member(uuid),chef_private.is_owner(uuid) to authenticated;
create policy chef_profile_select on public.chef_profiles for select to authenticated using(user_id=(select auth.uid()));
create policy chef_profile_insert on public.chef_profiles for insert to authenticated with check(user_id=(select auth.uid()));
create policy chef_profile_update on public.chef_profiles for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy chef_family_read on public.chef_families for select to authenticated using(chef_private.is_member(id));
create policy chef_member_read on public.chef_members for select to authenticated using(chef_private.is_member(family_id));
create policy chef_backup_read on public.chef_backups for select to authenticated using(user_id=(select auth.uid()));
create policy chef_backup_insert on public.chef_backups for insert to authenticated with check(user_id=(select auth.uid()));
create policy chef_backup_delete on public.chef_backups for delete to authenticated using(user_id=(select auth.uid()));
create policy chef_shared_read on public.chef_shared_recipes for select to authenticated using(chef_private.is_member(family_id));
create policy chef_shared_insert on public.chef_shared_recipes for insert to authenticated with check(chef_private.is_member(family_id) and author_id=(select auth.uid()));
create policy chef_shared_delete on public.chef_shared_recipes for delete to authenticated using(chef_private.is_member(family_id) and (author_id=(select auth.uid()) or chef_private.is_owner(family_id)));

create function public.chef_create_family(p_name text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); f uuid;
begin
 if u is null then raise exception 'authentication required'; end if;
 if exists(select 1 from public.chef_members where user_id=u) then raise exception 'already in a family'; end if;
 insert into public.chef_families(name,owner_id) values(btrim(p_name),u) returning id into f;
 insert into public.chef_members(family_id,user_id,role) values(f,u,'owner');
 return f;
end; $$;
create function public.chef_invite(p_family uuid,p_email text) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
 if not chef_private.is_owner(p_family) then raise exception 'owner required'; end if;
 delete from chef_private.invites where family_id=p_family and email=lower(btrim(p_email));
 insert into chef_private.invites(family_id,email) values(p_family,lower(btrim(p_email))) returning token into v;
 return v;
end; $$;
create function public.chef_join(p_token uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); f uuid; intended text; actual text;
begin
 if u is null then raise exception 'authentication required'; end if;
 select lower(email) into actual from auth.users where id=u and email_confirmed_at is not null;
 select family_id,email into f,intended from chef_private.invites where token=p_token and expires_at>now() for update;
 if f is null or actual is null or actual<>intended then raise exception 'invalid or expired invitation'; end if;
 insert into public.chef_members(family_id,user_id,role) values(f,u,'member');
 delete from chef_private.invites where token=p_token;
 return f;
end; $$;
create function public.chef_remove_member(p_family uuid,p_user uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not chef_private.is_owner(p_family) then raise exception 'owner required'; end if;
 delete from public.chef_members where family_id=p_family and user_id=p_user and role='member';
end; $$;
create function public.chef_leave_family() returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'authentication required'; end if;
 if exists(select 1 from public.chef_members where user_id=auth.uid() and role='owner') then raise exception 'owner cannot leave without transfer'; end if;
 delete from public.chef_members where user_id=auth.uid();
end; $$;
revoke all on function public.chef_create_family(text),public.chef_invite(uuid,text),public.chef_join(uuid),public.chef_remove_member(uuid,uuid),public.chef_leave_family() from public,anon,authenticated;
grant execute on function public.chef_create_family(text),public.chef_invite(uuid,text),public.chef_join(uuid),public.chef_remove_member(uuid,uuid),public.chef_leave_family() to authenticated;
commit;
