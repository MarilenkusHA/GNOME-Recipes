# PWA-06 — интеграция готовки и семей — SUCCESS (NO DEPLOY)

Дата: 2026-12-14. Ветка: `feature/chef-pwa-06-integration`. Статус: кандидат для независимой проверки, не опубликован.

## Ревизии и границы

| Назначение | SHA |
|---|---|
| Общая база | 98719fb5c8ab137edacb56d9ff0a117a614bc3dd |
| Первый родитель, готовка | e951a32c7d8fb06632ea0eb1d437b26ff89d67a8 |
| Второй родитель, семьи | 5dadc17891e02d47fb5b7ae40d9df902ea0d63b7 |
| Сервер, detached worktree | 6c9c96e5f423747297f156bf2d190accd7b78e8e |
| Merge | d0a06739bea6d0773adece8bcf72588b00c2d23e |
| Усиление истории и landscape | 941be741559e06d4a84ee48f0f516bf8385756b1 |
| Итоговый проверенный код и тесты | 6d090a2d0d56d8952599afeec9db26b3d496571b |

Compare исходных веток: 8/27 коммитов от общей базы. Целевая ветка отсутствовала и создана от первого родителя. Оба исходных отчёта прочитаны. Все операции записи только в целевую ветку; fast-forward с expected SHA, без force. Прямой clone недоступен из среды исполнения (DNS github.com); применён GitHub connector, трёхстороннее сравнение и Git tree/commit/ref API, а не замена одной стороны целиком. Слияние имеет два родителя. Compare от общей базы содержит 29 разрешённых путей в chef/, chef-preview/, docs/pwa/ и профильных workflow. main, Android, сервер, каталог публичных рецептов, production Supabase, Netlify TEST не менялись; релиз, APK, deploy, реальные уведомления не выполнялись.

## Этап 1 — единый клиент

- Трёхстороннее сведение app.js, ручное разрешение конфликтов bind/drop/detail, роутинга и событий. Источники cooking.js и family-v2.js/family-ui.js сохранены; единый детерминированный chef.js. Сведены browser/home41/bundle проверки, обновлены версии оболочки. Не регистрируются два параллельных роутера.
- SW первоначально v26, итог v28, известные предыдущие версии в списке очистки, оба комплекта ресурсов (включая cook-quiet-gnome.png и family-v2.css). Новая версия при изменении байтов оболочки; v29 используется только для сценария следующего обновления в тестах.
- chef-preview/build.py: CSS семей включён в пакет и fingerprint; допускается локальная CI-сборка только при CHEF_LOCAL_QA=1, GITHUB_ACTIONS=true, вне Netlify. Рабочий API отключён, без production ключей и пользовательских данных. Сборка: 12 публичных рецептов, 111 изображений.
- Реальные проверки: синтаксис Node, точное совпадение bundle, унаследованная графика, cold start, offline reopen и package-regression в обоих движках. PASS.

## Этап 2 — жизненный цикл

Единственный verified session, cookStore независим от семейной selection. Смена/выход очищает отображение предыдущего владельца и приватные данные; epoch и проверки владельца блокируют устаревшие операции. Маркер logout в localStorage (не токен) синхронизирует вкладки; при pagehide скрывается предыдущий кадр, при pageshow сверяется маркер до восстановления. Проверка семейства различает loading/checking/network/denied; при неопределённости DOM защищён inert/aria-hidden, после подтверждения возвращается тот же ввод, фокус, выделение и scroll; подтверждённый отзыв закрывает доступ. Черновик сохраняется только в исходную семью, logout очищает. Поздние ответы не переоткрывают закрытые окна; кнопки из detached/inert DOM не исполняются. Доставка ограничена public/recipe/note; публичный рецепт должен реально открыться перед ack, для закрытой записи проверяется актуальность окна. Не добавлен медиа API. Повтор отправки использует тот же request UUID. Сохранены таймеры с абсолютным дедлайном, пауза, подтверждение, завершение отдельной сессии, советы и фото. Системный звук iOS при блокировке не обещается.

## Этап 3 — история CI

| Коммит | Run | Итог |
|---|---|---|
| d0a06739 | [49283150002](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49283150002) | SUCCESS, 70/70 |
| 941be741 | [49284240075](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49284240075) | FAILURE, новый тест замороженной вкладки, строка 94:499: false !== true; обычный обработчик успел завершить сессию |
| 6d090a2d | [49285081624](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49285081624) | SUCCESS, 70/70, 0 fail, 0 skipped |

Исправление второго запуска: тестовый перехватчик storage/visibilitychange устанавливается addInitScript до приложения, только для искусственно замороженной вкладки. Проверяется факт подавления события и несовпадение маркера при всё ещё активной сессии, затем синтетический pageshow и очистка. Это усиление воспроизводимости, не удаление assertion; тест обычного межвкладочного выхода и возврата по истории сохранён. Итоговый job [151637530049](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49285081624/job/151637530049): все steps completed/success, включая upload и boundary. Workflow push только целевая ветка и chef/**, chef-preview/**, собственный workflow; permissions contents:read; без deploy.

### Сопоставление тестов

Исходный CI [49279637482](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482) — 52 имени; [49279636392](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279636392) — 55. Сравнение TAP ok-имён по журналам: номера версий SW нормализованы, движки не объединены. 38 общих, 14 только готовка (6 unit + 4 E2E на движок), 17 только семьи (15 unit + 1 E2E на движок). 69 уникальных; ни одно исходное имя не потеряно. Добавлен unit 06 checking hides membership while preserving same-account draft until confirmation, расширены E2E без двойного подсчёта. Итог: 42 unit, 12 Chromium, 12 WebKit, 1+1 packaged, 1+1 family = 70. Отдельно 77 SQL NOTICE PASS, push test и миграции прошли; SQL не суммируется с TAP. Семейные отчёты: 17 scenario records на каждый движок.

### Приёмочная матрица

| Сценарий | Ожидание | Результат | Доказательство |
|---|---|---|---|
| Bundle/ресурсы | Два контура, полный shell | PASS | bundle --check, extract-art, packaged regression |
| 69 наследуемых тестов | Все имена сохранены | PASS | TAP исходных и итогового job |
| Личная готовка + смена семьи | Сессия готовки прежняя | PASS | family-browser.test.cjs, integration-home-cooking-family |
| Смена аккаунта | Нет сессий прежнего владельца; возврат A восстанавливает только A | PASS | family-browser, integration-cooking-resumed |
| Две вкладки, таймер | Atomic claim/ack, stale action rejected | PASS | cooking05.test.cjs |
| Logout другой вкладки | Нет открытого notebook и session | PASS | family-browser |
| История | goBack не возвращает приватную запись; искусственный BFCache/missed storage очищает session и cookState до показа | PASS | family-browser, simulated frozen history resume |
| Перепроверка | checking скрывает содержимое, не сбрасывает ввод | PASS | family-v2 unit и family-browser; draft-before-recheck/protected/restored |
| Offline → online | network, блокировка, восстановление текста | PASS | family-browser, access-error-offline |
| Save/discard/stay, ошибка и retry | Запись только B, не A; без потери черновика | PASS | family-browser, stay discard and save retry in original family |
| Отзыв членства | Диалог закрыт, старое приглашение/RPC отвергнуты | PASS | family-browser, SQL, unit |
| Реальный UI доставки | B → A при другой выбранной семье, смена получателя, retry после потери ответа | PASS | actual PostgREST, incoming-other-family, family-browser |
| ACK | После успешного открытия; без фиктивной доставки | PASS для note в реальном UI, SQL/unit; public/recipe поддержаны кодом, отдельные E2E по каждому типу не добавлены | family-browser, chef_ack, family-ui |
| SW обновление | Реальные v3/v18 → v28 и v28→v29 с сохранённой сессией/таймером | PASS | browser, home41, cooking05 |
| Готовка | Снимок рецепта, фото/таймеры, пауза, абсолютный deadline, переход/завершение конкретного блюда | PASS | cooking-unit/cooking05, geometry и PNG |
| Телефон/планшет, ориентации | 375×667,390×844,844×390,768×1024,820×1180,1180×820; 100/150/200% для готовки; семейные 9 конфигураций | PASS | 6 geometry JSON, family results.json |
| Auth и cache | Нет auth/rest в SW cache; внешние запросы 0 | PASS | семейные browser assertions, packaged API disabled |
| Сервер | Ровно pinned SHA, изолированный PostgREST/SQL | PASS | detached worktree, SQL steps |
| Production/границы | Нет deploy, изменений за пределами ветки | PASS | workflow boundary, compare, external assertions |

### Артефакты и сравнение

Итоговый [архив 16751071713](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49285081624/artifacts/16751071713), 250696632 bytes, SHA256 9c6399eff13a60852af575e00e9254988f1b8e67d5266e27668400404f1f5025. По логу 124 обязательных PNG готовки (62/движок), 44 семьи (22/движок), 6 geometry JSON; всего 168 обязательных PNG плюс унаследованные визуальные материалы. PNG/размеры/хеши проверены workflow; family-acceptance-manifest.json, 05/inventory.json, results.json. Для парного сравнения: [исходная готовка, архив 16746453770](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279637482/artifacts/16746453770), [исходные семьи, архив 16746588546](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49279636392/artifacts/16746588546). Использовать одинаковые имена и viewport; для нового черновика before/protected/restored — три кадра одного сценария; landscape телефона добавлен в итог. Первый объединённый [архив 16748912072](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49283150002/artifacts/16748912072). Полный архив не скачивался и не просматривался человеком из этой среды; состав и digest проверены по CI/API. Визуальная оценка Астрой отдельно.

## Воспроизведение

В рабочем клоне checkout проверенного SHA (не main), без публикации. Команды для Linux runner:
```bash
git checkout --detach 6d090a2d0d56d8952599afeec9db26b3d496571b
node chef/tests/bundle.cjs --check
node --test chef/tests/unit.test.cjs chef/tests/choice-compat.test.cjs chef/tests/family-v2.test.cjs chef/tests/cooking-unit.test.cjs
# Подготовка artwork, pinned Android fixtures, Pillow и Playwright — exact steps workflow.
for engine in chromium webkit; do
  CHEF_BROWSER=$engine node --test chef/tests/browser.test.cjs chef/tests/visual.test.cjs chef/tests/home41.test.cjs chef/tests/cooking05.test.cjs
done
BRANCH=feature/chef-pwa-06-integration CHEF_LOCAL_QA=1 GITHUB_ACTIONS=true python3 chef-preview/build.py
for engine in chromium webkit; do
  CHEF_BROWSER=$engine node --test chef/tests/home41-package.test.cjs
done
# SQL/PostgREST: точные команды из профильного workflow, отдельная локальная БД,
# detached worktree 6c9c96e5f423747297f156bf2d190accd7b78e8e.
# Только после локального стенда:
for engine in chromium webkit; do
  CHEF_BROWSER=$engine node --test chef/tests/family-browser.test.cjs
done
python3 chef/tests/cooking05-evidence.py
```
Workflow: .github/workflows/chef-pwa-06-integration.yml. Не направлять команды SQL на рабочие сервисы. Synthetic test users, QA ONLY fixtures, fault injection через локальный proxy; реальные SQL RPC выполняются upstream, не mock.

## Независимая ручная проверка

1. На изолированном стенде войти тестовым A, начать готовку, запустить таймер, выбрать другую семью. Сессия/таймер A сохраняются.
2. Открыть черновик B, ввести текст, дождаться перепроверки или переключить сеть. Защитный слой, затем прежний текст и позиция. Проверить save/discard/stay, ошибку и повтор; запись только B.
3. Отправить note через UI другому тестовому участнику, переключить адресата, повторить потерянный ответ, открыть входящее при иной выбранной семье.
4. Две вкладки: выйти в одной, вернуться по истории во второй. Старые данные не видны. Войти X, затем A; только A восстанавливает собственную готовку.
5. Сравнить кадры Chromium/WebKit; на физическом iPhone/iPad проверить смену ориентации, системный размер текста, сон/пробуждение и пересчёт времени. Не ожидать системного звука при блокировке.

## Ограничения, стоп и откат

Физический Safari/iOS, реальный BFCache с остановкой ОС и системный звук не проверены; headless WebKit не заменяет устройства. BFCache missed-storage проверен синтетическим lifecycle event плюс обычная история и реальная синхронизация вкладок. UI доставки note проверен на реальном локальном сервере; отдельные E2E public/recipe и искусственная задержка каждого возможного RPC не выполнялись. Визуальное сравнение человеком не выполнено, архивы доступны Астре. Прямой clone заблокирован DNS, компенсирован GitHub API и проверенным CI. Никаких production действий не требуется. Безопасный откат — не продвигать ветку, при необходимости revert только в целевой ветке; не reset/force, не менять Netlify TEST. Минимальное действие владельца: независимая проверка артефактов и устройств на отдельном стенде. Следующее ТЗ не начато. Отчёт записывается отдельным docs-only коммитом; проверить diff от 6d090a2d0d56d8952599afeec9db26b3d496571b.
