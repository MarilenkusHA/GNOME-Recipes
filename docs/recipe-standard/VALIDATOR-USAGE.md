# Автономная проверка GNOME CHEF V1.0
Инструменты: [tools/recipe-standard](../../tools/recipe-standard/README.md). Python 3.11+; jsonschema, rfc3339-validator, Pillow. Проверки не изменяют исходники и не отправляют запросы в production.

## Подготовка
Из рабочего checkout feature/chef-087 выполнить:
```bash
git worktree add --detach ../GNOME-Recipes-main origin/main
python -m pip install -r tools/recipe-standard/requirements.txt
```
Перед аудитом убедиться, что origin/main актуален. Для read-only воспроизводимости можно указать проверенный commit SHA вместо origin/main; не сбрасывать существующий checkout. По умолчанию --feature-root указывает на корень инструментов; --canonical-root должен указывать на отдельный checkout с data.json и канонической графикой. Не копировать feature/data.json поверх main.

## Режимы
| Режим | Команда |
|---|---|
| draft | python tools/recipe-standard/validate_recipe.py FILE.json --mode draft --canonical-root ../GNOME-Recipes-main |
| ready | python tools/recipe-standard/validate_recipe.py FILE.json --mode ready --canonical-root ../GNOME-Recipes-main |
| published | python tools/recipe-standard/validate_recipe.py FILE.json --mode published --canonical-root ../GNOME-Recipes-main |
| legacy | python tools/recipe-standard/validate_catalog.py --mode legacy --canonical-root ../GNOME-Recipes-main |
| catalog | python tools/recipe-standard/validate_catalog.py --mode catalog --catalog V1-catalog.json --canonical-root ../GNOME-Recipes-main |
| package | python tools/recipe-standard/validate_package.py FILE.zip --canonical-root ../GNOME-Recipes-main |

В каждый вызов добавить --json-report путь_к_отчёту.json. Для legacy отдельного рецепта --id 3; для сравнения с исходным объектом --source SOURCE.json. Published требует реально совпадающий V1.0 объект в каноническом снимке, а не только строку статуса. Для неполного ZIP явно --allow-draft; он не является готовым к импорту. --history HISTORY.json (packageId→SHA-256) обнаруживает повтор/конфликт без записей в журнал. Без истории повторный импорт после реальной публикации не гарантируется. --base-ref используется при изолированной проверке известного снимка, не для обхода сверки.

## Инвентаризация
```bash
python tools/recipe-standard/validate_ingredients.py --canonical-root ../GNOME-Recipes-main --json-report ../ingredients-audit.json
python tools/recipe-standard/validate_artwork.py --canonical-root ../GNOME-Recipes-main --output ../gnome-artwork --json-report ../artwork-audit.json
python tools/recipe-standard/validate_catalog.py --mode legacy --canonical-root ../GNOME-Recipes-main --artwork-dir ../gnome-artwork --json-report ../catalog-audit.json --markdown-report ../catalog-readiness.md
```
Отчёты: JSON и контактные PNG листы с реальными миниатюрами; в JSON хеши, формат, пиксельные размеры, alpha/transparency, пути и использование. Все временные файлы вне рабочей базы.
```bash
PYTHONPATH=tools/recipe-standard python -m unittest discover -s tools/recipe-standard/tests -v
```
PowerShell:
```powershell
$env:PYTHONPATH="tools/recipe-standard"; python -m unittest discover -s tools/recipe-standard/tests -v
```

ERROR — exit 1; WARNING — ручная проверка; MISSING — пробел draft/legacy (в ready/published обязательные ресурсы ERROR); INFO — сведения. JSON: mode/ok/counts/issues/details, в issue level/code/recipeId/path/objectId/message/recommendation. PASS черновика не означает готовность. Никаких APK или публикаций. CI: recipe-standard-check.yml, Ubuntu runner публичного репозитория, contents: read, отдельный checkout main, отчёт как artifact.

## Защита от некорректного каталога (13.12.2026)
В режиме catalog требуется непустой JSON-массив объектов рецептов. [] → CAT_EMPTY; не-массив → CAT_STRUCTURE; [null] и другие не-объекты → CAT_ENTRY с индексом; ошибки чтения/синтаксиса → CAT_INPUT. Вложенные структурные ошибки включают индекс рецепта (например /0/stepGroups/0). При этих ошибках exit 1 и --json-report сохраняет mode, ok=false, counts, issues, details. Проверка продолжает обрабатывать следующие записи, когда это возможно. count=null при невозможности определить длину массива. Заявленные статусы рецептов проверяются по прежним правилам: PASS draft не разрешает публикацию.
