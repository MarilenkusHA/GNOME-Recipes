# GNOME CHEF — единый стандарт рецепта V1.0
Стандарт и валидатор V1.0, структурированные данные, справочник, обзор, советы и обновлённые экраны рецепта/приготовления должны быть внедрены до публикации 0.1.87. Полноценный визуальный редактор Мастерской, визуальный импорт и предпросмотр смартфона — после публикации. В ТЗ №2 Android и редактор не изменяются. Не является изменением действующего формата синхронизации, редактора, каталога или разрешением на публикацию. До внедрения обязательны действующие main/RECIPE_STANDARD.md, AGENTS.md и inbox/README.md; при противоречии остановиться и согласовать. Три входа (ручной редактор, ИИ, ZIP) используют единую модель, а старые клиенты получают совместимый экспорт.

- [Основные поля](RECIPE-STANDARD.md), [JSON Schema 2020-12](RECIPE-SCHEMA.json), [пустой шаблон](RECIPE-TEMPLATE.json).
- [Ингредиенты](INGREDIENTS.md), [графика](ARTWORK-STANDARD.md), [Гном](GNOME-ADVICE.md).
- [ИИ](AI-IMPORT.md), [ZIP](PACKAGE-FORMAT.md), [проверки](VALIDATION.md).
- [Редактор](WORKSHOP-EDITOR.md), [миграция](MIGRATION-PLAN.md), [аудит](EXISTING-RECIPES-AUDIT.md).
- Демонстрации [хачапури](examples/recipe-005.json), [белый хлеб](examples/recipe-001.json), [батон с двумя вариантами](examples/recipe-012.json), [пример справочника](examples/ingredient-registry.json). Это черновики на реальных рецептах, не новые записи. Не импортировать в действующий каталог. Неизвестные значения явно null и перечислены в provenance.missing.

- [Справочник](registry/README.md), [четыре состояния Гнома](examples/recipe-012-gnome.json). Тексты демонстрации предложены для согласования.

## ТЗ №2 — автономные инструменты
- [Команды валидатора](VALIDATOR-USAGE.md), [результаты тестов](VALIDATOR-TEST-RESULTS.md), [ингредиенты](INGREDIENTS-AUDIT.md), [графика](ARTWORK-AUDIT.md), [недостающие ресурсы](MISSING-ARTWORK.md), [готовность каталога](CATALOG-READINESS.md).
- [Поведение Гнома](GNOME-BEHAVIOR.md), [чек-лист миграции](MIGRATION-CHECKLIST.md), [Python инструменты](../../tools/recipe-standard/README.md).
