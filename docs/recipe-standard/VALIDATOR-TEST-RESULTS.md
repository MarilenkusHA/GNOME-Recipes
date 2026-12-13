# Результаты автоматических тестов ТЗ №2
[Финальный CI SUCCESS](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49021834363), [артефакт с JSON, тестами и контактными листами](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49021834363/artifacts/16636589186). Проверенные снимки: feature 97830410c072d4f15c68bbd0da917d8273aa6275, main 5ba51a6a2fefc7072ac063ef32a089cb81bc48db. SHA-256 скачанного архива 1030cc88e35cf29fc730516b40837e6780d5c9fa277be613dfc661a9b5cbc8e9; совпал с GitHub, ZIP CRC проверен.

## Итог
- 60/60 unittest PASS, 5.188 с; реальный полный аудит всех рецептов, справочника и графики PASS (без критических ошибок, пробелы миграции сохранены).
- Схема Draft 2020-12 + активная проверка RFC3339/ISO 8601 date-time.
- Черновики 001, 005, 012 и 012-gnome: 4/4 PASS, MISSING 15/19/16/17. Не ready.
- Первый CI 49020978673: 54/55, дата блокировалась программным DATE, но формат Schema не был подключён. Добавлен rfc3339-validator; тест не ослаблен. Промежуточный CI 49021511864: 58/58; финальный: 60/60.
- Никакой сборки APK, production, секретов, публикаций. Синтетические ZIP/изображения создаются только в tempfile для тестов; это не новая графика приложения.

| Первоначальная ошибка | Код | Тест | Итог |
|---|---|---|---|
| active 999 > total 150 | TIME_ACTIVE | test_active_over_total | PASS |
| maxSeconds < minSeconds | TIMER_RANGE | test_timer_reverse | PASS |
| Несуществующий stepId в маршруте | ROUTE_REF | test_route_nonexistent | PASS |
| 250 г → 500 г | Q_MISMATCH | test_quantity_changed | PASS |
| Некорректная дата | SCHEMA | test_invalid_date + test_date_format_checker_enabled | PASS |
| warning в successAdvice | SCHEMA | test_success_wrong_type | PASS |
| success на первом шаге | SCHEMA | test_success_in_step | PASS |

## Полный перечень выполненных тестов
- test_corrupt (test_standard.Artwork.test_corrupt) ... ok
- test_dimensions (test_standard.Artwork.test_dimensions) ... ok
- test_format (test_standard.Artwork.test_format) ... ok
- test_transparency (test_standard.Artwork.test_transparency) ... ok
- test_corrupt_resource (test_standard.Packages.test_corrupt_resource) ... ok
- test_duplicate_path (test_standard.Packages.test_duplicate_path) ... ok
- test_entry_limit (test_standard.Packages.test_entry_limit) ... ok
- test_existing_icon (test_standard.Packages.test_existing_icon) ... ok
- test_extra_file (test_standard.Packages.test_extra_file) ... ok
- test_hash (test_standard.Packages.test_hash) ... ok
- test_id_conflict (test_standard.Packages.test_id_conflict) ... ok
- test_incomplete (test_standard.Packages.test_incomplete) ... ok
- test_invalid_zip (test_standard.Packages.test_invalid_zip) ... ok
- test_mismatch_size (test_standard.Packages.test_mismatch_size) ... ok
- test_missing_dependency (test_standard.Packages.test_missing_dependency) ... ok
- test_missing_resource (test_standard.Packages.test_missing_resource) ... ok
- test_path_traversal (test_standard.Packages.test_path_traversal) ... ok
- test_published_requires_canonical (test_standard.Packages.test_published_requires_canonical) ... ok
- test_readonly_fixture (test_standard.Packages.test_readonly_fixture) ... ok
- test_replay_conflict (test_standard.Packages.test_replay_conflict) ... ok
- test_replay_same (test_standard.Packages.test_replay_same) ... ok
- test_symlink (test_standard.Packages.test_symlink) ... ok
- test_valid_package (test_standard.Packages.test_valid_package) ... ok
- test_wrong_dependency_hash (test_standard.Packages.test_wrong_dependency_hash) ... ok
- test_conversion (test_standard.Quantities.test_conversion) ... ok
- test_formats (test_standard.Quantities.test_formats) ... ok
- test_fraction_denominator (test_standard.Quantities.test_fraction_denominator) ... ok
- test_text_not_scalable (test_standard.Quantities.test_text_not_scalable) ... ok
- test_active_over_total (test_standard.SchemaAndSemantics.test_active_over_total) ... ok
- test_bad_path (test_standard.SchemaAndSemantics.test_bad_path) ... ok
- test_blank (test_standard.SchemaAndSemantics.test_blank) ... ok
- test_changed_raw (test_standard.SchemaAndSemantics.test_changed_raw) ... ok
- test_date_format_checker_enabled (test_standard.SchemaAndSemantics.test_date_format_checker_enabled) ... ok
- test_duplicate_json_key (test_standard.SchemaAndSemantics.test_duplicate_json_key) ... ok
- test_duplicate_overview (test_standard.SchemaAndSemantics.test_duplicate_overview) ... ok
- test_duplicate_step (test_standard.SchemaAndSemantics.test_duplicate_step) ... ok
- test_empty_draft (test_standard.SchemaAndSemantics.test_empty_draft) ... ok
- test_examples (test_standard.SchemaAndSemantics.test_examples) ... ok
- test_gnome_priority (test_standard.SchemaAndSemantics.test_gnome_priority) ... ok
- test_ingredient_wrong_alias (test_standard.SchemaAndSemantics.test_ingredient_wrong_alias) ... ok
- test_invalid_date (test_standard.SchemaAndSemantics.test_invalid_date) ... ok
- test_mantou_full_replacement (test_standard.SchemaAndSemantics.test_mantou_full_replacement) ... ok
- test_missing_overview_step (test_standard.SchemaAndSemantics.test_missing_overview_step) ... ok
- test_mixed_route (test_standard.SchemaAndSemantics.test_mixed_route) ... ok
- test_multiple_timers (test_standard.SchemaAndSemantics.test_multiple_timers) ... ok
- test_negative_number (test_standard.SchemaAndSemantics.test_negative_number) ... ok
- test_nonfinite_json (test_standard.SchemaAndSemantics.test_nonfinite_json) ... ok
- test_quantity_changed (test_standard.SchemaAndSemantics.test_quantity_changed) ... ok
- test_ready_incomplete (test_standard.SchemaAndSemantics.test_ready_incomplete) ... ok
- test_repeat_readonly (test_standard.SchemaAndSemantics.test_repeat_readonly) ... ok
- test_route_nonexistent (test_standard.SchemaAndSemantics.test_route_nonexistent) ... ok
- test_routes_match_java (test_standard.SchemaAndSemantics.test_routes_match_java) ... ok
- test_success_in_step (test_standard.SchemaAndSemantics.test_success_in_step) ... ok
- test_success_wrong_type (test_standard.SchemaAndSemantics.test_success_wrong_type) ... ok
- test_timer_reverse (test_standard.SchemaAndSemantics.test_timer_reverse) ... ok
- test_unknown_ingredient (test_standard.SchemaAndSemantics.test_unknown_ingredient) ... ok
- test_unknown_unit (test_standard.SchemaAndSemantics.test_unknown_unit) ... ok
- test_wrong_alternative_unit (test_standard.SchemaAndSemantics.test_wrong_alternative_unit) ... ok
- test_wrong_recipe_path (test_standard.SchemaAndSemantics.test_wrong_recipe_path) ... ok
- test_zero_timer (test_standard.SchemaAndSemantics.test_zero_timer) ... ok

## Проверка границ изменений
133 защищённых Git blob SHA совпали до и после программного этапа. main остался на 5ba51a6a2fefc7072ac063ef32a089cb81bc48db. Только docs/recipe-standard, два задачника, tools/recipe-standard и автономный workflow. В CI git status проверен: отслеживаемые рабочие файлы feature и canonical main не изменены. Дополнительная физическая проверка Android и фактическая миграция не выполнялись.

## 13.12.2026 — завершение ТЗ №2, независимые регрессии
[CI SUCCESS](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49063126285), [артефакт](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49063126285/artifacts/16654841184). Проверенный код cb647e62541e1abe6526b94d3242801fe3e9a34c, main 5ba51a6a2fefc7072ac063ef32a089cb81bc48db. SHA-256 артефакта по GitHub: 8eef7a8e2cabdb6607e12ec99a26fb4af11d3c3d30379b6862570175a520e828. 71/71 unittest PASS (10.630 с): исходные 60/60 без изменения файла test_standard.py, новые 11/11. Все семь отчётов полного read-only аудита совпали с предыдущим прогоном, включая 12 рецептов, 99 позиций, 91 шаг, 90 иллюстраций, 45 таймеров, 287 файлов изображений и 6 архивов; legacy 0 ERROR, 158 MISSING. Прежние пробелы не устранялись.

| Регрессия | Код | Проверка |
|---|---|---|
| Пустой массив | CAT_EMPTY | exit 1, JSON, count=0 |
| null/не-объект в массиве | CAT_ENTRY | exit 1, JSON, путь /0 и далее |
| Не-массив | CAT_STRUCTURE | exit 1, JSON, count=null |
| Некорректный JSON | CAT_INPUT | exit 1, JSON |
| Некорректные вложенные поля | SCHEMA | exit 1, индексированный путь, без traceback |
| activeMinutes > maxMinutes, включая totalMinutes=null | TIME_ACTIVE_MAX | ERROR; равенство и неизвестные значения допустимы в draft |

Новые тесты:
- test_continues_after_bad_entry_and_checks_duplicates (test_regressions.CatalogRegression.test_continues_after_bad_entry_and_checks_duplicates) ... ok
- test_empty_catalog (test_regressions.CatalogRegression.test_empty_catalog) ... ok
- test_invalid_json_report (test_regressions.CatalogRegression.test_invalid_json_report) ... ok
- test_malformed_nested_structures (test_regressions.CatalogRegression.test_malformed_nested_structures) ... ok
- test_nonempty_valid_draft_catalog (test_regressions.CatalogRegression.test_nonempty_valid_draft_catalog) ... ok
- test_null_catalog_entry (test_regressions.CatalogRegression.test_null_catalog_entry) ... ok
- test_wrong_entry_types (test_regressions.CatalogRegression.test_wrong_entry_types) ... ok
- test_wrong_root_type (test_regressions.CatalogRegression.test_wrong_root_type) ... ok
- test_active_max_boundary (test_regressions.TimeRegression.test_active_max_boundary) ... ok
- test_active_over_max_with_total (test_regressions.TimeRegression.test_active_over_max_with_total) ... ok
- test_active_over_max_without_total (test_regressions.TimeRegression.test_active_over_max_without_total) ... ok

Режим catalog по-прежнему проверяет заявленный статус каждого объекта, PASS черновика не является разрешением на публикацию. Проверка не выполняет фактическую публикацию. Код legacy-аудита не менялся, добавлена обработка ожидаемых ошибок входных данных в CLI. APK не собирали.
