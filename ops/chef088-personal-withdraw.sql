-- TZ11.2. Apply in a transaction only after explicit production approval.
-- Legacy standalone submit and editorial/publication functions are unchanged.
set local lock_timeout='3s';
set local statement_timeout='30s';
alter table chef_private.workshop_submissions add column source_uuid uuid;
create index workshop_personal_source on chef_private.workshop_submissions(author_id,source_uuid,id) where source_uuid is not null;
create table chef_private.personal_withdrawals(
 author_id uuid not null references auth.users on delete cascade,
 source_uuid uuid not null,
 shown_version jsonb not null,
 receipt jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(author_id,source_uuid)
);
alter table chef_private.personal_withdrawals enable row level security;
revoke all on chef_private.personal_withdrawals from public,anon,authenticated;

-- Lock source first, then submission rows in ID order. Existing editor and
-- publication paths take the same submission row lock before touching drafts.
create function chef_private.personal_lock(p_author uuid,p_source uuid) returns void
language sql volatile set search_path='' as $$
 select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_author::text||':'||p_source::text,0))
$$;
create function chef_private.personal_submit(p_source uuid,p_request uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); f uuid; v text; t text; ing text; prep text; det text; pic text; credit_name text; pub boolean; existing chef_private.workshop_submissions; new_id uuid;
begin
 if u is null or p_source is null or p_request is null or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>500000 then
   raise exception 'invalid submission' using errcode='22023';
 end if;
 perform chef_private.personal_lock(u,p_source);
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
 -- A closed source allows only a retry of an already-linked request.
 if exists(select 1 from chef_private.personal_withdrawals where author_id=u and source_uuid=p_source)
 and not exists(select 1 from chef_private.workshop_submissions where author_id=u and request_id=p_request and source_uuid=p_source) then
   raise exception 'personal source closed' using errcode='55000';
 end if;
 insert into chef_private.workshop_submissions(author_id,request_id,source_uuid,family_id,visibility,title,ingredients,preparation,details,photo,credit,editorial_consent,public_consent)
 values(u,p_request,p_source,f,v,t,ing,prep,det,pic,credit_name,true,pub)
 on conflict(author_id,request_id) do nothing returning id into new_id;
 if new_id is not null then return jsonb_build_object('id',new_id,'status','received'); end if;
 select * into existing from chef_private.workshop_submissions where author_id=u and request_id=p_request;
 if existing.source_uuid=p_source and existing.family_id is not distinct from f and existing.visibility=v and existing.title=t and existing.ingredients=ing
 and existing.preparation=prep and existing.details=det and existing.photo=pic and existing.credit=credit_name and existing.public_consent=pub then
   return jsonb_build_object('id',existing.id,'status',existing.status);
 end if;
 raise exception 'request already used' using errcode='22023';
end $$;

-- Explicit author selection only. An ID that is missing or belongs to
-- another author gives exactly the same response. Never infer by content.
create function chef_private.personal_link(p_source uuid,p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s chef_private.workshop_submissions;
begin
 if u is null or p_source is null or p_id is null then raise exception 'invalid request' using errcode='22023'; end if;
 perform chef_private.personal_lock(u,p_source);
 if exists(select 1 from chef_private.personal_withdrawals where author_id=u and source_uuid=p_source) then return false; end if;
 select * into s from chef_private.workshop_submissions where id=p_id and author_id=u for update;
 if not found then return false; end if;
 if s.source_uuid=p_source then return true; end if;
 if s.source_uuid is not null then return false; end if;
 update chef_private.workshop_submissions set source_uuid=p_source where id=s.id;
 return true;
end $$;

-- Snapshot after taking the shared editor/publication row lock. Include the
-- full decision version in the token, not just an active count.
create function chef_private.personal_snapshot(p_author uuid,p_source uuid) returns jsonb
language plpgsql volatile set search_path='' as $$
declare result jsonb;
begin
 perform s.id from chef_private.workshop_submissions s
 where s.author_id=p_author and s.source_uuid=p_source order by s.id for update;
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',s.id,'request_id',s.request_id,'status',s.status,'visibility',s.visibility,
   'updated_at',s.updated_at,'ready',coalesce(d.ready,false),
   'withdraw',s.status in ('received','review','needs_info') and not coalesce(d.ready,false)
 ) order by s.id),'[]'::jsonb) into result
 from chef_private.workshop_submissions s left join chef_private.workshop_drafts d on d.submission_id=s.id
 where s.author_id=p_author and s.source_uuid=p_source;
 return result;
end $$;

create function chef_private.personal_preview(p_source uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v jsonb; prior jsonb;
begin
 if u is null or p_source is null then raise exception 'invalid request' using errcode='22023'; end if;
 perform chef_private.personal_lock(u,p_source);
 select receipt into prior from chef_private.personal_withdrawals where author_id=u and source_uuid=p_source;
 if found then return prior; end if;
 v:=chef_private.personal_snapshot(u,p_source);
 return jsonb_build_object('result','preview','source_uuid',p_source,'version',v,'items',v);
end $$;

create function chef_private.personal_confirm(p_source uuid,p_version jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v jsonb; old_version jsonb; prior jsonb; changed jsonb; receipt_value jsonb;
begin
 if u is null or p_source is null or jsonb_typeof(p_version) is distinct from 'array' then
   raise exception 'invalid request' using errcode='22023';
 end if;
 perform chef_private.personal_lock(u,p_source);
 select shown_version,receipt into old_version,prior from chef_private.personal_withdrawals where author_id=u and source_uuid=p_source;
 if found then
   if old_version=p_version then return prior; end if;
   return jsonb_build_object('result','closed','source_uuid',p_source,'receipt',prior);
 end if;
 v:=chef_private.personal_snapshot(u,p_source);
 if v is distinct from p_version then
   return jsonb_build_object('result','conflict','source_uuid',p_source,'version',v,'items',v);
 end if;
 with updated as (
   update chef_private.workshop_submissions s set status='withdrawn',updated_at=clock_timestamp()
   where s.author_id=u and s.source_uuid=p_source
     and s.status in ('received','review','needs_info')
     and not exists(select 1 from chef_private.workshop_drafts d where d.submission_id=s.id and d.ready)
   returning s.id
 ), audit as (
   insert into chef_private.workshop_events(submission_id,editor_id,action,message)
   select id,null,'withdraw_author','Withdrawn by author on local recipe deletion' from updated
   returning submission_id
 )
 select coalesce(jsonb_agg(submission_id order by submission_id),'[]'::jsonb) into changed from audit;
 receipt_value:=jsonb_build_object('result','confirmed','source_uuid',p_source,'version',v,'withdrawn_ids',changed,
    'preserved',(select coalesce(jsonb_agg(x order by x->>'id'),'[]'::jsonb) from jsonb_array_elements(v) x where not (x->>'withdraw')::boolean));
 insert into chef_private.personal_withdrawals(author_id,source_uuid,shown_version,receipt)
 values(u,p_source,v,receipt_value);
 return receipt_value;
end $$;

create function public.chef_workshop_personal_submit(p_source uuid,p_request uuid,p_data jsonb) returns jsonb
language sql security invoker set search_path='' as $$select chef_private.personal_submit(p_source,p_request,p_data)$$;
create function public.chef_workshop_personal_link(p_source uuid,p_id uuid) returns boolean
language sql security invoker set search_path='' as $$select chef_private.personal_link(p_source,p_id)$$;
create function public.chef_workshop_personal_preview(p_source uuid) returns jsonb
language sql security invoker set search_path='' as $$select chef_private.personal_preview(p_source)$$;
create function public.chef_workshop_personal_confirm(p_source uuid,p_version jsonb) returns jsonb
language sql security invoker set search_path='' as $$select chef_private.personal_confirm(p_source,p_version)$$;

revoke all on function chef_private.personal_lock(uuid,uuid),chef_private.personal_snapshot(uuid,uuid),
 chef_private.personal_submit(uuid,uuid,jsonb),chef_private.personal_link(uuid,uuid),chef_private.personal_preview(uuid),chef_private.personal_confirm(uuid,jsonb),
 public.chef_workshop_personal_submit(uuid,uuid,jsonb),public.chef_workshop_personal_link(uuid,uuid),public.chef_workshop_personal_preview(uuid),public.chef_workshop_personal_confirm(uuid,jsonb)
 from public,anon,authenticated;
grant execute on function chef_private.personal_submit(uuid,uuid,jsonb),chef_private.personal_link(uuid,uuid),chef_private.personal_preview(uuid),chef_private.personal_confirm(uuid,jsonb),
 public.chef_workshop_personal_submit(uuid,uuid,jsonb),public.chef_workshop_personal_link(uuid,uuid),public.chef_workshop_personal_preview(uuid),public.chef_workshop_personal_confirm(uuid,jsonb)
 to authenticated;
notify pgrst,'reload schema';
