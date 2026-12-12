# GNOME CHEF — единый стандарт рецепта V1.0
Проект стандарта для внедрения после публикации 0.1.87. Не является изменением действующего формата синхронизации, редактора, каталога или разрешением на публикацию. До внедрения обязательны действующие main/RECIPE_STANDARD.md, AGENTS.md и inbox/README.md; при противоречии остановиться и согласовать. Три входа (ручной редактор, ИИ, ZIP) используют единую модель, а старые клиенты получают совместимый экспорт.

- [Основные поля](RECIPE-STANDARD.md), [JSON Schema 2020-12](RECIPE-SCHEMA.json), [пустой шаблон](RECIPE-TEMPLATE.json).
- [Ингредиенты](INGREDIENTS.md), [графика](ARTWORK-STANDARD.md), [Гном](GNOME-ADVICE.md).
- [ИИ](AI-IMPORT.md), [ZIP](PACKAGE-FORMAT.md), [проверки](VALIDATION.md).
- [Редактор](WORKSHOP-EDITOR.md), [миграция](MIGRATION-PLAN.md), [аудит](EXISTING-RECIPES-AUDIT.md).
- Демонстрации [хачапури](examples/recipe-005.json), [белый хлеб](examples/recipe-001.json), [батон с двумя вариантами](examples/recipe-012.json), [пример справочника](examples/ingredient-registry.json). Это черновики на реальных рецептах, не новые записи. Не импортировать в действующий каталог. Неизвестные значения явно null и перечислены в provenance.missing.
