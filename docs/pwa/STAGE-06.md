# PWA-06 — журнал интеграции (кандидат, НЕ DEPLOY)

Целевая ветка: feature/chef-pwa-06-integration. Общая база 98719fb5c8ab137edacb56d9ff0a117a614bc3dd; готовка e951a32c7d8fb06632ea0eb1d437b26ff89d67a8; семьи 5dadc17891e02d47fb5b7ae40d9df902ea0d63b7; сервер для изолированных проверок 6c9c96e5f423747297f156bf2d190accd7b78e8e. Compare: 8/27 коммитов от общей базы. Исходные CI 49279637482 (52 теста), 49279636392 (55 тестов), 38 общих после нормализации версии SW, 69 уникальных. Исходные отчёты прочитаны.

## Этап 1. Сведение
Трёхстороннее сравнение app.js по строковым изменениям от общей базы; ручные разрешения bind/drop/detail, соседних изменений роутинга и событий. Семейные модули и готовка включены в единый детерминированный bundle; SW v26 включает оба набора ресурсов, известные v21–25 в списке устаревших. Проверка синтаксиса JS парсером до записи. Сборка preview содержит family-v2.css в пакете и fingerprint; допускается только локальная CI ветка, Netlify build запрещён. Рабочий API отключён.

## Этап 2. Жизненный цикл
Сохранён независимый cookStore, единственный verified session, очистка предыдущего контекста и синхронизация logout, защита read/write по владельцу. При перепроверке private DOM закрывается inert/aria-hidden защитным экраном, после готовности восстанавливается фокус/выделение/scroll; после отзыва закрывается. Неопределённые членства скрыты, черновики удерживаются в памяти до подтверждения, logout очищает. Late callback guards добавлены для ряда операций. Новые browser regression сценарии: draft recheck, offline/reconnect, save/discard/stay/ошибка и retry на исходном сервере, реальный UI send с потерей ответа и повтором, смена получателя, владелец готовки после смены семьи/аккаунта. Синтетический proxy ошибки не заменяет upstream SQL. Не утверждать PASS до CI.

## Этап 3. Проверка
Workflow .github/workflows/chef-pwa-06-integration.yml, read-only, pinned SQL/PostgREST, Chromium/WebKit, все унаследованные unit/browser/packaged/cooking/family проверки. Команды: node chef/tests/bundle.cjs --check; node --test chef/tests/unit.test.cjs chef/tests/choice-compat.test.cjs chef/tests/cooking-unit.test.cjs chef/tests/family-v2.test.cjs; CHEF_BROWSER=chromium node --test chef/tests/browser.test.cjs chef/tests/visual.test.cjs chef/tests/home41.test.cjs chef/tests/cooking05.test.cjs; повторить с webkit. SQL и семейные E2E — команды workflow. 

| Сценарий | Ожидание | Результат | Доказательство |
|---|---|---|---|
| Три ревизии | Общая база подтверждена | PASS | Compare API |
| JS bundle | Синтаксис и обе группы модулей | Парсер PASS; CI ожидается | bundle.cjs |
| Готовка и семейный контекст | Независимые owner/selection | Не подтверждено | CI |
| Повторная проверка/черновик | Защитный слой, восстановление, отзыв | Не подтверждено | family-browser.test.cjs |
| Все исходные тесты | 69 уникальных плюс новый unit | Не подтверждено | CI |
| Production | Не обращаться и не публиковать | Нет вызовов production при авторинге | Изолированный workflow |

Пропущенные на момент первого коммита: физический iOS, визуальный просмотр кадров, отдельные телефонные landscape проверки семейного UI. CI не равен физической приёмке. Прямой clone недоступен: DNS github.com; GitHub connector доступен, использован для Git-объектов. Откат — не выпускать кандидат, при необходимости revert только этой ветки, без force.