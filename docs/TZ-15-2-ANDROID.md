# TZ 15.2 Android — independent review

Scope: branch feature/chef-multi-family-android created from exact accepted Android-14.1 SHA 90093b513f6c99c7db97233f1de1ce4495f78dca, CI run 49246274381 success. No 14.2 merge. Server pinned 6c9c96e5f423747297f156bf2d190accd7b78e8e, docs and migration read only. No Supabase write, production request, release, APK, emulator, or branch merge. Old tests retained. This is a candidate for independent review, not deployment approval.

## Client compatibility contract
FamilyProtocol is the real transport contract adapter used by FamilyCloud. Only exact missing-function error PGRST202/42883 allows legacy single membership; generic 404, network, invalid JSON, permission, and ambiguous list never select a first family or appear empty. Legacy API cannot preview invitation name, so it displays a generic confirmation before join. V2 list includes separate shared name, alias, role, count, versions; UUID is the identity. Additional membership gate is only enforced by server mutation (55000); server contract has no capability RPC returning gate state. Client never bypasses it or uses direct membership writes. Existing v2 families remain accessible when gate false. The UI can offer creation/join for eligible roles but cannot pre-disable those actions based on gate before a server rejection. Record missing gate-state API as a server compatibility defect for Astra, not a SQL change.

## Changed files
FamilySelection.java: local account-specific selection/position, name validation, generation gating.
FamilyProtocol.java: typed request/response contract and fallback classification, used by FamilyCloud.java.
FamilyPicker.java: one scrollable selector, fixed actions, role/count/common/alias, invite list, separate management control.
MainActivity.java: home/profile/notebook/roster/invite/send/inbox/workshop integration, explicit scoped identifiers, late callback rejection, private dialog revalidation, in-memory drafts by account/family.
ChefPush.java: process-wide session epoch guard for asynchronous token registration and notification delivery. No private push payload or family name.
PersonalWorkshop.java: persist family with pending new submissions, preserve previous receipt/deletion semantics. Historical pending family request without family UUID is blocked on both legacy and v2 rather than reassigned; requires explicit user reconciliation, no guessing. Public pending requests remain compatible.
FamilyFailure.java: safe user-facing errors and missing-RPC detection.
build.gradle, dedicated CI and tests: only compile/test integration, inherited 14.1 checks retained.

## QA matrix (expected, automated coverage)
| Scenario | Expected | Coverage |
|---|---|---|
| A owner, B/C member, duplicate names | stable UUID; no second own family | protocol fixture |
| Legacy single membership | safe fallback only for missing v2 | protocol fixture, old tests |
| Pending invite before accept, replay, invalid | no membership before confirmation, accepted ID only | protocol fixture, UI wiring |
| Global/alias CAS | independent version, owner permission, conflict result | protocol fixture |
| A-B-A stale callback; logout | generation/account/session gate | pure rules, UI wiring |
| Revocation while editing | private dialog closes after revalidation, draft stays original family in memory, no automatic move | protocol denial fixture; real UI pending |
| Public share | explicit local family chooser, recipient reset; private source fixed | UI wiring; server contract, real UI pending |
| Incoming from other family | explicit source, no permanent selection change, ack after layout | protocol fixture and original DeliveryGate test; real UI pending |
| Offline / rights failure | no legacy fallback, no inferred empty membership | protocol fixture |
| Leave B / no owner leave | explicit UUID and role guard | protocol fixture |
| Disable gate | existing v2 access, distinct rejection | protocol fixture |
| Old recipes, timers, ingredient choices | no changes to approved source/assets; old checks run | compile CI + inherited tests |
| Narrow screen, parchment window, touch targets, curl | no clipping, stable navigation | physical review pending |

## Known limitations / separate acceptance
* Installed 0.1.88 device is permanently bound to one personal account by accepted FamilyCloud.bind contract. Existing local personal recipes, favorites and purchases are device-level; removing binding would leak those datasets to another account. Preserve binding, clear private UI on logout, test stale different-account result. Actual login of another person on same installation remains blocked by design; needs separate approved account-partition migration. Test different account on a fresh isolated install.
* Current v2 server has no gate-status RPC; support is detected by successful authenticated list, mutation authority remains server-side. No automatic fallback for disabled mode.
* Private dialogs periodically revalidate membership and close on pause, revocation or network failure at check. Revocation is not push-instantaneous; 45s polling window, real offline/display QA needed. Notebook drafts retained in memory by account/family/object, not across process death. Reading position stores account/family/object/kind and leaf; clamped after layout changes; deleted item falls back to safe entry. No new persistent private cache. Existing personal data remains unchanged.
* Real GoTrue, FCM, actual display and layout on handset/tablet not exercised. Test only synthetic data. Server integration QA requires separately approved isolated endpoint with pinned v2 SQL; no production API calls in this task.
* Version checks and action-specific family identity performed by server. No source modifications to cooking/IngredientChoices or existing recipe catalog. Existing owner-binding limitations and historical personal submission provenance are reported, not silently overridden.

## Physical phone acceptance (not executed)
Use a test-only build against approved isolated Auth/REST with A owner, B/C other owners, A/C same name, common/only A/only B participants, separate outsider. Test 360dp portrait and landscape, large font, long names and 10+ families. Verify list scrolls but actions remain visible, 48dp touch targets, owner/member names and common vs alias. Create own after joining only, retry same request after transport loss, gate disabled, simultaneous rename/alias on two devices. Open pending invite from link signed out and signed in; cancel, expire/revoke, accept/replay; no private access before accept. Switch A-B-A with delayed transport, read and turn notebook pages, save/discard/stay, re-open correct draft, revoke during edit/photo picker and resume, disconnect/reconnect. Send public to common participant in B while main A; change family resets recipient; private A cannot send to B; incoming B opens correct item and returns to A, acknowledgement after view, stale push cannot reveal content. Sign out while request pending, verify no private UI via Back; different account on separate installation. Check existing personal recipes, cooking, timers, favorites, purchases, plan remain intact. No APK/emulator/production in CI.

## Rollback
No deploy occurred. Discard candidate branch or revert its commits with normal git revert; do not reset or force-push. Do not remove server member rows or reintroduce unique(user_id) after activation. New preference keys only; older apps still use old single-family paths. Server gate stays false pending separate approval.

CI workflow: GNOME CHEF Android TZ15.2 multi-family (COMPILE ONLY), artifacts Android-15-2-compatibility-report. No physical acceptance claimed.

CI history: 49257924812 — all protocol fixtures passed; compile failed on missing parenthesis. 49258390892 — compile exposed local variable collision with RadioButton; corrected without changing tests. Push and durable send/retry fixture coverage strengthened before rerun.

## Verified CI evidence before final hardening
* c7b62a12d220eaf9fe8401fac815d226a913171a — [SUCCESS run 49258881969](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49258881969). 53 new protocol scenarios PASS, 70 IngredientChoices checks PASS, 107 IngredientCompatibility cases with 0 failures, review/release javac both SUCCESS; all inherited steps passed including exact editor fixtures and no APK. Artifact [16736847240](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49258881969/artifacts/16736847240). The final hardening commit adds two position/draft tests, safe historical pending request denial, explicit conflict handling, and refresh of stale family selectors. Re-run the same workflow on HEAD; final exact SHA and actual results are delivered separately to Astra. No tests removed.
