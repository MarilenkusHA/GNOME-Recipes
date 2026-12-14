# GNOME CHEF — PWA №06.1 — TEST — SUCCESS

Дата: 2026-12-14. Отчёт для независимой проверки Астрой. Production не изменён.

**[Постоянный адрес](https://gnome-chef-test.netlify.app/GNOME-Recipes/chef/)** · [build.json](https://gnome-chef-test.netlify.app/build.json). Маркер `TEST · этап 06 · 9452a8941406`. Safari → Поделиться → На экран Домой → Добавить. Если TEST уже установлен, закрыть все его окна и открыть снова, не удалять приложение и не очищать личные данные.

## 1. Ревизии, перенос и границы

| Параметр | Значение |
|---|---|
| Принятый код | 6d090a2d0d56d8952599afeec9db26b3d496571b |
| Источник integration HEAD (не изменён) | 269eb05e463857129562cb82b13e0d5128da4176 |
| Предыдущий фактический deploy SHA | 632e75e57a64252293ce13972c763273be3199de |
| Предыдущий parity HEAD | 513ed3402ab422325db4e444c3de0e1c34071817 |
| Общий предок | e951a32c7d8fb06632ea0eb1d437b26ff89d67a8 |
| Новый опубликованный merge | 9452a894140624694847e47e93f146b1aa88a68a |
| Ветка TEST | feature/chef-pwa-parity |
| Временная ветка QA | feature/chef-pwa-06-test-transfer |
| Site ID | e1772ec4-b6e8-4420-9be6-d19d3fa4de26 |
| Старый deploy | 6b1fbfeafa45ff42a11d6708 |
| Новый deploy | 6b1fecfaba39ef30b4eb6054 |
| Netlify опубликовано (UTC) | 2026-12-14T13:20:06.134Z |
| Каталог | .chef-preview-dist |

[Netlify deploy](https://app.netlify.com/sites/e1772ec4-b6e8-4420-9be6-d19d3fa4de26/deploys/6b1fecfaba39ef30b4eb6054). Netlify ready/current, commit_ref = merge SHA, branch = parity, один новый deploy, без functions/edge functions. Старый [deploy](https://app.netlify.com/sites/e1772ec4-b6e8-4420-9be6-d19d3fa4de26/deploys/6b1fbfeafa45ff42a11d6708) записан для восстановления.

Ветки разошлись на 31 и 1 коммит. Единственный дополнительный коммит parity изменил шесть файлов документации этапа 05. Создан настоящий merge с двумя родителями: 513ed340... и 269eb05e..., сохранивший все шесть blob. [Diff с принятым кодом](https://github.com/MarilenkusHA/GNOME-Recipes/compare/6d090a2d0d56d8952599afeec9db26b3d496571b...9452a894140624694847e47e93f146b1aa88a68a) содержит только семь docs/pwa/ файлов: DATA.md, LIMITS.csv, PARITY.csv, QA.md, STAGE-05.md, STAGE-06.md, STATUS.md. Защита ветки не включена, rulesets пусты, открытых PR в parity нет. Временная ветка от исходной parity; QA-коммиты не перенесены в TEST. Только после preflight выполнен fast-forward parity с expected SHA и force=false. Источник integration не изменён. Main, GitHub Pages, Android, редактор, каталог, DNS, production Supabase, ключи, роли, реальные уведомления не затронуты. Новых сайтов, доменов и платных ресурсов нет. Контекст production Netlify — только для отдельного TEST. Netlify connector не возвращает полный список custom aliases и build settings, поэтому сопоставлены предоставленные основной/branch URL, фактические branch/commit_ref, README, netlify.toml и байты HTTPS; полный скрытый список алиасов административного UI не проверен. Прямой DNS из чата не работал, сетевые проверки выполнены на Actions runner.

## 2. CI, до и после размещения

| Запуск | Итог |
|---|---|
| [49285081624](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49285081624) | SUCCESS, 70/70 TAP, отдельно 77 SQL NOTICE PASS |
| [49295274552](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49295274552) | Preflight, packaged 2/2, старая HTTPS-мета и профили, 167 файлов PASS; итог FAILURE из-за неверного клика в QA: заголовок вместо кнопки |
| [49295697501](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49295697501) | Штатный parity CI SUCCESS, 52/52, 0 fail/skipped; проверка artwork не внесла новых коммитов |
| [49296314591](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49296314591) | Chromium полный PASS, WebKit дошёл до двух готовок/завершения; MiniBrowser exit 134 при закрытии всех вкладок, общий FAILURE |
| [49296921271](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49296921271) | SUCCESS, job 151678660989, все steps success, реальный HTTPS и изолированный old→new в обоих движках |

Сравнены TAP имена jobs 151637530049 и 151674387992: 70 и 52 уникальных имени, все 52 входят в 70, оставшиеся 18 (16 unit + 2 family E2E) относятся к изолированному семейному контуру; файлы тестов и runtime совпадают с принятым CI. Предпубликационный gate: exact diff, старый HTTPS, штатный bundle --check, packaging, 2/2 packaged regression, сохранение двух старых браузерных профилей. Для локального runner создавалась настоящая локальная перспективная ветка parity на точном merge SHA, без remote push и без изменения BRANCH/GITHUB_ACTIONS/CHEF_LOCAL_QA/NETLIFY. Штатный netlify.toml: `python3 -m pip install --disable-pip-version-check Pillow==11.3.0 && python3 chef-preview/build.py`, .chef-preview-dist. Точная сборка, не статические макеты. QA-скрипты только в временной ветке, [skip netlify], не включены в publish. Во втором исправлен только выбор фактической кнопки; в третьем предотвращён краш браузера при закрытии последней вкладки (пустая вкладка + обычный browser context); проверки не ослаблены, CSP/runtime не менялись. Повторные QA не инициировали новый deploy.

## 3. HTTPS и упаковка

До: build.json SHA 632e75e57a64252293ce13972c763273be3199de, shell b925d6eab343c5c3. После: SHA 9452a894140624694847e47e93f146b1aa88a68a, shell 1c64dd7f56392687. test=true, branch=feature/chef-pwa-parity, production_api_enabled=false, 12 публичных рецептов, 111 изображений. Все 167 файлов пакета (исключая управляющий _headers) проверены по HTTPS с cache-busting и SHA-256, точное совпадение. Отсутствующий JS — 404, MIME JS/CSS корректный, manifest id/scope/start_url = ./, MIME manifest application/octet-stream (физическая установка не проверена). SW no-store, shell no-cache, X-Robots-Tag noindex, nosniff, HSTS, CSP connect-src 'self', no external network. Проверены иконки, шрифты, изображения, данные, семейный CSS и скрипты. Не опубликованы QA-сервер, скрипты тестов, секреты и личные данные. Штатный публичный seed для искусственной миграции сохранён как в прежнем TEST. Авторизация и рабочий API отключены в bundle и CSP.

| Файл | SHA-256 |
|---|---|
| chef.js | 5589798a5758bf02faa20e257dc4ec3de82b6fdace47fe2553a22c59c22c1bb7 |
| chef.css | 7caf76a1b276597af254b5dc686f69366029535381863c466c5d1734e8167568 |
| family-v2.css | 64246c0d119ecf84c07ce9df5b1670830f704d2bd998f4d8a52ea155c69879d1 |
| sw.js | ecdc330079c4c4e205de8df193e66870fd444d901c2f46127b4d94c1f0f41742 |
| manifest.webmanifest | f4a6cd8536998d3498cbb37ce85f33f96e5e792e55f9f58c4e95fea2cf11433f |
| build.json | 4d831bc4ba232692f9e5f4d6777ae3f917690c920698f5dd2d939cad98bd4baf |

## 4. Приёмочная матрица

| Сценарий | Chromium | WebKit |
|---|---|---|
| Чистое открытие реального HTTPS, marker, действующий SW scope и bundle hash | PASS | PASS |
| Главная, каталог, фото, рецепт | PASS | PASS |
| Начать готовить, таймер на фотографии, пауза / продолжить | PASS | PASS |
| Две готовки, переход из конкретной строки главной и нижнего меню | PASS | PASS |
| Завершение одного блюда сохраняет другое и его таймер | PASS | PASS |
| Две вкладки, переключение вкладок, повторное открытие, локальный offline | PASS | PASS |
| Реальное обновление старого TEST на постоянном адресе | PASS, из профиля до deploy | Профиль до deploy сохранён; полный переход воспроизведён на изолированном origin |
| Exact old package → new package на одном изолированном origin | PASS | PASS |
| 390×844, 844×390, 820×1180, 1180×820 | PASS | PASS |
| Семейный API отключён, password field отсутствует | PASS | PASS |
| pageerrors / external | 0 / 0 | 0 / 0 |

В первом QA Chromium из сохранённого до размещения профиля показал сначала маркер 04.1, затем 06; активный bundle совпал с новым SHA-256. В финальном QA точная прежняя сборка воспроизведена локально (совпавший shell b925d6eab343c5c3), обе старые вкладки сохраняют старые JS/CSS до ухода, waiting worker затем активируется, новые JS/CSS/family CSS совпадают, избранное сохраняется, offline reopen проходит. Старый TEST cache остаётся, новый worker его не использует, смешения нет. Отсутствие циклов наблюдалось в сценариях открытие/закрытие/повторное открытие; не физический BFCache, не полный iOS lifecycle. Оба реальных отчёта содержат guestCooking/photoTimer/pauseResume/twoCooking/completionPreservesOtherRun/returnFromHome/twoTabs/reopen/offline/familyDisabled=true. Все четыре итоговых JSON отчёта errors=[] external=[].

## 5. Артефакты и снимки

* [16754886722](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49295274552/artifacts/16754886722), 3 815 784 bytes, sha256 f32bac1d271d9e41e07f6c1e5f44b80ae2e097dff6927555491c5fa804b6b162. Старый build.json, preflight, HTTPS hashes, сохранённый старый SW Chromium/WebKit, реальный Chromium old→new и снимки главной.
* [16755928095](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49296314591/artifacts/16755928095), 14 779 855 bytes, sha256 74e41ca54f89c48e6477f64ed6520bd20883b2639521b77feb9d54391fa486a8. Chromium весь сценарий, WebKit до краша автоматизации, кадры обоих движков.
* **[16756695540 — финальная HTTPS-приёмка](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49296921271/artifacts/16756695540)**, 15 005 271 bytes, sha256 c4169fc0e00d31466b5a95eeff3ee00412af54e730cd35f589921a52a408724c. ZIP скачан и SHA-256 сверен, 34 файла, 24 PNG реального HTTPS сайта, 4 JSON сценариев, build.json, manifests SHA-256 и headers. Кадры: webkit/chromium-home-390x844, -844x390, -820x1180, -1180x820; cooking тех же размеров; catalog, recipe, two-cooking, family-disabled. Предоставлен отдельный самостоятельный HTML-отчёт с ключевыми кадрами без большого ZIP.
* **Изолированное семейное QA, не публичный TEST:** [16751071713](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49285081624/artifacts/16751071713), sha256 9c6399eff13a60852af575e00e9254988f1b8e67d5266e27668400404f1f5025. ZIP скачан, SHA-256 сверен, пять выбранных PNG WebKit сверены с family-acceptance-manifest.json: 3-families-duplicate, picker-820x1180-1, incoming-other-family, draft-restored, integration-home-cooking-family. Только искусственные тестовые семьи.

## 6. Ограничения, восстановление и сдача

На TEST нет рабочего входа, семейного блокнота, приглашений, доставки, восстановления авторизованного профиля или FCM. Не имитируется авторизация/доставка. Гостевой режим локален. WebKit/Chromium не физические iPhone/iPad; реальное сворачивание/блокировка iOS и системный сигнал не проверялись и не обещаются, Safari и standalone storage могут отличаться. В stderr второго WebKit запуска были CSP сообщения об inline script/style, включая инъекции автоматизации; политика не ослаблялась, в финальном тесте убрана инъекция Playwright для отключения анимаций, внешний трафик 0. Полный скрытый список доменных алиасов и фактические UI build settings недоступны через connector, без изменения настроек. Старая сборка сохранена как известная исправная ревизия; при проблеме безопасности/загрузки восстановить проверенное состояние только TEST без переписывания Git (корректирующий коммит к прежнему дереву с проверкой). Откат не потребовался. Документ добавлен с [skip netlify] без исполняемых изменений. Новая публикация стабильной версии запрещена. К следующему этапу не переходить.
