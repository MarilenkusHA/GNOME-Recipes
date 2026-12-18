#!/usr/bin/env bash
set -euo pipefail
# This script is invoked only inside the disposable chef18 matrix.
[[ ${PGHOST:-} == 127.0.0.1 && -n ${CHEF18_FIXTURE:-} && -f $CHEF18_FIXTURE ]]
python3 - <<'PY'
import os,json,urllib.parse
f=json.load(open(os.environ['CHEF18_FIXTURE']))
assert f['mode'] in ('baseline','fixed') and urllib.parse.urlparse(f['base']).hostname=='127.0.0.1'
PY
# The old fixture omits an auth.sessions column verified on the live schema.
psql -X -v ON_ERROR_STOP=1 -c "ALTER TABLE auth.sessions ADD COLUMN IF NOT EXISTS not_after timestamptz"
psql -X -v ON_ERROR_STOP=1 -f chef/sync-server/001_personal_sync.sql
psql -X -v ON_ERROR_STOP=1 -c "NOTIFY pgrst, 'reload schema'"
node --test --test-concurrency=1 chef/tests/pwa24-api.test.cjs chef/tests/pwa24-browser.test.cjs
