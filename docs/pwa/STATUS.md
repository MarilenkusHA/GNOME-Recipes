# GNOME CHEF PWA — этап 05

14.12.2026. **CI SUCCESS 52/52; сохранение готовки, переходы и таймеры реализованы, физическая/независимая приёмка открыта.** Код e951a32c7d8fb06632ea0eb1d437b26ff89d67a8; [CI](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482); [снимки/JSON](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482/artifacts/16746453770); [art](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482/artifacts/16746149123); [отчёт Астре](STAGE-05.md). Shell v22; отдельная IDB cooking v1, owner/run/rev, immutable public recipe snapshot, absolute deadline, 2 dishes/2 tabs, reload/offline/SW v22→v23 test. TEST package 12/111 API disabled. **Не опубликовано**: Netlify ready прежний commit_ref 632e75e57a64252293ce13972c763273be3199de (04.1). Только feature/chef-pwa-parity. L43–L46 — ограничения 05; L33/L41 уточнены локальной durable готовкой, не закрывают OS alarms и семейные функции. Следующий этап не начат.

---

# GNOME CHEF PWA — этап 04.1

14.12.2026. **CI SUCCESS 38/38, доступная часть главной готова; независимая/физическая приёмка открыта.** Код 26e7b9b67668fd2ec46b1ddb95ad48e49059c73f; [CI](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49260394306); [снимки/JSON](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49260394306/artifacts/16738475384); [art](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49260394306/artifacts/16737482476); [отчёт Астре](STAGE-04.1.md). Shell v20; 79/36 art, TEST package 12/111 API disabled. TEST https://gnome-chef-test.netlify.app/GNOME-Recipes/chef/; Netlify ready, опубликован commit_ref 632e75e57a64252293ce13972c763273be3199de; deploy 6b1fbfeafa45ff42a11d6708. Live HTTP/физический Safari открыты. Только feature/chef-pwa-parity. Ограничения L39–L42, предыдущие L33–L37 не закрыты автоматически. Следующий этап не начат.

---

# GNOME CHEF PWA — этап 03.1 / 04.0 R2

14.12.2026. **CI SUCCESS 30/30; главная доступной части реализована, независимая и физическая приёмка открыты.**

- Код 92af2026a273988d8bbcaccad5e16acd6a7b47a3; art e7729120b481cb069d42791ff03a8aed63d793fa; [CI](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49247343813); [снимки и JSON](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49247343813/artifacts/16732685927); [отчёт Астре](STAGE-04.0.md); [геометрия](HOME-04.0-SPEC.md). TEST https://gnome-chef-test.netlify.app/GNOME-Recipes/chef/; актуальный commit_ref проверить после публикации. API disabled. Shell v18. 12 public recipes / 111 images. Строгий choice v1, исходные editor fixtures, отказ повреждённого снимка. Никаких новых полей в книге.
- Главная — start, явный catalog, 6 категорий, рецепт дня, рекомендации, runtime таймеры, условные inbox/family. Pantry/calculator и durable cooking, реальные inbox/notebook — открытые зависимости, не фиктивный успех. 04.1 не начат. Сведения о неподтверждённых E2E/физических проверках — в отчёте/LIMITS.
- Только feature/chef-pwa-parity. Main/Android/editor/recipes/production/Supabase не менялись. Старые номера 04.1 в исходных матрицах для home заменены новым scope 04.0 R2; каталог и полный экран категорий не начаты.

## Архив отчёта 03

# GNOME CHEF PWA — этап 03

14.12.2026. **Доступная часть синхронизации реализована; CI SUCCESS. Физическая приёмка и согласование нового контракта открыты.**

- Ветка feature/chef-pwa-parity. Код 1c4c243d6a279128e9f14deff3b3ecbb45211751; [CI](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49242807114) 26/26; [отчёт для Астры](STAGE-03.md). 12 public recipes, 111 images в тестовом пакете, API disabled. Shell v16, версия книги SHA-256 отдельно. Обе source schemas и legacy/strict gate; ordered IndexedDB commit; immutable recipe/timer runtime snapshot; статус/повтор; синтетический choice v1 без публикации данных.
- Android №90 53887689c1c110941d6d7b78e24469df6750d9b2, integration ca3710b53eb4ef60e794fa4b7a57421c281ca511, main 5ba51a6a2fefc7072ac063ef32a089cb81bc48db. Изменения только chef/ и docs/pwa/. Нет изменений данных, дизайна, Android, production, Supabase, editor. TEST публикуется только после CI; verify commit_ref отдельно.
- Следующий этап 04 не начат. Сначала независимая проверка. Полноценный выбор, durable sessions и личные заметки остаются в своих этапах; физические проверки открыты.

## Архив отчёта 02

# GNOME CHEF PWA — этап 02

14.12.2026. **Общие компоненты реализованы, CI SUCCESS; физическая и пиксельная приёмка открыты.**

- Ветка `feature/chef-pwa-parity`; Android №90 зафиксирован 53887689c1c110941d6d7b78e24469df6750d9b2. Проверенная ревизия c074c25a13b7af4a233e5f06a611b642517efc49; [CI](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49214346735) 12/12, 11 геометрий × 2 движка. [Отчёт](STAGE-02.md), [карта 61 позиции](ASSETS-02.csv), [снимки](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49214346735/artifacts/16717819017).
- Оригинальные иллюстрации и 18 web-файлов, CSS бумага/рельеф, живые элементы, 5 разделов. Home и Timers пока рабочие переходные страницы, не финальные экраны. Старт catalog сохраняется до 04. SW v13, данные рецептов неизменны. Этап 01 регрессии зелёные. Физические iOS, VoiceOver, matched Android screenshots, точная геометрия открыты. 99,9% не измерено.
- main 5ba51a6a2fefc7072ac063ef32a089cb81bc48db; Android integration ca3710b53eb4ef60e794fa4b7a57421c281ca511 неизменны. Production, HA, Supabase не затронуты. Только ранее согласованный изолированный TEST gnome-chef-test.netlify.app, API отключён. Автоматический deploy после успешного CI; статус сверять по опубликованному commit_ref, не считать триггер публикацией.
- Следующий этап 03 только по отдельному поручению. Прочитать исходный TZ-PWA-03.md, этот STATUS и DATA.md, сохранить data.json и старые записи. Физическая приёмка пакетом. Не объединять с main.

## Архив отчёта 01

# GNOME CHEF PWA — 00.1 и 01

14.12.2026. **Автоматические проверки на обеих системах пройдены; физическая приёмка остаётся открытой.**

- Ветка `feature/chef-pwa-parity`, исходная точка 05ca3604aee8034c2049a97f7ebad3475ad6f9af. Последняя ревизия кода: [22a4c4d23bb017d08ecc95c1af29c54086b8f1fe](https://github.com/MarilenkusHA/GNOME-Recipes/commit/22a4c4d23bb017d08ecc95c1af29c54086b8f1fe); [финальный CI](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49203217300): CI success; Chromium success; WebKit success. SHA текущего документа брать из HEAD ветки. Документальный коммит не запускает этот CI.
- 00.1: [AUDIT-00.1.md](AUDIT-00.1.md), коммит d29a54b2d49dae9bb045505f898883576bea173d. Проверены 62 ID / 135 строк PARITY / 548 кандидатов ACTIONS / 15 маршрутов. Эталон Android 53887689c1c110941d6d7b78e24469df6750d9b2; дополнительная визуальная правка ca3710b53eb4ef60e794fa4b7a57421c281ca511 отдельно для 05. Телефонной приёмки нет.
- 01.1: manifest identity ./, standalone, русское имя, прежние иконки, закрываемая Safari-инструкция. 01.2: hash router, history/modal stack, восстановление query/category/scroll, безопасные fallback и private transient. 01.3: IndexedDB v1, raw backup, атомарная миграция и запись, owner namespaces, revision guard, read-only fallback. 01.4: shell SW v9, точные входные URL, waiting без принудительного захвата, отдельные публичные assets, запрет query/auth/private/editor/root. Код chef.js генерируется из четырёх модулей. data.json не изменён.
- Предыдущий подтверждённый запуск [49202785789](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49202785789) на 19658a18c4d1156ac5b2a4bb63552442720ed13f: 6/6 unit, syntax/bundle PASS, Chromium 2/2, WebKit 1/2 (миграция v3 прошла; page.reload crash). Это не успех всей QA и не результат устройства.
- Проверка main ref: 5ba51a6a2fefc7072ac063ef32a089cb81bc48db; Android integration ref ca3710b53eb4ef60e794fa4b7a57421c281ca511 — оба неизменны. Изменения только chef/, docs/pwa/ и изолированный workflow. Никаких deploy, Android builds, редактора, production requests, реальных уведомлений. Не объединять.
- [QA.md](QA.md), [PARITY.csv](PARITY.csv), [LIMITS.csv](LIMITS.csv), [DATA.md](DATA.md), [ROUTES.md](ROUTES.md) содержат текущие результаты и ограничения. Стадии 02–13 не реализовывались. Открытые проверки: реальные Safari/standalone iPhone/iPad, жесты/выгрузка/квота, OS icon, поздние графика/API/SQL/rare actions. Никакое исключение не принято за Елену.

## Передача
Остановиться на 01. Не переходить к 02 без отдельного поручения. До публикации завершить физическую QA и устранить незакрытые блокеры. Для последующего продолжения читать это резюме, AUDIT-00.1, QA и исходный комплект. Не переносить тестовый каталог, не очищать старые ключи.

## Архив статуса 00 (до поручения 00.1/01)

# GNOME CHEF PWA — этап 00 / статическая инвентаризация

Дата 14.12.2026. **Частично выполнено, приёмка открыта.** Код не менялся. Следующий этап 01 не начат. Не объединять и не публиковать.

- Ветка feature/chef-pwa-parity, создана от актуального main [5ba51a6a2fefc7072ac063ef32a089cb81bc48db](https://github.com/MarilenkusHA/GNOME-Recipes/blob/5ba51a6a2fefc7072ac063ef32a089cb81bc48db/chef/index.html). PWA baseline совпадает с ТЗ. До создания ref не найден; STATUS.md не существовал. Android [53887689c1c110941d6d7b78e24469df6750d9b2](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/MainActivity.java) — №90 versionCode 90, 0.1.88-review, home.gnome.chef.review.home. Поздний HEAD [ca9b5c59d9e236ce70e9c6b10da982878e732421](https://github.com/MarilenkusHA/GNOME-Recipes/commit/ca9b5c59d9e236ce70e9c6b10da982878e732421) ahead 1, изменены лишь docs/GNOME-CHEF-0.1.88-INTEGRATION.md (+12) и tools/Install-Chef088-Integrated.ps1 (+5/-5). Эталон оставлен прежним. Последняя передача: [integration](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/docs/GNOME-CHEF-0.1.88-INTEGRATION.md), [TZ11.2](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/docs/TZ-11-2-RPC.md), [TZ11.3](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/docs/TZ-11-3-PERSONAL-WORKSHOP.md). Не найдено ветки chef-pwa-parity до начала, поиск chef-pwa вернул пусто; полный поиск PR не подтверждён.
- [ROUTES.md](ROUTES.md) 15 routes, lifecycle/dialogs, ACTIONS.csv статический индекс; [DATA.md](DATA.md) 11/12 recipe discrepancy; [PARITY.csv](PARITY.csv) 135 строк, все 62 исходных ID, без статуса автотеста/устройства; [ASSETS.csv](ASSETS.csv) проверенные метаданные и пробелы; [LIMITS.csv](LIMITS.csv) 19 исходных гипотез + 5 открытых блокеров; [QA.md](QA.md) 28 QA.
- Главные расхождения: home/catalog nav, отдельные categories, recipe methods/calculator, durable multi-cooking, timer ownership/pause/history/notifications, pantry/shopping sources, plan week/leftovers, profile/auth recovery, notebook/inbox, personal workshop. Web signup/OTP уже есть вопреки README. Bundled 11 vs main 12; 11 общих имеют одинаковые группы, step IDs/images, дополнительно рекурсивно сравнили поля: ingredients/notes расходятся у 001–010, notes у 011. См. DATA.md.
- Разрешения: docs/pwa only. main, Android, recipes, HA, Supabase, production, APK, notifications не затрагивать. Push docs-only на новой ветке не соответствует ни одному из 5 существующих workflow triggers; прямой Pages settings GET недоступен. CI не запущен, не требовать фиктивный SUCCESS. GitHub API используется вместо локального git (DNS). Нет бинарных архивов/физических снимков, поэтому SHA256/px, полный runtime обход, все rare actions, полный SQL/production API контракт и full PR inventory остаются открыты. Реальные тесты и OS не проверены; исключения только Елена.

## Передача
Прочитать общий ТЗ, stage00 и этот статус; сначала закрыть открытые части 00-QA1/QA2, если Елена не примет ограниченный статический результат. Проверить HEAD и docs diff. Если Елена примет этап 00, выполнить исключительно 01: сохранить install identity, описать полный key migration, безопасные маршруты/history/SW без публикации. Последний SHA брать из git ref этой ветки, не подставлять SHA базы за SHA отчёта. Никаких изменений main/Android/production. Не переходить самостоятельно.

## Уточнение инвентаризации
- ACTIONS.csv: 548 строк-кандидатов (5 исходных классов), ссылки на SHA и строки; не runtime. PhotoTimerView L20 подтвердил длинное нажатие. Дополнены параметры RPC, ключи cookingSession и timer, сравнение структурных полей. Последняя передача прочитана до конца по Android HEAD ca9b5c59d9e236ce70e9c6b10da982878e732421.
- Первый документационный коммит fb7e539fd9b48a27dca66d44ea7e077bd0689963; GitHub ref после него подтвердил main и Android без изменения, 7 docs/pwa файлов; fetch_commit_workflow_runs(event=push) вернул [] (не SUCCESS). Второй коммит также только docs. Точный итоговый SHA брать из ветки. Статус приёмки остаётся частичным: нет полного trace достижимости и физических проверок, бинарных оригиналов, live config. Не начинать 01.
