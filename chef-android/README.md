# GNOME CHEF — engineering preview

Independent native family Android app. Offline bundled recipes, local favorites, shopping checklist, weekly meal plan, cooking notes, variant-specific preparation, multiple timers and system alarm notifications. Exact alarm and notification permissions may be required. No Home Assistant integration. Shopping amounts remain separate by recipe; repeat menu dishes are included once. Final artwork, photo catalogue, sync, quantity scaling, pause/resume timers, accessibility and device tests are pending. The current interface is not approved final artwork.

Build: gradle -p chef-android :app:assembleDebug. Development-only CI artifacts; existing book remains unchanged.

## Required catalog metadata

Every source recipe in root data.json must provide cookingTime (total elapsed time including preparation, resting and cooking; prefix estimates with ≈), catalogLabel (short relevant description, max 22 characters), and catalogIcon (existing LineIcon name). Copy these fields unchanged into the Android offline snapshot, along with source Markdown and updated sourceBlob. validate_recipes.py rejects missing or inconsistent metadata. Personal recipes require a duration and receive a default label/icon. Runtime live sync is not implemented; rebuilding the APK publishes updated bundled data. Bread timings are based on Kenwood BM450 750 g medium crust program chart (3:10 basic / 4:30 wholewheat) plus about ten minutes preparation. Other unstated totals are estimates, not measured durations.

## Recipe screens and step illustrations (0.1.27)

Root data.json is the canonical recipe record. It contains stepGroups (stable step IDs, short titles, source instructions, timers, nullable image), yieldLabel, basePortions, difficulty and recipeTip. The offline snapshot copies these fields exactly. For a 3–4 portion recipe, 4 is the default calculation baseline; a user's existing explicit baseline is retained. Difficulty and tips are editorial metadata. Every image path must be a real WebP at recipes/images/NNN/STEP-ID.webp; null means that a specific illustration is not available yet. No unrelated photo is substituted. CI copies source artwork into APK assets from main; the preview, all-steps screen and interactive cooking screen use the same path. Live recipe sync remains separate future work.

## Paper theme and rib illustrations (0.1.28)
The shared screen background uses the bottom-right blank panel cropped from the generated rib step-art sheet (320 × 320 WebP, mirrored tiles, cached). The existing solid light cards and controls retain their colors and geometry. All ten rib/rice illustrations are linked by stable step IDs in canonical data.json; CI imports the artwork from main into the offline APK. The other recipes still lack dedicated step artwork. Runtime live sync remains unimplemented.

## Recipe detail refinement (0.1.29)
Recipe panels and outlined actions use transparent fills so the original shared parchment is visible through them; colored functional badges and the sage advice panel retain distinct fills. Ingredient artwork is one coherent illustration per stable recipe ID, stored in main at recipes/ingredients/NNN.webp and bundled at build time. Missing artwork expands the ingredient list instead of stacking unrelated ingredient icons. CI checks the complete artwork set once published. Recipe-specific ornamental dividers are enlarged; the catalog layout remains unchanged.

## Recipe finishing pass (0.1.30)
Approved six-point fix list: 1.5 dp recipe block borders, vertical centering of ingredient still life at existing size, ingredient font 13sp tablet / 12sp phone, 24dp minimum row height, paper/olive custom rounded checkboxes (no platform tint), 98×56dp advice sprig with dedicated clearance. No catalog, navigation, content, timer or artwork changes.

## Recipe finishing pass (0.1.31)
Advice sprig painted directly into the sage background at 25% opacity, with no separate view or reserved bottom area. Ingredient text 12sp tablet / 11sp phone, group labels 12sp. Actual measured row width allocates quantities at natural width where possible, removes the 109dp cap, and shrinks dotted leader first to 12dp (plus 8dp text padding). All other screens and approved assets unchanged.

## Interactive cooking design (0.1.33)
Cooking-only redesign: approved recipe masthead, circular progress, full-width active-step-specific illustration, compact step timeline, on-page timer controls (+5 minutes, pause/resume, configure/reset), structured chef advice, persistent voice/next footer. The recipe detail, catalog, underlying recipes and timer persistence are unchanged. Timers are displayed only for steps with real timing definitions. Missing step artwork is not substituted with a generic dish photo.

## Cooking layout correction (0.1.34)
Based on tablet screenshot of 0.1.33: use fixed 61dp footer with transparent background over the shared parchment; draw timeline markers directly in wrap-content rows rather than a MATCH_PARENT height child. Current step uses a ring even if previously completed. Place next-step arrow at trailing edge, with serif control text. No changes to recipe details, assets, timers or active-step hero.

## Cooking finishing pass (0.1.35)
Cooking-specific relief gradients and shadows, larger masthead illustrations, richer botanical clock decor, two-line voice control, divider and previous arrow. Timeline is read-only: only previous/next controls navigate. Persist exactly the steps before the current position as complete, clearing current and later steps on rewind. Existing timer state and approved non-cooking layouts unchanged. High-resolution active-step assets are handled separately in the canonical recipe images directory.

## Cooking footer finish (0.1.36)
Approved three-control single-row footer: cream voice help, vertical divider, equal-weight rose previous/next step controls with mirrored arrows and two-line adaptive text. Footer height 76dp, buttons 52dp, bottom clearance 12dp. Disable clipping in cooking footer, timeline rows and timer action containers; reserve elevation clearance. Progress, timer logic, artwork and other screens unchanged.

## Weekly plan and large-library picker (0.1.37)
Custom parchment bottom dialog with meal and ready time, search, horizontal category/quick filters, sorting, ListView result cards, selected preview and portions. Migrate legacy one-recipe-per-day entries on first access; store multiple meals by date and unique ID. Plan-specific shopping entries are idempotent and scaled by planned portions. Live egg countdown and estimated schedule based on total recipe duration, with rice parallel to ribs. Notifications scheduled separately from cooking timers; restored at app launch, Android permissions/exact alarm availability apply. Recently cooked tracks new completed cooking sessions. No changes to approved catalog/recipe/cooking appearance.

## Compact weekly plan (0.1.38)
Plan-only masthead height 72/54dp, smaller heading and weekly shopping banner, 4dp day gaps, compact 43/42dp photos and single-line meal metadata. Add-another-meal action moved to circular plus within first meal row; each existing meal retains its edit arrow. Multiple entries remain scrollable. Original timing panel, egg art size, schedule and start action preserved; remove numeric overlay from egg and display remaining minutes rounded up in existing status text. Picker and other screens unchanged. Visual fit to be verified on device.

## Recipe picker visual density and explicit selection (0.1.39)
Picker-only revision: warm bordered sticky confirmation card with selected-state label, olive selected background, image preview and stronger terracotta action. Reduce photo heights to 56/50dp, two-line title cap, compact metadata and upper controls. Horizontal category strip reserves a clickable next/return arrow and suppresses trailing partial category rendering; maintains manual scrolling and selection offset. Preserve selected portions when tapping the same recipe. Weekly plan and other screens unchanged. Device visual review required.

## Mobile-first weekly menu (0.1.40)
Separate weekly selection, calendar assignment and optional cooking settings. Phone menu uses two columns (tablet three); calendar uses vertical days and tap-to-assign on all screen sizes. Multi-select recipe picker with search, category dropdown, favorites, optional filters and selected count; no dates/times/portions in recipe selection. Store unassigned dishes per week while keeping existing date entries and UIDs; move dishes without changing portions or chosen times. New entries have no meal or ready time until user specifies; existing timed entries remain scheduled. Shopping includes both assigned and unassigned items exactly once. Existing egg panel retained for timed today dishes. No changes outside planner. Device review required.

## Compact weekly menu cards (0.1.41)
Replace tall photo tiles with compact horizontal cards (64dp tablet / 67dp phone) with small dish photos, title and assignment status. Compact matching add tile and 3dp row gaps. Retain two columns on phones, three on tablets, existing actions and today cooking/timer block unchanged. Screen fit depends on dish count and viewport; visual review pending.

## Shopping page visual refresh (0.1.42)
Shopping-only compact two-row masthead, botanical dividers, relief actions with line icons, photo collage and actual recipe names, custom square olive checkboxes, smaller serif ingredient labels, alternating category headers with larger existing art and custom line icons. Narrow phones show source below ingredient; wider layouts keep separate source column. Preserve existing shopping storage and actions. Other screens unchanged. Visual acceptance pending.

## Profile refresh (0.1.43)
Mobile-first compact profile masthead, avatar wreath, illustrated banner, interactive live counters, personal recipe preview, explicit editable family collection, latest journal note and all notes, family sharing and compact settings. Actual personal recipes replace misleading favorites in My Recipes; favorites remain accessible via their counter and settings. Family membership is explicitly chosen and stored locally. Offline status reflects built-in recipes; notifications open actual Android settings. Recipe export uses Markdown and note export TXT; no simulated dark-mode or PDF/ZIP switch. Existing avatar, notes, favorites, personal recipes and other screens preserved. Visual review pending.

## Profile ornament and theme controls (0.1.44)
Larger overlapping cottage/gnome masthead, richer avatar composition, aligned centered statistics with custom journal/stopwatch icons, enlarged botanical dividers, torn paper note background and heart charm, decorated sharing panel, settings ordered as requested. Dark mode uses Android Force Dark on Android 10+ with persisted app preference, explicit night configuration and per-app night mode on Android 12+. Older OS shows disabled switch. No new generated images; actual device contrast and light/dark behavior require review. Existing recipe functionality untouched.

## Profile reference alignment (0.1.45)
Profile screenshot review: restore rose ornaments to the same header row for My Recipes and Family Recipes only; use olive/rosehip sprigs for Share and Settings, no ornament after Journal title. Family management tile has fixed-height icon and single-line autosizing caption. Increase existing cottage art and reserve masthead height while retaining overlap. Other screens and profile actions unchanged. Device visual review pending.

## Profile vase correction (0.1.46)
Remove detached daisy overlay beside profile vase; retain the vase illustration, lavender, and all 0.1.45 fixes. No other visual changes.

## Profile bouquet composition (0.1.47)
Restore daisy and lavender art as a single layered composition. Rotate each stem around its root and anchor both roots at the jug mouth; the original jug and bouquet cover the stem ends. Existing art only, no generated image. Profile-only change; on-device visual review pending.

## Calculator redesign and night parchment (0.1.48)
Calculator-only illustrated header, segmented tabs, recipe preview with actual time/difficulty and recipe picker, portion controls, retained editable coefficient and weight scaling, ingredient comparison rows with separate original/arrow/scaled columns, decorative divider and substitution detail cards. Shared week recipe picker supports single-selection calculator mode without adding menu entries; week multi-select preserved. Explicit dark tiled parchment via color matrix instead of relying on automatic bitmap darkening. Light theme unchanged. Unknown base portions remain unset until provided. Visual checks pending.

## Compact pantry (0.1.49)
Pantry-only typography, reduced product thumbnails (34/38 dp), 42 dp checkbox minimum with natural wrapping, tighter gutters and compact search/controls and suggestion cards. Keep phone one-column and tablet two-column layout, equal final row widths and persisted product selection. Other screens unchanged. Device visual review pending.

## Family groundwork (0.1.50)
Local editable profile name, first-run prompt, dynamic greeting and monogram. Existing local preferences are retained; no implicit cloud upload or account binding. Backend migration and isolation test in supabase/; deployment and signing prerequisites documented in FAMILY_DEPLOYMENT.md. No live cloud service or automatic update claimed until configured and tested.

## Family account pilot (0.1.51)
HTTPS Supabase auth with public publishable key only, email/password login and signup, email OTP confirmation/recovery, AES-GCM Android Keystore protected session, explicit single-account device binding, family creation/email-bound invites/join, shared recipe viewing and explicit personal backup creation. No automatic upload, no account switching, no backup restore yet. OTP templates must be configured; two-device and server isolation tests pending. UI intentionally minimal for family pilot.

## Технический задачник: ТЗ №18.1
- [Перенос обновления книги в настройки](TZ-18-1-ANDROID.md). Границы изменений, проверки и физическая приёмка Android.
