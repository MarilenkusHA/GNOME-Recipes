# RECIPE UI — карта ресурсов (первичная, до визуального QA)
| Элемент | Ресурс в Android | Применение / статус |
|---|---|---|
| Шапка | ui_v1/headers/home.webp из MASTER UI PACK V1.0 | Существующий баннер, FIT_CENTER; кнопки поверх. Проверить наложение. |
| HERO | photos/<id>.img / собственное фото | Реальное фото текущего рецепта, существующий photo() |
| Назад, уведомления, сердце, share, корзина, калькулятор, карандаш | существующий LineIcon.java | Только оформление круглых кнопок и действий, не системные картинки |
| Оливковые веточки | ui_v11/decor/heading_olive_left.webp и heading_olive_right.webp | Отдельная веточка с каждой стороны |
| Колпак | ui_v11/icons/chef_hat.webp из MASTER UI PACK V1.1 | Белая тонировка; существующий pot как временный fallback |
| Рис | ingredients/rice.webp | Неквадратный legacy-холст, без растяжения; требуется визуальная приёмка |
| Вода | ingredients/water.webp | Существующий |
| Соль | ingredients/salt.webp | Существующий |
| Майонез | product_icons/mayonnaise.webp | Существующий канонический |
| Икра | product_icons/roe.webp | Существующий канонический |
| Твёрдый сыр | ingredients/cheese.webp | Кандидат, неоднозначное соответствие в реестре |
| Нори | product_icons/nori.webp | Существующий канонический |
| Крабовые палочки | product_icons/crab_sticks.webp | Отдельный ресурс |
| Красная рыба | ingredients/fish.webp | Отдельный ресурс; неквадратный legacy-холст, требуется приёмка |
| Разрыхлитель | отсутствует | Пустая область; не подменять spices |
| Остальные продукты | RecipePageIcons.java, точные алиасы registry/ingredients.json | Без изменения исходного реестра, missing исключены; проверить ambiguous и реальные файлы |
| Шрифты | Android serif, существующий homeText | Без добавления шрифтов |
| Пунктир, разделители, круги, кнопки | Android View, GradientDrawable, chef087_family_green_capsule.9.png | Не текст в растре, не вырезки макета |
| Нижнее меню | ui_v1/icons (home, recipes, plan, shopping, profile) | На странице рецепта акварельные иконки и оливковое выделение. Действия прежние |
