# GNOME CHEF FAMILY — rollout gate
Baseline: build 66 / 0.1.49, commit 723dd54c497761c61e3e7d3a787cf73a14afbd8a. Keep existing local preferences and the current package until migration is verified.

## Status
0.1.50: editable local name and greeting; backend schema and SQL isolation test committed. Cloud accounts, sync, backup client, and release updater are not yet enabled. No personal data in GitHub.

## Backend
Provision a dedicated Supabase project (verify connectivity from both phones first); enable verified email/password Auth, configure SMTP and recovery flow. Apply the migration in a disposable test project first and run family_access.sql. Then provision production. Only project HTTPS URL and publishable client key belong in Android configuration. Never include a service_role key, database password or refresh token in GitHub. All private backup rows are visible only to their owner; family membership grants access to explicitly shared recipes, not personal data. Invitations are email-bound, single-use, valid 48 hours. Owners can remove members. Account deletion/ownership transfer requires a separate explicit flow.

## Android next
Implement authenticated client, encrypted token storage via Android Keystore, email verification/recovery, explicit linking of existing local data, revisioned backup/restore with user confirmation and device-specific timer handling. Offline data survives unavailable network. No merging one user's private data into another account; sign-out/switch requires explicit local-data policy. Versioned backups must have size and retention limits, schema validation and restore tests. Personal photos need a private storage policy.

## Recipe distribution
Public GitHub catalog is separate from private account data. Define a versioned published manifest with immutable recipe IDs, validated normalized data and artwork hashes. Download into staging, verify completeness, atomically activate; retain old catalog on failure. Import personal recipes by stable separate IDs. Test new recipe appearance without APK change and offline restart. Never expose user data to the public recipe repository.

## APK signing
Current workflow restores CHEF_DEBUG_KEYSTORE_B64 when configured, otherwise may sign with a different key. Establish a dedicated persistent release key, keep an offline backup, and configure GitHub Actions secrets outside the repository. Never publish release key material. Existing review builds may need one final migration; verify old and new certificate fingerprints before any uninstall. Production release workflow must fail closed if signing secrets are unavailable. Publish only tested signed builds and a version manifest via HTTPS; verify package, signature and SHA-256 before handing to Android's installer. Users must explicitly confirm sideload installation. No automatic silent install. Test update and restore on two devices before distributing to family.

## 0.1.51 pilot
Production project configured with publishable key only; SMTP delivery observed. Use email OTP templates containing {{ .Token }} for confirmation and recovery (no deep-link bearer tokens). The previously allowed custom scheme is unused. Local account binding prevents data mixing; sign-out preserves local data and permits only the same account. Existing backup export does not include credentials. Explicit cloud snapshot upload is available, restore and live sync are not yet implemented. Family sharing displays text snapshots, not full imported recipes. Do not distribute as a stable release until device tests and persistent signing are complete.
