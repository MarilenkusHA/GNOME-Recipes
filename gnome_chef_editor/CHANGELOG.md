# 1.0.21 — RED-02

- Под кнопкой проверки публикации видны результат и время. Нажатие во время фоновой проверки показывает её результат.
- Source: 322bd73f0e905c2072f44e2fdd585b36aa52ae4f
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:215833600c68759ccf346841de5c827eb99464b76de7383a7815e58862bf8a6f

# 1.0.20 — RED-02

- Исправлена блокировка редактора после дополнительных коммитов в слитом PR. Сверяются история, рецепт и изображения.
- Source: daa4c281ebe891553bbcce9899cc43a8b4a7b030
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:932006dc65cd9df4085766343313cfc31afb53303128eb8facafe57585e5d053

# 1.0.19 — RED-02

- Возвращены библиотека книги, выбор фото вариантов, статусы и вопросы рецепта. Добавлен фильтр пользовательских изображений.
- Source: b4358ef62503a51cf556613e62568a43cf0eb834
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:20d8e9c808e797814aac5f3649657c9edc289da5eda0c273452b3877d232d728

# 1.0.16 — совместимость с опубликованной книгой

- Поддержан точный валидатор текущей книги и реестр иконок вариантов.
- Проверяются необязательные продукты и существующие иллюстрации; сохранены старые контракты.
- Исходный снимок: 6cf236711de288d48c31d281fec7d4008ce7842c
- Образ: ghcr.io/marilenkusha/gnome-chef-editor-test:1.0.16

# 1.0.15 — RED-02

- Восстановлены выбор и загрузка фото для продуктов «По желанию» и «На выбор» без смены режима.
- Source: 8b93a6812b30b76f85852c0adf9a7afc10e28227
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:c8ed0d198b743038ace94dccf97e624fd8444681f433df1089abd6af127a4e9a

# 1.0.14 — RED-02

- Исправлено сохранение советов Гнома и прежних черновиков с необязательными продуктами.
- Вопросы о замесе и приготовлении можно задать для каждого рецепта отдельно. Для показа нужен Android 0.1.98.
- Source: 3142db075def8725573a40f7c85cb8e96b3aa393
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:ac441aad3ff7c7c3fea93226da7ca51672a36b89e5a8158be7d3179c6993a55f

# 1.0.13 — RED-02

- В рецептах с вариантами можно менять режим, добавлять, удалять и перемещать продукты. Для связанных шагов показано предупреждение.
- Убрана повторная пометка «по желанию» у структурированных вариантов. Исправлена проверка прежних черновиков.
- Source: 563810ac9e58e2f342e55442a331df32cc967002
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:ff3e3f5126defe9bc93b98407ad98ea31d7fa67975289ecadde1f92b9d0c5ba8

# 1.0.12 — RED-02

- Фотографии ингредиентов из книги теперь видны в форме рецепта и в списке доступных фотографий. Ручной выбор сохраняется.
- Source: 5d9a66d1fe3733a46f17b4c6e66dba573da519c0
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:793754df06362abb053a97d25360e53bcff017c4c789e71254445ca94ea9fc40

# 1.0.11 — RED-02

- Исправлена проверка вариантов ингредиентов и иконок в черновиках. Добавлена поддержка актуального валидатора книги.
- Source: 8f2f526b368a11c140eae71cbfee0b110936dbba
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:ca18443318e4676610e36c27edd44d166329770946353d66310c31eba49eaaaf

# 1.0.10 — RED-02

- Статусы отправки, фотографии, советы и восстановление черновиков.
- Source: 6d279910785cb5e4ee9188e17a4b73b131f65f79
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:9651cb5abd06bc713f5c5fc6de3fcd41e84a21e7abf401830ed4c6e826657c7c

# 1.0.9 — совместимость с основной книгой

- Добавлен точный валидатор main после переименования категории в «Выпечка».
- Старые черновики сохраняются; при публикации применяется актуальная категория.
- Проверка контрольной суммы валидатора сохранена.
- Source: e308d5a7468b48132b314c26ce75927bcb65f19e
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:e41c3426031e2b33fa20f9b467446a4bcf0782b4131c4b92487857673b075e21

# 1.0.8 — продукты на выбор

- Три режима продукта в полной форме: обязательный, по желанию, на выбор.
- Группы альтернатив с собственными количествами и фото; сохранение черновика и проверка публикации.
- Совместимость с проверенными Android 0.1.93 и PWA v58.
- Старые условные связи защищены.
- Source: a7ba4ec812fa2c214e19739d162c94ffe746755a
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:ab028845d81f183c620234af1f4bb397eafac1cd1e7d8f278859eb07ef376f7e

# 1.0.7 — необязательные ингредиенты

- Чекбокс «По желанию» в полном редакторе.
- Сохранение количества и фотографии при переключении режима.
- Уточнён переход к редактору групп «На выбор»; ограничения публикации сохранены.
- Source: fb3a57aa5f51caa5d29e0eeaed77e248220c9de9
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:7ee0490aa4755e12cd54153bc1c3b24f9b8e7effabe1e3f6406831c1b3decccc

# 1.0.6 — ручное дозаполнение графики ART-04

- Поддержка точного списка отсутствующих иллюстраций.
- Проверка WebP и автоматическое снятие исключения после последнего оригинала.
- Совместимость с прежним и новым валидатором.
- Source: 970198481b2453ff2d3bf7ab36d75074dfa65a6f
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:d766ad9a34b83cf7b6ba80d7c304b7accde06ffafb3b0a311f28280995aa28e9

# 1.0.5 — многоэтапные черновики Гнома

- Проверка всей ветки черновика относительно общей базы main.
- Безопасная публикация после добавления иллюстраций несколькими коммитами.
- Source: a3de473ba060521f010e74b100f1988dca47173a
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:e62cca77c1f6a110a75279cde2710cff00b916d70a2bc90cf54fa0cba86bfa28

# 1.0.4 — публикация одной кнопкой

- Перенос правок на актуальную книгу.
- Проверка и публикация без принудительной перезаписи.
- Source: bd0476aa9699f26a51c62ac70cae6af3d77678c5
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:7a72d5e4940a6f21075517a08bf7e4526f87f8a37317f372d6c18450a6967416

# 1.0.3 — публикация одной кнопкой

- Перенос правок на актуальную книгу.
- Проверка и публикация без принудительной перезаписи.
- Source: 6ffeeb7d22482b5c715e24d1098d9c011ca872b1
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:4ed9170b19315372e803e5d30be9c9b059399980f21e4cff66dae1940338d204

# 1.0.2 — публикация одной кнопкой

- Перенос правок на актуальную книгу.
- Проверка и публикация без принудительной перезаписи.
- Source: 29ebfaea892e972511f1ae85fdfddac788fb1ab5
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:f3fd3bfc350d6bcab22b49b67f03c796d54a31a94acf9a435a3db30d884f25e1

# 1.0.1 — вход и отображение рабочего режима

- Реальный режим в шапке; нейтральное имя приложения.
- Неверный пароль не выдаётся за истёкшую сессию.
- Защита от перебора сохранена, показан обратный отсчёт.
- Публикация и приватные данные не изменены.
- Source: 0a284acf871f3b2711f3295cb850fcf9c2a27527
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:717ee145a17101a29cf63491ebf1b0603783fae5a33cf0afc92b885a3b8a7704

# 1.0.0 — редактор нового формата

- Индивидуальные фотографии ингредиентов и необязательные советы.
- Сохранение черновиков и проверка реального каталога.
- Публикация через PR только после активации совместимого контракта книги.
- Рабочий режим по-прежнему выключен по умолчанию.
- Source: c2c668ce55a44df557081b430bb6eedb3a11d88e
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:45f48af5613bd5cb8e7c42b3f896cdb6ef2a308d0e746de0dc611f65a5d0880f

# 0.1.14 — защита рабочего контура

- Блокировка черновика во время проверки PR, проверка повторной отправки и архив опубликованных версий.
- Реальный валидатор и проверка WebP в Docker.
- Публикация подтверждается фактом merge и Git SHA всех изменённых изображений.
- Рабочий режим по-прежнему выключен по умолчанию.
- Source: 253fc10fd90089dde42ecdcbcd4bbd60df78afdb
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:6fe38b0540e4178ad4c4ec59277008754458c2573cc456a75c712d1cc76a36a2

# 0.1.12 — контур рабочей книги

- Опциональное чтение актуального main и отправка совместимых черновиков через Pull Request.
- Прямая запись в main запрещена; режим выключен по умолчанию.
- Старые черновики и изоляция сохранены.
- Source: 2068f3e01575522c49c5f0649f991c55f16b52b9
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:cc0b6c69724e8ae5d64941d4599acd4ed0dbd3c4f67e3b8cf9613089197231f3

# 0.1.11 — упорядоченная форма рецепта

- Советы внутри каждого шага; общий совет перед заметками.
- Фотографии отдельных ингредиентов: предпросмотр, библиотека и загрузка в черновик.
- Прежние черновики, условия и канонические рецепты сохраняются.
- Source: 9ba84dd8a88aaf319ce331821eb6825f5836755d
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:db2ceb1125b1ff53ae9acb66f5c747817f409b2f11b4c53eaf784001db281360

# 0.1.10 — советы для связанных шагов

- Добавление, редактирование и удаление советов существующих шагов, включая рецепты с условными вариантами.
- Структура, условия, инструкции и ингредиенты защищены; выход без сохранения сохранён.
- Канонические рецепты не изменяются.
- Source: 2b8fdf6866f342d68ca76c0f096bab16dd69984f
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:56f5e6de2f68fd6ef272ba7fb4bee3cd8af9d19367caceab0becaed3798172bd

# 0.1.9 — отмена несохранённых изменений

- Отмена правок восстанавливает последний подтверждённый сервером черновик.
- Выход без сохранения, сохранение и выход, продолжение редактирования.
- Сохранённые черновики и канонические рецепты не изменяются при отмене.
- Source: 6e30871c9ea89c0931a0847f8718f6cae390aa8b
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:ec024933151cfb6ed8a50239bea1e58173e57a96c266a04cbbfc09b4c19c9344

# 0.1.8 — управление советами Гнома

- Общий совет и советы шагов в отдельном блоке: редактирование, удаление, выбор шага, сохранение черновика.
- Защита условных шагов сохранена; канонические рецепты не изменены.
- Source: 08524de7ab3abf1b29506ec6c5e80f0a1b66276f
- Image: ghcr.io/marilenkusha/gnome-chef-editor-test@sha256:ca3cf7dc6dfe0f4f2bd0bb13c101145eab22b4bf55a08c8e730ebcac935d9ae1

# 0.1.6 — private authoring workspace

- Exact source pin 501b26c98f91fba42389d201e6af62696cd9db47.
- Full metadata, recipeTip, ingredient rows, groups, steps, advice/warnings, timers, notes, private WebP uploads.
- New private recipe IDs, revisioned persistence, catalog search, original source retained; no canonical changes.
- Linked conditional structures protected, existing variant editor preserved; no publishing, export, canonical ID allocation or automatic client migration.
- New unit, browser and container regression checks. Actual HAOS acceptance pending.

# 0.1.5 — HA Ingress root compatibility

- Exact source pin 3c9c4494fe0d8ded1d5dcb3cd813405209be3cf3.
- Remove redundant ingress_entry slash; Supervisor already supplies it.
- Redirect a legacy root-only double slash to the validated Ingress path; reject ambiguous non-root targets.
- Redacted diagnostics for unexpected request errors, including parsing stage.
- Container regression verifies anonymous root/asset, redirect, rejected spoofing, retained owner isolation and draft persistence.
- No production publication or HA network changes; actual HAOS acceptance pending.

# 0.1.4 — private conditional instructions v1

- Exact source pin 20e9a96709c8108ea6c15ab87ef2759b00619203.
- Android e292920 conditional matrix and authoring form, stable IDs, explicit safeBase.
- Authenticated test-only fixtures 903/904/905; missing synthetic images return 404.
- No publication, no production deployment; owner-only persisted drafts.

# 0.1.3 — private drafts only

- Exact source pin 4bd14a1fbe9498a0ffad9556f37b1a9eed360530.
- Disable publish/retry and background publication worker for owner/HA.
- Draft persistence, explicit network/session errors, two-tab conflict and reopen acceptance.
- Keep existing legacy isolated regression tests; no actual deployment or production writes.

# 0.1.2 — private test only

- Exact source pin d31c959eaa81063a053f2310abcf63df2c950347.
- Strict v1 choice validation, shared test vectors, blocked private drafts.
- No production catalog change, no real HA deployment, no claim of Android/PWA support.

# 0.1.1 — private test only

- Exact RED-01.2B source revision, session invalidation on HTTPS origin change, shared choice fixtures (not published format), extended acceptance smoke test. Existing /data retained; no production access.

# 0.1.0

- Isolated HAOS amd64 test app; strict HTTPS Ingress, no host ports, persistent private draft and queue.
