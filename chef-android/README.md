# GNOME CHEF — engineering preview

Independent native family Android app. Offline bundled recipes, local favorites, shopping checklist, weekly meal plan, cooking notes, variant-specific preparation, multiple timers and system alarm notifications. Exact alarm and notification permissions may be required. No Home Assistant integration. Shopping amounts remain separate by recipe; repeat menu dishes are included once. Final artwork, photo catalogue, sync, quantity scaling, pause/resume timers, accessibility and device tests are pending. The current interface is not approved final artwork.

Build: gradle -p chef-android :app:assembleDebug. Development-only CI artifacts; existing book remains unchanged.

## Required catalog metadata

Every source recipe in root data.json must provide cookingTime (total elapsed time including preparation, resting and cooking; prefix estimates with ≈), catalogLabel (short relevant description, max 22 characters), and catalogIcon (existing LineIcon name). Copy these fields unchanged into the Android offline snapshot, along with source Markdown and updated sourceBlob. validate_recipes.py rejects missing or inconsistent metadata. Personal recipes require a duration and receive a default label/icon. Runtime live sync is not implemented; rebuilding the APK publishes updated bundled data. Bread timings are based on Kenwood BM450 750 g medium crust program chart (3:10 basic / 4:30 wholewheat) plus about ten minutes preparation. Other unstated totals are estimates, not measured durations.
