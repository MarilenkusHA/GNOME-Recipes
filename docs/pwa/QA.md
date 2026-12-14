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
