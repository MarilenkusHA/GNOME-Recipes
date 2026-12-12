-- Author-filtered family catalog, metadata only, no publication or data writes.
set local lock_timeout='3s';
set local statement_timeout='30s';
create function chef_private.member_recipes(p_family uuid,p_member uuid,p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not chef_private.is_member(p_family)
 or not exists(select 1 from public.chef_members m where m.family_id=p_family and m.user_id=p_member) then
  raise exception 'family membership required' using errcode='42501';
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'kind',x.kind,'title',x.title,'category',x.category,'created_at',x.created_at)
  order by x.created_at desc,x.kind,x.id) from (
  select r.submission_id id,'family'::text kind,r.recipe->>'title' title,r.recipe->>'category' category,r.published_at created_at
  from chef_private.workshop_family_results r join chef_private.workshop_submissions s on s.id=r.submission_id
  where r.family_id=p_family and s.family_id=p_family and s.author_id=p_member and s.status='published' and s.visibility='family'
  union all
  select r.id,'shared'::text,r.title,left(r.recipe->>'category',100),r.created_at
  from public.chef_shared_recipes r where r.family_id=p_family and r.author_id=p_member
  and jsonb_typeof(r.recipe->'sourceMarkdown')='string' and length(btrim(r.recipe->>'sourceMarkdown'))>0
  order by created_at desc,kind,id limit 40 offset greatest(coalesce(p_offset,0),0)
 ) x),'[]'::jsonb);
end $$;
create function public.chef_member_recipes(p_family uuid,p_member uuid,p_offset int default 0) returns jsonb
language sql stable security invoker set search_path='' as $$select chef_private.member_recipes(p_family,p_member,p_offset)$$;
revoke all on function chef_private.member_recipes(uuid,uuid,int),public.chef_member_recipes(uuid,uuid,int) from public,anon,authenticated;
grant execute on function chef_private.member_recipes(uuid,uuid,int),public.chef_member_recipes(uuid,uuid,int) to authenticated;
notify pgrst,'reload schema';
