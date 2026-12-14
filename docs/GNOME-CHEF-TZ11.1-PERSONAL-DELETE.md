# GNOME CHEF TZ11.1 — local personal recipe deletion

Scope: local only, no server or publication changes. Both entry points use a single confirmation and UUID lookup. Existing numeric IDs and photos remain intact. A high-water mark prevents ID reuse. Active cooking, pending timers and plan dependencies block deletion. Review submissions explicitly remain unchanged. No APK or emulator.

CI: independent compile-only workflow, existing tests plus PersonalRecipeDeleteTest. Physical verification is still required: two same-named recipes, cancel, delete from list and open recipe, last record, active timer and plan guard, relaunch, new recipe ID, profile count and unaffected notes/purchases. This is intermediate code; do not publish independently.
