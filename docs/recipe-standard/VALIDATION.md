# Проверка V1.0
JSON Schema 2020-12: типы, обязательные поля, enum и ограничения ready/published. Дополнительно обязательны смысловые проверки: уникальные ID, разрешение ссылок и правильный порядок/покрытие обзором выбранного маршрута, min<=max, дроби и единицы, исходный Markdown, справочник, дубли, права, хеши, графика, видимость. Активное время <= общего, диапазоны согласованы, ISO 8601 для известных дат. Не считать schema PASS достаточным для публикации.

## Фактически выполнено
- JSON разобран для main, feature и Android snapshots; рассчитаны строки аудита всех 12 публичных рецептов.
- Схема, шаблон, три примера и 14 записей демонстрационного справочника проверены изолированным JS-проверяющим кодом: 2133 вызовов проверки используемого подмножества JSON Schema (type, enum, const, ref, anyOf, allOf/if/then, required, items, pattern, bounds, uniqueItems), ошибок 0. Это не независимый полный валидатор Draft 2020-12.
- 63 ссылок и 21 путей ресурсов примеров сверены с исходными данными и полным деревом main; уникальность ID шагов/таймеров и порядок методов проверены, ошибок 0. Архивные ingredient-иконки и legacy фото не декодированы; визуальная проверка не выполнялась.
- Локальный контейнер не имеет сетевого доступа к GitHub, поэтому официальный Python jsonschema check_schema/validate непосредственно над удалёнными файлами пока не выполнен. APK не собирали.

## Независимая проверка после checkout
```bash
python - <<'PY'
import json
from pathlib import Path
from jsonschema import Draft202012Validator
p=Path('docs/recipe-standard')
s=json.loads((p/'RECIPE-SCHEMA.json').read_text())
Draft202012Validator.check_schema(s)
v=Draft202012Validator(s)
for f in [p/'RECIPE-TEMPLATE.json', *sorted((p/'examples').glob('recipe-*.json'))]:
    v.validate(json.loads(f.read_text())); print('PASS',f)
PY
```
Для legacy проверки делать checkout main/подготовленную ветку импорта и python3 recipes/validate.py; затем тесты Android отдельно при разрешении. Перед merge сравнить data.json и все рабочие файлы по Git blob SHA, проверить diff только docs.
