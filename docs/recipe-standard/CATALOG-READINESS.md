# Готовность всех действующих рецептов к V1.0
Автоматический отчёт [финального CI](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49021834363); [JSON](reports/catalog-readiness.json). main 12, feature 10, Android 11; 91 шагов, 90 иллюстраций, 45 таймеров. Legacy gate: 0 ERROR, 158 пунктов подготовки к миграции. Не считать 158 независимыми дефектами технологии — это повторяющиеся отсутствующие поля и ручные проверки. 0/12 ready.

| ID | Название | Осн. поля | Ингр./сопоставлено | Статусы иконок | Обложка | Натюрморт | Шаги/арт | Обзор | Таймеры | Маршруты | Советы | Готовность |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Белый хлеб на молоке в Kenwood BM450 | да | 7/7 | ambiguous, verified | legacy; декод. | да | 5/5 | нет | 1 | 1 | общий да, шаги 0 | draft migration |
| 2 | Китайские паровые булочки маньтоу (馒头) | да | 6/6 | ambiguous, verified | legacy; декод. | да | 10/10 | нет | 11 | 2 | общий да, шаги 0 | draft migration |
| 3 | Куриная грудка с черносливом, сыром и сметаной | да | 10/10 | ambiguous, invalid, verified | legacy; декод. | да | 9/8 | нет | 4 | 2 | общий да, шаги 0 | draft migration |
| 4 | Куриные рулетики с черносливом, сливочным сыром и орехами | да | 10/10 | ambiguous, invalid, missing, verified | legacy; декод. | да | 11/11 | нет | 5 | 2 | общий да, шаги 0 | draft migration |
| 5 | Ленивые хачапури на сковороде | да | 7/7 | ambiguous, missing, verified | legacy; декод. | да | 5/5 | нет | 2 | 1 | общий да, шаги 0 | draft migration |
| 6 | Московские плюшки в форме сердечек | да | 11/11 | ambiguous, missing, verified | legacy; декод. | да | 9/9 | нет | 3 | 1 | общий да, шаги 0 | draft migration |
| 7 | Сочная свинина в аэрогриле с чесноком и горчицей | да | 9/9 | ambiguous, invalid, verified | legacy; декод. | да | 7/7 | нет | 4 | 1 | общий да, шаги 0 | draft migration |
| 8 | Цельнозерновой хлеб в Kenwood BM450 | да | 6/6 | ambiguous, invalid, verified | legacy; декод. | да | 6/6 | нет | 1 | 1 | общий да, шаги 0 | draft migration |
| 9 | Паста с креветками в сливочно-пармезановом соусе | да | 9/9 | ambiguous, invalid, missing, verified | legacy; декод. | да | 7/7 | нет | 3 | 1 | общий да, шаги 0 | draft migration |
| 10 | Свиные рёбра в горчично-терияки соусе с рисом басмати | да | 8/8 | ambiguous, invalid, missing, verified | legacy; декод. | да | 10/10 | нет | 4 | 1 | общий да, шаги 0 | draft migration |
| 11 | Ролл-торт в аэрогриле | да | 8/8 | ambiguous, invalid, verified | canonical; декод. | да | 5/5 | нет | 2 | 1 | общий да, шаги 0 | draft migration |
| 12 | Домашний батон на кефире | да | 8/8 | ambiguous, verified | canonical; декод. | да | 7/7 | нет | 5 | 2 | общий да, шаги 0 | draft migration |

## Точные пробелы
- 1: shortTitle; description; schemaVersion; overview; ingredientDetails; provenance; time; yield; advice; ingredients (legacy); dishImage (legacy cover); ingredient manual review; icon approval.
- 2: shortTitle; description; schemaVersion; overview; ingredientDetails; methods; provenance; time; yield; advice; ingredients (legacy); dishImage (legacy cover); ingredient manual review; icon approval.
- 3: shortTitle; description; schemaVersion; overview; ingredientDetails; methods; provenance; time; yield; advice; ingredients (legacy); dishImage (legacy cover); step images; artwork standard review; ingredient manual review; icon approval.
- 4: shortTitle; description; schemaVersion; overview; ingredientDetails; methods; provenance; time; yield; advice; ingredients (legacy); dishImage (legacy cover); ingredient manual review; icon approval.
- 5: shortTitle; description; schemaVersion; overview; ingredientDetails; provenance; time; yield; advice; ingredients (legacy); dishImage (legacy cover); ingredient manual review; icon approval.
- 6: shortTitle; description; schemaVersion; overview; ingredientDetails; provenance; time; yield; advice; ingredients (legacy); dishImage (legacy cover); ingredient manual review; icon approval.
- 7: shortTitle; description; schemaVersion; overview; ingredientDetails; provenance; time; yield; advice; ingredients (legacy); dishImage (legacy cover); ingredient manual review; icon approval.
- 8: shortTitle; description; schemaVersion; overview; ingredientDetails; provenance; time; yield; advice; ingredients (legacy); dishImage (legacy cover); ingredient manual review; icon approval.
- 9: shortTitle; description; schemaVersion; overview; ingredientDetails; provenance; time; yield; advice; ingredients (legacy); dishImage (legacy cover); ingredient manual review; icon approval.
- 10: shortTitle; description; schemaVersion; overview; ingredientDetails; provenance; time; yield; advice; ingredients (legacy); dishImage (legacy cover); ingredient manual review; icon approval.
- 11: shortTitle; description; schemaVersion; overview; ingredientDetails; provenance; time; yield; advice; ingredient manual review; icon approval.
- 12: shortTitle; description; schemaVersion; overview; ingredientDetails; methods; provenance; time; yield; advice; ingredient manual review; icon approval.

Автоматический перенос: стабильные ID, названия, legacy Markdown, существующие количества и группы ингредиентов, stepGroups, таймеры, пути ресурсов, общий совет. Требует ручной проверки: productId неоднозначных продуктов, составные и альтернативные позиции, совместимость количества, фото/иконки, права, общие/индивидуальные советы и время/выход. Дописать краткий обзор всех маршрутов и новые метаданные. Не придумывать активное время, точную массу/объём, температурный режим или неизвестные даты; оставлять null и объяснение. Сохранить №002 полная замена маршрута, №003/004/012 общие этапы + выбранная альтернатива. Полные массивы routeStepIds в JSON. Не менять текущий каталог до отдельного задания.

## Повторный аудит 13.12.2026
[CI SUCCESS](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49063126285) после исправления трёх дефектов; машинный результат всех семи отчётов совпадает с предыдущим. 12 рецептов, 91 шаг, 90 иллюстраций, 45 таймеров, 0 ERROR, 158 MISSING. Данные и графика не изменены.
