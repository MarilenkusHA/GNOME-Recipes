-- Only for the disposable test cluster, before the new SQL is applied.
create role chef_push_worker login password 'local-test-worker-only' noinherit nosuperuser
 nocreatedb nocreaterole noreplication nobypassrls;
create role audit_public nologin noinherit;
grant usage on schema chef_private to chef_push_worker;
grant execute on function chef_private.claim_push(),chef_private.finish_push(uuid,uuid,text,boolean)
 to chef_push_worker;
