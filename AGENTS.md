# GNOME CHEF

For recipe additions read RECIPE_STANDARD.md, RECIPE_AGENT_WORKFLOW.md and recipes/agent-settings.json. Preserve existing recipes and clients. Draft mode uses recipe/work-* for checkpoints and recipe/agent-* for a complete verified candidate. Existing edits require owner confirmation before publication.

## Artwork handoff (ART-06)
Do not generate images. Inventory existing assets and product icons, then provide the owner with individual prompts for every missing original using recipes/agent_artwork_queue.py. Include paths, dimensions, transparency, exact WebP filenames and target keys inside each copyable prompt. Require the validated remote work checkpoint and committed .agent/recipe-work manifest before handing off prompts. Save the agreed recipe in the work branch. await-user-artwork is a normal handoff, never quota evidence or permission to publish partially. On upload inspect, convert to WebP, verify blobs and checkpoint. Resume using actual files.

## Completion
Run recipes/agent_completion.py and follow §9 of the workflow. Finish visual and client review and exact-head strict preflight before marking a draft ready. Never invent receipts, quota evidence or device verification. Preserve progress on real blockers. No new confirmation is required for an authorized addition.

## Рабочие ветки GNOME CHEF

Общие правила для Астры, Луны, DeepSeek и других исполнителей. Перед правкой выполните `git fetch origin --prune`, сверьте эту таблицу в `origin/main:AGENTS.md`, текущую ветку и SHA удалённой базы. Сохраняйте чужие незакоммиченные правки. Используйте отдельное рабочее дерево при несовпадении направления.

| Назначение | Ветка |
|---|---|
| Книга, валидаторы и каталог | main |
| Приём мобильных архивов | recipe-inbox |
| Android, исходники и проверка APK | feature/chef-ingredients-100 |
| Android, последняя схема выпуска | release/chef-102 |
| PWA, исходники | feature/chef-pwa-18-compat |
| PWA, тестовое развёртывание | feature/chef-pwa-parity |
| Редактор, исходники и тесты | feature/chef-editor-red-02-status |
| Редактор, сборка образа HA | feature/chef-red02-ha-qa |
| Установка редактора HA и версия образа | feature/chef-online-editor |
| Интеграция GNOME CHEF с HA | feature/gnome-chef-ha |
| Семейный сервер | feature/chef-family-15-4b-fixes |

Ветка установки HA содержит старую копию online-editor. Менять код редактора только в ветке исходников. Сверить SOURCE_COMMIT из опубликованного Dockerfile с историей исходников. Для выпуска использовать одну и ту же проверенную ревизию для тестов, образа и установки. Сверить версию и SHA после выпуска. Для Android сверять с тегом последнего APK, для PWA с закреплённым исходником развёртывания. Правки кода сами по себе не разрешают публикацию.

Переиспользовать рабочие ветки. Для изолированной задачи брать базу своего направления, для рецептов соблюдать правила выше. После проверки переноса результата и закрытия PR архивировать временную ветку тегом archive/ГГГГ-ММ-ДД/имя, проверить SHA и зависимости до удаления. Не удалять активные черновики и контрольные примеры. Исторические теги не использовать как базу новых задач. При смене ветки обновить таблицу и связанные проверки.
