-- TZ 15.1 candidate. Additive, activation disabled. Requires all 087/088 ops.
begin;
set local lock_timeout='5s';
lock table public.chef_families,public.chef_members in share row exclusive mode;
do $$
begin
 if exists(select owner_id from public.chef_families group by owner_id having count(*)>1)
 or exists(select from public.chef_families f where not exists(select from public.chef_members m where m.family_id=f.id and m.user_id=f.owner_id and m.role='owner'))
 or exists(select from public.chef_members m join public.chef_families f on f.id=m.family_id where m.role='owner' and m.user_id<>f.owner_id)
 then raise exception 'TZ15 owner consistency preflight failed'; end if;
end $$;
create unique index chef_family_one_owner_account on public.chef_families(owner_id);
create unique index chef_members_one_owner_account on public.chef_members(user_id) where role='owner';
create unique index chef_members_one_owner_family on public.chef_members(family_id) where role='owner';
create index chef_members_by_user on public.chef_members(user_id);
alter table public.chef_families add column name_version bigint not null default 1;
create table chef_private.multi_family_gate(singleton boolean primary key check(singleton),enabled boolean not null default false);
insert into chef_private.multi_family_gate values(true,false);
alter table chef_private.multi_family_gate enable row level security;
create table chef_private.family_aliases(
 family_id uuid not null,user_id uuid not null,alias text not null,version bigint generated always as identity,
 primary key(family_id,user_id),foreign key(family_id,user_id) references public.chef_members on delete cascade);
alter table chef_private.family_aliases enable row level security;
create policy own_alias on chef_private.family_aliases to authenticated using(user_id=auth.uid() and chef_private.is_member(family_id)) with check(user_id=auth.uid() and chef_private.is_member(family_id));
create table chef_private.family_create_receipts(user_id uuid not null references auth.users on delete cascade,request_id uuid not null,family_id uuid not null references public.chef_families on delete cascade,name text not null,primary key(user_id,request_id));
create table chef_private.family_join_receipts(token uuid primary key,user_id uuid not null,family_id uuid not null,foreign key(family_id,user_id) references public.chef_members on delete cascade);
alter table chef_private.family_create_receipts enable row level security;
alter table chef_private.family_join_receipts enable row level security;
revoke all on chef_private.multi_family_gate,chef_private.family_aliases,chef_private.family_create_receipts,chef_private.family_join_receipts from public,anon,authenticated;

create function chef_private.family_name_v2(p_name text) returns text language plpgsql immutable set search_path='' as $$
declare n text;
begin
 if p_name is null or p_name ~ '[[:cntrl:]]' then raise exception 'invalid family name' using errcode='22023'; end if;
 n:=regexp_replace(p_name,'^[[:space:]]+|[[:space:]]+$','','g');
 if char_length(n) not between 1 and 80 then raise exception 'invalid family name' using errcode='22023'; end if;
 return n;
end $$;
create function chef_private.family_account_lock_v2(u uuid) returns void language plpgsql set search_path='' as $$
begin
 if u is null then raise exception 'authentication required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('chef-family:'||u::text,0));
end $$;
create function chef_private.family_gate_v2(u uuid) returns void language plpgsql set search_path='' as $$
declare allowed boolean;
begin
 select enabled into allowed from chef_private.multi_family_gate where singleton for share;
 if not coalesce(allowed,false) and exists(select from public.chef_members where user_id=u)
 then raise exception 'additional memberships disabled' using errcode='55000'; end if;
end $$;
create function chef_private.family_single_v2(u uuid) returns uuid language plpgsql set search_path='' as $$
declare f uuid; n bigint;
begin
 perform chef_private.family_account_lock_v2(u);
 select count(*) into n from public.chef_members where user_id=u;
 if n>1 then raise exception 'client update required' using errcode='55000'; end if;
 select family_id into f from public.chef_members where user_id=u for key share;
 return f;
end $$;
create function chef_private.family_member_insert_v2() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform chef_private.family_account_lock_v2(new.user_id);
 if not exists(select from public.chef_members where family_id=new.family_id and user_id=new.user_id) then
 perform chef_private.family_gate_v2(new.user_id); end if;
 return new;
end $$;
create trigger chef_member_gate_v2 before insert on public.chef_members for each row execute function chef_private.family_member_insert_v2();
create function chef_private.family_owner_check_v2() returns trigger language plpgsql security definer set search_path='' as $$
declare f uuid; oldf uuid;
begin
 if tg_table_name='chef_families' then
 if tg_op<>'DELETE' then f:=new.id; end if;
 if tg_op<>'INSERT' then oldf:=old.id; end if;
 else
 if tg_op<>'DELETE' then f:=new.family_id; end if;
 if tg_op<>'INSERT' then oldf:=old.family_id; end if;
 end if;
 if exists(select from public.chef_families x where x.id in (f,oldf) and
 (not exists(select from public.chef_members m where m.family_id=x.id and m.user_id=x.owner_id and m.role='owner')
 or exists(select from public.chef_members m where m.family_id=x.id and m.role='owner' and m.user_id<>x.owner_id)))
 then raise exception 'family owner consistency' using errcode='23514'; end if;
 return null;
end $$;
create constraint trigger chef_family_owner_check after insert or update or delete on public.chef_families deferrable initially deferred for each row execute function chef_private.family_owner_check_v2();
create constraint trigger chef_member_owner_check after insert or update or delete on public.chef_members deferrable initially deferred for each row execute function chef_private.family_owner_check_v2();

create function public.chef_my_families_v2() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'name_version',f.name_version,'alias',a.alias,'alias_version',a.version,'role',m.role,'owner_id',f.owner_id,
 'owner_name',coalesce(nullif(left(btrim(u.raw_user_meta_data->>'display_name'),32),''),p.display_name,'Участник семьи'),
 'member_count',(select count(*) from public.chef_members x where x.family_id=f.id)) order by f.created_at,f.id),'[]'::jsonb)
 from public.chef_members m join public.chef_families f on f.id=m.family_id
 join auth.users u on u.id=f.owner_id left join public.chef_profiles p on p.user_id=f.owner_id
 left join chef_private.family_aliases a on a.family_id=m.family_id and a.user_id=m.user_id where m.user_id=auth.uid()
$$;
create function public.chef_create_family_v2(p_name text,p_request uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); f uuid; n text; old_name text;
begin
 perform chef_private.family_account_lock_v2(u);
 n:=chef_private.family_name_v2(p_name);
 if p_request is null then raise exception 'request required' using errcode='22023'; end if;
 select family_id,name into f,old_name from chef_private.family_create_receipts where user_id=u and request_id=p_request;
 if found then
 if n<>old_name then raise exception 'request conflict' using errcode='22023'; end if;
 return f; end if;
 if exists(select from public.chef_families where owner_id=u) then raise exception 'У вас уже есть своя семья' using errcode='23505'; end if;
 perform chef_private.family_gate_v2(u);
 insert into public.chef_families(name,owner_id) values(n,u) returning id into f;
 insert into public.chef_members(family_id,user_id,role) values(f,u,'owner');
 insert into chef_private.family_create_receipts values(u,p_request,f,n);
 return f;
end $$;
create or replace function public.chef_create_family(p_name text) returns uuid language plpgsql security definer set search_path='' as $$
begin
 if chef_private.family_single_v2(auth.uid()) is not null then raise exception 'already in a family' using errcode='55000'; end if;
 return public.chef_create_family_v2(p_name,gen_random_uuid());
end $$;
create function public.chef_rename_family_v2(p_family uuid,p_name text,p_version bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare f public.chef_families; n text;
begin
 if not chef_private.is_owner(p_family) then raise exception 'owner required' using errcode='42501'; end if;
 n:=chef_private.family_name_v2(p_name);
 select * into f from public.chef_families where id=p_family for update;
 if f.name_version is distinct from p_version then return jsonb_build_object('result','conflict','name',f.name,'name_version',f.name_version); end if;
 update public.chef_families set name=n,name_version=name_version+1 where id=p_family returning * into f;
 return jsonb_build_object('result','ok','name',f.name,'name_version',f.name_version);
end $$;
create function public.chef_set_family_alias_v2(p_family uuid,p_alias text,p_version bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a chef_private.family_aliases; n text; ver bigint;
begin
 perform chef_private.family_account_lock_v2(u);
 perform 1 from public.chef_members where family_id=p_family and user_id=u for key share;
 if not found then raise exception 'membership required' using errcode='42501'; end if;
 n:=chef_private.family_name_v2(p_alias);
 select * into a from chef_private.family_aliases where family_id=p_family and user_id=u;
 if a.version is distinct from p_version then return jsonb_build_object('result','conflict','alias',a.alias,'alias_version',a.version); end if;
 insert into chef_private.family_aliases(family_id,user_id,alias) values(p_family,u,n)
 on conflict(family_id,user_id) do update set alias=excluded.alias,version=excluded.version returning version into ver;
 return jsonb_build_object('result','ok','alias',n,'alias_version',ver);
end $$;
create function public.chef_reset_family_alias_v2(p_family uuid,p_version bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a chef_private.family_aliases;
begin
 perform chef_private.family_account_lock_v2(u);
 perform 1 from public.chef_members where family_id=p_family and user_id=u for key share;
 if not found then raise exception 'membership required' using errcode='42501'; end if;
 select * into a from chef_private.family_aliases where family_id=p_family and user_id=u;
 if a.version is distinct from p_version then return jsonb_build_object('result','conflict','alias',a.alias,'alias_version',a.version); end if;
 delete from chef_private.family_aliases where family_id=p_family and user_id=u;
 return jsonb_build_object('result','ok','alias',null,'alias_version',null);
end $$;
create function public.chef_pending_invites_v2() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('token',i.token,'name',f.name,'expires_at',i.expires_at) order by i.expires_at,i.token),'[]'::jsonb)
 from chef_private.invites i join public.chef_families f on f.id=i.family_id join auth.users u on u.id=auth.uid() and u.email_confirmed_at is not null and lower(u.email)=i.email
 where i.expires_at>now() and not chef_private.is_member(i.family_id)
$$;
create function public.chef_preview_invite_v2(p_token uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',f.name,'expires_at',i.expires_at,'already_member',chef_private.is_member(i.family_id))
 from chef_private.invites i join public.chef_families f on f.id=i.family_id join auth.users u on u.id=auth.uid() and u.email_confirmed_at is not null and lower(u.email)=i.email
 where i.token=p_token and i.expires_at>now()
$$;
create function public.chef_join_v2(p_token uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); f uuid; actual text; intended text;
begin
 perform chef_private.family_account_lock_v2(u);
 select lower(email) into actual from auth.users where id=u and email_confirmed_at is not null;
 if actual is null then raise exception 'invalid or expired invitation' using errcode='42501'; end if;
 select family_id into f from chef_private.family_join_receipts where token=p_token and user_id=u;
 if found then return f; end if;
 select family_id,email into f,intended from chef_private.invites where token=p_token and expires_at>now() for update;
 if f is null or actual<>intended then raise exception 'invalid or expired invitation' using errcode='42501'; end if;
 if not chef_private.is_member(f) then
 perform chef_private.family_gate_v2(u);
 insert into public.chef_members(family_id,user_id,role) values(f,u,'member');
 end if;
 insert into chef_private.family_join_receipts values(p_token,u,f);
 delete from chef_private.invites where token=p_token;
 return f;
end $$;
create or replace function public.chef_join(p_token uuid) returns uuid language plpgsql security definer set search_path='' as $$
begin
 if chef_private.family_single_v2(auth.uid()) is not null then raise exception 'client update required' using errcode='55000'; end if;
 return public.chef_join_v2(p_token);
end $$;
create function public.chef_leave_family_v2(p_family uuid) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r text;
begin
 perform chef_private.family_account_lock_v2(u);
 select role into r from public.chef_members where family_id=p_family and user_id=u for update;
 if r is null then raise exception 'membership required' using errcode='42501'; end if;
 if r='owner' then raise exception 'owner cannot leave without transfer' using errcode='42501'; end if;
 delete from public.chef_members where family_id=p_family and user_id=u and role='member';
end $$;
create or replace function public.chef_leave_family() returns void language plpgsql security definer set search_path='' as $$
declare f uuid;
begin
 f:=chef_private.family_single_v2(auth.uid());
 if f is not null then perform public.chef_leave_family_v2(f); end if;
end $$;
create function public.chef_people_v2(p_family uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not chef_private.is_member(p_family) then raise exception 'membership required' using errcode='42501'; end if;
 return jsonb_build_object('family',p_family,'people',coalesce((
 select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(left(btrim(u.raw_user_meta_data->>'display_name'),32),''),p.display_name,'Участник семьи')) order by m.user_id)
 from public.chef_members m join auth.users u on u.id=m.user_id left join public.chef_profiles p using(user_id)
 where m.family_id=p_family and m.user_id<>auth.uid()),'[]'::jsonb));
end $$;
create or replace function public.chef_people() returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare f uuid;
begin
 f:=chef_private.family_single_v2(auth.uid());
 if f is null then return null; end if;
 return public.chef_people_v2(f);
end $$;
create or replace function public.chef_remove_member(p_family uuid,p_user uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not chef_private.is_owner(p_family) then raise exception 'owner required' using errcode='42501'; end if;
 if p_user is null then return; end if;
 perform chef_private.family_account_lock_v2(p_user);
 delete from public.chef_members where family_id=p_family and user_id=p_user and role='member';
end $$;
create or replace function public.chef_invite(p_family uuid,p_email text) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
 if not chef_private.is_owner(p_family) then raise exception 'owner required' using errcode='42501'; end if;
 perform 1 from public.chef_families where id=p_family for update;
 delete from chef_private.invites where family_id=p_family and email=lower(btrim(p_email));
 insert into chef_private.invites(family_id,email) values(p_family,lower(btrim(p_email))) returning token into v;
 return v;
end $$;

create or replace function public.chef_send(p_family uuid,p_to uuid,p_kind text,p_id text,p_request uuid)
 returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); d chef_private.deliveries; result uuid;
begin
 if u is null or u=p_to or p_to is null or p_request is null then return 'membership'; end if;
 perform 1 from public.chef_members where family_id=p_family and user_id in (u,p_to)
 order by user_id for key share;
 if not found or not chef_private.is_member(p_family) or not exists(
 select from public.chef_members where family_id=p_family and user_id=p_to) then return 'membership'; end if;
 if p_kind='public' then
   if not exists(select from chef_private.catalog where id::text=p_id) then return 'missing'; end if;
 elsif not exists(select from chef_private.book where family_id=p_family and kind=p_kind and object_id=p_id)
 then return 'missing'; end if;
 insert into chef_private.deliveries(request_id,sender_id,recipient_id,family_id,kind,catalog_id,recipe_id,note_id)
 values(p_request,u,p_to,p_family,p_kind,case when p_kind='public' then p_id::int end,
 case when p_kind='recipe' then p_id::uuid end,case when p_kind='note' then p_id::uuid end)
 on conflict do nothing returning id into result;
 if result is not null then return 'sent'; end if;
 select * into d from chef_private.deliveries where sender_id=u and request_id=p_request;
 if not found then return 'busy'; end if;
 if d.family_id=p_family and d.recipient_id=p_to and d.kind=p_kind and coalesce(d.catalog_id::text,d.recipe_id::text,d.note_id::text)=p_id
 then return 'sent'; end if;
 return 'conflict';
exception when foreign_key_violation then return 'missing';
end $$;
create or replace function public.chef_inbox(p_delivery uuid default null) returns jsonb
 language sql stable security definer set search_path='' as $$
 select jsonb_build_object('delivery',d.id,'family',d.family_id,'family_name',f.name,'name',coalesce(nullif(left(btrim(u.raw_user_meta_data->>'display_name'),32),''),p.display_name,'Участник семьи'),
 'kind',d.kind,'id',coalesce(c.id::text,b.object_id),'title',coalesce(c.title,b.title),
 'body',case when d.id=p_delivery then b.body end)
 from chef_private.deliveries d join public.chef_families f on f.id=d.family_id join auth.users u on u.id=d.sender_id left join public.chef_profiles p on p.user_id=d.sender_id
 left join chef_private.catalog c on c.id=d.catalog_id
 left join chef_private.book b on b.family_id=d.family_id and b.kind=d.kind
 and b.object_id=coalesce(d.note_id,d.recipe_id)::text
 where d.recipient_id=auth.uid() and chef_private.is_member(d.family_id) and d.read_at is null and (p_delivery is null or d.id=p_delivery)
 and (c.id is not null or b.object_id is not null)
$$;
create function chef_private.workshop_submit_v2(p_family uuid,p_request uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); f uuid; v text; t text; ing text; prep text; det text; pic text; credit_name text; pub boolean; existing chef_private.workshop_submissions; new_id uuid;
begin
 if u is null or p_request is null or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>500000 then
   raise exception 'invalid submission' using errcode='22023';
 end if;
 if p_data->'editorial_consent' is distinct from 'true'::jsonb then raise exception 'editorial consent required' using errcode='22023'; end if;
 v:=p_data->>'visibility'; pub:=coalesce(p_data->'public_consent'='true'::jsonb,false);
 if v='family' and not pub then
   select family_id into f from public.chef_members where user_id=u and family_id=p_family for key share;
   if f is null then raise exception 'family membership required' using errcode='42501'; end if;
 elsif v='public' and pub and p_family is null then f:=null;
 else raise exception 'visibility consent required' using errcode='22023'; end if;
 t:=btrim(coalesce(p_data->>'title','')); ing:=btrim(coalesce(p_data->>'ingredients',''));
 prep:=btrim(coalesce(p_data->>'preparation',''));det:=btrim(coalesce(p_data->>'details',''));
 pic:=coalesce(p_data->>'photo','');credit_name:=btrim(coalesce(p_data->>'credit',''));
 if length(t) not between 1 and 200 or length(ing) not between 1 and 30000 or length(prep) not between 1 and 60000
 or length(det)>20000 or length(pic)>200000 or length(credit_name)>64
 or (pic<>'' and (pic !~ '^/9j/[A-Za-z0-9+/]*={0,2}$' or length(pic)%4<>0)) then
   raise exception 'invalid submission fields' using errcode='22023';
 end if;
 insert into chef_private.workshop_submissions(author_id,request_id,family_id,visibility,title,ingredients,preparation,details,photo,credit,editorial_consent,public_consent)
 values(u,p_request,f,v,t,ing,prep,det,pic,credit_name,true,pub)
 on conflict(author_id,request_id) do nothing returning id into new_id;
 if new_id is not null then return jsonb_build_object('id',new_id,'status','received'); end if;
 select * into existing from chef_private.workshop_submissions where author_id=u and request_id=p_request;
 if existing.family_id is not distinct from f and existing.visibility=v and existing.title=t and existing.ingredients=ing
 and existing.preparation=prep and existing.details=det and existing.photo=pic and existing.credit=credit_name and existing.public_consent=pub then
   return jsonb_build_object('id',existing.id,'status',existing.status);
 end if;
 raise exception 'request already used' using errcode='22023';
end $$;
create function chef_private.personal_submit_v2(p_family uuid,p_source uuid,p_request uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); f uuid; v text; t text; ing text; prep text; det text; pic text; credit_name text; pub boolean; existing chef_private.workshop_submissions; new_id uuid;
begin
 if u is null or p_source is null or p_request is null or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>500000 then
   raise exception 'invalid submission' using errcode='22023';
 end if;
 perform chef_private.personal_lock(u,p_source);
 if p_data->'editorial_consent' is distinct from 'true'::jsonb then raise exception 'editorial consent required' using errcode='22023'; end if;
 v:=p_data->>'visibility'; pub:=coalesce(p_data->'public_consent'='true'::jsonb,false);
 if v='family' and not pub then
   select family_id into f from public.chef_members where user_id=u and family_id=p_family for key share;
   if f is null then raise exception 'family membership required' using errcode='42501'; end if;
 elsif v='public' and pub and p_family is null then f:=null;
 else raise exception 'visibility consent required' using errcode='22023'; end if;
 t:=btrim(coalesce(p_data->>'title','')); ing:=btrim(coalesce(p_data->>'ingredients',''));
 prep:=btrim(coalesce(p_data->>'preparation',''));det:=btrim(coalesce(p_data->>'details',''));
 pic:=coalesce(p_data->>'photo','');credit_name:=btrim(coalesce(p_data->>'credit',''));
 if length(t) not between 1 and 200 or length(ing) not between 1 and 30000 or length(prep) not between 1 and 60000
 or length(det)>20000 or length(pic)>200000 or length(credit_name)>64
 or (pic<>'' and (pic !~ '^/9j/[A-Za-z0-9+/]*={0,2}$' or length(pic)%4<>0)) then
   raise exception 'invalid submission fields' using errcode='22023';
 end if;
 -- A closed source allows only a retry of an already-linked request.
 if exists(select 1 from chef_private.personal_withdrawals where author_id=u and source_uuid=p_source)
 and not exists(select 1 from chef_private.workshop_submissions where author_id=u and request_id=p_request and source_uuid=p_source) then
   raise exception 'personal source closed' using errcode='55000';
 end if;
 insert into chef_private.workshop_submissions(author_id,request_id,source_uuid,family_id,visibility,title,ingredients,preparation,details,photo,credit,editorial_consent,public_consent)
 values(u,p_request,p_source,f,v,t,ing,prep,det,pic,credit_name,true,pub)
 on conflict(author_id,request_id) do nothing returning id into new_id;
 if new_id is not null then return jsonb_build_object('id',new_id,'status','received'); end if;
 select * into existing from chef_private.workshop_submissions where author_id=u and request_id=p_request;
 if existing.source_uuid=p_source and existing.family_id is not distinct from f and existing.visibility=v and existing.title=t and existing.ingredients=ing
 and existing.preparation=prep and existing.details=det and existing.photo=pic and existing.credit=credit_name and existing.public_consent=pub then
   return jsonb_build_object('id',existing.id,'status',existing.status);
 end if;
 raise exception 'request already used' using errcode='22023';
end $$;
create or replace function chef_private.workshop_mine(p_id uuid default null,p_offset int default 0) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('active',(select count(*) from chef_private.workshop_submissions s where s.author_id=auth.uid() and (s.visibility='public' or chef_private.is_member(s.family_id)) and s.status in ('received','review','needs_info')),
 'items',coalesce((select jsonb_agg(x.item order by x.created_at desc,x.id) from (
 select s.id,s.created_at,jsonb_build_object('id',s.id,'title',s.title,'status',s.status,'visibility',s.visibility,'created_at',s.created_at,'editor_message',s.editor_message,
 'ingredients',case when p_id is not null then s.ingredients end,
 'preparation',case when p_id is not null then s.preparation end,
 'details',case when p_id is not null then s.details end,
 'photo',case when p_id is not null then s.photo end,
 'credit',case when p_id is not null then s.credit end) item
 from chef_private.workshop_submissions s where s.author_id=auth.uid() and (s.visibility='public' or chef_private.is_member(s.family_id)) and (p_id is null or s.id=p_id)
 order by s.created_at desc,s.id limit 50 offset greatest(coalesce(p_offset,0),0)
 ) x),'[]'::jsonb))
$$;
create or replace function chef_private.workshop_submit(p_request uuid,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare f uuid;
begin
 if p_data->>'visibility'='family' then f:=chef_private.family_single_v2(auth.uid()); end if;
 return chef_private.workshop_submit_v2(f,p_request,p_data);
end $$;
create or replace function chef_private.personal_submit(p_source uuid,p_request uuid,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare f uuid;
begin
 if p_data->>'visibility'='family' then f:=chef_private.family_single_v2(auth.uid()); end if;
 return chef_private.personal_submit_v2(f,p_source,p_request,p_data);
end $$;
create function public.chef_workshop_submit_v2(p_family uuid,p_request uuid,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select chef_private.workshop_submit_v2(p_family,p_request,p_data)
$$;
create function public.chef_workshop_personal_submit_v2(p_family uuid,p_source uuid,p_request uuid,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select chef_private.personal_submit_v2(p_family,p_source,p_request,p_data)
$$;
-- All new helpers private by default. Only the two authenticated invoker wrappers need direct execution.
revoke all on function chef_private.family_name_v2(text),chef_private.family_account_lock_v2(uuid),chef_private.family_gate_v2(uuid),chef_private.family_single_v2(uuid),chef_private.family_member_insert_v2(),chef_private.family_owner_check_v2(),chef_private.workshop_submit_v2(uuid,uuid,jsonb),chef_private.personal_submit_v2(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function chef_private.workshop_submit_v2(uuid,uuid,jsonb),chef_private.personal_submit_v2(uuid,uuid,uuid,jsonb) to authenticated;
revoke all on function public.chef_my_families_v2(),public.chef_create_family_v2(text,uuid),public.chef_rename_family_v2(uuid,text,bigint),public.chef_set_family_alias_v2(uuid,text,bigint),public.chef_reset_family_alias_v2(uuid,bigint),public.chef_pending_invites_v2(),public.chef_preview_invite_v2(uuid),public.chef_join_v2(uuid),public.chef_leave_family_v2(uuid),public.chef_people_v2(uuid),public.chef_workshop_submit_v2(uuid,uuid,jsonb),public.chef_workshop_personal_submit_v2(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.chef_my_families_v2(),public.chef_create_family_v2(text,uuid),public.chef_rename_family_v2(uuid,text,bigint),public.chef_set_family_alias_v2(uuid,text,bigint),public.chef_reset_family_alias_v2(uuid,bigint),public.chef_pending_invites_v2(),public.chef_preview_invite_v2(uuid),public.chef_join_v2(uuid),public.chef_leave_family_v2(uuid),public.chef_people_v2(uuid),public.chef_workshop_submit_v2(uuid,uuid,jsonb),public.chef_workshop_personal_submit_v2(uuid,uuid,uuid,jsonb) to authenticated;
-- Last operation: only after replacements and integrity constraints are ready.
alter table public.chef_members drop constraint chef_members_user_id_key;
commit;
