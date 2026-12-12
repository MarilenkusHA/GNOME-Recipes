-- Additive profile notes API. Apply only after isolated tests and rollout approval.
-- No data is deleted by installing this package.
set local lock_timeout='3s';
set local statement_timeout='30s';
create function chef_private.own_notes(p_family uuid,p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'kind','note','title',n.title,
 'body',case when p_id is not null then n.body end) order by n.created_at desc,n.id),'[]'::jsonb)
 from chef_private.notes n
 where n.family_id=p_family and n.author_id=auth.uid()
 and chef_private.is_member(p_family) and (p_id is null or n.id=p_id)
$$;
create function chef_private.delete_own_note(p_family uuid,p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_id is null then return false; end if;
 perform 1 from public.chef_members where family_id=p_family and user_id=auth.uid() for key share;
 if not found then return false; end if;
 delete from chef_private.notes where family_id=p_family and id=p_id and author_id=auth.uid();
 return found;
end $$;
create function public.chef_own_notes(p_family uuid,p_id uuid default null) returns jsonb
language sql stable security invoker set search_path='' as $$
 select chef_private.own_notes(p_family,p_id)
$$;
create function public.chef_delete_own_note(p_family uuid,p_id uuid) returns boolean
language sql security invoker set search_path='' as $$
 select chef_private.delete_own_note(p_family,p_id)
$$;
revoke all on function chef_private.own_notes(uuid,uuid),chef_private.delete_own_note(uuid,uuid),
 public.chef_own_notes(uuid,uuid),public.chef_delete_own_note(uuid,uuid) from public,anon,authenticated;
grant execute on function chef_private.own_notes(uuid,uuid),chef_private.delete_own_note(uuid,uuid),
 public.chef_own_notes(uuid,uuid),public.chef_delete_own_note(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
