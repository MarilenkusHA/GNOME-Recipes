# 00.1 — уточнение перед этапом 01

База ветки 05ca3604aee8034c2049a97f7ebad3475ad6f9af; Android эталон 53887689c1c110941d6d7b78e24469df6750d9b2 сохранён. AGENTS.md прочитан. Исходный комплект и дополнительное поручение 14.12.2026 прочитаны. CSV parser с кавычками и разделителем ;: PARITY 135 строк, 13 столбцов, 135 уникальных под-ID; все 62 ID совпадают с исходным PARITY из ZIP (сверка списка). ACTIONS 548 уникальных ID, 8 столбцов. LIMITS 24×13, ASSETS 26×12; некорректных ширин нет. ACTIONS — кандидаты, не подтверждённые сценарии.

## Привязка маршрутов к этапу 01
См. ROUTES.md (Android MainActivity render L369–384, navigate L2121, onBackPressed L199–200, lifecycle L123–198). Целевая маршрутизация 01 не рисует отсутствующие экраны и не создаёт готовку.
|Маршрут Android|Достижимая точка / возврат Android|PWA 01|
|---|---|---|
|home|старт; back системный|безопасный catalog, сообщение; 04|
|catalog|нижнее меню, категории, профиль; back home/categories|catalog, фильтр и scroll|
|categories|home, плитка → catalog; back home|catalog, сообщение; 04|
|recipe|selectRecipe, план, доставка; back catalog/plan|публичный числовой ID, back к предыдущему экрану|
|recipeSteps|из recipe, обратно recipe|recipe при наличии ID; 05|
|calculator|home/recipe; back recipe|recipe или catalog; 05|
|cook|start/resume, timer/plan; checkpoint, назад recipe|recipe/catalog, без создания процесса; 06|
|cookTimer|timer intent run, возврат к cook|recipe/catalog; 06/07|
|cookComplete|finish, назад recipe|recipe/catalog; 06|
|timers|колокольчик, intent; back previous|catalog; 07/08|
|pantry|home; back home|catalog; 09|
|shopping|recipe, profile, plan, home; back source|shopping; browser history|
|plan|нижняя панель, intent; back home|plan; рецепт → back plan|
|memberCatalog|profile; back profile; restore profile|family, без private ID; 11|
|profile|нижняя панель/home settings; back home|family; 10|

Web source trace: chef.js baseline L28–29 show/nav → render L64; card L35 and plan L45 → detail L40, family L61 → private detail (не восстанавливать из URL); L36 filter writes query/category, L30–32 favorite, L41–42 ingredients/steps/reset, L44 plan date/id, L46–47 shopping. L26–27 modal/close, L43 timer in Map, L14 signup OTP and L61 invite/roles dialogs; upper window must close before route. L12–16 external invite captured to sessionStorage and stripped, no credentials/private content in route. L67–69 startup cache, online/visibility reload, SW. 01 adds history and restore without network write; guest and user partition on verified login/logout. Future notification intent does not create session. Rare actions and physical reachability remain assigned to 02–13 in PARITY/ACTIONS.

## Future visual requirement 05
[ca3710b53eb4ef60e794fa4b7a57421c281ca511](https://github.com/MarilenkusHA/GNOME-Recipes/commit/ca3710b53eb4ef60e794fa4b7a57421c281ca511) — separate approved correction to showMethodDialog, MainActivity.java: fit to content; no unnecessary scroll; olive artwork alignment, selected paper gradient, radio, equal choice widths and controls. Keep original #90 reference and this supplementary visual diff; compare on equal content/width in 05. No phone acceptance.

## Baseline key inventory (before migration)
prefix gnome-chef-web: catalog-cache (nonempty public recipe array); favorites (string IDs); ingredients:<rid> (index → bool); steps:<rid> (step ID → bool); plan ([date,id,title]); shopping ([title,checked], no recipe ID); sessionStorage gnome-chef-pending-invite UUID (not migrated). Old Map timers rid:step-timer index {rid,end,title} only memory, not persisted. Session/family memory only, no owner on old keys. Legacy family-UUID entries cannot be attributed to an account; retain original raw values separately, don't transfer to authenticated user. Public IDs may outlive catalog; don't prune missing IDs (including 12). 11 bundled Android != 12 main; no replacement, no data.json change. See DATA.md. Test inputs in chef/tests/legacy-fixture.json, synthetic only.

## Dependencies vs open questions
01 requires local browser/IDB/SW, origin/scope, verified login owner for namespace, legacy keys and public catalog. No production API, SQL, graphics, Android, editor, notifications or physical acceptance required to implement. Physical iPhone/iPad Safari + installed mode, storage sharing/eviction, icon, full graphics hashes, later SQL/API and rare actions still open L01–L24. Direct git DNS failed; use GitHub connector, preserve branch HEAD; no deploy. 
