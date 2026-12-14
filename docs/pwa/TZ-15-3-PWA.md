# TZ 15-3-PWA — журнал выполнения и независимой проверки

Дата: 14.12.2026. Только ветка `feature/chef-multi-family-pwa`. НЕ DEPLOY.

## 1. Ревизии и границы

- База PWA: `98719fb5c8ab137edacb56d9ff0a117a614bc3dd`. Ветка создана от неё, без сброса/merge/force.
- Android reference: `9631fda9c9ac5212cc1988a6fcd9a87480efc279`. Сервер: `6c9c96e5f423747297f156bf2d190accd7b78e8e`. Проверены исходники FamilyProtocol, MainActivity, FamilyCloud, docs/TZ-15-server.md, migration 20261214120000_multi_family_v2.sql. Ревизии совпали с головами соответствующих веток при проверке.
- main: `5ba51a6a2fefc7072ac063ef32a089cb81bc48db`, не изменялся этой задачей. Параллельная feature/chef-pwa-parity продолжает развиваться самостоятельно; при повторном сравнении +6 коммитов к базе. Не переносились, не перезаписывались.
- Нет изменений Android, SQL, публичных рецептов, production Supabase, Netlify, общего TEST, релизов. Никаких запросов к рабочему API и отправки реальным людям. Все тестовые данные синтетические.

## 2. Этапы реализации

| Этап | Коммиты | Изменения |
|---|---|---|
| Контракт/состояние | ab2c4b56fbe1ee7d58bcd563e618585a16e9f433 | family-v2.js: UUID, account/selection generations, v2/legacy, проверка имён, версии CAS, приглашения, scoped requests, черновики |
| UI/стили | ee5003e14d5be307fadab0e63c7089f28a40c09f; 17553f5881fc0d4b311abdd5a3341d20e507ded4 | family-ui.js / family-v2.css: профиль, список, управление, блокнот, диалоги, отправка |
| Подключение | e3c516c6be97f919ed3119463ca631ff74c8a899; 30c3a122731c0c5bd0d3426fa99a35eaab6f29e2; e8eab1888de170168fca9791a108158958a5b7d1; cc6c15c7c116ded277742093ecae7cba3809ae4f | app, bundle, index CSP, SW v22; рабочие BASE/KEY отключены; только локальная конфигурация из тестового HTML |
| Доставки, пакет | 846aa98495aa897f741fda4e35e45a4f93ef870b; 49bd0427cfb234e140b483d99366d76c62a8494d; e5652875c6e239f51e39f2423e41055f7022af75 | входящие во временном контексте и ack после открытия; изолированный preview, точный bundle |
| Регрессии | 99ad37bac15ed805ad6e8ac0614727dec909fc9e; 45631f02ed62d99747a7e66f74f7003cf43757f4 | адаптация ожидаемых версий SW и корректный UUID fixture; проверки 04.1 сохранены |
| Тесты | ee384c67ce32fe3b0c93f7ff88058b256ebbc082; cd7304eee83d42b55e42b2db0f609a2d68ced2cd | 14 unit/HTTP checks; браузерные сценарии на реальной isolated PostgreSQL/PostgREST |
| CI | c991230d1c517f58f5423fe16ca907ba27dd5557 | read-only Actions, branch/path filters, no deployment |

Точный контракт RPC берётся из pinned SQL. Нет RPC статуса включения. Только PGRST202/42883 допускают проверку старого одиночного пути; 401/403/сеть/обычный 404 не являются пустым списком. В v2 сервер проверяет роли, gate, членства, версии, токены приглашений и получателей; клиент не подменяет серверную авторизацию.

## 3. Первый полный CI

- Исполняемый SHA: [c991230d1c517f58f5423fe16ca907ba27dd5557](https://github.com/MarilenkusHA/GNOME-Recipes/commit/c991230d1c517f58f5423fe16ca907ba27dd5557)
- [Actions run 49278209405](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49278209405), job 151613864902, completed / success. Проверены логи: 54/54 тестов (34 unit, 8 Chromium + 8 WebKit прежние, 1+1 packaged, 1+1 реальные REST browser suites); SQL family_access.sql также прошёл. В логах transient 503 до готовности PostgREST, далее успешный старт и выполнение; отказ в доступе в негативных сценариях ожидаем.
- [Артефакт 16747696268](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49278209405/artifacts/16747696268): chef-tz15-3-pwa-screens-and-results, 121563752 bytes, expired=false. Проверено наличие и метаданные, не физический просмотр каждого изображения.
- PostgreSQL 16, PostgREST v12.2.12, auth shim с синтетическими JWT; реальный HTTP/SQL transport, НЕ рабочий GoTrue, НЕ production, НЕ реальная push-доставка.

## 4. Матрица исходной проверки

| Сценарий | Ожидание | Результат | Доказательство |
|---|---|---|---|
| 0/1/3, два одинаковых имени | Компактно; UUID различны; роль/число/галочка | PASS | family-browser.test.cjs, PNG 0-families, 1-family, 3-families-duplicate в обоих движках |
| Приглашение | До согласия членства нет; чужому токен не раскрывает имя | PASS | invite-confirmation.png; прямой real RPC |
| Общее/личное имя | Независимые поля, роль владельца, alias переживает rename | PASS | common-rename.png, personal-rename.png, RPC; unit CAS |
| Создание | Unicode, 80 символов, retry UUID, только один owner | PASS unit; не полный UI/реальный retry | family-v2.test.cjs |
| Уход | owner запрещён, невыбранная семья не меняет выбранную, единственная автоматически | PASS unit | family-v2.test.cjs |
| Выбор и гонки | A-B-A, old session и late refresh не обновляют чужой контекст | PASS unit | family-v2.test.cjs |
| 401/403/404/сеть | Не fallback и не пустой список | PASS unit; offline реально в браузере | HTTP test, access-error-offline.png |
| Входящая из B при выбранной A | Открыть B, ack после открытия, вернуться A | PASS | incoming-other-family.png, real RPC |
| Отзыв при черновике | Приватный экран закрыт; старый токен недействителен | PASS | family-browser.test.cjs, real SQL permission |
| Logout, history, SW | Нет восстановления частного содержимого, auth/rest не в CacheStorage | PASS | family-browser.test.cjs |
| Геометрия | 320×568, 375×667, 820×1180, 1180×820, 150/200%, 44px, focus | PASS headless | picker-*.png, results.json в обоих движках |
| 04.1 | Старые проверки не ослаблены | PASS | browser, visual, home41, home41-package |
| Реальный транспорт | Разрешён только loopback; нет внешних запросов | PASS | Chromium/WebKit, actual SQL, headers/no-store tests |

## 5. Точки объединения с PWA-05 — не выполнять merge в рамках этого ТЗ

1. app.js: bindSession/dropSession, request/access, familyState/familyUI, loadFamily/loadInbox, familyPage, homeFamilyCard, public share, переходы/visibility/online/offline, приватные таймеры без раскрытия содержимого. Не заменять параллельный app.js целиком.
2. family-v2.js/family-ui.js/family-v2.css — самостоятельные модули. Сверить изменения профиля, home, notebook/share с результатом PWA-05.
3. index.html — CSS, CSP; bundle.cjs/chef.js — порядок модулей, детерминированная генерация. 
4. sw.js — согласовать новый cache ID и список старых; исключения auth/rest, Authorization, signed URLs сохранить. preview build — только локальный opt-in CI, production build gate не переносить вслепую.
5. Свести старые и новые tests, повторить обе группы на интеграционном SHA. Workflow семейной ветки не подключать к TEST/Netlify.

## 6. Воспроизведение

```bash
git fetch origin feature/chef-multi-family-pwa
git switch feature/chef-multi-family-pwa
node chef/tests/bundle.cjs --check
node --test chef/tests/unit.test.cjs chef/tests/choice-compat.test.cjs chef/tests/family-v2.test.cjs
# Локальная QA: exact pinned server worktree, synthetic auth SQL + migrations + PostgREST.
# Команды PostgreSQL/Docker и browser matrix — .github/workflows/chef-multi-family-pwa.yml.
CHEF_BROWSER=chromium node --test chef/tests/family-browser.test.cjs
CHEF_BROWSER=webkit node --test chef/tests/family-browser.test.cjs
```

Не использовать реальный Supabase или реальные пароли/токены. Синтетический тестовый auth shim входит только в тестовый сервер, не в пакет приложения.

## 7. Незакрытые ограничения на момент первого CI

- Headless WebKit не является физическим iPhone/iPad Safari: системная клавиатура, safe-area реального устройства, PWA Home Screen, VoiceOver и Split View не подтверждены.
- Визуальный UI использует имеющуюся бумажную текстуру и оформление; полное покадровое совпадение утверждённого Android-блокнота, оригинальное перелистывание, отдельные медиа/результаты/рецепты и загрузка фото не доказаны.
- Очередь push и FCM/Web Push, отзыв реального токена и смена реального GoTrue аккаунта не являются проверенными данным первым CI.
- Две вкладки, проверка реального повторного send из UI, draft save/discard/stay, полная матрица гонок доставки и возврат из фона требуют дополнительных проверок. Не считать их автоматически PASS по общему зелёному CI.
- Прямой git clone из текущей среды заблокирован DNS; использовался подключённый GitHub, полноценные проверки — GitHub Actions. Рабочий API намеренно выключен.

Безопасный откат: не выпускать кандидат; при необходимости отдельный revert в этой же ветке, без force/reset и изменения production. Следующий ТЗ не начинать.
