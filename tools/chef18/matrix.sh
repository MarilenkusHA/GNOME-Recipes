#!/usr/bin/env bash
# Starts disposable loopback-only PG + PostgREST for one test command. No external DB accepted.
set -euo pipefail
mode=${1:-}; shift
[[ $mode == baseline || $mode == fixed ]]
[[ ${1:-} == -- ]]; shift; (($#))
pin=4a7feb299b2554c81c5a46e2a7bf9399779d0803
root=$(git rev-parse --show-toplevel)
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
source_repo=${CHEF18_SOURCE_REPO:-$root}
if ! git -C "$source_repo" cat-file -e "$pin^{commit}" 2>/dev/null; then
 git -C "$source_repo" fetch --no-tags https://github.com/MarilenkusHA/GNOME-Recipes.git "$pin"
fi
work=$(mktemp -d)
pgname=chef18-pg-${work##*.}
restname=chef18-rest-${work##*.}
export PGHOST=127.0.0.1 PGUSER=postgres PGDATABASE=postgres PGPASSWORD=local-test-only
export CHEF_TEST_JWT_SECRET=local-isolated-secret-not-production-20261214
export CHEF18_MODE=$mode
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGREQUIREAUTH
restpid=''
cluster=''
cleanup() {
 rc=$?
 trap - EXIT
 if ((rc)); then
   for f in "$work"/bootstrap.log "$work"/rest.log; do [[ ! -f $f ]] || tail -n 35 "$f"; done
   [[ -n ${CHEF18_PG_BIN:-} ]] || docker logs --tail 20 "$restname" 2>/dev/null || true
 fi
 if [[ -n $restpid ]]; then kill "$restpid" 2>/dev/null || true; wait "$restpid" 2>/dev/null || true; fi
 if [[ -n $cluster ]]; then
   pg_ctl -D "$cluster" -m immediate stop >/dev/null 2>&1 || true
 else
   docker rm -f "$restname" "$pgname" >/dev/null 2>&1 || true
 fi
 rm -rf "$work"
 exit "$rc"
}
trap cleanup EXIT
mkdir "$work/source"
git -C "$source_repo" archive "$pin" supabase/migrations supabase/tests/multi-family/setup.sql supabase/tests/multi-family/legacy.sql supabase/tests/family-15-4b/setup-worker.sql ops docs/family-code/server-candidate.sql | tar -x -C "$work/source"
port() { python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])'; }
export PGRST_SERVER_PORT=$(port)
if [[ -n ${CHEF18_PG_BIN:-} ]]; then
 : "${POSTGREST_BIN:?Set POSTGREST_BIN for local mode}"
 export PATH="$CHEF18_PG_BIN:$PATH"
 export PGPORT=$(port)
 cluster="$work/pg"
 initdb -D "$cluster" -A trust -U postgres --no-locale -E UTF8 >/dev/null
 pg_ctl -D "$cluster" -l "$work/pg.log" -o "-h 127.0.0.1 -p $PGPORT -c unix_socket_directories=" -w start >/dev/null
else
 docker run --rm -d --name "$pgname" -p 127.0.0.1::5432 -e POSTGRES_PASSWORD="$PGPASSWORD" postgres:17.12 >/dev/null
 export PGPORT=$(docker port "$pgname" 5432/tcp | cut -d: -f2)
 for try in {1..60}; do pg_isready -q && break; sleep 1; done
fi
q() { psql -X -v ON_ERROR_STOP=1 "$@"; }
(
 cd "$work/source"
 q -f supabase/tests/multi-family/setup.sql
 for file in supabase/migrations/2026121{0,1,2}*.sql; do q -f "$file"; done
 for name in chef087-own-notes chef087-workshop chef087-workshop-panel chef087-notebook chef087-family-results chef087-member-recipes chef088-personal-withdraw; do
   q -1 -f "ops/$name.sql"
 done
 q -f supabase/tests/multi-family/legacy.sql
 q -f supabase/migrations/20261214120000_multi_family_v2.sql
 q -f docs/family-code/server-candidate.sql
 q -f supabase/tests/family-15-4b/setup-worker.sql
 if [[ $mode == fixed ]]; then q -f supabase/migrations/20261216025244_family15_4b_alias_push_guard.sql; fi
 q -f "$here/seed.sql"
) > "$work/bootstrap.log" 2>&1
export PGRST_DB_URI="postgres://chef_test_authenticator:local-test-only@127.0.0.1:$PGPORT/postgres"
export PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_LOG_LEVEL=warn PGRST_SERVER_HOST=127.0.0.1
export PGRST_JWT_SECRET=$CHEF_TEST_JWT_SECRET
if [[ -n $cluster ]]; then
 "$POSTGREST_BIN" >"$work/rest.log" 2>&1 & restpid=$!
else
 docker run --rm -d --name "$restname" --network host \
   -e PGRST_DB_URI -e PGRST_DB_SCHEMAS -e PGRST_DB_ANON_ROLE -e PGRST_LOG_LEVEL -e PGRST_SERVER_HOST -e PGRST_SERVER_PORT -e PGRST_JWT_SECRET postgrest/postgrest:v12.2.12 >/dev/null
fi
export CHEF18_FIXTURE="$work/fixture.json"
python3 "$here/fixture.py"
"$@"
