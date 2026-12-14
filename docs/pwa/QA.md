# QA — план и результаты этапа 00
Эталон Android №90: 53887689c1c110941d6d7b78e24469df6750d9b2; базовая PWA/main: 5ba51a6a2fefc7072ac063ef32a089cb81bc48db. Статический аудит 14.12.2026.

## Выполнено
- unzip -l, unzip -o, SHA256 архива 2793832375bbae9d64d9da83ab5e4a7d2139419991b19d2bfc1de36daf04c1c8; основной документ 684137c35a8689886ce72f28cdbd704e6d46d2b047beea31dfc1a7bef7daa8b4; 22 файла. Прочитаны общий документ и stage00; CSV UTF-8 semicolon (62 исходных требований, 19 ограничений, 28 QA); размеры четырёх PNG через PIL.
- git ls-remote не выполнен: DNS недоступен. Альтернативно GitHub connector: fetch commit/ref, fetch_file, directory listings, compare commits. main=5ba51a6a2fefc7072ac063ef32a089cb81bc48db, Android=53887689c1c110941d6d7b78e24469df6750d9b2, интеграционная ветка=ca9b5c59d9e236ce70e9c6b10da982878e732421; сравнение ahead=1, только docs integration и tools installer. feature/chef-pwa-parity первоначально отсутствовала (GET ref 404 / search branches empty), создана от main. docs/pwa на main отсутствует. Не было локального worktree/git status; состояние проверено через ref/tree API.
- JSON.parse и сравнение ID/групп/шагов/image: 11 общих, 12-й только main, DATA.md. Проверено 6 web-файлов (chef.js/index/css/SW/manifest/README; CSS просмотрен не полностью), MainActivity получен целиком, извлечены маршруты/часть обработчиков/ключи, FamilyCloud/RecipeSync/build/manifest, список тестов и ресурсов. Полный trace всех методов и бинарные хэши не завершены.
- Workflow inventory на main: android-apk push paths app/**, build.gradle, settings.gradle, сам workflow; personal push main + workflow path и worker if main; import-mobile recipe-inbox + inbox/*.zip; publish-recipe-sync main + recipe paths; validate-recipes main + recipe paths. Изменения только docs/pwa/** на новой ветке не совпадают ни с одним push trigger. GET Pages settings connector не разрешён; ветка ранее не существовала, не выбирался источник Pages, workflow deploy отсутствует. Не запускались вручную CI, APK, publish, notifications, Supabase. Проверка фактического нового коммита — compare до движения ref и после. CI для docs не предусмотрен; отсутствующий run не PASS.

## Приёмка 00
- 00-QA1: 7 обязательных файлов подготовлены, реальные SHA и ссылки присутствуют. Статический аудит частичный: бинарные оригиналы, полные API/миграции, снимки/реальное поведение не подтверждены. Не объявлять весь этап принятым.
- 00-QA2: 135 детализаций требований, все 62 parent ID, карта 15 маршрутов. Действия приложения не изменяются; полнота всех редких действий и runtime достижимости пока не доказана. Открыто L20–L24. Проверить diff только docs/pwa, main ref неизменный; никаких исключений не принято.

## QA по этапам (план из ТЗ, все не запускались)
|ID|Проверка|iPhone Safari / иконка|iPad Safari / иконка|
|---|---|---|---|
|01-QA1|Миграция старых данных дважды, сбой, откат, без дублей|не проверено|не проверено|
|01-QA2|Глубокая ссылка, offline, quota, SW fail и возврат|не проверено|не проверено|
|02-QA1|Компоненты 320,375,390,430,768,820,1024, landscape|не проверено|не проверено|
|02-QA2|Длинный русский текст, 150/200%, клавиатура, поворот|не проверено|не проверено|
|03-QA1|ID, шаги, варианты, изображения обоих источников|не проверено|не проверено|
|03-QA2|Обрыв, две вкладки, старый ответ, удалённое блюдо, HTML|не проверено|не проверено|
|04-QA1|Все плитки, фильтры, сброс, 1/2/5/11/21, неизвестное время|не проверено|не проверено|
|04-QA2|Главная 0/1/2 готовки, inbox, ручной таймер|не проверено|не проверено|
|05-QA1|Один путь/замес/прибор/две группы/запрещённое сочетание|не проверено|не проверено|
|05-QA2|Порции ×2/назад, начинка, покупки, соль/перец, 30 шагов|не проверено|не проверено|
|06-QA1|Хачапури и маньтоу, reload/обновление, разные шаги/порции|не проверено|не проверено|
|06-QA2|Cancel/back/last/finish/refuse, без дублей и потерь|не проверено|не проверено|
|07-QA1|0/1/2 блюда × 0/1/2 таймера + manual/paused/expired|не проверено|не проверено|
|07-QA2|Закрыть A, B продолжает, stale ack, завершение отменяет|не проверено|не проверено|
|08-QA1|Видимость, блокировка, выгрузка, offline, deny, focus, silent|не проверено|не проверено|
|08-QA2|30s и долгий, два запуска, отказ audio, автостоп|не проверено|не проверено|
|09-QA1|Общая мука/ручная/по вкусу, удалить источник, дубль|не проверено|не проверено|
|09-QA2|4 приготовлено/2 съедено/2 остатки, запрет пятой, перенос|не проверено|не проверено|
|10-QA1|Гость A→logout→Б, истечение, почта, сеть, поздний ответ|не проверено|не проверено|
|10-QA2|Клавиатура, закрытие, назад, текст, settings update|не проверено|не проверено|
|11-QA1|A/Б/В, 3 вида, гонки, два устройства, retry ack|не проверено|не проверено|
|11-QA2|После выхода/исключения/смены нельзя прочитать старое|не проверено|не проверено|
|12-QA1|Нет/ожидающая/готовая/несвязанная заявка, cancel/double/race|не проверено|не проверено|
|12-QA2|Счётчики после reload, чужой direct link|не проверено|не проверено|
|13-QA1|Полный путь установки до параллельной готовки и обновления|не проверено|не проверено|
|13-QA2|Нет необъяснённых расхождений, критические блокируют release|не проверено|не проверено|

Контрольные Android tests: [tests](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/tests/CatalogPageRulesTest.java) CatalogPageRulesTest, CategoriesPageRulesTest, MethodDialogRulesTest, CookingSessionsTest, CookingStateTest, PhotoTimerStateTest, TimersPageRulesTest, MealPlanDataTest, MealPlanRulesTest, QuantityTest, RecipePageRulesTest, ShoppingSelectionTest, DeliveryGateTest, FamilyFailureTest, NotebookPaginationTest, PersonalWorkshopTest, PersonalRecipeDeleteTest. Не запускались, их наличие не доказывает PWA. Отдельный безопасный CI только PWA в последующих этапах; проверять по одному run; отсутствие устройства = не проверено. Размеры/время/OS и SHA фактических запусков заполнять в момент испытания.

## Дополнительный статический аудит
- После первого коммита fb7e539fd9b48a27dca66d44ea7e077bd0689963 API подтвердил main=5ba51a6a2fefc7072ac063ef32a089cb81bc48db, Android HEAD=ca9b5c59d9e236ce70e9c6b10da982878e732421, PWA HEAD=fb7e539fd9b48a27dca66d44ea7e077bd0689963, 7 файлов; push workflow runs [].
- ACTIONS.csv: 548 кандидатов из 5 классов: MainActivity.java=544, CategoriesPage.java=2, PhotoTimerView.java=2. Извлечение строк регулярным выражением по click/setOnClickListener/LongClick/Touch/permission/dialog/navigation и др.; ближайший метод эвристический. Не заменяет ручную проверку активных ветвей.
- Прочитана актуальная последняя передача, PhotoTimerView L20, ключи сессий/таймеров, реальные аргументы вызовов и сигнатуры четырёх personal RPC. Дополнен рекурсивный compare каталога, см. DATA.md. Этап не принят автоматически. Все физические проверки и полная проверка API/ресурсов остаются открытыми.

## 00.1 и 01 — фактические проверки 14.12.2026

[00.1](AUDIT-00.1.md): CSV 62/135/548 и карта 15 маршрутов, исходные файлы и фикстура сохранены до миграции. Реализация code HEAD 22a4c4d23bb017d08ecc95c1af29c54086b8f1fe. Workflow только feature/chef-pwa-parity, localhost, permissions contents:read, без секретов/публикации; тестовые HTTP-ответы CSP connect-src self, проверка внешних запросов. Локальный git DNS недоступен, настоящий checkout и браузеры в CI.

|Run|Результат|
|---|---|
|[49201922213](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49201922213)|unit 6/6, syntax PASS; setup Ubuntu 26.04 не поддержан, браузеры не запускались|
|[49202103927](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49202103927)|Ubuntu 24.04; unit PASS; Chromium ошибки offline fragment и повторной записи тестового seed; исправлены|
|[49202435975](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49202435975)|unit 6/6; Chromium 2/2; WebKit 1/2, переход с v3 PASS, page.reload после закрытия диалога crash|
|[49202785789](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49202785789)|unit 6/6, bundle/syntax PASS; Chromium 2/2; WebKit 1/2, crash повторён даже без перехвата сети, с ожиданием SW ready|
|[49203217300](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49203217300)|Playwright 1.65.2, SW v9; CI success; Chromium success; WebKit success|

Команды CI: node chef/tests/bundle.cjs --check; node --check chef/chef.js, app.js, storage.js, router.js, update.js, sw.js (каждый отдельно); node --test chef/tests/unit.test.cjs; npm install --no-save --no-package-lock --ignore-scripts playwright@1.65.2 (chef/tests); npx playwright install --with-deps chromium webkit; CHEF_BROWSER=chromium node --test chef/tests/browser.test.cjs; CHEF_BROWSER=webkit node --test chef/tests/browser.test.cjs. Unit/bundle/syntax на финальной ревизии: success.

### 01-QA1
На подтверждённой предыдущей ревизии Chromium: fixture favorites 1/12/999, plan 12, shopping, ingredients/steps и битый JSON, raw неизменён; fault до commit, повтор init, успешная запись и повтор без дублей, отмена write, пустая база, изоляция guest/A/B, конфликт ревизии двух вкладок. Реальная v3 из git show baseline → новый SW, старый клиент пишет дополнительно ID321, новая оболочка read-only, после закрытия старых клиентов мигрирует актуальный raw. Последний сценарий PASS также в WebKit на 19658a18c4d1156ac5b2a4bb63552442720ed13f. Финальная ревизия: CI success; Chromium success; WebKit success. Физические iOS проверки не выполнены, реальная квота/eviction и реальный вход не моделировались.

### 01-QA2
На предыдущей ревизии Chromium: hash /recipe/12, close install hint, системная история и два окна, reload, возврат поиска, отсутствие дубля history, offline reload, неудачный SW install с сохранением старого cache, waiting и скрытие подсказки при редактировании, две вкладки, активация после закрытия, editor/root/query exclusion. WebKit 26.0: crash на первом online reload, повтор воспроизвёлся; следующий тест v3 migration PASS. Финальная ревизия проверяет SW v9 и точные пути /chef/ и /chef/index.html, Playwright 1.65.2: CI success; Chromium success; WebKit success. Реальные свайп, восстановление scroll после выгрузки OS и установленный режим требуют устройства. Не выдавать UA/viewport за iPhone.

### Проверка Елены (после отдельно согласованного тестового размещения, НЕ на production)
На iPhone и iPad отдельно: записать модель, iOS/iPadOS, Safari/standalone, SHA. Сначала открыть старую тестовую версию, выбрать избранное, отметить шаг/ингредиент, заполнить покупки и план, записать ID/количество. Затем обновить оболочку с открытой второй вкладкой; проверить отсутствие принудительного reload, закрыть старые клиенты, сверить все записи, дважды открыть новый комплект. Проверить значок и название, закрытие подсказки, установку «На экран Домой», отдельно сравнить наличие прежних данных в Safari и standalone без предположения об общем storage. Открыть /chef/#/recipe/12, два окна, свайп назад, возврат к фильтру/scroll; выгрузить из переключателя приложений, открыть снова. Проверить offline после успешной загрузки, снять сеть, открыть глубокую ссылку и восстановить сеть; проверить ожидание обновления при открытом окне и активном таймере. Реальную квоту/eviction проверять только на изолированном тестовом origin, не очищать личные данные. Отклонения записать в LIMITS. Не устанавливать поверх рабочего приложения без отдельного разрешения.


## Этап 02 — c074c25a13b7af4a233e5f06a611b642517efc49

[CI SUCCESS](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49214346735), 12/12: unit 6, browser Chromium 2, WebKit 2, visual Chromium 1, WebKit 1. [28 PNG](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49214346735/artifacts/16717819017). QA1: 320/375/390/430/768/820/1024, 1024×600, лист components.html; QA2: 320×844 150/200%, 844×390 200%, видимый фокус/ввод текста и поворот viewport, окна, активные кнопки, динамический счётчик, нет horizontal overflow, последняя строка доступна. Реальные VoiceOver, экранная клавиатура, iOS safe-area, Split View, одинаковые Android снимки не проверены. Отчёт STAGE-02.md содержит историю ошибок и исправлений. На iPhone открыть TEST после завершения обновления, пройти Главная → Рецепты → Готовим (старт таймера в рецепте, возврат, счётчик, остановка) → План → Профиль; покупки отдельно; открыть окно, увеличить текст, повернуть, проверить нижнюю строку; iPad повторить в Split View. Не очищать storage и не удалять рабочее приложение. Статус не считать физической приёмкой.


## Этап 03
[CI SUCCESS](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49242807114), 1c4c243d6a279128e9f14deff3b3ecbb45211751, 26/26, 18 unit/3+3 browser/1+1 visual. 03-QA1: 12 web/11 bundled, общие группы/шаги/таймеры/images совпали, exact blob SHA и размер; отсутствующие поля перечислены в STAGE-03.md. 03-QA2: invalid/empty/broken/offline/late/transaction abort/retry/delete active recipe/safe HTML/404/preserved guest records/cold start PASS в обоих движках. Физическая проверка открыта. Снимки https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49242807114/artifacts/16730500602. Контракт optional/one проверен синтетически, не опубликован. Смотри STAGE-03.md для команд и ограничений.

## 04.0 R2 — актуальный результат
[CI SUCCESS 49247343813](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49247343813), 92af2026a273988d8bbcaccad5e16acd6a7b47a3, 30/30 (20 unit, 4+4 browser, 1+1 visual), bundle exact, assets 75/32, TEST package 12/111 API disabled. [Снимки и JSON](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49247343813/artifacts/16732685927); [ресурсы](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49247343813/artifacts/16732935055); [отчёт](STAGE-04.0.md). Предыдущие ошибки footer и WebKit offline исправлены. Не считать headless проверкой реального iOS или точной художественной приёмкой. Непокрытые E2E/зависимости перечислены в отчёте и LIMITS L33–L38.


## 04.1 — результат
[CI SUCCESS 49260394306](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49260394306), 26e7b9b67668fd2ec46b1ddb95ad48e49059c73f, 38/38: 20 unit, 4+4 browser, 1+1 components, 3+3 home41, 1+1 packaged. [Снимки/JSON](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49260394306/artifacts/16738475384), [art](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49260394306/artifacts/16737482476), [отчёт](STAGE-04.1.md). До/после матрица 9 размеров × 2/3 масштаба × 2 движка, 14 art SHA/HTTP/DOM, v18→v20 staged/active/served digest, cold/offline, 12/111 TEST API disabled. Отдельно проверены day/TZ, empty/single/removed ID, long/404, gestures/back, два блюда, два таймера, manual без ID, expired, owner/late reply. Физические проверки и deferred dependencies открыты; история CI и откат в отчёте.


## 05 — результат
[CI SUCCESS 49279637482](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482), e951a32c7d8fb06632ea0eb1d437b26ff89d67a8, 52/52 (26 unit, 4+4 browser, 1+1 components, 3+3 home41, 4+4 cooking05, 1+1 packaged). [Снимки/JSON](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482/artifacts/16746453770), [art](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482/artifacts/16746149123), [отчёт](STAGE-05.md). 104 PNG + 6 geometry JSON + inventory SHA/PIL verify. 38 прежних проверок сохранены. Тесты: UUID/rev, pause/resume/claim/ack, multiple dishes, owner/reauth, IDB abort/quarantine/temp, close/reopen/offline, actual v22→v23 shell with saved cooking, home pause/ack no navigation. TEST build 12/111 API disabled, не опубликован. 49279196647 FAIL race прежнего WebKit boot/offline, устранён ожиданием ready/fresh/!syncing/!photoLoading и terminal failed. Физический iOS и live API не проверены.
