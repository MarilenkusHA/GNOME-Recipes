#!/usr/bin/env bash
# Invoked solely on a fresh isolated database/service.
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
: "${PGHOST:?}" "${PGPORT:?}" "${PGUSER:?}" "${PGDATABASE:?}" "${AUDIT_REPORTS:?}" "${AUDIT_SOURCES:?}" "${RUNNER_TEMP:?}"
[[ $PGHOST == 127.0.0.1 && $PGUSER == postgres && $PGDATABASE == postgres ]]
[[ ${CHEF_TEST_JWT_SECRET:-} == local-isolated-secret-not-production-20261214 ]]
[[ ${FAMILY15B_MODE:-} == baseline || ${FAMILY15B_MODE:-} == fixed ]]
upgrade=$(find supabase/migrations -name '*_family15_4b_alias_push_guard.sql')
[[ -f $upgrade ]]
q() { psql -X -v ON_ERROR_STOP=1 "$@"; }
audit() { python3 supabase/tests/family-15-4-audit/audit.py "$1"; }
mkdir -p "$AUDIT_REPORTS"
git rev-parse HEAD > "$AUDIT_REPORTS/checked-sha.txt"
bash supabase/tests/family-15-4-audit/prepare_sources.sh "$AUDIT_SOURCES"
{
 q -f supabase/tests/multi-family/setup.sql
 for file in supabase/migrations/20261210*.sql supabase/migrations/20261211*.sql supabase/migrations/20261212*.sql; do q -f "$file"; done
 for name in chef087-own-notes chef087-workshop chef087-workshop-panel chef087-notebook chef087-family-results chef087-member-recipes chef088-personal-withdraw; do
   q -1 -f "ops/$name.sql"
 done
 q -f supabase/tests/multi-family/legacy.sql
 q -c "notify pgrst,'reload schema';"
} > "$RUNNER_TEMP/bootstrap.out"
# Start after the synthetic database authenticator exists. Starting before
# bootstrap leads to a long PostgREST authentication reconnect backoff.
if [[ ${AUDIT_START_POSTGREST_DOCKER:-} == 1 ]]; then
  [[ $PGPORT == 5432 ]]
  docker run --rm -d --name chef15-rest --network host \
    -e PGRST_DB_URI=postgres://chef_test_authenticator:local-test-only@127.0.0.1:5432/postgres \
    -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon -e PGRST_LOG_LEVEL=warn \
    -e PGRST_JWT_SECRET="$CHEF_TEST_JWT_SECRET" -e PGRST_SERVER_PORT=54330 \
    -e PGRST_SERVER_HOST=127.0.0.1 postgrest/postgrest:v12.2.12
  trap 'docker rm -f chef15-rest >/dev/null 2>&1 || true' EXIT
fi
audit pre
q -f supabase/migrations/20261214120000_multi_family_v2.sql > "$RUNNER_TEMP/multi.out"
audit migration
q -f docs/family-code/server-candidate.sql
q -f docs/family-code/server-test.sql
q -f supabase/tests/family_access.sql
q -f supabase/tests/multi-family/test.sql
q -f supabase/tests/multi-family/push.sql
python3 supabase/tests/multi-family/race.py
q -c "notify pgrst,'reload schema';"
python3 supabase/tests/multi-family/rest.py
q -f supabase/tests/family-15-4b/setup-worker.sql
if [[ $FAMILY15B_MODE == fixed ]]; then
  python3 supabase/tests/family-15-4b/transition.py "$upgrade"
  # This archived suite expects the first call to see gate=false. The shared
  # inherited fixtures above enable it; re-establish only inside its rollback.
  { head -n 2 docs/family-code/server-test.sql
    echo 'update chef_private.multi_family_gate set enabled=false where singleton;'
    tail -n +3 docs/family-code/server-test.sql
  } > "$RUNNER_TEMP/permanent-fixed.sql"
  q -f "$RUNNER_TEMP/permanent-fixed.sql"
  python3 server/test_push.py
  python3 supabase/tests/family-15-4b/worker-integration.py
fi
audit live
q -f supabase/tests/multi-family/disable.sql
if [[ $FAMILY15B_MODE == fixed ]]; then
  python3 supabase/tests/family-15-4b/seed-restore.py
fi
audit restore
git diff --exit-code 24e104b24e5344455c65040dc02fd724e00ccc1b -- chef chef-android ops docs/family-code \
  supabase/migrations/20261214120000_multi_family_v2.sql .github/workflows/chef-family-code-server.yml
python3 supabase/tests/family-15-4b/verify.py
