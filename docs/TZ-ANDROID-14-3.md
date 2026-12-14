# Android №14.3 — объединение 14.2 и 15.2

Дата: 2026-12-14. Только feature/chef-android-14-3-integration. Не выпускать приложение, не обращаться к production и Supabase, не менять main, стабильную ветку, публичные рецепты и графику. Все данные 906/907 — синтетические, только в chef-android/tests/combined-route, не в ресурсах приложения.

## Этап 1 — фиксированные исходники
* Общая база 90093b513f6c99c7db97233f1de1ce4495f78dca.
* 14.2 e292920cc3c072d7817991b636ffb92e8f751cd5; CI 49257730420 SUCCESS, текущая исходная ветка совпадала.
* 15.2 9631fda9c9ac5212cc1988a6fcd9a87480efc279; CI 49259575244 SUCCESS, текущая исходная ветка совпадала.
* Стабильная ветка feature/chef-088-release ed4ab19b9edb92109078c48b8dfa709e6211fba7; main 5ba51a6a2fefc7072ac063ef32a089cb81bc48db. Не включались как родители.
* Merge 91d64d11acca8995ca1ecbf70affa45692331de6, два родителя в заданном порядке. Base-relative line LCS: 20 участков 14.2, 105 участков 15.2, 0 пересечений MainActivity. В build.gradle независимо добавлены оба суффикса относительно общей базы, без удаления задач. Остальные файлы 15.2 взяты по точным blob SHA; исходные 14.2 сохранены.
* Прочитаны docs/TZ-ANDROID-14-2.md и docs/TZ-15-2-ANDROID.md. Никаких обновлений параллельных веток.

## Этап 2 — совместимость
Коммиты 38d40a0353e095290f020b8bb5c5a822a28dd0a3 (валидатор, сохранение версии) и c70b09294242e751d0d4c98ee4e8703d67ba40a5 (подключение UI, покупки, план, доставка). CombinedRecipeRules сначала проверяет полный выбор устойчивых method group / option IDs, допустимость комбинации, однозначный маршрут, ссылки обзора/ингредиентов/таймеров. Затем ConditionalInstructions применяет ветвь только к точному объекту шага по стабильному stepId. Без маршрута смешанная проекция отвергается. Исходные текст, предупреждение, фото, таймеры, их ID и индексы сохраняются; условный текст добавляется целиком, не подстановкой по словам. Обычные продукты для смешанного рецепта имеют явный row ID, совпадающий с detail ID; условия и quantityVariants разрешаются первым маршрутом. Выбор продукта остаётся отдельной группой v1. Прежние рецепты без смешанного формата проходят прежние пути. Отсутствие safeBase, неполная матрица, потерянный/повторный ID, неоднозначное сопоставление, несовместимый метод, условное описание включённой (не самостоятельной) операции блокируют нормализацию и чтение кэша. Изменение набора/порядка устойчивых ID маршрута требует отдельной миграции. Не включать экспериментальный формат в публичный каталог; safeBase — редакторская аттестация, не автоматическая оценка безопасности текста.

В записи CookingSessions сохраняется combinedRouteV1: version, recipeId, ingredientVersion, instructionVersion, owner, methods, stepIds; ingredientChoicesV1 и существующие fields/timers остаются на месте. Проверяется точное соответствие записи и замороженного рецепта. План передаёт собственный methods, а не текущую настройку другого блюда. UI использует один текст для подробного шага и readStep, прежний cookingAdvice не менялся. Возврат из публичной доставки хранит временную ссылку на исходный sessionId, recipeId и account; не переписывает активную семью и не активирует чужую запись. При смене семьи готовка checkpoint; на auth transition сбрасывается временный UI-контекст, исходная привязка устройства сохранена. Отзыв членства не очищает личные приготовления/таймеры.

## Этап 3 — тесты
b9d6bc5047d52962e0fcabca1a9340039f0774f4: 906 (manual/mixer/breadmaker × oven/airfryer × optional off/on), 907 (breadmaker-only). Фикстура основана на существующем техническом метод-демо, со стабильными синтетическими ID и обязательным safeBase, без runtime artwork. В CI старый IngredientChoices.java компилируется отдельно из e292920cc3c072d7817991b636ffb92e8f751cd5, загружается первым в classpath: MixedRouteBaseline воспроизводит исходный отказ на той же 906. Новый CombinedCompatibilityTest выполняет фактические normalizer/cache, route projection, conditional branches, покупки и масштабирование, сессии, FamilyProtocol с синтетическим транспортом и CookingFamilyBridge. Унаследованные тесты сохранены, baseline получил дополнительный JSON. Сравнение workflow по именам и проверка шести непустых JSON — отдельный обязательный шаг.

| Сценарий | Ожидание | Проверка / доказательство |
|---|---|---|
| 903 off/on и 904 обе начинки | точные тексты, предупреждения, покупки | ConditionalInstructionsTest + IngredientCompatibilityTest |
| 906 12 комбинаций | только шаги выбранного маршрута, корректные ветви | CombinedCompatibilityTest: stable-route-ids, detail-and-speech-source, overview, tip, invariant |
| 907 | только хлебопечка | breadmaker-only tests |
| Некорректный ID / неоднозначный рецепт | отказ до принятия кэша | normalize/disk negative cases, transition ID replacement |
| Смена семьи, доставка из другой | не изменить сессию/семью, вернуть исходный шаг | synthetic FamilyProtocol, CookingFamilyBridge, session tests |
| Две готовки, перезапуск, таймер | точные выборы и session ID | session checkpoint/activate/return-timer tests |
| Отзыв, выход, чужой аккаунт | нет частной выдачи, личный таймер сохранён | protocol denial, epoch check, foreign activation; физический UI не проверен |
| Все унаследованные проверки | тот же набор имен, review/release, no APK | профильный Actions + validate_android_14_3.py |

## Воспроизведение
В CI Java 17, Gradle 8.9, подготовка канонической графики точно как в исходных CI. Из корня:
```sh
mkdir -p /tmp/legacy-ingredient
git show e292920cc3c072d7817991b636ffb92e8f751cd5:chef-android/app/src/main/java/home/gnome/chef/IngredientChoices.java > /tmp/legacy-ingredient/IngredientChoices.java
cd chef-android
gradle --no-daemon -PlegacyIngredientChoices=/tmp/legacy-ingredient/IngredientChoices.java :app:verifyPersonalRecipeDelete :app:verifyRecipeLogic :app:verifyCookingLogic :app:verifyPhotoTimerLogic :app:verifyCookingPanelLogic :app:verifyCookingSessions :app:verifyTimersPageLogic :app:stageLiveTimerAtlas :app:verifyIngredientChoices :app:verifyIngredientCompatibility :app:verifyConditionalInstructionBaseline :app:verifyConditionalInstructions :app:verifyMultiFamilyProtocol :app:verifyMixedRouteBaseline :app:verifyCombinedCompatibility :app:compileReleaseJavaWithJavac :app:compileReviewJavaWithJavac | tee /tmp/android-14-3-gradle.log
cd ..
python3 chef-android/tests/validate_android_14_3.py /tmp/android-14-3-gradle.log
```
Все остальные шаги в .github/workflows/chef-android-14-3-integration.yml. Профильный workflow только на этой ветке, dispatch защищён if. Нет пути публикации, secrets, APK или эмулятора.

## До выпуска / ограничения
Стабильный 0.1.88 не понимает choice/instruction extensions, поэтому нельзя публиковать экспериментальные 903–907 или мигрировать каталог. Требуется независимая проверка Астрой; согласование редактором смешанного контракта, безопасного base Markdown/советов и реальных устойчивых ID. Пример отказа редактору: взять 906, изменить conditionalInstructions.steps[0].stepId на 906-deleted (или удалить целевой шаг); ошибка unknown conditional step, прежний кэш должен остаться. Для included-операции требуется отдельное редакторское решение, а не перенос текста в другой шаг автоматически. Дополнительный серверный gate-status RPC отсутствует; серверное включение остаётся отдельным согласованием. Сохранены ограничения 15.2: один привязанный личный аккаунт на установку; старые семейные заявки без ID не отправляются; черновики только в памяти; периодическая, не моментальная проверка доступа. Не тестировались реальный Auth/FCM, Android View/TTS, фактическое воспроизведение звука, геометрия, сеть, реальное устройство. Не выдавать CI за приёмку.

Ручная проверка: отдельный review build после явного разрешения, отдельная тестовая БД/аккаунты, только fixture. 903/904, 906 каждый маршрут и продукт, 907 единственный метод; покупки, план, перерасчёт, голос, советы, графика, timer return, две готовки, перезапуск. Активная 906, выбрать другую семью через профиль, открыть тестовую доставку другого семейства, вернуться к сохранённому шагу, отозвать членство, logout и stale response. Проверить старый каталог, таймеры и сохранённые данные. Никаких уведомлений реальным людям.

Откат: кандидат не развёрнут; при необходимости normal revert только своих коммитов в целевой ветке; merge revert -m 1, не force push. Стабильный релиз и сервер не трогать.

CI: фактический финальный SHA, результаты и artifact ID фиксируются по итогам запуска; при поздней правке отчёта сравнить дерево исполняемых файлов.

## Проверенный первый объединённый прогон и финальное усиление
CI [49277657596](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49277657596) на 2f5cb110f55d2dda87ff9595fb6570658254c91c: SUCCESS; 156 combined, 127 conditional, 107 ingredient compatibility, 55 family protocol, 70 ingredient choices; два исходных conditional baseline и один mixed baseline. Обе compile-задачи SUCCESS, шесть JSON непустые, APK отсутствует. Артефакт 16746756353. После этого контрольная сверка выявила необходимость усилить frozen choice (сохраняется в combinedRouteV1, проверяется дублированная идентичность), независимый от render/inbox цикл проверки приватных окон (30 секунд, без параллельных recheck), возврат к активному приготовлению из доставки даже после перехода в профиль, проверку owner/session у отложенного подтверждения и запрет отправки смешанного формата до согласования. Для старых рецептов сохранён прежний recovery. Новая проверка изменённого frozen choice включена в повторный полный CI. На физическом устройстве эти ветки UI не проверялись.

Повторный полный CI [49278568332](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49278568332) на b0db3cb30dea644e464608aa4c65b4c6f3cbc299: SUCCESS, 157 combined, 127 conditional, 107 ingredient compatibility, 55 family protocol, обе compile-задачи SUCCESS, все шесть JSON и отсутствие APK проверены. Артефакт 16746902187. Финальная корректировка теста: подмена замороженного продукта выполняется не неизвестным ID, а другим допустимым состоянием (walnut → off), отдельно подтверждена валидность альтернативного состояния. Исполняемый код приложения после этого прогона не меняется.

## Отличия от стабильной 0.1.88
Сравнение с зафиксированной release-веткой ed4ab19b9edb92109078c48b8dfa709e6211fba7 по общей базе ca3710b53eb4ef60e794fa4b7a57421c281ca511: 22 коммита кандидата против двух release-only; reverse compare показывает только .github/workflows/chef-088-release.yml. Не интегрировать выпускной workflow автоматически. На b0db3cb изменено 40 файлов относительно merge-base: 32 Android (код, Gradle, тесты), 3 workflow, 5 документации. Сводка: 14.1 IngredientChoices и нормализация, 14.2 conditional instructions/cache/безопасный текст, 15.2 family protocol/выбор семьи/приглашения/доставка, 14.3 совместимость маршрутов/выбора/сессий и интеграционный CI. Ссылки: [compare stable → candidate](https://github.com/MarilenkusHA/GNOME-Recipes/compare/ed4ab19b9edb92109078c48b8dfa709e6211fba7...b0db3cb30dea644e464608aa4c65b4c6f3cbc299), [reverse](https://github.com/MarilenkusHA/GNOME-Recipes/compare/b0db3cb30dea644e464608aa4c65b4c6f3cbc299...ed4ab19b9edb92109078c48b8dfa709e6211fba7). Ни один из release-only коммитов не переносился. До выпуска: согласование редактора, независимая проверка Астрой, изолированная физическая проверка, решение о серверном включении, отдельное ТЗ на совместимую публикацию. Запрет на публичные экспериментальные рецепты остаётся.
