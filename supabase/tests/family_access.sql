-- Run on a disposable migrated Supabase database as postgres, never production.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('10000000-0000-0000-0000-000000000001','owner@example.invalid',now()),
 ('10000000-0000-0000-0000-000000000002','member@example.invalid',now()),
 ('10000000-0000-0000-0000-000000000003','outsider@example.invalid',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
select set_config('chef.test.family',public.chef_create_family('test')::text,true);
select set_config('chef.test.invite',public.chef_invite(current_setting('chef.test.family')::uuid,'member@example.invalid')::text,true);
insert into public.chef_backups(schema_version,payload) values(1,'{"private":"owner"}');
insert into public.chef_shared_recipes(family_id,title,recipe) values(current_setting('chef.test.family')::uuid,'test','{}');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
do $$ begin
 if exists(select 1 from public.chef_backups) or exists(select 1 from public.chef_shared_recipes) then raise exception 'outsider data leak'; end if;
 begin perform public.chef_join(current_setting('chef.test.invite')::uuid); raise exception 'wrong email accepted'; exception when others then if sqlerrm<>'invalid or expired invitation' then raise; end if; end;
 begin insert into public.chef_backups(user_id,schema_version,payload) values('10000000-0000-0000-0000-000000000001',1,'{}'); raise exception 'forged backup accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
select public.chef_join(current_setting('chef.test.invite')::uuid);
do $$ begin
 if exists(select 1 from public.chef_backups) then raise exception 'family backup leak'; end if;
 if not exists(select 1 from public.chef_shared_recipes) then raise exception 'family recipe inaccessible'; end if;
 begin perform public.chef_invite(current_setting('chef.test.family')::uuid,'other@example.invalid'); raise exception 'member invited'; exception when others then if sqlerrm<>'owner required' then raise; end if; end;
end $$;
select public.chef_leave_family();
do $$ begin if exists(select 1 from public.chef_shared_recipes) then raise exception 'former member can read'; end if; end $$;
rollback;
