begin;
create table chef_private.push_attempts(
 delivery uuid references chef_private.deliveries on delete cascade,
 device uuid references chef_private.devices on delete cascade,
 attempts int not null default 1, retry_at timestamptz, primary key(delivery,device)
);
alter table chef_private.push_attempts enable row level security;
revoke all on chef_private.push_attempts from public,anon,authenticated;
-- A worker with a server-only DB login runs one short transaction per claim.
create function chef_private.claim_push() returns table(delivery_id uuid,device_id uuid,fcm text)
language sql security definer set search_path='' as $$
 with candidate as (
 select d.id,t.device,t.token from chef_private.deliveries d
 join chef_private.devices t on t.user_id=d.recipient_id
 left join chef_private.push_attempts a on a.delivery=d.id and a.device=t.device
 where d.read_at is null and d.created_at>now()-interval '24 hours'
 and t.refreshed>now()-interval '30 days'
 and (a.delivery is null or (a.attempts<6 and a.retry_at<=now()))
 order by d.created_at limit 1 for update of d,t skip locked
 ), claimed as (
 insert into chef_private.push_attempts as a(delivery,device,retry_at)
 select id,device,now()+interval '2 minutes' from candidate
 on conflict(delivery,device) do update set attempts=a.attempts+1,
 retry_at=now()+interval '2 minutes'*a.attempts
 where a.retry_at<=now() and a.attempts<6 returning delivery,device)
 select c.id,c.device,c.token from candidate c join claimed a on c.id=a.delivery and c.device=a.device
$$;
create function chef_private.finish_push(d uuid,t uuid,old_token text,invalid boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if invalid then delete from chef_private.devices where device=t and token=old_token;
 else update chef_private.push_attempts set retry_at=null where delivery=d and device=t; end if;
end $$;
revoke all on function chef_private.claim_push(),chef_private.finish_push(uuid,uuid,text,boolean)
 from public,anon,authenticated;
commit;
