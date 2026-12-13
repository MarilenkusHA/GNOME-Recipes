# GNOME CHEF 0.1.87 — ТЗ №6: единая нижняя навигация

База: `357fc91e23b7086560013e20e4be7f0424f1d52b`. Изолированная ветка `feature/chef-087-navigation`. Только навигация, тесты, локальная Gradle-задача и этот отчёт. Общие workflow и задачник не изменяются.

## Реализация

- Удалён старый bottomNavigation(); masterNavigation() — единственный renderer панели. Один вызов в render(), после существующего cookingFooter, вне ScrollView, внутри существующего shell/insets. Модальные окна и аварийный экран не изменены.
- Эталон masterNavigation() сохранён: те же пять надписей, акварельные ui_v1/icons, 30×30 dp, 12 sp serif bold, фон, цвет, скругление, отступы, одинаковые веса. Изменены только определение активного раздела и selected для доступности.
- NavigationSection — чистая Java-логика. Все существующие screen values покрыты. Неизвестный screen соответствует default showCatalog().
- «Готовим» использует прежний обработчик: resumeCooking либо chooseRecipe; состояние таймеров и приготовления не меняется. Остальные четыре обработчика не менялись.
- Планирование/поиск/избранное используют существующие plan/catalog и модальные окна. Семейный каталог участника открывается из профиля и имеет возврат в профиль. Калькулятор относится к рецепту (существующий Back ведёт в recipe), pantry — к главной, глобальный список timers — к «Готовим».
- Покупки: сохранены все точки входа (главная, подтверждение рецепта, план, профиль), выбор рецептов и операции со списком. Текущий раздел наследуется от фактического экрана входа. Back возвращает в этот экран, происхождение сохраняется при пересоздании Activity. Некорректный/отсутствующий origin ведёт на главную; потерянный рецепт — в каталог. Для transient cookTimer возврат в cook; memberCatalog — profile. Другие правила Back не изменены.

## Карта активного раздела

| Раздел | Screen |
|---|---|
| Главная | home, pantry |
| Рецепты | catalog (включая поиск и избранное), categories, recipe, recipeSteps, calculator |
| Готовим | cook, cookTimer, cookComplete, timers |
| План | plan (включая его модальные настройки) |
| Профиль | profile, memberCatalog (включая настройки и подразделы) |
| Покупки | section экрана входа, не отдельная вкладка |

## Проверки

`javac -encoding UTF-8 -d /tmp/chef-nav chef-android/app/src/main/java/home/gnome/chef/NavigationSection.java chef-android/tests/NavigationSectionTest.java` и `java -cp /tmp/chef-nav home.gnome.chef.NavigationSectionTest`. Дополнительно `python3 chef-android/tests/validate_navigation.py` и доступная задача `:app:verifyNavigationLogic`.

Официальный review-workflow привязан к feature/chef-087-recipe-ui условием verify и не предназначен для этой ветки. Не менять workflow и не запускать эмулятор; фактические результаты проверок фиксируются отдельно. Android-компиляция, автоматические и физические проверки должны быть явно различены. Не считать визуальную приёмку подтверждённой.

Без изменений main, исходной ветки, showCatalog(), showPlan(), showShopping(), рецептур/графики, production, Supabase, Firebase или release. Merge не выполняется.
