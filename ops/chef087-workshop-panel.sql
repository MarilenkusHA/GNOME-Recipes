-- Additive desktop editorial workspace. Apply only after isolated tests and approval.
set local lock_timeout='3s';
set local statement_timeout='30s';
create table chef_private.workshop_drafts(
 submission_id uuid primary key references chef_private.workshop_submissions on delete cascade,
 body text not null default '' check(length(body)<=100000),
 ready boolean not null default false,
 updated_at timestamptz not null default now()
);
create table chef_private.workshop_events(
 id bigint generated always as identity primary key,
 submission_id uuid not null references chef_private.workshop_submissions on delete cascade,
 editor_id uuid references auth.users on delete set null,
 action text not null,
 message text not null default '',
 created_at timestamptz not null default now()
);
create index workshop_events_submission on chef_private.workshop_events(submission_id,id desc);
alter table chef_private.workshop_drafts enable row level security;
alter table chef_private.workshop_events enable row level security;
revoke all on chef_private.workshop_drafts,chef_private.workshop_events from public,anon,authenticated;
create function chef_private.workshop_panel(p_stage text default 'received',p_offset int default 0,p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from chef_private.workshop_editors where user_id=auth.uid()) then
  raise exception 'editor access required' using errcode='42501';
 end if;
 if p_stage is null or p_stage not in ('received','review','needs_info','ready','completed','all') then
  raise exception 'invalid stage' using errcode='22023';
 end if;
 with scoped as (
  select s.*,coalesce(d.body,'') draft,
   case when s.status in ('published','rejected','withdrawn') then 'completed'
        when s.status='review' and d.ready then 'ready' else s.status end stage,
   coalesce(nullif(btrim(s.credit),''),nullif(left(btrim(u.raw_user_meta_data->>'display_name'),64),''),'Автор') author_name
  from chef_private.workshop_submissions s
  left join chef_private.workshop_drafts d on d.submission_id=s.id
  join auth.users u on u.id=s.author_id
  where s.visibility='public' or exists(select 1 from public.chef_members m where m.family_id=s.family_id and m.user_id=s.author_id)
 ), page as (
  select * from scoped where (p_id is not null and id=p_id) or (p_id is null and (p_stage='all' or stage=p_stage))
  order by created_at desc,id limit 40 offset case when p_id is not null then 0 else greatest(coalesce(p_offset,0),0) end
 )
 select jsonb_build_object(
 'counts',jsonb_build_object('received',(select count(*) from scoped where stage='received'),'review',(select count(*) from scoped where stage='review'),
 'needs_info',(select count(*) from scoped where stage='needs_info'),'ready',(select count(*) from scoped where stage='ready'),'completed',(select count(*) from scoped where stage='completed')),
 'items',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'author_name',p.author_name,'status',p.status,'stage',p.stage,'visibility',p.visibility,
 'created_at',p.created_at,'updated_at',p.updated_at,'editor_message',p.editor_message,'credit',p.credit,
 'ingredients',case when p_id is not null then p.ingredients end,'preparation',case when p_id is not null then p.preparation end,
 'details',case when p_id is not null then p.details end,'photo',case when p_id is not null then p.photo end,'draft',case when p_id is not null then p.draft end,
 'events',case when p_id is not null then coalesce((select jsonb_agg(e.item order by e.id desc) from (select id,jsonb_build_object('action',action,'message',message,'created_at',created_at) item from chef_private.workshop_events where submission_id=p.id order by id desc limit 100) e),'[]'::jsonb) end
 ) order by p.created_at desc,p.id) from page p),'[]'::jsonb)) into result;
 return result;
end $$;
create function chef_private.workshop_panel_action(p_id uuid,p_expected_updated timestamptz,p_action text,p_message text default '',p_draft text default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare s chef_private.workshop_submissions; new_status text; msg text:=btrim(coalesce(p_message,'')); draft_text text; mark_ready boolean:=false;
begin
 if auth.uid() is null then raise exception 'editor access required' using errcode='42501'; end if;
 perform 1 from chef_private.workshop_editors where user_id=auth.uid() for key share;
 if not found then raise exception 'editor access required' using errcode='42501'; end if;
 if p_action is null or p_action not in ('begin','needs_info','save_draft','mark_ready','reject') or length(msg)>10000
 or length(coalesce(p_draft,''))>100000 then raise exception 'invalid action' using errcode='22023'; end if;
 select * into s from chef_private.workshop_submissions where id=p_id for update;
 if not found or p_expected_updated is null or s.updated_at<>p_expected_updated or s.status not in ('received','review','needs_info') then return false; end if;
 if s.visibility='family' then
  perform 1 from public.chef_members where family_id=s.family_id and user_id=s.author_id for key share;
  if not found then return false; end if;
 end if;
 if p_action in ('needs_info','reject') and msg='' then raise exception 'message required' using errcode='22023'; end if;
 new_status:=case p_action when 'needs_info' then 'needs_info' when 'reject' then 'rejected' when 'begin' then 'review' when 'mark_ready' then 'review' else s.status end;
 if p_action in ('save_draft','mark_ready') and s.status<>'review' then return false; end if;
 if p_action='mark_ready' and length(btrim(coalesce(p_draft,'')))=0 then raise exception 'draft required' using errcode='22023'; end if;
 select body into draft_text from chef_private.workshop_drafts where submission_id=p_id;
 draft_text:=coalesce(p_draft,draft_text,''); mark_ready:=p_action='mark_ready';
 insert into chef_private.workshop_drafts(submission_id,body,ready,updated_at) values(p_id,draft_text,mark_ready,clock_timestamp())
 on conflict(submission_id) do update set body=excluded.body,ready=excluded.ready,updated_at=excluded.updated_at;
 update chef_private.workshop_submissions set status=new_status,
 editor_message=case when p_action in ('needs_info','reject') then msg else editor_message end,updated_at=clock_timestamp() where id=p_id;
 insert into chef_private.workshop_events(submission_id,editor_id,action,message) values(p_id,auth.uid(),p_action,case when p_action in ('needs_info','reject') then msg else '' end);
 return true;
end $$;
create function public.chef_workshop_panel(p_stage text default 'received',p_offset int default 0,p_id uuid default null) returns jsonb
language sql stable security invoker set search_path='' as $$select chef_private.workshop_panel(p_stage,p_offset,p_id)$$;
create function public.chef_workshop_panel_action(p_id uuid,p_expected_updated timestamptz,p_action text,p_message text default '',p_draft text default null) returns boolean
language sql security invoker set search_path='' as $$select chef_private.workshop_panel_action(p_id,p_expected_updated,p_action,p_message,p_draft)$$;
revoke all on function chef_private.workshop_panel(text,int,uuid),chef_private.workshop_panel_action(uuid,timestamptz,text,text,text),public.chef_workshop_panel(text,int,uuid),public.chef_workshop_panel_action(uuid,timestamptz,text,text,text) from public,anon,authenticated;
grant execute on function chef_private.workshop_panel(text,int,uuid),chef_private.workshop_panel_action(uuid,timestamptz,text,text,text),public.chef_workshop_panel(text,int,uuid),public.chef_workshop_panel_action(uuid,timestamptz,text,text,text) to authenticated;
notify pgrst,'reload schema';
