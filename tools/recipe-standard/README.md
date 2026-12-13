# Автономные инструменты GNOME CHEF V1.0
Python 3.11+; jsonschema, Pillow. Два checkout: рабочий feature с инструментами и архивами и main с каноническими рецептами/ресурсами. Только чтение, кроме явно заданного каталога отчётов. Не запускать против production.

```bash
python -m pip install -r tools/recipe-standard/requirements.txt
PYTHONPATH=tools/recipe-standard python -m unittest discover -s tools/recipe-standard/tests -v
python tools/recipe-standard/validate_recipe.py docs/recipe-standard/examples/recipe-012.json --mode draft --canonical-root ../GNOME-Recipes-main --json-report /tmp/recipe.json
python tools/recipe-standard/validate_ingredients.py --canonical-root ../GNOME-Recipes-main --json-report /tmp/ingredients.json
python tools/recipe-standard/validate_artwork.py --canonical-root ../GNOME-Recipes-main --output /tmp/gnome-artwork --json-report /tmp/artwork.json
python tools/recipe-standard/validate_catalog.py --mode legacy --canonical-root ../GNOME-Recipes-main --artwork-dir /tmp/gnome-artwork --json-report /tmp/catalog.json --markdown-report /tmp/catalog.md
python tools/recipe-standard/validate_package.py package.zip --canonical-root ../GNOME-Recipes-main --json-report /tmp/package.json
```

PowerShell: `$env:PYTHONPATH="tools/recipe-standard"; python -m unittest discover -s tools/recipe-standard/tests -v`.
Modes draft/ready/published require matching status; legacy audits historical gaps without changing data; catalog checks a V1.0 array with --catalog; package validates bytes without extraction. --allow-draft permits incomplete draft package, not ready. --history optional JSON mapping packageId→SHA-256 for replay detection; no persistent import ledger exists. Codes ERROR/WARNING/INFO/MISSING; nonzero exit on ERROR. See [usage](../../docs/recipe-standard/VALIDATOR-USAGE.md).


Регрессии 13.12.2026: режим catalog отклоняет пустой массив, не-массив и некорректные элементы, формируя JSON-отчёт с индексированным путём и exit 1; activeMinutes<=maxMinutes проверяется независимо от totalMinutes. Все 71 тест пройдены. PASS draft не является разрешением на публикацию.
