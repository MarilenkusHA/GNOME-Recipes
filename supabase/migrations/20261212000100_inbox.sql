begin;
-- Seeded from the exact catalog bundled with this review. Only migrations may extend it.
create table chef_private.catalog(id int primary key,title text not null);
insert into chef_private.catalog values (1,'Белый хлеб на молоке в Kenwood BM450');
insert into chef_private.catalog values (2,'Китайские паровые булочки маньтоу (馒头)');
insert into chef_private.catalog values (3,'Куриная грудка с черносливом, сыром и сметаной');
insert into chef_private.catalog values (4,'Куриные рулетики с черносливом, сливочным сыром и орехами');
insert into chef_private.catalog values (5,'Ленивые хачапури на сковороде');
insert into chef_private.catalog values (6,'Московские плюшки в форме сердечек');
insert into chef_private.catalog values (7,'Сочная свинина в аэрогриле с чесноком и горчицей');
insert into chef_private.catalog values (8,'Цельнозерновой хлеб в Kenwood BM450');
insert into chef_private.catalog values (9,'Паста с креветками в сливочно-пармезановом соусе');
insert into chef_private.catalog values (10,'Свиные рёбра в горчично-терияки соусе с рисом басмати');
insert into chef_private.catalog values (11,'Ролл-торт в аэрогриле');
create table chef_private.notes(
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.chef_families on delete cascade,
 author_id uuid not null references auth.users on delete cascade,
 title text not null check(length(btrim(title)) between 1 and 200),
 body text not null check(length(btrim(body)) between 1 and 30000),
 created_at timestamptz not null default now(), unique(family_id,id)
);
alter table public.chef_shared_recipes add unique(family_id,id);
create table chef_private.deliveries(
 id uuid primary key default gen_random_uuid(), request_id uuid not null,
 sender_id uuid not null, recipient_id uuid not null, family_id uuid not null,
 kind text not null, catalog_id int references chef_private.catalog on delete cascade,
 recipe_id uuid, note_id uuid, created_at timestamptz not null default now(), read_at timestamptz,
 unique(sender_id,request_id), check(sender_id<>recipient_id),
 foreign key(family_id,sender_id) references public.chef_members on delete cascade,
 foreign key(family_id,recipient_id) references public.chef_members on delete cascade,
 foreign key(family_id,recipe_id) references public.chef_shared_recipes(family_id,id) on delete cascade,
 foreign key(family_id,note_id) references chef_private.notes(family_id,id) on delete cascade,
 check(num_nonnulls(catalog_id,recipe_id,note_id)=1 and
 ((kind='public' and catalog_id is not null) or (kind='recipe' and recipe_id is not null)
 or (kind='note' and note_id is not null)))
);
create unique index chef_one_unread on chef_private.deliveries(recipient_id) where read_at is null;
create table chef_private.devices(
 device uuid primary key, user_id uuid not null references auth.users on delete cascade,
 token text unique not null check(length(token) between 32 and 4096),
 session_id uuid not null references auth.sessions on delete cascade,
 refreshed timestamptz not null default now()
);
alter table chef_private.devices enable row level security;
alter table chef_private.deliveries enable row level security;
alter table chef_private.notes enable row level security;
alter table chef_private.catalog enable row level security;
revoke all on chef_private.devices,chef_private.deliveries,chef_private.notes,chef_private.catalog from public,anon,authenticated;
-- All client access goes through scoped RPCs. No table policies grant direct access.
create function public.chef_people() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('family',me.family_id,'people',coalesce((
 select jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(left(btrim(u.raw_user_meta_data->>'display_name'),32),''),p.display_name,'Участник семьи')) order by m.user_id)
 from public.chef_members m join auth.users u on u.id=m.user_id left join public.chef_profiles p using(user_id)
 where m.family_id=me.family_id and m.user_id<>me.user_id),'[]'::jsonb))
 from public.chef_members me where me.user_id=auth.uid()
$$;
create function public.chef_write_note(p_family uuid,p_title text,p_body text) returns uuid
 language sql security definer set search_path='' as $$
 insert into chef_private.notes(family_id,author_id,title,body)
 select family_id,user_id,btrim(p_title),btrim(p_body) from public.chef_members
 where family_id=p_family and user_id=auth.uid() for key share returning id
$$;
create view chef_private.book as
 select family_id,id::text as object_id,'note' as kind,title,body,created_at from chef_private.notes
 union all select family_id,id::text,'recipe',title,recipe->>'sourceMarkdown',created_at
 from public.chef_shared_recipes where jsonb_typeof(recipe->'sourceMarkdown')='string'
 and length(btrim(recipe->>'sourceMarkdown'))>0;
revoke all on chef_private.book from public,anon,authenticated;
create function public.chef_book(p_family uuid,p_kind text default null,p_id text default null)
 returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',object_id,'kind',kind,'title',title,
 'body',case when p_id is not null then body end) order by created_at desc),'[]'::jsonb)
 from chef_private.book where family_id=p_family and chef_private.is_member(p_family)
 and (p_id is null or (object_id=p_id and kind=p_kind))
$$;
create function public.chef_send(p_family uuid,p_to uuid,p_kind text,p_id text,p_request uuid)
 returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); d chef_private.deliveries; result uuid;
begin
 if u is null or u=p_to or p_to is null or p_request is null then return 'membership'; end if;
 perform 1 from public.chef_members where family_id=p_family and user_id in (u,p_to)
 order by user_id for key share;
 if not found or not chef_private.is_member(p_family) or not exists(
 select from public.chef_members where family_id=p_family and user_id=p_to) then return 'membership'; end if;
 if p_kind='public' then
   if not exists(select from chef_private.catalog where id::text=p_id) then return 'missing'; end if;
 elsif not exists(select from chef_private.book where family_id=p_family and kind=p_kind and object_id=p_id)
 then return 'missing'; end if;
 insert into chef_private.deliveries(request_id,sender_id,recipient_id,family_id,kind,catalog_id,recipe_id,note_id)
 values(p_request,u,p_to,p_family,p_kind,case when p_kind='public' then p_id::int end,
 case when p_kind='recipe' then p_id::uuid end,case when p_kind='note' then p_id::uuid end)
 on conflict do nothing returning id into result;
 if result is not null then return 'sent'; end if;
 select * into d from chef_private.deliveries where sender_id=u and request_id=p_request;
 if not found then return 'busy'; end if;
 if d.recipient_id=p_to and d.kind=p_kind and coalesce(d.catalog_id::text,d.recipe_id::text,d.note_id::text)=p_id
 then return 'sent'; end if;
 return 'conflict';
exception when foreign_key_violation then return 'missing';
end $$;
create function public.chef_inbox(p_delivery uuid default null) returns jsonb
 language sql stable security definer set search_path='' as $$
 select jsonb_build_object('delivery',d.id,'family',d.family_id,'name',coalesce(nullif(left(btrim(u.raw_user_meta_data->>'display_name'),32),''),p.display_name,'Участник семьи'),
 'kind',d.kind,'id',coalesce(c.id::text,b.object_id),'title',coalesce(c.title,b.title),
 'body',case when d.id=p_delivery then b.body end)
 from chef_private.deliveries d join auth.users u on u.id=d.sender_id left join public.chef_profiles p on p.user_id=d.sender_id
 left join chef_private.catalog c on c.id=d.catalog_id
 left join chef_private.book b on b.family_id=d.family_id and b.kind=d.kind
 and b.object_id=coalesce(d.note_id,d.recipe_id)::text
 where d.recipient_id=auth.uid() and d.read_at is null and (p_delivery is null or d.id=p_delivery)
 and (c.id is not null or b.object_id is not null)
$$;
create function public.chef_ack(p_delivery uuid) returns boolean
 language sql security definer set search_path='' as $$
 with changed as (update chef_private.deliveries set read_at=coalesce(read_at,now())
 where id=p_delivery and recipient_id=auth.uid() returning id) select exists(select from changed)
$$;
create function public.chef_device(p_device uuid,p_token text) returns boolean
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 if not exists(select from auth.sessions where user_id=u and id=s) then return false; end if;
 if p_token is null then delete from chef_private.devices where device=p_device and user_id=u; return true; end if;
 delete from chef_private.devices where token=p_token and user_id=u and device<>p_device;
 insert into chef_private.devices values(p_device,u,p_token,s,now())
 on conflict(device) do update set token=excluded.token,session_id=s,refreshed=now()
 where chef_private.devices.user_id=u;
 return found;
end $$;
revoke all on function public.chef_people(),public.chef_write_note(uuid,text,text),public.chef_book(uuid,text,text),
 public.chef_send(uuid,uuid,text,text,uuid),public.chef_inbox(uuid),public.chef_ack(uuid),public.chef_device(uuid,text)
 from public,anon,authenticated;
grant execute on function public.chef_people(),public.chef_write_note(uuid,text,text),public.chef_book(uuid,text,text),
 public.chef_send(uuid,uuid,text,text,uuid),public.chef_inbox(uuid),public.chef_ack(uuid),public.chef_device(uuid,text)
 to authenticated;
commit;
