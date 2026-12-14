-- Disposable PostgreSQL only. No Supabase credentials or production data.
create role anon nologin;
create role authenticated nologin;
create schema auth;
grant usage on schema auth to anon,authenticated;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb not null default '{}'::jsonb);
create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users on delete cascade);
create function auth.uid() returns uuid language sql stable set search_path='' as $$select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
create function auth.jwt() returns jsonb language sql stable set search_path='' as $$select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)$$;
create schema test;
grant usage on schema test to authenticated;
create function test.uid(s text) returns uuid language sql immutable as $$select md5(s)::uuid$$;
create function test.actor(s text) returns text language sql as $$select set_config('request.jwt.claim.sub',test.uid(s)::text,false)$$;
create function test.ok(v boolean,description text) returns void language plpgsql as $$
begin if v is distinct from true then raise exception 'FAIL: %',description; end if; raise notice 'PASS: %',description; end $$;
create function test.err(q text,c text) returns void language plpgsql as $$
begin
 begin execute q; exception when others then if sqlstate=c then return; else raise; end if; end;
 raise exception 'expected SQLSTATE %, query succeeded',c;
end $$;
create table test.saved(name text primary key,id uuid,version bigint);
grant select,insert,update on test.saved to authenticated;
create function test.id(n text) returns uuid language sql stable as $$select id from test.saved where name=n$$;
create function test.ver(n text) returns bigint language sql stable as $$select version from test.saved where name=n$$;
create function test.data() returns jsonb language sql immutable as $$
select '{"visibility":"family","editorial_consent":true,"public_consent":false,"title":"Test","ingredients":"Flour","preparation":"Mix"}'::jsonb
$$;
insert into auth.users(id,email,email_confirmed_at) select test.uid(x),x||'@example.invalid',now()
from unnest(array['a','b','c','both','onlya','onlyb','outsider','race','retry','invite-race','unconfirmed','gate-user','backup-user']) x;
update auth.users set email_confirmed_at=null where id=test.uid('unconfirmed');
create role chef_test_authenticator noinherit login password 'local-test-only';
grant anon,authenticated to chef_test_authenticator;
