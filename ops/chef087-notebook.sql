-- Additive family notebook API. Existing free-text notes and deliveries remain valid.
-- Production installation requires isolated test success and approval.
set local lock_timeout='3s';
set local statement_timeout='30s';
alter table chef_private.notes
 add column ingredients text check(length(ingredients)<=30000),
 add column preparation text check(length(preparation)<=30000),
 add column photo text not null default '' check(length(photo)<=200000),
 add column updated_at timestamptz;
create function chef_private.notebook_rows(p_family uuid)
 returns table(id uuid,kind text,title text,body text,ingredients text,preparation text,photo text,author_name text,mine boolean,created_at timestamptz,updated_at timestamptz)
 language sql stable security definer set search_path='' as $$
 select n.id,'note',n.title,n.body,n.ingredients,n.preparation,n.photo,
 coalesce(nullif(left(btrim(u.raw_user_meta_data->>'display_name'),32),''),p.display_name,'Участник семьи'),
 n.author_id=auth.uid(),n.created_at,coalesce(n.updated_at,n.created_at)
 from chef_private.notes n join auth.users u on u.id=n.author_id left join public.chef_profiles p on p.user_id=n.author_id
 where n.family_id=p_family and chef_private.is_member(p_family)
 union all
 select r.id,'recipe',r.title,r.recipe->>'sourceMarkdown',null::text,null::text,
 case when length(coalesce(r.recipe->>'userPhoto',''))<=200000 then coalesce(r.recipe->>'userPhoto','') else '' end,
 coalesce(nullif(left(btrim(u.raw_user_meta_data->>'display_name'),32),''),p.display_name,'Участник семьи'),
 r.author_id=auth.uid(),r.created_at,r.created_at
 from public.chef_shared_recipes r join auth.users u on u.id=r.author_id left join public.chef_profiles p on p.user_id=r.author_id
 where r.family_id=p_family and chef_private.is_member(p_family)
 and jsonb_typeof(r.recipe->'sourceMarkdown')='string' and length(btrim(r.recipe->>'sourceMarkdown'))>0
$$;
revoke all on function chef_private.notebook_rows(uuid) from public,anon,authenticated;
create function chef_private.notebook_page(p_family uuid,p_index int default 0,p_id uuid default null,p_kind text default null)
 returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not chef_private.is_member(p_family) then raise exception 'family membership required' using errcode='42501'; end if;
 if p_id is not null and (p_kind is null or p_kind not in ('note','recipe')) then raise exception 'invalid kind' using errcode='22023'; end if;
 with rows as materialized (
  select r.*,row_number() over(order by created_at desc,kind,id)-1 as pos from chef_private.notebook_rows(p_family) r
 ), size as (select count(*) total from rows), chosen as (
  select r.* from rows r cross join size s
  where (p_id is not null and r.id=p_id and r.kind=p_kind)
   or (p_id is null and r.pos=least(greatest(coalesce(p_index,0),0),greatest(s.total-1,0))) limit 1
 )
 select jsonb_build_object('total',(select total from size),'index',coalesce((select pos from chosen),0),
 'item',(select to_jsonb(c)-'pos' from chosen c)) into result;
 return result;
end $$;
create function chef_private.notebook_contents(p_family uuid,p_search text default '',p_offset int default 0)
 returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; term text:=left(lower(btrim(coalesce(p_search,''))),200);
begin
 if auth.uid() is null or not chef_private.is_member(p_family) then raise exception 'family membership required' using errcode='42501'; end if;
 with matches as materialized (
  select id,kind,title,author_name,created_at from chef_private.notebook_rows(p_family)
  where term='' or strpos(lower(title),term)>0 or strpos(lower(body),term)>0
 ), page as (select * from matches order by created_at desc,kind,id limit 40 offset greatest(coalesce(p_offset,0),0))
 select jsonb_build_object('total',(select count(*) from matches),'items',
 coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc,p.kind,p.id) from page p),'[]'::jsonb)) into result;
 return result;
end $$;
create function chef_private.notebook_save(p_family uuid,p_id uuid,p_expected_updated timestamptz,p_title text,p_ingredients text,p_preparation text,p_photo text)
 returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); t text:=btrim(coalesce(p_title,'')); ing text:=btrim(coalesce(p_ingredients,''));
 prep text:=btrim(coalesce(p_preparation,'')); pic text:=coalesce(p_photo,''); note_body text;
begin
 if u is null or p_id is null then raise exception 'invalid note identity' using errcode='22023'; end if;
 perform 1 from public.chef_members where family_id=p_family and user_id=u for key share;
 if not found then raise exception 'family membership required' using errcode='42501'; end if;
 note_body:=case when ing<>'' then 'Ингредиенты: '||ing||E'\n\n' else '' end||'Приготовление: '||prep;
 if length(t) not between 1 and 200 or length(prep)=0 or length(note_body)>30000 or length(pic)>200000
 or (pic<>'' and (pic !~ '^/9j/[A-Za-z0-9+/]*={0,2}$' or length(pic)%4<>0)) then raise exception 'invalid notebook fields' using errcode='22023'; end if;
 if p_expected_updated is null then
  insert into chef_private.notes(id,family_id,author_id,title,body,ingredients,preparation,photo,updated_at)
  values(p_id,p_family,u,t,note_body,ing,prep,pic,clock_timestamp()) on conflict(id) do nothing;
  if found then return true; end if;
  return exists(select 1 from chef_private.notes where id=p_id and family_id=p_family and author_id=u and title=t and body=note_body and photo=pic);
 end if;
 update chef_private.notes set title=t,body=note_body,ingredients=ing,preparation=prep,photo=pic,updated_at=clock_timestamp()
 where id=p_id and family_id=p_family and author_id=u and coalesce(updated_at,created_at)=p_expected_updated;
 return found;
end $$;
-- Preserve original own-notes RPC signature and scope. Extra fields only for a single authorized entry.
create or replace function chef_private.own_notes(p_family uuid,p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'kind','note','title',n.title,
 'body',case when p_id is not null then n.body end,
 'ingredients',case when p_id is not null then n.ingredients end,
 'preparation',case when p_id is not null then n.preparation end,
 'photo',case when p_id is not null then n.photo end,
 'updated_at',case when p_id is not null then coalesce(n.updated_at,n.created_at) end,
 'created_at',n.created_at) order by n.created_at desc,n.id),'[]'::jsonb)
 from chef_private.notes n
 where n.family_id=p_family and n.author_id=auth.uid()
 and chef_private.is_member(p_family) and (p_id is null or n.id=p_id)
$$;
create function public.chef_notebook_page(p_family uuid,p_index int default 0,p_id uuid default null,p_kind text default null) returns jsonb
 language sql stable security invoker set search_path='' as $$select chef_private.notebook_page(p_family,p_index,p_id,p_kind)$$;
create function public.chef_notebook_contents(p_family uuid,p_search text default '',p_offset int default 0) returns jsonb
 language sql stable security invoker set search_path='' as $$select chef_private.notebook_contents(p_family,p_search,p_offset)$$;
create function public.chef_notebook_save(p_family uuid,p_id uuid,p_expected_updated timestamptz,p_title text,p_ingredients text,p_preparation text,p_photo text) returns boolean
 language sql security invoker set search_path='' as $$select chef_private.notebook_save(p_family,p_id,p_expected_updated,p_title,p_ingredients,p_preparation,p_photo)$$;
revoke all on function chef_private.notebook_page(uuid,int,uuid,text),chef_private.notebook_contents(uuid,text,int),chef_private.notebook_save(uuid,uuid,timestamptz,text,text,text,text),
 public.chef_notebook_page(uuid,int,uuid,text),public.chef_notebook_contents(uuid,text,int),public.chef_notebook_save(uuid,uuid,timestamptz,text,text,text,text) from public,anon,authenticated;
grant execute on function chef_private.notebook_page(uuid,int,uuid,text),chef_private.notebook_contents(uuid,text,int),chef_private.notebook_save(uuid,uuid,timestamptz,text,text,text,text),
 public.chef_notebook_page(uuid,int,uuid,text),public.chef_notebook_contents(uuid,text,int),public.chef_notebook_save(uuid,uuid,timestamptz,text,text,text,text) to authenticated;
notify pgrst,'reload schema';
