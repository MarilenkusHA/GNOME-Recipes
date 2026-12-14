-- Isolated test role only; never applied outside the CI service.
create role audit_worker login password 'local-test-worker-only' noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create role audit_public nologin noinherit;
grant usage on schema chef_private to audit_worker;
grant execute on function chef_private.claim_push(),chef_private.finish_push(uuid,uuid,text,boolean) to audit_worker;
