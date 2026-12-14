-- Emergency disable is forward-only. Preserve every existing membership.
update chef_private.multi_family_gate set enabled=false where singleton;
set role authenticated;
select test.actor('a');
select test.ok(jsonb_array_length(public.chef_my_families_v2())=2,'disable preserves both memberships');
select test.actor('c');
insert into test.saved(name,id) values('C-a-disabled',public.chef_invite(test.id('C'),'a@example.invalid'));
select test.actor('a');
select test.err('select public.chef_join_v2(test.id(''C-a-disabled''))','55000');
select test.ok(public.chef_book(test.id('B'),null,null)<>'[]'::jsonb,'existing scoped access survives disable');
select test.actor('gate-user');
select test.ok(public.chef_join_v2(test.id('B-gate'))=test.id('B'),'first membership still supported when disabled');
reset role;
