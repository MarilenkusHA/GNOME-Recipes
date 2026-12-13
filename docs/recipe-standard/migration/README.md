# Изолированный каталог миграции GNOME CHEF

12 отдельных `recipe-NNN.json` и их агрегат `catalog.json` — черновики для проверки, не рабочий `data.json`. Источник main@5ba51a6a2fefc7072ac063ef32a089cb81bc48db. `RECIPE-REVIEW.html` содержит данные всех 12 рецептов; для изображений откройте его из автономного ZIP, подготовленного `tools/recipe-standard/check_migration.py` из канонического снимка и legacy архива. Не импортировать и не публиковать. Отчёты и список графики находятся рядом.

В итоговом ZIP включены исходные WebP/JPEG без перекодирования, три контактных листа графического аудита, просмотренный кандидат chicken-serving.webp (только референс), JSON-отчёты валидатора и manifest хешей ресурсов. Для самостоятельной сборки сначала запустить `validate_artwork.py --output OUT/artwork` с canonical root, затем `check_migration.py --output OUT`.
