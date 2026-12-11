begin;
-- Only the family owner can retrieve the roster, including verified account email.
-- Never return invitation tokens, private backups, or unrelated accounts.
create function public.chef_admin_roster(p_family uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not chef_private.is_owner(p_family) then
   raise exception 'owner required' using errcode='42501';
 end if;
 return jsonb_build_object(
   'members', coalesce((
     select jsonb_agg(jsonb_build_object('user_id',m.user_id,'role',m.role,
       'display_name',coalesce(p.display_name,nullif(btrim(u.raw_user_meta_data->>'display_name'),'')),
       'email',u.email) order by (m.role='owner') desc,u.email)
     from public.chef_members m join auth.users u on u.id=m.user_id
     left join public.chef_profiles p on p.user_id=m.user_id
     where m.family_id=p_family
   ),'[]'::jsonb),
   'invites',coalesce((
     select jsonb_agg(jsonb_build_object('email',i.email,'expires_at',i.expires_at) order by i.expires_at)
     from chef_private.invites i where i.family_id=p_family and i.expires_at>now()
   ),'[]'::jsonb)
 );
end; $$;
revoke all on function public.chef_admin_roster(uuid) from public,anon,authenticated;
grant execute on function public.chef_admin_roster(uuid) to authenticated;
commit;
