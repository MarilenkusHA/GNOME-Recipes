# GNOME Recipes — Кулинарная книга Гнома

Публичное приложение в оригинальном оформлении GNOME HOME. Версия веб-пакета 1.2, 8 декабря 2026 г.

Сайт: https://marilenkusha.github.io/GNOME-Recipes/

## Содержимое и публикация

- `index.html` — восемь рецептов, включая два варианта маньтоу, проверенный режим рулетиков (170 °C 22 мин, затем 190 °C 5 мин), все восемь фотографий.
- `icons/`, `manifest.webmanifest`, `sw.js` — иконки и офлайн-кэширование PWA.
- `.nojekyll` — статическая публикация.

Распакуйте и загрузите содержимое архива в корень `MarilenkusHA/GNOME-Recipes`, сохранив папку `icons`. Это обновление только веб-части; не удаляйте существующие `data.json`, `app/`, `.github/`, Gradle-файлы или резервную копию. Сборка APK не нужна. Публичный репозиторий не должен содержать секретов или приватных файлов Home Assistant.

APK: https://github.com/MarilenkusHA/GNOME-Recipes/releases/tag/v1.0.0 (тестовый Android WebView, загружает сайт).

Веб-приложение: после первого полного открытия онлайн service worker кэширует книгу и иконки. Избранное и отметки ингредиентов сохраняются локально. Автоматический экспорт из приватного репозитория пока не настроен.

Локальная проверка: `python -m http.server 8765`, затем `http://localhost:8765/`.

## Фотографии рецептов

Для временной замены двух заглушек использованы фотографии из Wikimedia Commons:

- Паста с креветками: [Shrimp Fettucini Alfredo](https://commons.wikimedia.org/wiki/File:Shrimp_Fettucini_Alfredo.jpg), Jon Sullivan / PDPhoto.org, public domain.
- Свиные рёбра с рисом: [Red-braised Pork Ribs on Rice](https://commons.wikimedia.org/wiki/File:Red-braised_Pork_Ribs_on_Rice_-_Spicy_Temptation_House_AUD8.50_lunch_special_(4426056467).jpg), Alpha (автор), [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/). Фотография опубликована без изменений.

Эти две фотографии загружаются по внешним URL. Для полной автономности их следует заменить оригинальными локальными изображениями в `Кулинарная книга/photos/` исходного репозитория.

## Добавление рецептов

Обязательный [регламент GNOME CHEF](RECIPE_STANDARD.md). Проверка: `python3 recipes/validate.py`.

Для импорта нового рецепта следуйте разделу 4.1 регламента: не загружайте внешнюю папку архива; добавьте запись в data.json и опубликуйте в main.
