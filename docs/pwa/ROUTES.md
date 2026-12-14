# ROUTES — карта фактических исходников и открытых проверок
Эталон Android №90: 53887689c1c110941d6d7b78e24469df6750d9b2; базовая PWA/main: 5ba51a6a2fefc7072ac063ef32a089cb81bc48db. Статический аудит 14.12.2026.

[MainActivity.render](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/MainActivity.java#L298), [switch](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/MainActivity.java#L369), [navigate](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/MainActivity.java#L2121), [onBackPressed](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/MainActivity.java#L199), [web render](https://github.com/MarilenkusHA/GNOME-Recipes/blob/5ba51a6a2fefc7072ac063ef32a089cb81bc48db/chef/chef.js#L64), [web index](https://github.com/MarilenkusHA/GNOME-Recipes/blob/5ba51a6a2fefc7072ac063ef32a089cb81bc48db/chef/index.html). Статическая достижимость не равна выполнению на устройстве. В №90 разные ветви по наличию art и dark: showHome → uiV1 → showHome087 → uiV11 → showHome11; profile → showProfile11; uiV12 используется для части карточек. Не брать старую реализацию как эталон. Android home по умолчанию, web catalog.

|Маршрут Android|Вход, метод|Выход / состояние|Web сегодня|Этап|
|---|---|---|---|---|
|home|onCreate, нижняя панель; showHome11 L3606|Рецепт дня, inbox, resume, активные часы, категории, family, инструменты; back системный|нет|04/07/11|
|catalog|нижняя панель, категории, профиль; showCatalog L760|recipe → назад с позицией; из categories → назад в categories; избранное prefs|catalog(), поиск/select, отдельная favorites|04|
|categories|home Все категории; showCategories L3989|catalog по плитке, возврат scroll/query; назад home|нет, select не экран|04|
|recipe|selectRecipe L2150, каталог/план/входящая|back catalog или plan; история просмотров локально; сердце/порции/варианты|detail L40, назад show сбрасывает scroll|05|
|recipeSteps|showRecipeSteps L2024|back recipe, краткий список и полные шаги|все группы в detail|05|
|calculator|home calculatorPicker / recipe; showCalculator L7640|назад recipe; factor/portions/target, substitutions|нет|05|
|cook|recipePageStart L1849, resumeCooking L4315, план/таймер|назад recipe с checkpoint; сохраняет snapshot/session/focus; cancel отдельно|нет|06|
|cookTimer|render L372-373, legacy/восстановление|back returnToCooking; новая ветка showCook; onCreate нормализует cookTimer→cook|dialog L43, не маршрут|06/07|
|cookComplete|completeCooking L8181 → showCookingComplete L8195|заметка, рецепт, главная; завершение отменяет свои таймеры и plan alarm|нет|06|
|timers|bell, home tool, центральный выбор, уведомление; showTimers L8899|backFromTimers L3827, предыдущий экран/scroll; list, settings, history|нет|07/08|
|pantry|home tool; showPantry L7840|назад home, подбор → recipe; pantry prefs|нет|09|
|shopping|home, профиль, рецепт, план; showShopping L4474|NavigationSection.shoppingReturn; покупки локально|вкладка shopping, flat list|09|
|plan|нижняя панель, intent; showPlan L4924|back home, recipe → plan; локальные записи/reminders|вкладка flat date/title|09|
|memberCatalog|профиль, родственник; openMemberCatalog L6909|back profile, state сохраняется как profile, запросы по автору/семье|shared recipe list, не memberCatalog|11|
|profile|нижняя панель, home settings; showProfile11 L7304|назад home; личные/семейные окна и настройки|family page, favorites отдельно|10/11/12|

## Окна, вторичные действия, условия

- Catalog: category/sort/filter sheets L965/982/1001, быстрый фильтр, избранное, очистка, поиск, пустой список и подгрузка. Категории: 10 блюд + 6 приборов по ТЗ, CategoriesPage/Rules; возврат хранит scroll. Все фильтры локальны. Web только select, search, favorite.
- Recipe: ингредиенты/радио вариантов L1400-1474, пересчёт L7640, покупки L1545, showMethodDialog L1720 (отмена без создания готовки), noteDialog L5706, showTip L2081; начало L1849, all steps L2024. Локально prefs, отправка семейному адресату отдельно серверная. Web addPlan, addShopping, reset marks, исходный Markdown, общее share confirmation L63.
- Cook: L7942-7975 проверяет доступность session, method choice, snapshot; active step L8003, details L8144, repeat L8138, cancel L2181, finish confirmation L8172, completion L8195. Возврат не отменяет сессию. Photo timer settings/reset L8428-8461; TTS L8215. Локальные session и alarms; остановка текущего таймера/отказ/завершение не затрагивают другие блюда. Web Map только в памяти, отметки не сессии.
- Central: L4358-4392 quiet/COOK/CHOOSE/TIMERS, недоступное восстановление может быть отменено, закрыть chooser. Timer destination L4339 проверяет run; отсутствие валидного run не открывает ничего. Timer page L8899-8966: pending, now cooking chooser, ручной таймер, история, разрешения; карточка L8725-8785: фото/название открывают блюдо, крестик подтверждение, pause/resume/ack — отдельное действие. Settings/duration L8973/8991. Длинное нажатие/эквивалент — отдельная строка, точный callback PhotoTimerView ещё требует прохода; свайп баннера >40dp L3856 скрывает его, не подтверждает; галочка L3864 гасит конкретный сигнал. Web dialog start/stop/close; закрытый dialog не гарантирует завершение tick.
- Shopping: L4398 batch, L4412 add, L4474 list, L4562 confirm removal, L4587 manager, L4714 share, L4728 manual; локальные строки, источники/коллаж, куплено, удалить источник/всё/купленное. Plan: L4924 неделя, L5052 идеи, L5109 menu, L5130 destination, L5137 остаток, L5148 в идеи, L5155 delete, L5173 cook, L5257 meal, L5260 number, L5267 edit, L5380 choices, L5401 shopping projection, L5482 timing; локальные UID/даты/напоминания. Web L44-47 плоские локальные списки.
- Profile: L6474 avatar, L6492 edit, L7304 quick links, L6104 note detail, L6115 list, L7280 history, L7229 settings (dark default false/API29+, notifications, offline info, export, account, new recipe push default true, update, gestureZoom default false, personal collection, family selection, share). L7248 about; review demo исключён. Local notes, favorites, counters, settings; экспорт и фото через системный picker. Web family/favorites/shopping only.
- Account: L6262 guest menu, L6268 login/signup/enter code/cancel, L6282 recovery/send code/already have, L6287 confirm/resend/new password, L6300 family menu; L6211 capture invite, L6226 finish auth. Android FamilyCloud Keystore session + owner binding; logout удаляет файл и unregister device. Web L53-61: guest, login, signup, email OTP, invite accepted/declined, authenticated no family/create/join, member/owner, refresh/logout, owner invite link share/clipboard; no recovery, no roster names/revoke/remove/leave; memory session. README говорит signup не реализован, но код L55 и L14 уже содержит его. Проверка реальных email и прав не выполнена.
- Family: home11Family L2703, account menu/profileFamily11 L6638; members/roles, invite/revoke/leave/remove; familyNotebook L3026, showNotebookSheet L3031, page L3161, listBook L3562, load L3578, write L3596, own notes L3507/3526, family item L3582. Dialog dismissal, arrows/curl, permission/check before write; серверные данные, draft local; детальный trace каждого жеста/отказа ещё открыт. Delivery open L2924, sendOne L2997, pending push L31; acknowledge после загрузки; family recipient gate, отдельный inbox. Web L63 публикует общую запись, НЕ адресная доставка. MemberCatalog L6918, result L6966, own result L6870.
- Personal: L6061 personal list, L5952 preview, L6737-6831 tiles/count/workshop, L6851 detail, L7065 submit with explicit visibility/consent, L7145 notes, L7156 add. PersonalWorkshop/PersonalRecipeDelete: local guard, explicit source UUID, link, submit, preview, confirm, conflict, retry, persisted receipt, account match; active cooking (включая фон), timer, plan guards. No PWA equivalent. Не переносить review demo ID 2147483000 L202-211, APK/installer/ADB.

## Жизненный цикл и состояния доступа

Android: L123-165 init prefs, session, timers/alarm schedule, notification runtime permission API33, RecipeSync bundled fallback; initial error view on exception, local profile prompt, pending invite. L166-179 resume refreshBook/inbox/reminders/FCM/name/recoverPersonalDeletion/tick; pause checkpoint/stop inbox. L184-198 state bundle/notification intent timerKey+run, plan, push recipe, invite. L199-200 back precedence. Permission denied: timers L8899 help, API33 notifications, API31 exact alarm, settings; audio foreground service and TTS, photo/SAF via Android platform. Android manifest portrait singleTop, min24 target35. Web startup L4,12-16,67 cache empty→sync, invite query/hash cleaned, online/visibility L68, service worker L69; no popstate/pageshow restore/push handler. Web L49 refresh checks current user but no generation guard, L59 clears in-memory session/family, no per-owner local keys. No real account or notification tested.

## Карта размеров для сравнения

|Экран|Размер из Android (dp/sp, не CSS px)|Web baseline / пробел|
|---|---|---|
|home header|L2607 width/4, L2611-12 44×44, icon24|hero 68×68 icon в index, нет home|
|home tiles|L3621 77/52dp; L3629 30–44/62dp|нет|
|catalog|CatalogPageRules 1/2/3/4; L366 header 99/87dp|grid CSS, не измерено|
|categories|L3993 homeWidth−2; state scroll|нет|
|recipe/cook|L7951 title 30/21sp; L7942 route guard|detail, фото и все шаги|
|cookComplete|L8196 40/32sp, gnome L8202 340/250dp|нет|
|timers|L8906 leaf 22–100dp, L8908 36/28sp; L8777 close 48dp|dialog text only|
|profile|L7309-7312 tile 30–44/62dp, L7322 footer48dp|family only|
|settings|L7246 max660×760dp, margins24/80|нет|

Снимков фактической №90 на одинаковых данных и ширинах в переданном ZIP нет с доказанным SHA. references/screens.png 724×2172, categories.png 793×1983, timers.png 853×1844, timer-states.png 1774×887 — художественные ориентиры, не физическая приёмка. Для сопоставления использовать общие ID 001–011 и одинаковый data snapshot, затем отдельно 012. Полный runtime обход, все вложенные окна, жесты, конкретные значения размеров и сравнение снимков остаются открытыми.

## Дополнительные доказательства
- [PhotoTimerView L20](https://github.com/MarilenkusHA/GNOME-Recipes/blob/53887689c1c110941d6d7b78e24469df6750d9b2/chef-android/app/src/main/java/home/gnome/chef/PhotoTimerView.java#L20): setDisplaySettings устанавливает display.setOnLongClickListener → action.run() → true. Цифры обычным нажатием возвращают к владельцу; удержание открывает настройки. Это не swipe баннера L3856.
- [Последняя интеграционная передача](https://github.com/MarilenkusHA/GNOME-Recipes/blob/ca9b5c59d9e236ce70e9c6b10da982878e732421/docs/GNOME-CHEF-0.1.88-INTEGRATION.md) подтверждает изменения №90 после физического замечания к №89: убрана общая стрелка, прямой вход, удержание цифр, подтверждение остановки перед следующим шагом, завершение отменяет свои таймеры, соль/перец, веточки. Android CI 49196107608 SUCCESS по документации; физическая приёмка №90 открыта.
- [ACTIONS.csv](ACTIONS.csv): 548 найденных строк с обработчиками/вызовами в 5 классах. Это дополнительный индекс кандидатов, включая неактивные/старые ветви, повторные вызовы, helper definitions и события SDK. Метод/этап размечены эвристически, не считать автоматическое совпадение доказанной достижимостью. При переносе подтверждать путь и условие через render/navigation и исключать review-only. Индекс не заменяет PARITY.

## Этап 01: текущий маршрутизатор

https://github.com/MarilenkusHA/GNOME-Recipes/blob/22a4c4d23bb017d08ecc95c1af29c54086b8f1fe/chef/router.js ; https://github.com/MarilenkusHA/GNOME-Recipes/blob/22a4c4d23bb017d08ecc95c1af29c54086b8f1fe/chef/app.js. Hash #/catalog, #/favorites, #/plan, #/shopping, #/family, #/recipe/<public numeric ID>. Неизвестный или ещё недоступный маршрут приводит к catalog/family либо recipe с сообщением (см. 15 строк AUDIT-00.1.md). Не вызывает создание готовки и запись. History state хранит source/depth/modal/view (query/category/scroll); popstate снимает верхнее окно первым, forward не воскрешает закрытые окна; guard при повторном переходе. pageshow/visibilitychange восстанавливают представление; private recipe transient не включается в hash; после выгрузки private modal не восстанавливается. Pending invite сохраняет прежний механизм очистки URL, не переносить секреты или частные тексты в маршруты. Фактические проверки и ограничения в QA.md; полноценные 02–13 ещё не реализованы.


## Этап 02: общие маршруты и навигация
`#/home` → homeBridge (покупки, избранное, каталог, план, таймеры); `#/timers` → timerBridge (существующий активный Map, остановка); панель Главная / Рецепты / Готовим / План / Профиль ведёт home/catalog/timers/plan/family. Активный пункт и badge живые, покупка отдельным действием, существующий каталог остаётся стартом до 04. Шестерёнка ведёт в family до 10. Полная главная/категории, выбор сессии готовки, настоящая страница таймеров и настройки — отдельные этапы 04/06/07/10. Recipe deep link и маршруты 01 сохранены. Изолированный TEST блокирует семейный сервер. Автотест: https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49214346735; физическая проверка открыта.
