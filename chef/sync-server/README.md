# PWA-24 — candidate personal synchronization API

This is a review-only migration. Do not apply to production without separate approval.
The existing Android `chef_backups` endpoint appends an opaque backup and does not
provide restoration, revisions, conflict detection or deletion propagation.

The two RPCs use the authenticated JWT's `auth.uid()`. No caller can supply an
owner. Tables are private and inaccessible to client roles. The push RPC serializes
writes per account, compares revisions, retains tombstones, and replays the same
operation ID with the same request. Pull uses keyset pagination. Receipts and
tombstones must be retained until a reviewed retention/compaction protocol exists.
The candidate stores personal photos inside bounded JSON records. Family recipe
contents must never be copied into personal records by the client. A reviewed
server-side validation and quota/retention policy is required before production.
The isolated CI database is disposable. Android backup compatibility is unchanged.
