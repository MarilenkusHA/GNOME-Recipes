-- Synthetic isolated database, never run on production.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema chef_private;
grant usage on schema auth,chef_private to authenticated;
grant usage on schema auth to anon;
create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable set search_path='' as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create table public.chef_families(id uuid primary key);
create table public.chef_members(user_id uuid primary key references auth.users,family_id uuid not null references public.chef_families);
create function chef_private.is_member(p_family uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.chef_members where user_id=auth.uid() and family_id=p_family)
$$;
create schema test;
grant usage on schema test to authenticated;
create function test.uid(s text) returns uuid language sql immutable as $$select md5(s)::uuid$$;
create function test.actor(s text) returns text language sql as $$select set_config('request.jwt.claim.sub',test.uid(s)::text,false)$$;
create function test.ok(v boolean,description text) returns void language plpgsql as $$
begin if v is distinct from true then raise exception 'FAIL: %',description; end if; raise notice 'PASS: %',description; end $$;
create function test.data(v text default 'public') returns jsonb language sql immutable as $$
 select jsonb_build_object('title','Same synthetic title','ingredients','Flour 100g','preparation','Mix',
 'visibility',v,'editorial_consent',true,'public_consent',v='public')
$$;
create function test.package() returns jsonb language sql immutable as $$
 select jsonb_build_object('recipe',jsonb_build_object('title','Synthetic','category','Test','minutes',10,
 'portions',2,'difficulty','easy','tip','','ingredients',jsonb_build_array(jsonb_build_object('name','Flour','quantity','100g')),
 'steps',jsonb_build_array(jsonb_build_object('title','Mix','text','Mix flour','timers','[]'::jsonb))),
 'media',jsonb_build_object('cover',img,'ingredients',img,'step-1',img))
 from (select encode(decode('ffd8ff0000000000000000000000ffd9','hex'),'base64') img) x
$$;
create table test.saved(name text primary key,id uuid,version jsonb,receipt jsonb,stamp timestamptz);
grant select,insert,update on test.saved to authenticated;
create function test.sub(n text) returns uuid language sql stable as $$select id from test.saved where name=n$$;
create function test.version(n text) returns jsonb language sql stable as $$select version from test.saved where name=n$$;
insert into auth.users(id) select test.uid(x) from unnest(array['a','b','editor']) x;
insert into public.chef_families values(test.uid('family'));
insert into public.chef_members values(test.uid('a'),test.uid('family')),(test.uid('b'),test.uid('family'));
