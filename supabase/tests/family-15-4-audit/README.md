# TZ 15-4A audit harness
Only synthetic accounts and loopback. CI uses pinned real PostgREST v12.2.12, PostgreSQL 16, actual unmodified 14.3 FamilyProtocol/FamilyFailure/FamilySelection and PWA transport/state/inbox module. The Java HTTP shim replicates FamilyCloud scalar decoding and error mapping; Android platform auth/storage/UI are source-only. The Python proxy strips /rest/v1 for stock PostgREST; no Supabase gateway/GoTrue. No FCM. No credentials from production.

### Reuse in 15-4B
The original historical fixture remains with its findings only in baseline. The guarded branch uses a different RPC scenario and must reject both old receipts and unauthorized registration; `verify.py` enforces exact allowed finding names rather than merely counting them.
