-- Section 8, family publication only. No public catalog writes and no production data fixtures.
set local lock_timeout='3s';
set local statement_timeout='30s';
create table chef_private.workshop_family_results(
 submission_id uuid primary key references chef_private.workshop_submissions on delete cascade,
 family_id uuid not null references public.chef_families on delete cascade,
 recipe jsonb not null check(jsonb_typeof(recipe)='object' and octet_length(recipe::text)<=200000),
 credit text not null,
 published_at timestamptz not null default clock_timestamp()
);
create index workshop_family_results_family on chef_private.workshop_family_results(family_id,published_at desc);
create table chef_private.workshop_family_media(
 submission_id uuid not null references chef_private.workshop_family_results on delete cascade,
 slot text not null,
 jpeg text not null check(length(jpeg) between 4 and 200000),
 primary key(submission_id,slot)
);
alter table chef_private.workshop_family_results enable row level security;
alter table chef_private.workshop_family_media enable row level security;
revoke all on chef_private.workshop_family_results,chef_private.workshop_family_media from public,anon,authenticated;

create function chef_private.family_result_text(v jsonb,n int,required boolean default true) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(v)='string' and length(v#>>'{}')<=n and (not required or length(btrim(v#>>'{}'))>0),false)
$$;
create function chef_private.family_result_integer(v jsonb,lo int,hi int) returns boolean
language plpgsql immutable set search_path='' as $$
begin
 if jsonb_typeof(v) is distinct from 'number' or (v#>>'{}') !~ '^[0-9]+$' then return false; end if;
 return (v#>>'{}')::numeric between lo and hi;
end $$;
create function chef_private.validate_family_result(p jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare r jsonb; m jsonb; i jsonb; s jsonb; t jsonb; k text; v jsonb; n int; pos int:=0; raw bytea;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>6200000 or p-'recipe'-'media'<>'{}'::jsonb then return false; end if;
 r:=p->'recipe';m:=p->'media';
 if jsonb_typeof(r) is distinct from 'object' or jsonb_typeof(m) is distinct from 'object' then return false; end if;
 if r-'title'-'category'-'minutes'-'portions'-'difficulty'-'tip'-'ingredients'-'steps'<>'{}'::jsonb or octet_length(r::text)>200000 then return false; end if;
 if not chef_private.family_result_text(r->'title',200) or not chef_private.family_result_text(r->'category',100)
 or not chef_private.family_result_integer(r->'minutes',1,10080) or not chef_private.family_result_integer(r->'portions',1,60)
 or not chef_private.family_result_text(r->'difficulty',40) or not chef_private.family_result_text(r->'tip',5000,false) then return false; end if;
 if jsonb_typeof(r->'ingredients') is distinct from 'array' or jsonb_typeof(r->'steps') is distinct from 'array' then return false; end if;
 if jsonb_array_length(r->'ingredients') not between 1 and 100 or jsonb_array_length(r->'steps') not between 1 and 28 then return false; end if;
 for i in select value from jsonb_array_elements(r->'ingredients') loop
  if jsonb_typeof(i) is distinct from 'object' or i-'name'-'quantity'<>'{}'::jsonb
  or not chef_private.family_result_text(i->'name',200) or not chef_private.family_result_text(i->'quantity',200) then return false; end if;
 end loop;
 for s in select value from jsonb_array_elements(r->'steps') loop
  pos:=pos+1;
  if jsonb_typeof(s) is distinct from 'object' or s-'title'-'text'-'timers'<>'{}'::jsonb
  or not chef_private.family_result_text(s->'title',200) or not chef_private.family_result_text(s->'text',10000)
  or jsonb_typeof(s->'timers') is distinct from 'array' then return false; end if;
  if jsonb_array_length(s->'timers')>6 or not (m ? ('step-'||pos)) then return false; end if;
  for t in select value from jsonb_array_elements(s->'timers') loop
   if jsonb_typeof(t) is distinct from 'object' or t-'label'-'minSeconds'-'maxSeconds'<>'{}'::jsonb
   or not chef_private.family_result_text(t->'label',200)
   or not chef_private.family_result_integer(t->'minSeconds',1,604800)
   or not chef_private.family_result_integer(t->'maxSeconds',1,604800) then return false; end if;
   if (t->>'minSeconds')::int>(t->>'maxSeconds')::int then return false; end if;
  end loop;
 end loop;
 if not (m ? 'cover' and m ? 'ingredients') then return false; end if;
 select count(*) into n from jsonb_object_keys(m);
 if n<>pos+2 then return false; end if;
 for k,v in select key,value from jsonb_each(m) loop
  if not chef_private.family_result_text(v,200000) or (v#>>'{}') !~ '^/9j/[A-Za-z0-9+/]*={0,2}$' or length(v#>>'{}')%4<>0 then return false; end if;
  raw:=decode(v#>>'{}','base64');
  if octet_length(raw)<16 or substring(raw from 1 for 3)<>decode('ffd8ff','hex')
  or substring(raw from octet_length(raw)-1 for 2)<>decode('ffd9','hex') then return false; end if;
 end loop;
 return true;
exception when data_exception then return false;
end $$;
revoke all on function chef_private.family_result_text(jsonb,int,boolean),chef_private.family_result_integer(jsonb,int,int),chef_private.validate_family_result(jsonb) from public,anon,authenticated;

create function chef_private.workshop_publish_family(p_id uuid,p_expected_updated timestamptz,p_package jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare s chef_private.workshop_submissions; ready boolean;
begin
 if auth.uid() is null then raise exception 'editor access required' using errcode='42501'; end if;
 perform 1 from chef_private.workshop_editors where user_id=auth.uid() for key share;
 if not found then raise exception 'editor access required' using errcode='42501'; end if;
 select * into s from chef_private.workshop_submissions where id=p_id for update;
 if not found or p_expected_updated is null or s.updated_at<>p_expected_updated or s.status<>'review'
 or s.visibility<>'family' or s.public_consent or not s.editorial_consent then return false; end if;
 perform 1 from public.chef_members where family_id=s.family_id and user_id=s.author_id for key share;
 if not found then return false; end if;
 select d.ready into ready from chef_private.workshop_drafts d where d.submission_id=p_id;
 if ready is distinct from true then return false; end if;
 if not chef_private.validate_family_result(p_package) then raise exception 'invalid recipe package' using errcode='22023'; end if;
 insert into chef_private.workshop_family_results(submission_id,family_id,recipe,credit)
 values(s.id,s.family_id,p_package->'recipe',s.credit);
 insert into chef_private.workshop_family_media(submission_id,slot,jpeg)
 select s.id,key,value from jsonb_each_text(p_package->'media');
 update chef_private.workshop_submissions set status='published',updated_at=clock_timestamp() where id=s.id;
 update chef_private.workshop_drafts set ready=false,updated_at=clock_timestamp() where submission_id=s.id;
 insert into chef_private.workshop_events(submission_id,editor_id,action,message)
 values(s.id,auth.uid(),'publish_family','Published to authorized family only');
 return true;
end $$;

create function chef_private.family_results(p_family uuid,p_offset int default 0,p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not chef_private.is_member(p_family) then raise exception 'family membership required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(x.item order by x.published_at desc,x.submission_id) from (
 select r.submission_id,r.published_at,jsonb_build_object('id',r.submission_id,'family',r.family_id,'title',r.recipe->>'title',
 'credit',r.credit,'published_at',r.published_at,'recipe',case when p_id is not null then r.recipe end) item
 from chef_private.workshop_family_results r where r.family_id=p_family and (p_id is null or r.submission_id=p_id)
 order by r.published_at desc,r.submission_id limit 40 offset case when p_id is null then greatest(coalesce(p_offset,0),0) else 0 end
 ) x),'[]'::jsonb);
end $$;
create function chef_private.family_result_media(p_family uuid,p_id uuid,p_slot text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not chef_private.is_member(p_family) then raise exception 'family membership required' using errcode='42501'; end if;
 return (select jsonb_build_object('jpeg',m.jpeg) from chef_private.workshop_family_media m
 join chef_private.workshop_family_results r on r.submission_id=m.submission_id
 where r.family_id=p_family and r.submission_id=p_id and m.slot=p_slot);
end $$;
-- Author-only pointer, with fresh membership check. No family contents in the workshop list.
create function chef_private.workshop_result(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('visibility','family','family',r.family_id,'id',r.submission_id)
 from chef_private.workshop_family_results r join chef_private.workshop_submissions s on s.id=r.submission_id
 where s.author_id=auth.uid() and s.id=p_id and s.status='published' and chef_private.is_member(r.family_id)
$$;
create function public.chef_workshop_publish_family(p_id uuid,p_expected_updated timestamptz,p_package jsonb) returns boolean
language sql security invoker set search_path='' as $$select chef_private.workshop_publish_family(p_id,p_expected_updated,p_package)$$;
create function public.chef_family_results(p_family uuid,p_offset int default 0,p_id uuid default null) returns jsonb
language sql stable security invoker set search_path='' as $$select chef_private.family_results(p_family,p_offset,p_id)$$;
create function public.chef_family_result_media(p_family uuid,p_id uuid,p_slot text) returns jsonb
language sql stable security invoker set search_path='' as $$select chef_private.family_result_media(p_family,p_id,p_slot)$$;
create function public.chef_workshop_result(p_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select chef_private.workshop_result(p_id)$$;
revoke all on function chef_private.workshop_publish_family(uuid,timestamptz,jsonb),chef_private.family_results(uuid,int,uuid),chef_private.family_result_media(uuid,uuid,text),chef_private.workshop_result(uuid),
 public.chef_workshop_publish_family(uuid,timestamptz,jsonb),public.chef_family_results(uuid,int,uuid),public.chef_family_result_media(uuid,uuid,text),public.chef_workshop_result(uuid) from public,anon,authenticated;
grant execute on function chef_private.workshop_publish_family(uuid,timestamptz,jsonb),chef_private.family_results(uuid,int,uuid),chef_private.family_result_media(uuid,uuid,text),chef_private.workshop_result(uuid),
 public.chef_workshop_publish_family(uuid,timestamptz,jsonb),public.chef_family_results(uuid,int,uuid),public.chef_family_result_media(uuid,uuid,text),public.chef_workshop_result(uuid) to authenticated;
notify pgrst,'reload schema';
