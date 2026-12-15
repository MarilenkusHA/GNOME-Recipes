# Постоянный код семьи — новый контракт регистрации и членства
Статус: проект реализации, не применять к production до совместного SUCCESS Android/PWA/server.
Заменяет сценарий приглашения через URL и предыдущие fix/chef-*-auth-invite-flow.

## UX
- Обычная ссылка установки, не приглашение. Android: APK, PWA: стандартное добавление на экран «Домой».
- В гостевом семейном блоке профиля только «Вход», «Регистрация». Независимое локальное имя, рецепты и настройки не удалять. Не навязывать авторизацию при первом старте.
- Регистрация: имя, почта, пароль, код подтверждения почты в текущем клиенте. Вход: почта и пароль; восстановление внутри формы входа. Никаких ссылок для регистрации/членства.
- После успешной авторизации загрузить серверные членства, не подменять ошибку сети состоянием «семей нет».
- 0 семей: только «Создать семью», «Присоединиться к семье». 1 семья: заголовок «Моя семья». 2+: «Мои семьи». При наличии семей доступно действие «+» → «Присоединиться к семье», а создание собственной семьи — если пользователь ещё не владелец.
- Создание семьи использует существующий chef_create_family_v2 с owner membership; не менять ограничения одной собственной семьи и нескольких членств без отдельного согласования.
- Присоединение: одно поле 4–4–4, допускаются пробелы, дефисы, нижний регистр; одна кнопка «Присоединиться». Сервер подтверждает членство; клиент обновляет список и выбирает присоединённую семью. Повторный ввод своего кода идемпотентен.
- Только владельцу: «Пригласить в семью» → постоянный код, копирование/отправка текстом, «Заменить код» с предупреждением. Участники не видят код. При исключении участника отозвать старый код (иначе исключённый может вернуться); новый выдать администратору при следующем открытии. Самостоятельный выход не отзывает код.
- Никаких URL, UUID, email-приглашений, списка всех семей или раскрытия чужих данных в новых клиентах. OTP подтверждения почты не является кодом семьи.
- Переустановка: login → существующие членства без повторного вступления.

## Server contract (candidate, not migration)
- chef_family_code_v3(p_family uuid,p_rotate boolean=false) → formatted text. Only verified owner; one code per family, lazy creation, CSPRNG, 32-character alphabet, 60 random bits, unique index, private table, no client grants.
- chef_join_by_code_v3(p_code text) → {result:'joined'|'already_member'|'invalid'|'limited'|'disabled', family_id?:uuid}. Only verified authenticated account. Generic invalid response. Existing account lock + multi-family gate; insert member only, never owner. Rate limit 8 attempts/15min per verified account, monitor abuse across accounts at gateway. No family listing or lookup by guessed code.
- Exclusion invalidates existing code without deleting any memberships. Rotation preserves every existing member.
- Do not disable legacy RPC before both clients ship and old installations are accounted for. Rollout gate, isolated test database, rollback additive and no data loss.

## Acceptance matrix
1. Clean install Android/PWA, guest profile exactly two account actions; local features remain.
2. Signup + OTP; login after reinstall; wrong OTP, resend, recovery; no browser handoff.
3. No families → exactly two actions; create → owner, title singular.
4. Join via 12 characters with/without separators, lowercase, paste; verified account only; wrong code does not reveal family; existing member idempotent.
5. Join second/third family, correct title; selected family persists; create own family while a member; reload/reinstall restores membership.
6. Owner sees own code repeatedly; non-owner and unrelated account cannot read/rotate; anonymous cannot call; code not public or logged.
7. Rotation, exclusion, concurrent joins, duplicate creation, gate disabled, rate limiting, network errors, code collision retry; no cross-family data access.
8. Legacy Android and PWA retain existing memberships and private data; staged compatibility and no automatic production publish.
9. Verify both real Android and installed iOS PWA; CI must pass before publishing. Android updater launch regression tracked separately.
