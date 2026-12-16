update chef_private.multi_family_gate set enabled=true where singleton;
insert into auth.users(id,email,email_confirmed_at) select test.uid('tz18-'||name),'tz18-'||name||'@example.invalid',now() from unnest(array['a','b','outsider']) name;
insert into auth.sessions(id,user_id)
select test.uid('session-'||suffix||'-'||name),test.uid('tz18-'||name)
from unnest(array['a','b','outsider']) name cross join unnest(array['first','second']) suffix;
select test.actor('tz18-a');
insert into test.saved(name,id) values('18a',public.chef_create_family_v2('Семья QA',test.uid('18-create-a')));
select test.actor('tz18-b');
insert into test.saved(name,id) values('18b',public.chef_create_family_v2('Семья QA',test.uid('18-create-b')));
insert into public.chef_members(family_id,user_id,role) values
(test.id('18a'),test.uid('tz18-b'),'member'),(test.id('18b'),test.uid('tz18-a'),'member');
