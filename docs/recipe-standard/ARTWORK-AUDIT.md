# Инвентаризация реальной графики
[Финальный CI](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49021834363), [три контактных листа и полный бинарный отчёт](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49021834363/artifacts/16636589186); локально SHA-256 архива проверен. В актуальном main и feature проверено 287 файлов изображений в обычных каталогах и 6 ZIP-архивах. 36 legacy Android-иконок и 5 канонических иконок — 41 уникальный продуктовый ресурс; отдельно универсальная корзинка (42-й файл). Все 42 файла декодируются, имеют реальную прозрачность. Старый index.html в обеих ветках содержит одинаковые 17 ключей ICONS, из них 14 продуктовых ключей, 12 уникальных миниатюр. Итого 53 уникальных графических ресурсов ингредиентов во всех источниках, но 12 HTML-миниатюр не соответствуют современному стандарту и не являются мастерами. Ванилин дублирует SHA сахара, корица — SHA дрожжей.

[Полный машиночитаемый реестр](registry/artwork-registry.json): формат, размеры, декодирование, альфа/прозрачные пиксели, SHA-256, источник, связанные продукты, фактическое использование. [Метаданные всех обложек, натюрмортов и шагов](reports/recipe-artwork.json).

## Файлы текущей библиотеки
| Источник | Путь | Размер | Альфа/прозрачные пиксели | Статус |
|---|---|---|---|---|
| main | recipes/product-icons/crab_sticks.webp | 1254×1254 | да/да | verified |
| main | recipes/product-icons/kefir.webp | 1254×1254 | да/да | verified |
| main | recipes/product-icons/mayonnaise.webp | 1254×1254 | да/да | verified |
| main | recipes/product-icons/nori.webp | 1254×1254 | да/да | verified |
| main | recipes/product-icons/roe.webp | 1254×1254 | да/да | verified |
| chef-art-v1.zip | art/ingredients/beef.webp | 418×418 | да/да | unused |
| chef-art-v1.zip | art/ingredients/butter.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/carrot.webp | 418×418 | да/да | unused |
| chef-art-v1.zip | art/ingredients/cheese.webp | 418×418 | да/да | ambiguous |
| chef-art-v1.zip | art/ingredients/chicken.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/cottage_cheese.webp | 418×418 | да/да | ambiguous |
| chef-art-v1.zip | art/ingredients/cream.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/dry_pasta.webp | 418×444 | да/да | invalid |
| chef-art-v1.zip | art/ingredients/eggs.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/fish.webp | 418×392 | да/да | invalid |
| chef-art-v1.zip | art/ingredients/flour.webp | 418×418 | да/да | ambiguous |
| chef-art-v1.zip | art/ingredients/garlic.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/greens.webp | 418×418 | да/да | unused |
| chef-art-v1.zip | art/ingredients/honey.webp | 418×444 | да/да | invalid |
| chef-art-v1.zip | art/ingredients/lemon.webp | 418×418 | да/да | unused |
| chef-art-v1.zip | art/ingredients/milk.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/mushrooms.webp | 418×418 | да/да | unused |
| chef-art-v1.zip | art/ingredients/mustard.webp | 418×444 | да/да | invalid |
| chef-art-v1.zip | art/ingredients/onion.webp | 418×418 | да/да | unused |
| chef-art-v1.zip | art/ingredients/pork.webp | 418×418 | да/да | ambiguous |
| chef-art-v1.zip | art/ingredients/potato.webp | 418×418 | да/да | unused |
| chef-art-v1.zip | art/ingredients/prunes.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/rice.webp | 418×392 | да/да | invalid |
| chef-art-v1.zip | art/ingredients/salt.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/shrimp.webp | 418×392 | да/да | invalid |
| chef-art-v1.zip | art/ingredients/sour_cream.webp | 418×418 | да/да | ambiguous |
| chef-art-v1.zip | art/ingredients/soy_sauce.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/spices.webp | 418×418 | да/да | ambiguous |
| chef-art-v1.zip | art/ingredients/sugar.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/teriyaki.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/tomato.webp | 418×418 | да/да | unused |
| chef-art-v1.zip | art/ingredients/tomato_paste.webp | 418×418 | да/да | unused |
| chef-art-v1.zip | art/ingredients/vegetable_oil.webp | 418×418 | да/да | ambiguous |
| chef-art-v1.zip | art/ingredients/walnuts.webp | 418×418 | да/да | verified |
| chef-art-v1.zip | art/ingredients/water.webp | 418×418 | да/да | ambiguous |
| chef-art-v1.zip | art/ingredients/yeast.webp | 418×418 | да/да | ambiguous |
| chef-art-v1.zip | art/kitchen/vegetable_basket.webp | 1200×900 | да/да | fallback |

Шесть legacy холстов 418×444 или 418×392: dry_pasta, fish, honey, mustard, rice, shrimp. Технически нарушение квадратной геометрии, но не повреждение: не генерировать повторно автоматически. Остальные 30 legacy 418×418; 5 новых 1254×1254. Не увеличивать искусственно. Статусы на уровне productId: verified=20, shared=0, missing=6, fallback=0, ambiguous=18, invalid=9, unused=9. Они не равны числу уникальных файлов. Verified — визуальная проверка миниатюры исполнителем и техническая пригодность; окончательная приёмка Еленой отдельно. Shared не присваивался без согласования.

## Старые HTML-миниатюры
| Ключи | Размер | SHA-256 |
|---|---|---|
| Мука | 42×27 | be1325557a3b3f80d29a709155953f8bd6ca34f1d7220528d9e9d82b810ba58e |
| Молоко | 40×31 | 6f236ec1096408b9020d8d8d49a6acb6ad77acd79afa49bc5011e52daf51ae80 |
| Сливочное масло | 42×30 | 0feada1b187121dda807ba716a30f140aeb81375a53a7eb87a601ac2ca47101d |
| Сахар, Ванилин | 44×29 | 77ea510b454f76c8d967486db57166b1aee91f2d0f6a8bde080993eb86a44091 |
| Яйцо | 36×29 | 7e6348854ce9f52ced8129319d849cd436dcc8470f24016603cd69a99de81048 |
| Сухие дрожжи, Корица | 43×28 | e555280ccdadc74ea82f669589bde900ca41d8559b4e01a794f8e02605959a72 |
| Соль | 42×28 | 2c3af7647d37aa4e4f4f70adc0b3802f18412ad18d5259263b9f00bba0f26e0a |
| pork | 55×29 | 4bf7a42e53dd05629184455e14709ded21964d83e9eada5b55be5013609945bb |
| garlic | 51×25 | a431c984f775821634849f88c4c67461da1ca6ff6b10024a4ffa86613ebbaa1a |
| oil | 35×25 | 97bc189855b7d294eac848d0d9409b01bfe9601aab21e533a1a4913d6d9f6591 |
| paprika | 50×29 | 276433aaee2bb8b328e76b6f4a57b7a0d749760ddc1093714d19608de2c4a660 |
| pepper | 54×28 | 7a0ffdeb9a2b6f50c6d2d54c28d264e06c217efc805a4cc9c0f1a04d6419bf7c |

## Обложки и натюрморты
| ID | Источник обложки | Формат и размер | Натюрморт | Шаги с иллюстрациями |
|---|---|---|---|---|
| 1 | legacy | WEBP 505×233 | 349×314; альфа | 5/5 |
| 2 | legacy | WEBP 1010×466 | 343×289; альфа | 10/10 |
| 3 | legacy | WEBP 505×233 | 350×292; альфа | 8/9 |
| 4 | legacy | WEBP 505×233 | 350×287; альфа | 11/11 |
| 5 | legacy | WEBP 1010×466 | 343×295; альфа | 5/5 |
| 6 | legacy | WEBP 505×233 | 350×301; альфа | 9/9 |
| 7 | legacy | WEBP 505×233 | 350×304; альфа | 7/7 |
| 8 | legacy | WEBP 505×233 | 339×316; альфа | 6/6 |
| 9 | legacy | JPEG 1024×768 | 350×295; альфа | 7/7 |
| 10 | legacy | JPEG 960×720 | 347×308; альфа | 10/10 |
| 11 | canonical | WEBP 1400×788 | 756×756; альфа | 5/5 |
| 12 | canonical | WEBP 1672×941 | 1254×1254; альфа | 7/7 |

Все 12 обложек декодируются (10 legacy, 2 canonical), все 12 натюрмортов найдены, 90 из 91 шагов имеют существующие декодируемые иллюстрации и соответствуют текущему минимуму 2:1, 1200×600. Legacy-обложки могут не соответствовать новому 16:9/разрешению; не считать отсутствующими. Рецепт 003 шаг 3-rest не содержит ссылки, файла 3-rest.webp нет. Найден возможный кандидат recipes/images/003/chicken-serving.webp; его назначение для отдыха блюда не подтверждено визуально. Новая генерация только после проверки кандидата Еленой.
