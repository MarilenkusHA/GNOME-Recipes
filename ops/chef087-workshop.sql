-- Additive workshop intake. No publication or changes to existing recipe data.
-- Apply only after isolated REST tests and explicit production approval.
set local lock_timeout='3s';
set local statement_timeout='30s';
create table chef_private.workshop_editors(
 user_id uuid primary key references auth.users on delete cascade
);
create table chef_private.workshop_submissions(
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references auth.users on delete cascade,
 request_id uuid not null,
 family_id uuid references public.chef_families on delete cascade,
 visibility text not null check(visibility in ('family','public')),
 title text not null check(length(btrim(title)) between 1 and 200),
 ingredients text not null check(length(btrim(ingredients)) between 1 and 30000),
 preparation text not null check(length(btrim(preparation)) between 1 and 60000),
 details text not null default '' check(length(details)<=20000),
 photo text not null default '' check(length(photo)<=200000),
 credit text not null default '' check(length(credit)<=64),
 editorial_consent boolean not null check(editorial_consent),
 public_consent boolean not null,
 status text not null default 'received' check(status in ('received','review','needs_info','rejected','withdrawn','published')),
 editor_message text not null default '' check(length(editor_message)<=10000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(author_id,request_id),
 check((visibility='family' and family_id is not null and not public_consent)
    or (visibility='public' and family_id is null and public_consent))
);
create index chef_workshop_author on chef_private.workshop_submissions(author_id,created_at desc);
create index chef_workshop_status on chef_private.workshop_submissions(status,created_at);
alter table chef_private.workshop_editors enable row level security;
alter table chef_private.workshop_submissions enable row level security;
revoke all on chef_private.workshop_editors,chef_private.workshop_submissions from public,anon,authenticated;
create function chef_private.workshop_submit(p_request uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); f uuid; v text; t text; ing text; prep text; det text; pic text; credit_name text; pub boolean; existing chef_private.workshop_submissions; new_id uuid;
begin
 if u is null or p_request is null or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>500000 then
   raise exception 'invalid submission' using errcode='22023';
 end if;
 if p_data->'editorial_consent' is distinct from 'true'::jsonb then raise exception 'editorial consent required' using errcode='22023'; end if;
 v:=p_data->>'visibility'; pub:=coalesce(p_data->'public_consent'='true'::jsonb,false);
 if v='family' and not pub then
   select family_id into f from public.chef_members where user_id=u for key share;
   if f is null then raise exception 'family membership required' using errcode='42501'; end if;
 elsif v='public' and pub then f:=null;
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
create function chef_private.workshop_mine(p_id uuid default null,p_offset int default 0) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('active',(select count(*) from chef_private.workshop_submissions s where s.author_id=auth.uid() and s.status in ('received','review','needs_info')),
 'items',coalesce((select jsonb_agg(x.item order by x.created_at desc,x.id) from (
 select s.id,s.created_at,jsonb_build_object('id',s.id,'title',s.title,'status',s.status,'visibility',s.visibility,'created_at',s.created_at,'editor_message',s.editor_message,
 'ingredients',case when p_id is not null then s.ingredients end,
 'preparation',case when p_id is not null then s.preparation end,
 'details',case when p_id is not null then s.details end,
 'photo',case when p_id is not null then s.photo end,
 'credit',case when p_id is not null then s.credit end) item
 from chef_private.workshop_submissions s where s.author_id=auth.uid() and (p_id is null or s.id=p_id)
 order by s.created_at desc,s.id limit 50 offset greatest(coalesce(p_offset,0),0)
 ) x),'[]'::jsonb))
$$;
create function chef_private.workshop_queue(p_id uuid default null,p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from chef_private.workshop_editors where user_id=auth.uid()) then
   raise exception 'editor access required' using errcode='42501';
 end if;
 return coalesce((select jsonb_agg(x.item order by x.created_at,x.id) from (
 select s.id,s.created_at,jsonb_build_object('id',s.id,'title',s.title,'status',s.status,'visibility',s.visibility,'created_at',s.created_at,
 'editor_message',s.editor_message,'ingredients',case when p_id is not null then s.ingredients end,
 'preparation',case when p_id is not null then s.preparation end,'details',case when p_id is not null then s.details end,
 'photo',case when p_id is not null then s.photo end,'credit',case when p_id is not null then s.credit end) item
 from chef_private.workshop_submissions s where (p_id is null and s.status in ('received','review','needs_info') or s.id=p_id)
 and (s.visibility='public' or exists(select 1 from public.chef_members m where m.family_id=s.family_id and m.user_id=s.author_id))
 order by s.created_at,s.id limit 50 offset greatest(coalesce(p_offset,0),0)
 ) x),'[]'::jsonb);
end $$;
create function chef_private.workshop_review(p_id uuid,p_status text,p_message text default '') returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from chef_private.workshop_editors where user_id=auth.uid()) then
   raise exception 'editor access required' using errcode='42501';
 end if;
 if p_status is null or p_status not in ('review','needs_info','rejected') or length(coalesce(p_message,''))>10000
 or (p_status='needs_info' and length(btrim(coalesce(p_message,'')))=0) then
   raise exception 'invalid status' using errcode='22023';
 end if;
 update chef_private.workshop_submissions s set status=p_status,editor_message=coalesce(p_message,''),updated_at=now()
 where s.id=p_id and s.status in ('received','review','needs_info')
 and (s.visibility='public' or exists(select 1 from public.chef_members m where m.family_id=s.family_id and m.user_id=s.author_id));
 return found;
end $$;
create function public.chef_workshop_submit(p_request uuid,p_data jsonb) returns jsonb
language sql security invoker set search_path='' as $$select chef_private.workshop_submit(p_request,p_data)$$;
create function public.chef_workshop_mine(p_id uuid default null,p_offset int default 0) returns jsonb
language sql stable security invoker set search_path='' as $$select chef_private.workshop_mine(p_id,p_offset)$$;
create function public.chef_workshop_queue(p_id uuid default null,p_offset int default 0) returns jsonb
language sql stable security invoker set search_path='' as $$select chef_private.workshop_queue(p_id,p_offset)$$;
create function public.chef_workshop_review(p_id uuid,p_status text,p_message text default '') returns boolean
language sql security invoker set search_path='' as $$select chef_private.workshop_review(p_id,p_status,p_message)$$;
revoke all on function chef_private.workshop_submit(uuid,jsonb),chef_private.workshop_mine(uuid,int),chef_private.workshop_queue(uuid,int),chef_private.workshop_review(uuid,text,text),
 public.chef_workshop_submit(uuid,jsonb),public.chef_workshop_mine(uuid,int),public.chef_workshop_queue(uuid,int),public.chef_workshop_review(uuid,text,text) from public,anon,authenticated;
grant execute on function chef_private.workshop_submit(uuid,jsonb),chef_private.workshop_mine(uuid,int),chef_private.workshop_queue(uuid,int),chef_private.workshop_review(uuid,text,text),
 public.chef_workshop_submit(uuid,jsonb),public.chef_workshop_mine(uuid,int),public.chef_workshop_queue(uuid,int),public.chef_workshop_review(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
