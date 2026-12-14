# 0.1.4 — private conditional instructions v1

- Exact source pin 20e9a96709c8108ea6c15ab87ef2759b00619203.
- Android e292920 conditional matrix and authoring form, stable IDs, explicit safeBase.
- Authenticated test-only fixtures 903/904/905; missing synthetic images return 404.
- No publication, no production deployment; owner-only persisted drafts.

# 0.1.3 — private drafts only

- Exact source pin 4bd14a1fbe9498a0ffad9556f37b1a9eed360530.
- Disable publish/retry and background publication worker for owner/HA.
- Draft persistence, explicit network/session errors, two-tab conflict and reopen acceptance.
- Keep existing legacy isolated regression tests; no actual deployment or production writes.

# 0.1.2 — private test only

- Exact source pin d31c959eaa81063a053f2310abcf63df2c950347.
- Strict v1 choice validation, shared test vectors, blocked private drafts.
- No production catalog change, no real HA deployment, no claim of Android/PWA support.

# 0.1.1 — private test only

- Exact RED-01.2B source revision, session invalidation on HTTPS origin change, shared choice fixtures (not published format), extended acceptance smoke test. Existing /data retained; no production access.

# 0.1.0

- Isolated HAOS amd64 test app; strict HTTPS Ingress, no host ports, persistent private draft and queue.
