# TZ 11.3 — Personal recipe submission and withdrawal

## Client protocol

Both menu locations use PersonalWorkshop and the common PersonalRecipeDelete method. A linked submission is explicitly requested via the existing form; prefill does not check consent. Independent form retains chef_workshop_submit. Source UUID, owner, request ID and original payload are synchronously persisted before transport. On confirmed receipt, ID is retained and pending payload removed. Retry uses original payload/request ID; multiple completed submissions are supported.

Local-only deletion remains explicit and offline for a recipe without journaled links/pending work. Old independent submissions are not guessed; author can explicitly select a submission by its ID after viewing date, status, ingredients and preparation. A failed/uncertain link is not treated as an established link. The server validates author and linkage.

Linked deletion first checks source, canonical ID collision, cooking, timer and plan constraints; loads current preview; asks consent; writes version before network. The transport is FamilyCloud.callAs under its session lock. A retry or restart reads server preview before sending confirm again. Conflict clears old intent and requires a fresh confirmation. Confirmed receipt is checked against source, exact version, withdrawn IDs and preserved decisions, then persisted before local removal. A second local constraint check protects cooking/plan that changed during network. Local removal failure keeps the journal for recovery. Account mismatch blocks operation before transport and UI completion. Journals and ID high-water are included in cloud backup for the matching owner. Existing cloud restoration is not implemented in the released app; the JVM test exercises serialized journal restoration, not a production restore flow.

## Verification

Existing compile-only workflow runs all original tests plus PersonalWorkshopTest through verifyPersonalRecipeDelete dependency. No APK, emulator, publication, secrets, or production mutation. The unchanged server functions were exercised against PostgreSQL 16 in TZ11.2 (including concurrent publication). Client tests substitute transport and durable store, including offline/uncertain replies, multi-submission, explicit links, conflicts, cancellation, restart, owner isolation, invalid receipt and backup round trip. Physical verification still required: both menus, prefill/consent, local-only deletion offline, linked deletion and count refresh, ready/published warning, legacy chooser and real PostgREST errors, kill process between response and local deletion. No production release of TZ11.1 separately.

## Production prerequisites (separate approval)

Review TZ11.2 schema and grants against actual deployment, apply ops/chef088-personal-withdraw.sql transactionally only after approval, reload PostgREST schema, verify authenticated RPC and denied anon/direct table access using test accounts, then integrate and physically test Android before signing/release. No production data was used. Full end-to-end live network and real cloud restore remain unverified.
