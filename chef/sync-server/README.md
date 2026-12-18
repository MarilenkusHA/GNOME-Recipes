# Personal synchronization release gate
The isolated PostgreSQL/PostgREST suite must exercise this exact SQL on the deployed
family protocol as well as the prospective hardened schema. Do not apply a schema
change until the production project, backup and migration ledger have been checked.
The Android `chef_backups` RPC is not touched.

The two RPCs derive ownership from the authenticated JWT, have no owner parameter,
and keep tables private. They use compare-and-swap revisions and retain record
tombstones. The server validates allowed keys, payload envelopes and reference-only
family records; full recipe semantics are checked by the client. A 2 MB wire record,
1,000 record slots and 128 MiB of logical live content per account bound growth.
New writes also stop at a 300 MiB current-database guard so the free project's
existing app keeps headroom; quotas are not a guarantee of WAL or billing usage.
Receipts store hashed requests and exact results for 30 days, up to 20,000 receipts
and 128 MiB of logical reply history per account. Expired receipts are removed on an
account's next write; compare-and-swap still prevents stale replays overwriting data.
Quota failures roll back the whole RPC, and the client retains pending edits locally.
There is no global purge of live records or tombstones. Monitor storage, including
inactive receipt history, before any broader rollout or retention changes.
