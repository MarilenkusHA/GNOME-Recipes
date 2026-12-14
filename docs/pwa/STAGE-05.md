# GNOME CHEF — PWA-05: отчёт для независимой проверки Астрой

14.12.2026. **CI SUCCESS 52/52.** Реализация сохранения публичной готовки и таймеров, проверка Chromium/WebKit завершены. Независимая и физическая приёмка открыты. **Не публиковать, не переходить к следующему ТЗ.**

## 1. Ревизии, границы и журнал

- Репозиторий MarilenkusHA/GNOME-Recipes; ветка feature/chef-pwa-parity. Исходный HEAD 98719fb5c8ab137edacb56d9ff0a117a614bc3dd совпал с ТЗ (ahead=0, behind=0). Предыдущий CI 49260394306 SUCCESS 38/38; [исходные кадры 04.1](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49260394306/artifacts/16738475384).
- Android e292920cc3c072d7817991b636ffb92e8f751cd5. Источники: [CookingSessions.java](https://github.com/MarilenkusHA/GNOME-Recipes/blob/e292920cc3c072d7817991b636ffb92e8f751cd5/chef-android/app/src/main/java/home/gnome/chef/CookingSessions.java), [MainActivity.java homeCooking](https://github.com/MarilenkusHA/GNOME-Recipes/blob/e292920cc3c072d7817991b636ffb92e8f751cd5/chef-android/app/src/main/java/home/gnome/chef/MainActivity.java#L4355), resumeCooking L4510, openTimerDestination L4545, showCookingChooser L4563, showCook L8196, showTimers L9158. Android не собирался и не изменялся.
- Код и тесты e951a32c7d8fb06632ea0eb1d437b26ff89d67a8. [CI](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482), job 151618792025. [Скриншоты, геометрия, inventory](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482/artifacts/16746453770) (212707778 bytes), [art](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482/artifacts/16746149123) (18437314 bytes). Исторические имена артефактов chef-stage02-screens / chef-stage02-art сохранены. Shell v22; v23 только симуляция в тесте, не отдельная поставка.
- Main 5ba51a6a2fefc7072ac063ef32a089cb81bc48db проверен неизменным. Production, Supabase, public data.json, recipes, editor, Android и параллельные ветки не изменены. Все коммиты [skip netlify]. Нет платных услуг, merge, force, APK, релиза или внешних уведомлений. Проверка TEST-пакета выполнялась только localhost в GitHub Actions.
- Netlify metadata до и после: state ready, commit_ref 632e75e57a64252293ce13972c763273be3199de (04.1), deploy 6b1fbfeafa45ff42a11d6708, branch feature/chef-pwa-parity. Адрес https://gnome-chef-test.netlify.app/GNOME-Recipes/chef/ **остаётся 04.1**. Новый 05 на стенде отсутствует по прямому запрету публикации. Live HTTP/физический Safari не проверялись.
- Этапы: 18c9cec7e677b2ef4bc448060228b78b82e67b22 — модуль IDB/время; 36892238b5250bb4b90a13fcaced56aec98147e8 — интерфейс и интеграция; dc8cf6038ca59cd1af40d53906f4153fa9cdfbac — совместимость и тихая кухня; abdb6c388efec3407b0b4fe80554df981c321c70 — тесты, первый SUCCESS 49/49 (49277489144); 33da8c7b5d87321acca2edd0d5e7481a96bbd079 — CI сохранил оригинальный art; 44fcf10e1fb9d93efb336f058e584eccc21275ac — альтернативные маршруты, точная гонка двух соединений, inventory, SUCCESS 50/50 (49278353920); 5b64a32f17f3c59b2ed70cd151a09a297ea7ec03 — отдельный SW upgrade с сохранённой готовкой, run 49279196647 FAIL прежнего теста WebKit на race boot/offline (actual loading вместо failed); e951a32c7d8fb06632ea0eb1d437b26ff89d67a8 — ожидание ready/fresh/no photo request и затем конечного failed; все проверки сохранены, SUCCESS 52/52. Запуски последовательные. Исполняемый код после 44fcf10 не менялся.

## 2. Сохранение и восстановление

chef/cooking.js — отдельный контур DB gnome-chef-cooking-v1, IDB version 1, store owners. Ключ guest либо user:<verified UUID>. Публичная книга и существующее хранилище ChefStore остаются отдельными. Envelope schema=1, rev, sessions[], timers[], quarantine[]. Сессия: уникальный run UUID, неизменяемый снимок public recipe, SHA-256 JSON рецепта на момент начала, stepId, created/updated, settings(portions, methods, choices, equipment, legacyRoute), projected products и checked. Связанные таймеры хранят session run, stepId, slot, timer run UUID, duration, absolute end, remaining для паузы, status, notified, rev. Нет хранения токенов, закрытых семейных рецептов, семейной доставки.

Все команды читают последнюю запись владельца и записывают результат в одной readwrite transaction. Повторный запуск того же блюда возвращает текущую сессию; несколько разных блюд поддерживаются. Повторный timer slot возвращает текущий run. Переход шага проверяет from/to и явное решение keep/stop, finish/отмена удаляет только session и связанные timer run. Пауза/продолжение/ack/stop проверяют run и rev. Claim истёкших таймеров — атомарное notified, ровно один результат для двух IDB handles; UI toast только при видимости, не OS alarm. При повреждении отдельной записи recover изолирует её в quarantine, остальные читаются; неизвестная версия envelope не перезаписывается. Проверена реальная abort транзакции. При недоступном IDB при открытии — временный режим с явным сообщением (данные сохраняются только в памяти вкладки); ошибка записи не выдаётся за сохранение.

Выбор подтверждённых methods/choices через ChefBook. Для legacy ID 2: хлебопечка либо полный альтернативный замес; 3/4/12: общая подготовка/финал и ровно одна из альтернатив духовка/аэрогриль. Неподтверждённая новая структура альтернатив отклоняется вместо угадывания. Порции и продукты сохраняются из принятой модели, прибор можно указать, если отсутствует формализованный вариант. Сложные новые форматы, сторонние рецепты, будущие серверные изменения не включены. Изменения каталога не переписывают snapshot активного блюда. Повторный вход в тот же подтверждённый профиль восстанавливает его локальный scope; без подтверждения новый старт guest. Это не синхронизация между устройствами.

## 3. Навигация и интерфейс

- Начать готовить в деталях → подготовка параметров → #/cookRun/<UUID>. Системный Back сохраняет сессию, а явные действия завершают её. Главная показывает отдельные продолжения для всех блюд, включая блюдо без таймеров. Переход из таймера ведёт к текущему сохранённому шагу связанного блюда. Пауза/галочка отдельными кнопками, не открывают рецепт. Нет общей зелёной стрелки.
- Нижнее Готовим: 1 сессия → её шаг (в том числе два таймера), >1 → #/cooking со всеми сессиями, 0 + независимый таймер → таймеры, 0/0 → компактная фирменная карточка на экране (не модальный диалог) с оригинальным Гномом и книгой и «К рецептам». Bell и быстрый инструмент ведут в список таймеров независимо от числа блюд.
- Фото шага с нижней рамкой: активный/паузный/истёкший таймер вместо progress; крупный остаток; галочка после истечения, после ack последнего таймера восстанавливается прогресс. Ниже описание и совет, если он имеется. Явное решение keep/stop при смене шага с таймером. При отмене/завершении диалог подтверждает прекращение только связанных таймеров. На списке таймеров отдельные ×, ручной таймер без рецепта, пауза/возобновление/ack.
- Старый вход непосредственно из таймера в подробностях рецепта сохраняет совместимый диалог, но запускает тот же durable run, а не второй механизм. Старые DOM fixtures 04.1 используют Map для прежних проверок; реальный startTimer/launchCookTimer использует ChefCooking. Map — runtime projection. IndexedDB refresh/claim при pageshow, visibilitychange и каждую секунду; часы меняют значения без перерендера всего экрана каждую секунду.
- Оригинальный chef_guide/book.webp из Android e292920 извлечён с alpha crop в chef/art/cook-quiet-gnome.png, SHA/размер/источник ASSETS-02.csv. Всего 80 строк карты, 37 web files. Шапка и гостевая композиция 04.1 сохранены. Никаких скриншотов вместо интерфейса.

## 4. Сценарий / ожидание / результат / доказательство

| Сценарий | Ожидание | Результат | Доказательство |
|---|---|---|---|
| 38 прежних тестов | Все предыдущие проверки без ослабления | 38 PASS, только ожидаемые маршруты/имена shell и корректное ожидание полной готовности обновлены | CI: unit/choice, browser, visual, home41, packaged |
| Recipe snapshot / settings | UUID, SHA, stable step, portions, method, products, appliance | PASS: сохранённый рецепт не меняется, legacy/modern method selection, route и checked | cooking-unit; browser stage03; cooking05 |
| 0/1/2 блюда | Тихая кухня, конкретный шаг, chooser включая без таймера | PASS оба движка; независимый timer→timers | cooking05 test1; screenshots |
| Два таймера одного блюда | Одна сессия, крупные часы вместо progress | PASS; nav Готовим возвращает run, pause/resume | cooking05 test1 |
| Смена шага | Решение обязательно, другие таймеры остаются | PASS keep/stop reducer, UI keep; stale from rejected | cooking-unit test2; cooking05 test1 |
| Завершение/отмена | Только таймеры выбранной сессии прекращаются | PASS reducer и UI отмены второго блюда с его таймером, два первых остаются | cooking-unit test2; cooking05 test1 |
| Контролируемые часы | Absolute end, pause remainder, expire→ack, stale run rejected | PASS; home pause/ack без открытия рецепта, progress при ack последнего | cooking-unit test3; cooking05 tests1/2/4 |
| Две вкладки | Один claim и один ack, старое действие не удаляет replacement | PASS: exactClaims=1/exactAcks=1 на двух IDB handles; две страницы с конкурентным ack | cooking05 tests2/3 |
| Перезагрузка/закрытие/офлайн | Прежний run, step, products, timers сохраняются | PASS: reload, close/reopen, offline reload | cooking05 test1 |
| SW update с готовкой | Waiting старого клиента, новый активный shell без сброса IDB | PASS реальное v22→v23 в обоих движках, сравнение sessions/timers до/после, возвращён step | cooking05 test4 |
| Смена профиля | Нет смешивания guest/A/B, повторный вход A возвращает A | PASS на синтетическом verified auth response, без рабочего API | cooking05 test2 |
| Повреждение/abort/IDB unavailable | Изоляция, сохраняется хороший остаток, временный режим | PASS: две валидные сессии сохранены, два повреждённых элемента quarantined, abort откатан, private recipe отклонён | cooking05 test3; cooking-unit tests4/5 |
| Геометрия | 375×667,390×844,768×1024,820×1180,1180×820; 100/150/200%; не перекрывать последнюю строку | PASS 15 комбинаций × 3 состояния × 2 движка; кнопки ≥44, нет horizontal scroll | geometry JSON, inventory.json |
| TEST | Build exact SHA, API отключён, без публикации | PASS 12 public recipes/111 images; Netlify старый SHA 04.1 | build logs, packaged tests, metadata |

## 5. CI и артефакты

52 = 26 unit (20 прежних + 6 cooking) + 4+4 browser + 1+1 components + 3+3 home41 + 4+4 cooking05 + 1+1 packaged. Все PASS, 0 FAIL. Bundle exact, syntax, art extraction, build package, inventory, upload завершены success. Workflow push только feature/chef-pwa-parity и paths chef/**, chef-preview/**, netlify.toml, профильный workflow; job if ref exact, concurrency cancel-in-progress false; нет релизного шага. Документационный коммит не подходит под paths.

[Снимки](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482/artifacts/16746453770) содержат 05/chromium и 05/webkit: 5 baseline home (до) на движок, 45 полноразмерных после (home-two, cook-two-timers, timers × 5 размеров × 3 масштаба), 2 дополнительных after-empty/after-home-one на движок. 104 PNG + 6 geometry JSON, inventory.json SHA256/width/height/bytes каждого PNG; PIL verify PASS. Исходные и промежуточные кадры первого SUCCESS скачаны и выборочно просмотрены: 390px cook, 820px timer list, empty, 375px 200%. На full-page screenshot fixed nav видна в исходном viewport, реальная прокрутка проверена геометрически. QA названия/UUID/часы искусственные; не пользовательские данные. Финальные все PNG не просмотрены вручную; точное совпадение с Android и физический iOS не заявляются.

## 6. iOS: чек-лист отличий и резерв

| Условие | Доступное поведение | Проверка на устройстве |
|---|---|---|
| Safari foreground | Absolute end, крупные часы, claim/toast, ack | Пауза, возврат, истечение, переключение вкладок |
| Lock/background/выгрузка | JS throttling; пересчёт от абсолютного deadline при возврате; не гарантируется звук или push | Заблокировать iPhone на время таймера, открыть, сверить остаток/галочку; для критичного времени параллельно штатный таймер iOS |
| Standalone с Home Screen | IDB того же доступного контекста, pageshow/visibilitychange | Запустить, закрыть, повторно открыть и войти в тот же профиль; Safari/standalone изоляция хранения может отличаться |
| Storage eviction/private mode | При недоступности честный temporary/read-only; локальные данные могут быть удалены ОС/пользователем | Не очищать рабочее хранилище; отдельная тестовая установка |
| Две вкладки | IDB сериализация, claim once, run/rev; poll on resume | Проверить на реальном iOS, где фоновые вкладки замораживаются |
| Safe area, VoiceOver, Split View | CSS и viewport tests; не физическая приёмка | 375/390 iPhone, iPad portrait/landscape, 200%, VoiceOver, safe area |

Системного фонового звука, OS Alarm/Live Activity, push и серверного планировщика нет. Не обещать срабатывание на заблокированном iPhone. Физические Safari, standalone, реальные права и членство не проверены. Модуль не обещает синхронизацию между устройствами, автоматический вход после перезапуска или восстановление удалённого браузером IDB.

## 7. Точки будущего объединения с №15.3

cookStore.switchOwner вызывается после существующего verified auth gate bindSession; dropSession обнуляет projection, не удаляет локальные scope. Смена профиля имеет epoch, старые команды с owner/run/rev отклоняются. Публичная готовка — account scoped, не family scoped. Семейный API не подключён и не расширен; private recipes fail closed. В будущем 15.3 должен передать подтверждённые account UUID, familyId, membership/role и revision права, согласовать ACL перед сохранением private snapshot, отдельный scope family+owner, инвалидировать при revoke/logout/смене семьи, не переносить raw guest или прошлой семьи. Не угадывать право по имени семьи. Контракты и миграция отдельно, никакой интеграции сейчас.

## 8. Воспроизведение и откат

На независимом checkout ветки/проверенного SHA (не production):
```sh
git fetch origin feature/chef-pwa-parity e292920cc3c072d7817991b636ffb92e8f751cd5
git checkout --detach e951a32c7d8fb06632ea0eb1d437b26ff89d67a8
python3 -m pip install Pillow==11.3.0
python3 chef/tools/extract-art.py
node chef/tests/bundle.cjs --check
node --test chef/tests/unit.test.cjs chef/tests/choice-compat.test.cjs chef/tests/cooking-unit.test.cjs
cd chef/tests
npm install --no-save --no-package-lock --ignore-scripts playwright@1.65.2
npx playwright install chromium webkit
cd ../..
for engine in chromium webkit; do
  CHEF_BROWSER=$engine node --test chef/tests/browser.test.cjs
  CHEF_BROWSER=$engine node --test chef/tests/visual.test.cjs
  CHEF_BROWSER=$engine node --test chef/tests/home41.test.cjs
  CHEF_BROWSER=$engine node --test chef/tests/cooking05.test.cjs
done
BRANCH=feature/chef-pwa-parity python3 chef-preview/build.py
for engine in chromium webkit; do
  CHEF_BROWSER=$engine node --test chef/tests/home41-package.test.cjs
done
python3 chef/tests/cooking05-evidence.py
```
Для Елены только после отдельного разрешения нового изолированного TEST: открыть 05, выбрать рецепт/порции/прибор, начать, запустить таймер, перейти с решением оставить, закрыть и повторно открыть, нажать «Готовим», сверить шаг, добавить второе блюдо без таймера, проверить список; пауза/галочка не меняют страницу; отменить одно блюдо, убедиться в сохранности другого. Проверить на iPhone/iPad блокировку/возврат и масштаб. Сейчас существующий TEST — 04.1, не искать на нём 05.

Откат не выполнялся. При решении владельца revert коммитов 05 в обратном порядке только в feature branch, без force, с новым CI; не удалять IDB, старый код его не читает. Если когда-либо 05 будет опубликован, rollback оболочки требует отдельной проверки SW cache version, не переиспользовать изменённый cache name. Сейчас стенд уже на 04.1, откатывать его не нужно.

## 9. Изменённые файлы

chef/cooking.js; chef/app.js; chef/router.js; chef/chef.css; chef/chef.js; chef/sw.js; chef/art/cook-quiet-gnome.png; chef/tools/extract-art.py; chef/tests/bundle.cjs; chef/tests/cooking-unit.test.cjs; chef/tests/cooking05.test.cjs; chef/tests/cooking05-evidence.py; chef/tests/browser.test.cjs; chef/tests/visual.test.cjs; chef/tests/home41.test.cjs; chef-preview/build.py; .github/workflows/chef-pwa-qa.yml; docs/pwa/ASSETS-02.csv; docs/pwa/STAGE-05.md. Последующий отчёт обновляет только docs/pwa/STAGE-05.md, STATUS.md, QA.md, PARITY.csv, LIMITS.csv, DATA.md; diff checked SHA→HEAD проверить отдельно.

**Стоп после 05.** Все доступные операции завершены, физическая приёмка и независимая проверка открыты. Публикация не выполнена.
