# Аудит ингредиентов
Снимки и источник: [финальный CI](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49021834363). 62 записей, 52 относятся к действующему каталогу (включая составные/альтернативные), 10 резервных из графической библиотеки. 99/99 исходных позиций сопоставлены точно. 13 единиц. 33 использований требуют ручного решения, а не неуспеха автоматического сопоставления. Составные продукты не покупать одной позицией; альтернативы не суммировать. Полный справочник [ingredients.json](registry/ingredients.json), точные [алиасы](registry/ingredient-aliases.json), [единицы](registry/units.json), [исходные позиции](registry/source-positions.json).

| ID | Название | Рецепты | Статус графики | Проверка |
|---|---|---|---|---|
| water | Вода | 1, 2, 8, 10, 11 | verified | visual-reviewed |
| milk | Молоко | 1, 5, 6 | verified | visual-reviewed |
| butter | Сливочное масло | 1, 3, 4, 6, 9, 12 | verified | visual-reviewed |
| salt | Соль | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 | verified | visual-reviewed |
| sugar | Сахар | 1, 2, 5, 6, 12 | verified | visual-reviewed |
| flour_molino_grassi | Мука Molino Grassi | 1 | ambiguous | manual-review |
| dry_yeast | Сухие дрожжи | 1, 2, 6, 12 | ambiguous | pending-visual |
| instant_dry_yeast | Сухие быстродействующие дрожжи | 8 | ambiguous | manual-review |
| wheat_flour | Пшеничная мука | 2, 12 | verified | visual-reviewed |
| flour_unspecified | Мука (вид не уточнён) | 5, 6 | ambiguous | manual-review |
| wholegrain_flour | Цельнозерновая мука | 8 | ambiguous | manual-review |
| vegetable_oil | Растительное масло | 2, 7, 12 | ambiguous | manual-review |
| chicken_fillet | Куриное филе | 3, 4 | verified | visual-reviewed |
| prunes | Чернослив без косточек | 3, 4 | verified | visual-reviewed |
| hard_cheese | Твёрдый сыр | 3, 11 | ambiguous | manual-review |
| sour_cream_20 | Сметана 20% | 3 | verified | visual-reviewed |
| sour_cream_unspecified | Сметана (жирность не уточнена) | 4 | ambiguous | manual-review |
| garlic | Чеснок | 3, 4, 7, 9 | verified | visual-reviewed |
| mustard | Горчица | 3, 4, 7 | invalid | pending-visual |
| paprika_unspecified | Паприка (вид не уточнён) | 3, 4, 7 | ambiguous | manual-review |
| black_pepper | Чёрный перец | 3, 4, 7 | ambiguous | manual-review |
| black_pepper_ground | Чёрный молотый перец | 9, 10 | ambiguous | manual-review |
| salt_black_pepper_combo | Соль и чёрный перец (составная позиция) | 3 | ambiguous | manual-review |
| salt_pepper_combo | Соль и перец (составная позиция) | 4 | ambiguous | manual-review |
| walnuts | Грецкие орехи | 3, 4 | verified | visual-reviewed |
| cream_curd_cheese | Сливочный творожный сыр | 4 | missing | manual-review |
| egg | Яйцо | 5, 6, 12 | verified | visual-reviewed |
| baking_powder | Разрыхлитель | 5 | missing | manual-review |
| cheese_unspecified | Сыр (вид не уточнён) | 5 | ambiguous | manual-review |
| vanillin | Ванилин | 6 | missing | manual-review |
| cinnamon | Корица | 6 | missing | manual-review |
| pork_neck_preferred | Свинина (лучше шея) | 7 | ambiguous | manual-review |
| soy_sauce | Соевый соус | 7 | verified | visual-reviewed |
| honey | Мёд | 7, 8 | invalid | pending-visual |
| oil_unspecified | Масло (вид не уточнён) | 8 | ambiguous | manual-review |
| pasta_choice | Паста (выбор формы) | 9 | invalid | manual-review |
| shrimp_peeled | Креветки очищенные | 9 | invalid | pending-visual |
| cream_20 | Сливки 20% | 9 | verified | visual-reviewed |
| parmesan | Пармезан | 9 | missing | manual-review |
| pasta_water | Вода от варки пасты | 9 | ambiguous | manual-review |
| pork_ribs | Свиные рёбра | 10 | missing | manual-review |
| mustard_sauce | Соус горчичный готовый | 10 | invalid | manual-review |
| teriyaki | Соус терияки | 10 | verified | visual-reviewed |
| basmati_rice | Рис басмати (сухой) | 10 | invalid | manual-review |
| rice_unspecified | Рис сухой | 11 | invalid | pending-visual |
| mayonnaise | Майонез | 11 | verified | visual-reviewed |
| roe_cream_sauce | Икра в сливочном соусе | 11 | verified | visual-reviewed |
| crab_or_red_fish | Крабовые палочки или красная рыба (выбор) | 11 | ambiguous | manual-review |
| crab_sticks | Крабовые палочки | 11 | verified | visual-reviewed |
| red_fish | Красная рыба (вид не уточнён) | 11 | invalid | manual-review |
| nori | Нори | 11 | verified | visual-reviewed |
| kefir | Кефир | 12 | verified | visual-reviewed |
| onion | Лук | — | unused | visual-reviewed |
| potato | Картофель | — | unused | visual-reviewed |
| tomato | Помидор | — | unused | visual-reviewed |
| carrot | Морковь | — | unused | visual-reviewed |
| greens_unspecified | Зелень (вид не уточнён) | — | unused | manual-review |
| mushrooms_unspecified | Грибы (вид не уточнён) | — | unused | manual-review |
| beef | Говядина | — | unused | visual-reviewed |
| fish_unspecified | Рыба (вид не уточнён) | — | invalid | manual-review |
| lemon | Лимон | — | unused | visual-reviewed |
| tomato_paste | Томатная паста | — | unused | visual-reviewed |

## Неоднозначные позиции
| Рецепт | Исходное название | productId |
|---|---|---|
| 1 | Мука Molino Grassi | flour_molino_grassi |
| 2 | Растительное масло | vegetable_oil |
| 3 | Твёрдый сыр | hard_cheese |
| 3 | Паприка | paprika_unspecified |
| 3 | Соль, чёрный перец | salt_black_pepper_combo |
| 4 | Сливочный творожный сыр | cream_curd_cheese |
| 4 | Сметана | sour_cream_unspecified |
| 4 | Паприка | paprika_unspecified |
| 4 | Соль, перец | salt_pepper_combo |
| 5 | Мука | flour_unspecified |
| 5 | Разрыхлитель | baking_powder |
| 5 | Сыр | cheese_unspecified |
| 6 | Мука | flour_unspecified |
| 6 | Ванилин | vanillin |
| 6 | Корица | cinnamon |
| 7 | Свинина (лучше шея) | pork_neck_preferred |
| 7 | Растительное масло | vegetable_oil |
| 7 | Паприка | paprika_unspecified |
| 7 | Чёрный перец | black_pepper |
| 8 | Цельнозерновая мука | wholegrain_flour |
| 8 | Масло | oil_unspecified |
| 8 | Сухие быстродействующие дрожжи | instant_dry_yeast |
| 9 | Паста (фетучини, тальятелле или спагетти) | pasta_choice |
| 9 | Пармезан, мелко натёртый | parmesan |
| 9 | Чёрный молотый перец | black_pepper_ground |
| 9 | Вода от варки пасты | pasta_water |
| 10 | Свиные рёбра | pork_ribs |
| 10 | Соус горчичный готовый | mustard_sauce |
| 10 | Чёрный молотый перец | black_pepper_ground |
| 10 | Рис басмати (сухой) | basmati_rice |
| 11 | Крабовые палочки или красная рыба | crab_or_red_fish |
| 11 | Твёрдый сыр | hard_cheese |
| 12 | Растительное масло | vegetable_oil |

Не объединять автоматически пшеничную и цельнозерновую муку, типы сыров, свежие/сухие дрожжи, разные виды масла и рыбные альтернативы. Для неопределённых единиц сохранить raw, не конвертировать стакан в граммы. Некоторые aliases содержат уточнение «по желанию», которое остаётся в исходном имени и требует решения по required/shopping. Неизвестные сведения не подставлять.
