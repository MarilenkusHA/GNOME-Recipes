# ANDROID-14.4 — совместимость обновления и восстановление

Дата 2026-12-14. База 8a90fc9f23b62d98deaea9dda0330bc6058739f6; ветка feature/chef-android-14-3-integration. Предыдущий CI [49278901178](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49278901178): verify completed success по API. Прочитан docs/TZ-ANDROID-14-3.md. Compare base → branch: identical до изменений. Стабильная ревизия ed4ab19b9edb92109078c48b8dfa709e6211fba7, versionName 0.1.88, versionCode 90, applicationId release home.gnome.chef.review.home; [выпускной CI 49202297095](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49202297095) SUCCESS на этой ревизии по API. Release workflow проверяет package, сертификат и опубликованный asset. Не запускать его.

## Этап 1
Формат источника: SharedPreferences chef; cookingSession:v1:<recipe>, cooking:* projection, timer:*; personalWorkshop:v1:<source UUID>, submissions без id до подтверждения; cache recipe-sync-v1/state.json: version, apkVersion, recipes, art, iconRules. Генератор StableUpgradeFixture запускается с реальными CookingSessions.java и PersonalWorkshop.java из зафиксированной 0.1.88 в первом classpath, только синтетические данные. Новый тест выполняет текущие CookingSessions, RecipeCacheDecode, CookingState, LiveRules, PersonalWorkshop и FamilyProtocol; фикстура и JSON сохраняются в отчётах CI. Модель прерванной миграции — отброшенная копия карты (не Android AtomicFile/SharedPreferences disk fault injection). Никаких реальных данных.

## Этап 2
Дефекты исходника: повреждённая активная запись блокировала переключение на независимое блюдо; попытка сменить сеанс могла изменить промежуточную карту до отказа. Исправление: валидированная транзакционная копия; сохранение исходной повреждённой записи и отдельной recovery projection без перезаписи; переключение только на доступный сохранённый сеанс. Ошибочный сохранённый ID шага больше не подменяется другим. После завершения не выбирается автоматически недоступная чужая mixed-запись. Диалог перехода/завершения привязан к фактическим revision/deadline/pause/duration/session таймеров; при изменении повторное подтверждение. Guard старой семейной заявки вынесен из FamilyCloud.callAs в тестируемый FamilyProtocol, RPC не изменены. 903–907 и предыдущие тесты сохраняются; новый формат не включается в каталог.

| Сценарий | Ожидание | Проверка |
|---|---|---|
| 0.1.88 → кандидат; повтор/прерывание | stable ID, настройки, очередь, cache сохранены | StableUpgradeFixture + StableUpgradeTest |
| 2 блюда, 3 привязанных таймера и независимый | неизменность другого блюда, expiry, pause, stale token, repeat | StableUpgradeTest / CookingSessionsTest |
| повреждение записи | оригинал сохранён; независимое блюдо доступно | StableUpgradeTest |
| пропавший шаг, откат контракта | отказ без угадывания | StableUpgradeTest / CombinedCompatibilityTest |
| 903–907, краткие инструкции, голосовой текст, покупки | точный маршрут, орехи off, альтернатива рыбе | унаследованные 158 combined + conditional/ingredient |
| старая заявка, сеть недоступна, чужой аккаунт | нет угадывания семьи, очередь сохранена | StableUpgradeTest / FamilyProtocol |
| семейная доставка, отказ членства, late response | исходный сеанс сохранён | CombinedCompatibilityTest / FamilyProtocolTest |
| Android UI, реальные alarm / TTS / audio / lockscreen | физическая проверка | НЕ ВЫПОЛНЕНО: требуется телефон, отдельное разрешение |
 
## Этап 3
Воспроизведение: профильный .github/workflows/chef-android-14-3-integration.yml (push только целевая ветка, без path filter, без публикации). В дополнение к предыдущим задачам: git show stable SHA двух исходников в отдельный временный каталог, gradle --no-daemon -PstableUpgradeSource=/path/to/stable-088 -PlegacyIngredientChoices=/path/to/old/IngredientChoices.java :app:verifyStableUpgrade; полный список в workflow. Проверка 158+ combined, все шесть прежних отчётов и новые 14.4 JSON, compileRelease/ReviewJavaWithJavac, no APK. Оба прогона завершены SUCCESS; итоговый код c4dc666fa2e15e63df4cf07f582d493cca3333c7. Подробные доказательства ниже. 
Ограничения: JVM проверяет модель восстановления, а не физический Android SharedPreferences/AtomicFile, настоящий Auth/FCM, динамические View/TTS, сеть и звук. Установка по-прежнему привязана к одному аккаунту: вход в другой должен быть отклонён, оригинальные личные данные остаются. Не делаем новую схему/SQL. Пример редактору: у 906 удалить ingredientChoices/conditionalInstructions либо заменить stepId 906-airfryer на 906-deleted; новый контракт должен отвергнуть изменение, прежняя запись сохранена. 
Физический QA после отдельного разрешения: установить поверх тестовой 0.1.88 без удаления приложения; создать 2 блюда, 3 таймера (один paused) и независимый; поставить телефон offline, закрыть, заблокировать, дождаться звонка bell.mp3; разблокировать, вернуться по уведомлению на точный шаг, проверить paused и истёкший таймер; отменить переход, затем подтвердить; завершить одно блюдо, проверить другое и независимый таймер; на изолированных 903–907 сверить маршрут, краткий текст, речь, совет и покупки; открыть синтетическую доставку иной семьи, переключить семью, проверить отзыв членства, logout и отказ входа другим аккаунтом; войти исходным, убедиться в сохранности. Не отправлять уведомления реальным людям. 
Откат: кандидат не опубликован; при необходимости normal revert только изменений 14.4 в целевой ветке; никаких force, merge, production, APK, SQL.

## Итог для независимого аудита Астрой — 14 декабря 2026

- Реализация: [554f6a02f5c690d242e85fecdd729b232851ad96](https://github.com/MarilenkusHA/GNOME-Recipes/commit/554f6a02f5c690d242e85fecdd729b232851ad96), [CI 49282435099](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49282435099) SUCCESS, 30 новых + 450 прежних = 480 строк сценариев, 0 failures. Артефакт 16748339772, 18185 bytes, SHA256 430f0b2e38dd2533b24b36163a6b75743db94734fe7c283abd553758305d38ba.
- Усиление: [c4dc666fa2e15e63df4cf07f582d493cca3333c7](https://github.com/MarilenkusHA/GNOME-Recipes/commit/c4dc666fa2e15e63df4cf07f582d493cca3333c7), только StableUpgradeTest.java (+50 строк); исполняемый код приложения после первого SUCCESS не менялся.
- Итоговый [CI 49282986220](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49282986220), job 151630329913, status completed, conclusion success. API привязывает архив к этой ветке и этому SHA.
- [Артефакт 16750100412](https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49282986220/artifacts/16750100412), Android-14-3-integration-report, 18445 bytes, SHA256 ecb4ce05357a34ba208b1e3c357e25343e99e7a2d088d3cd110d2d6f477b16ca, не expired. В составе семь отчётов сценариев, синтетическая фикстура и Gradle log согласно workflow. Проверено наличие архива через API и успешные проверки отчётов в журнале, локального распаковывания не выполнялось.
- Журнал: CombinedCompatibility: 158 cases, 0 failures; StableUpgrade: 38 cases, 0 failures; обе compileJavaWithJavac задачи выполнены; BUILD SUCCESSFUL in 46s; PASS 14.4: 38 upgrade cases; inherited 158 combined retained; no experimental bundled recipes.

| JSON-отчёт | Строки | Результат |
|---|---:|---|
| ingredient-compatibility.json | 107 | PASS |
| conditional-baseline.json | 2 | PASS |
| conditional-instructions.json | 127 | PASS |
| multi-family-android.json | 55 | PASS |
| mixed-route-baseline.json | 1 | PASS |
| combined-compatibility.json | 158 | PASS |
| stable-upgrade.json | 38 | PASS |
| Всего (не число всех Gradle/JVM assertions) | 488 | 0 failures |

### Матрица доказательств

| Сценарий | Ожидание | Результат/фактический уровень | Доказательство |
|---|---|---|---|
| Старые записи/настройки/cache/очередь | без сброса | PASS JVM | pinned-stable-source, two-stable-records, old-cache-decode-offline, settings-and-journal-not-cleared |
| Повтор и прерывание | идемпотентность, retry без потери | PASS модель JVM | repeat-upgrade-idempotent, discarded-transaction-retry, interrupted-cache-reopen-rejects-truncation |
| Две готовки, три привязанных таймера и независимый | возврат, expiry, pause, старый token, явный повтор | PASS JVM | return-inactive-first, three-dish-timers-independent, expired-while-closed, paused-remains-paused, stale-checkmark-not-new-run, explicit-repeat-allowed |
| Переход/завершение | явное подтверждение, stale диалог не действует, другое блюдо остаётся | PASS JVM правил + компиляция UI | active-timers-require-decision, late-confirmation-rejected, finish-first-only, other-record-and-timers-preserved |
| Повреждение | сырые данные сохранены, независимая запись доступна | PASS JVM | bad-selected-record-not-overwritten, good-dish-recoverable-despite-corrupt-selected-record, damaged-raw-and-projection-preserved, failed-activation-transaction-unchanged |
| Повреждённая строка cache | отклонить без переписи исходного состояния | PASS JVM | one-corrupt-cache-row-rejected-without-rewriting-original |
| Допустимое обновление 906 | новый каталог принят, старая готовка frozen | PASS JVM | valid-catalog-update-accepted-and-reopened, frozen-cook-resume-after-valid-catalog-change, saved-methods-device-focus-and-timer, frozen-detail-speech-source-and-overview, frozen-tip-and-shopping-choice |
| Удаление шага/контракта | отказ без угадывания | PASS JVM | exact-focus-or-explicit-block, old-catalog-cannot-silently-remove-contract, invalid-candidate-preserves-session-and-timer |
| 903–907 | маршрут/инструкции/покупки, рыба или альтернатива, орехи off | PASS JVM; 905 — matrix 905-1-1/905-1-2, не опубликованный рецепт | inherited 158 combined, 127 conditional, 107 ingredient, new-catalog-optional-off-has-no-walnut |
| Семья, поздний ответ, отказ членства | не потерять сеанс; чужой доступ не разрешать | PASS JVM протокола + source wiring; живой Auth/FCM не запускался | combined-compatibility.json, multi-family-android.json |
| Старая семейная заявка без family ID | не отправлять и не угадывать | PASS JVM синтетического transport | legacy-family-without-id-not-sent, offline-public-queue-preserved, other-account-cannot-replay-owner-queue |
| Публичный каталог | без нового контракта | PASS CI + read-only проверка Git | PASS 14.4, совпадающие blob SHA ниже |
| Физическая установка, процесс Android, звук/уведомления/экран | проверка на телефоне | НЕ ВЫПОЛНЕНО | сценарий физического QA выше |

### Границы и воспроизведение

Проверены одинаковые blob SHA базы и кандидата: data.json 59bc38c36f3bc7a774c2edea8251de782ec9cf0d, chef-android/app/src/main/assets/recipes.json 4f1f811ad0d7ea786e3c66b02ec1d9fc216ff507. Read-only main:data.json на момент аудита: d2960e920deee60eeb7c7dd993a4055c214da057, 12 рецептов, нет 903–907 и полей ingredientChoices/conditionalInstructions. Это проверка содержимого Git, не сетевой запрос к production manifest. SQL, editor, approved artwork и release workflow не менялись. Ветки вне целевой не изменялись. Ни APK, ни emulator, ни публикации. Подписанный stable APK не пересобирался: взяты два реальных stable Java-класса, формат cache воспроизведён синтетически, остальная среда JVM. Реальный процесс Android, I/O при аварии, отображение, слышимая речь и звонок, сетевой отказ устройства, реальный login/logout и push не доказаны компиляцией. Это остаётся блоком физической приёмки перед выпуском.

Воспроизведение в checkout итогового SHA с JDK и Gradle/SDK из workflow. Из корня репозитория подготовить исходники, затем в chef-android (остальные prerequisites/проверки см. workflow):

```bash
export RUNNER_TEMP="$(mktemp -d)"
mkdir -p "$RUNNER_TEMP/stable-088" "$RUNNER_TEMP/legacy-ingredient"
for name in CookingSessions PersonalWorkshop; do
  git show ed4ab19b9edb92109078c48b8dfa709e6211fba7:chef-android/app/src/main/java/home/gnome/chef/$name.java > "$RUNNER_TEMP/stable-088/$name.java"
done
git show e292920cc3c072d7817991b636ffb92e8f751cd5:chef-android/app/src/main/java/home/gnome/chef/IngredientChoices.java > "$RUNNER_TEMP/legacy-ingredient/IngredientChoices.java"
cd chef-android
gradle --no-daemon -PstableUpgradeSource="$RUNNER_TEMP/stable-088" -PlegacyIngredientChoices="$RUNNER_TEMP/legacy-ingredient/IngredientChoices.java" :app:verifyPersonalRecipeDelete :app:verifyRecipeLogic :app:verifyCookingLogic :app:verifyPhotoTimerLogic :app:verifyCookingPanelLogic :app:verifyCookingSessions :app:verifyTimersPageLogic :app:stageLiveTimerAtlas :app:verifyIngredientChoices :app:verifyIngredientCompatibility :app:verifyConditionalInstructionBaseline :app:verifyConditionalInstructions :app:verifyMultiFamilyProtocol :app:verifyMixedRouteBaseline :app:verifyCombinedCompatibility :app:verifyStableUpgrade :app:compileReleaseJavaWithJavac :app:compileReviewJavaWithJavac
```

Финальный отчёт фиксируется отдельным docs-only коммитом [skip ci] после успешного CI; сравнить этот коммит с проверенным SHA: должен отличаться только данный Markdown. Не запускать выпускной workflow. Следующий ТЗ не начинать.
