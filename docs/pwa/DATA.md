# DATA — снимки, ключи и контракты
Эталон Android №90: 53887689c1c110941d6d7b78e24469df6750d9b2; базовая PWA/main: 5ba51a6a2fefc7072ac063ef32a089cb81bc48db. Статический аудит 14.12.2026.

## Каталоги (реально прочитаны JSON)
- [Android bundled](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/assets/recipes.json): Git blob 4f1f811ad0d7ea786e3c66b02ec1d9fc216ff507; schemaVersion=1, sourceBlob=3a4d9db8995d15ff5de242fa3ff777695285c305; объект recipes, 11 ID 1–11, groups/sourceMarkdown. Поля id,title,category,cookingTime,ingredients,groups,notes,sourceMarkdown,catalogLabel,catalogIcon,yieldLabel,basePortions,difficulty,recipeTip,dishImage,ingredientImage.
- [main data.json](https://github.com/MarilenkusHA/GNOME-Recipes/blob/5ba51a6a2fefc7072ac063ef32a089cb81bc48db/data.json): blob d2960e920deee60eeb7c7dd993a4055c214da057; массив 12 ID 1–12, stepGroups/markdown/file вместо groups/sourceMarkdown. Дополнительно №12 «Домашний батон на кефире», 4 группы, 7 шагов, recipes/photos/012.webp. Не переносить тестовый demo. Это данные репозитория Pages, не утверждение о live HTTP или фактическом каталоге установленного Android.
- [manifest](https://github.com/MarilenkusHA/GNOME-Recipes/blob/5ba51a6a2fefc7072ac063ef32a089cb81bc48db/recipes/sync-manifest.json): blob 198fb1e064e4761cb04a91d4d71f78d896177070, schema=1, ref=007a2a90e9cda436369da6de4e46c766f331d444, 112 files, iconRules. Android RecipeSync читает main manifest по raw URL, pinned ref, хэш манифеста как version, max file16 MiB/total512 MiB, snapshot с apkVersion/recipes/art/iconRules; поэтому установленная №90 может получить 12 после sync. Не считать bundled=runtime. Сеть не вызывалась.

|ID|Рецепт|Группы A/W|Шаги A/W|Последовательность ID и ссылки image|
|---|---|---|---|---|
|1|Белый хлеб на молоке|1/1|5/5|равны|
|2|Маньтоу|2/2|10/10|равны|
|3|Куриная грудка|4/4|9/9|равны|
|4|Куриные рулетики|4/4|11/11|равны|
|5|Ленивые хачапури|1/1|5/5|равны|
|6|Московские плюшки|3/3|9/9|равны|
|7|Сочная свинина|1/1|7/7|равны|
|8|Цельнозерновой хлеб|1/1|6/6|равны|
|9|Паста с креветками|1/1|7/7|равны|
|10|Свиные рёбра|2/2|10/10|равны|
|11|Ролл-торт|1/1|5/5|равны; dish/ingredient image 011 совпадают|
|12|Домашний батон на кефире|—/4|—/7|только main|

Сравнение выполнено JSON.parse: map id; groups/stepGroups length; flatMap steps; JSON.stringify step.id и image (пусто при отсутствии). Это не сравнение всех текстов, quantity, вариантов, байтов изображений или live. №1–10 без dishImage в обоих snapshots, legacy PHOTOS по точному title. [RecipeSync](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/RecipeSync.java), [build.gradle](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/build.gradle), [web](https://github.com/MarilenkusHA/GNOME-Recipes/blob/5ba51a6a2fefc7072ac063ef32a089cb81bc48db/chef/chef.js#L65). Web sync L66 проверяет массив непустой, integer ID/title/stepGroups, не уникальность/связи; fallback localStorage. L65 парсит DATA и PHOTOS как JSON, не выполняет код. asset L33 допускает только recipes/photos,ingredients,images и ASCII paths, не product-icons; отсутствующее фото — placeholder, шаг удаляет img.

## Ключи и хранение
Web [L18–19](https://github.com/MarilenkusHA/GNOME-Recipes/blob/5ba51a6a2fefc7072ac063ef32a089cb81bc48db/chef/chef.js#L18): JSON localStorage gnome-chef-web:catalog-cache (array), favorites (string ID[]), ingredients:<rid> (индекс→bool), steps:<rid> (step ID→bool), plan ([date,id,title]), shopping ([title,checked]). Отдельный sessionStorage gnome-chef-pending-invite UUID; query/hash чистятся. Session/family/recipes/photos/timers Map в памяти. Map key rid:step-timer index, {rid,end,title}; без owner/run/pause/restore/history. SW gnome-chef-pwa-v3, REQUIRED включает ../data.json; OPTIONAL ../index.html, icons/family art; skipWaiting, claim, удаление своих старых кэшей. Нет account namespace, migration version, atomic write. Семейный ID family-UUID используется detail; локальные отметки могут пережить logout. Не читать реальные localStorage/токены. Схема миграции этап 01: snapshot исходных ключей, counts/IDs, транзакции, откат, повтор; не менять здесь.

Android SharedPreferences chef ([L125](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/MainActivity.java#L125)): favorite:<id>, recipe:opens:/lastViewed:/cooked:, portions:base:/target:, appliedFactor:, factor:, variant:, catalog:order, pantry, shopping, journal, personalRecipes, plan:, plan:target, profile:name/nameConfigured/avatar/dark/gestureZoom, profile:family:, push:recipes, notificationPrompted, cloud:owner/email, invite:name:, chef:tap, home:day/order. Cooking: cooking:recipe,selectedMethods,methodRecipe,recipeSnapshot,startedAt,focus,position,planUid,planPortions,planIngredientChoices,planRoute; session migration CookingSessionPrefs/CookingSessions; timer:recipe/label/session/duration, duration:, step:. Это инвентарь обнаруженных литералов, динамические ключи/полная migration map открыты. [FamilyCloud](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/FamilyCloud.java) использует Android Keystore alias gnome-chef-session-v1 и owner binding; refresh/session file; не переносить Android credentials.

## SDK, build и ресурсы
[AndroidManifest.xml](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/AndroidManifest.xml): INTERNET, REQUEST_INSTALL_PACKAGES (исключить), POST_NOTIFICATIONS, SCHEDULE_EXACT_ALARM, FOREGROUND_SERVICE, FOREGROUND_SERVICE_MEDIA_PLAYBACK, WAKE_LOCK, TTS query; BellService, TimerAlarm, PlanAlarm, ChefPush (FCM), singleTop portrait activity, gnomechef://invite/join. Gradle minSdk24/target35/compile35, Java17, Firebase Messaging24.1.0, versionCode90, review suffix. prepareChefArt, prepareRecipePhotos, prepareRecipeStepArt, prepareRecipeIngredientArt, prepareProductArt, prepareLauncherArt, master V1.0/V1.1/V1.2, MyRecipes pack with verified archive SHA256. Не переносить SDK, сборщик, APK или review fixtures. ASSETS.csv фиксирует Git blobs и размеры в байтах; pixel/SHA256 отдельных ресурсов не подменять blob SHA1.

## API (только исходники; никаких запросов к production)
Один существующий ref xekbzeeiohkuboxveezn. Auth: signup(email,password,data.display_name), recover(email), resend(email,type signup), verify(email,token,type), PUT user(password/display_name), token password/refresh_token, GET user, logout scope local. Web L48–63 использует signup/verify/password/refresh/user/logout; recovery/resend/update display_name отсутствуют. Android FamilyFailure классифицирует ошибки; web упрощённый HTTP/error toast. Auth redirect allowlist не проверена.

|Операция|Android аргументы / источник|Web baseline|
|---|---|---|
|chef_create_family|p_name (FamilyCloud L165)|есть|
|chef_invite|p_family,p_email L166|есть|
|chef_join|p_token UUID L167|есть|
|chef_leave_family|{} L168|нет|
|chef_admin_roster|p_family L171|нет|
|chef_revoke_invite|p_family,p_email,p_expires_at L173|нет|
|chef_remove_member|p_family,p_user L174|нет|
|families / members|GET chef_families select=id,name,owner_id; chef_members select=user_id,role, family_id|есть|
|chef_shared_recipes|GET family_id, select id,title,recipe, POST family_id/title/recipe|есть; не доставка|
|chef_backups|POST schema_version=1,payload L186|нет; restore не обещать|
|chef_people, chef_book, chef_notebook_page/save, chef_member_recipes, chef_family_results/media, chef_family_inbox|MainActivity и ТЗ; сигнатуры и актуальная доступность ещё не сверены полностью|нет|
|chef_send, chef_ack, chef_inbox, chef_device|MainActivity/FamilyCloud/ChefPush, DeliveryGate; не подменять FCM web|нет|
|chef_own_notes, chef_delete_own_note, chef_workshop_mine/submit/result|MainActivity L3507,6831,7065; полный контракт этап 12|нет|
|chef_workshop_personal_submit|p_source uuid,p_request uuid,p_data jsonb|нет|
|chef_workshop_personal_link|p_source uuid,p_id uuid|нет|
|chef_workshop_personal_preview|p_source uuid → opaque version/items|нет|
|chef_workshop_personal_confirm|p_source uuid,p_version jsonb → confirmed/conflict/closed|нет|

[Реестр миграций Android](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/supabase/migrations/20261210000100_family.sql): 20261210000100_family.sql, 20261211000100_admin_roster.sql, 20261212000100_inbox.sql, 20261212000200_push.sql, 20261212000300_catalog.sql. На main этот путь API вернул 404; это не доказывает отсутствие схемы production. [TZ-11-2-RPC](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/docs/TZ-11-2-RPC.md) описывает четыре RPC и старое «Not deployed»; [integration](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/docs/GNOME-CHEF-0.1.88-INTEGRATION.md) позднее сообщает о применении миграции 20261214013506 с согласия, сохранении RLS и проверке изолированных ролей; физический PostgREST тест ещё открыт. [TZ-11-3](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/docs/TZ-11-3-PERSONAL-WORKSHOP.md) требует durable journal, owner, UUID и проверенный receipt; не связывать по названию/дате. В этой работе deployment/состояние БД независимо не подтверждались. Ни ключи, ни токены в отчёт не включены.

## Уточнение 00: структурные различия и фактические вызовы

Полный рекурсивный compare значений с сортировкой ключей JSON, после сопоставления groups↔stepGroups и sourceMarkdown↔markdown: у №1–10 различаются ingredients (в bundled массив, в main поле отсутствует или null — проверить fallback Markdown) и notes; у №11 только notes. Остальные поля, присутствующие в Android snapshot, включая сами группы/шаги, равны после сопоставления. Поле file в main не присутствует в Android snapshot. В отчёте интеграции №90 отдельно указаны исправления отображения приправ №3/4 и альтернативы №11: [передача на актуальном Android HEAD](https://github.com/MarilenkusHA/GNOME-Recipes/blob/ca9b5c59d9e236ce70e9c6b10da982878e732421/docs/GNOME-CHEF-0.1.88-INTEGRATION.md). В raw Android ingredients №3 «Соль, чёрный перец» / «По вкусу», №4 «Соль, перец» / «По вкусу»; не копировать эту строку как радио-альтернативу. Уточнить нормализацию RecipePageRules на этапе 05, не менять источник.

[CookingSessions](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/CookingSessions.java#L8): PREFIX=cookingSession:v1:, ID=cooking:sessionId, LAST=cooking:lastActive; checkpoint L87, migration L113; [CookingSessionPrefs](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/CookingSessionPrefs.java#L34) копирует before/after, diff и SharedPreferences.Editor transaction. [ChefTimers](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/ChefTimers.java#L57) timer:session/title/run/end/duration/paused/acknowledged, UUID run на start, pause фиксирует остаток, resume новый deadline; не переносить raw prefs без нормализации.

|RPC|Фактически передаваемые параметры в исходнике №90 (не гарантия сервера)|
|---|---|
|chef_people|{}; FamilyCloud L139|
|chef_book|p_family; FamilyCloud L144; p_family,p_kind,p_id в MainActivity L3579|
|chef_notebook_page|p_family,p_index,p_id,p_kind (null если нет); MainActivity L3162; также p_family,p_index L3352|
|chef_notebook_save|p_family,p_id,p_expected_updated,p_title,p_ingredients,p_preparation,p_photo; L3497; false → конфликт/недоступно, текст остаётся|
|chef_own_notes|p_family; p_family,p_id; L3509/3527|
|chef_delete_own_note|p_family,p_id; L3550|
|chef_member_recipes|p_family,p_member,p_offset; L6891/6911|
|chef_family_results|p_family,p_id; L6967/6982|
|chef_family_result_media|p_family,p_id,p_slot (cover или slot); L6945/7002|
|chef_inbox|p_delivery (nullable); FamilyCloud L135; в ТЗ также имя chef_family_inbox, подтверждение этой отдельной функции не получено|
|chef_send|p_family,p_to,p_kind,p_id,p_request; MainActivity L2999|
|chef_ack|p_delivery; L2948; проверка account и onPreDraw/view shown/foreground перед запросом|
|chef_device|p_device,p_token (nullable); FamilyCloud L158; токен Android, не web subscription|
|chef_workshop_mine|{} или p_offset или p_id; L6810/6833/6852|
|chef_workshop_result|p_id; L6871|
|chef_workshop_submit|p_request,p_data; L7135|
|chef_workshop_personal_submit/link/preview/confirm|[PersonalWorkshop](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/PersonalWorkshop.java#L80) L80/93/121/165, SQL [ops/chef088-personal-withdraw.sql](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/ops/chef088-personal-withdraw.sql) — create function public signatures совпадают с таблицей выше; return jsonb/boolean/jsonb/jsonb|

[MainActivity](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/MainActivity.java), [FamilyCloud](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/FamilyCloud.java). Никаких живых запросов, проверки разрешений, redirect allowlist или фактической развернутой схемы не проводилось. Подробный DDL аудит исходных миграций и read-only проверка серверной версии остаются открытыми.

## Этап 01: хранилище

https://github.com/MarilenkusHA/GNOME-Recipes/blob/22a4c4d23bb017d08ecc95c1af29c54086b8f1fe/chef/storage.js. IndexedDB gnome-chef-web-v1, objectStore records, key snapshot: schema=1, migration.complete/keys/quarantine, legacy (исходные строки prefix gnome-chef-web:), catalog {rev,data}, scopes guest и user:<verified UUID> {rev,data}. До migration marker записать draft, прочитать и сравнить JSON, marker и commit в одной transaction. При ошибке read-only fallback на старый raw, без удаления и перезаписи localStorage. Повтор init не дублирует данные. Если старые ключи изменились после миграции, сохранить legacyAfterMigration, migration.legacyChanged, не объединять автоматически. Старый controller v3 держит новый интерфейс read-only до активации. Публичный catalog отдельно от owner; conflict revision не перезаписывает устаревшие данные. Не фильтровать отсутствующие публичные ID по текущему каталогу; family-UUID неизвестного владельца только raw/quarantine, не назначать guest или случайному user. Сессия только в памяти, auth re-login этап 10. Нет обещания переноса между origin/устройствами. Список ключей и форматы до миграции — AUDIT-00.1.md. Тестовые исходные состояния chef/tests/legacy-fixture.json; data.json неизменён.


## Этап 03 — актуализация
См. [STAGE-03.md](STAGE-03.md): источник web same-origin data.json; optional manifest (Git blob SHA-1 + size) при наличии, version SHA-256 bytes независимо от SW. Не требуется GitHub API. Strict gate отделён от legacy migration. Catalog metadata issued/accepted/version/source/manifest/checkedAt в той же IDB транзакции; scope data не меняется. chef/book.js — модель и pure choice projection, source-tagged contribution, legacy ingredients без выдуманных ID. 12/11, 91 шаг, 45 таймеров, 90 image refs, 3-rest без изображения. Не менять source. Runtime pin рецепта и таймера, не durable session. Неутверждённые linked fields отклоняются. CI https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49242807114.

## 03.1 — choice v1 R2
PWA strict 1–40 groups, ID 64 ASCII, Unicode code points 200, manifest icon evidence + transactional validation, exact editor e255742 fixtures. No catalog mutation. 92af2026a273988d8bbcaccad5e16acd6a7b47a3, [CI 30/30](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49247343813), [JSON report](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49247343813/artifacts/16732685927). Android 0d4b740 / editor original schema not changed; cross-branch release not approved.


## 05 — отдельный cooking v1
chef/cooking.js, DB gnome-chef-cooking-v1 v1, objectStore owners, key guest | user:<verified UUID>. Envelope schema=1/rev/sessions/timers/quarantine. Session run UUID, snapshot public recipe + SHA256 JSON, stable stepId, created/updated, settings {portions, methods, choices, equipment, legacyRoute}, products & checked. Timer run UUID, session run|null, stepId|null, slot, title, duration, end absolute, remaining pause, status running/paused/done, notified, rev. Commands reread current owner state in one IDB transaction; epoch/scope guard, run/rev CAS, quarantine isolated rows, no overwrite unsupported schema. Claim atomic; visual foreground toast only, no OS alarm. No private recipe cache, tokens, server sync. Guest/verified profile isolation; existing bindSession/dropSession hook, future 15.3 verified membership/ACL and separate family-owner scope. Rollback preserves IDB. [CI](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482), [report](STAGE-05.md).
