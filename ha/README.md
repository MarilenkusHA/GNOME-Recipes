# GNOME HOME — автоматическое обновление книги в Home Assistant

Исходный каталог рецептов: приватный `MarilenkusHA/Files/Кулинарная книга`.
GitHub Actions экспортирует изменения в публичный сайт `https://marilenkusha.github.io/GNOME-Recipes/`.

**Один раз установить на Home Assistant:** из Terminal & SSH:

```sh
wget -O /config/gnome-home-cookbook-install.sh https://raw.githubusercontent.com/MarilenkusHA/GNOME-Recipes/main/ha/gnome-home-cookbook-install.sh
sh /config/gnome-home-cookbook-install.sh
```

Установщик проверяет наличие существующего `/config/www/neon-control/cookbook/index.html`, сохраняет его как `index-local-backup.html` и атомарно заменяет только страницу книги на экран, показывающий актуальную публичную книгу. Файл `/config/www/neon-control/cookbook-entry.js` и остальной GNOME HOME не изменяются. В случае отсутствия интернета показывается кнопка открытия исходной локальной версии (если браузер распознаёт offline). Интернет нужен для новых обновлений; ранее опубликованные рецепты могут быть доступны из кэша браузера.

С этого момента все новые рецепты, фотографии и исправления, успешно опубликованные GitHub Actions, видны при повторном открытии книги в GNOME HOME (с учётом обновления браузерного кэша). Никаких секретов GitHub на Home Assistant не требуется.

**Вернуть исходную книгу:**

```sh
cp /config/www/neon-control/cookbook/index-local-backup.html /config/www/neon-control/cookbook/index.html
```

Если оригинальный файл отсутствует или резервная копия уже была создана другим способом, установщик откажется от потенциально опасной перезаписи.
