# GNOME CHEF EDITOR — HAOS private acceptance app

**Только тестовая копия РЕД-01.2D.** HAOS 18.4 amd64; production book / Android / PWA / HA Core configuration are not modified. App builds from exact source 4bd14a1fbe9498a0ffad9556f37b1a9eed360530. It does not mount /config, /share, /ssl, devices or Docker socket, does not request HA/Supervisor API access, does not expose host ports and has no GitHub write credentials. The app uses its private /data/red01-private/state (SQLite + isolated Git, no remotes). Standard HA Ingress is the only access route; App itself opens no public port or tunnel; external HA access is independently managed and not accepted yet.

## Установка администратором

1. В HA открыть Settings → Apps (Дополнения) → App store → меню ⋮ → Repositories. Добавить URL:
   https://github.com/MarilenkusHA/GNOME-Recipes#feature/chef-online-editor
2. Найти «GNOME CHEF EDITOR — тест», открыть и нажать Install. Это локальная сборка amd64; загрузка образа Node и зависимостей потребует интернета, не платного сервиса. Не запускать одновременно тяжёлые CI/сборки на домашнем сервере. Проверить свободную RAM и диск, если сомневаетесь.
3. В Configuration: https_origin — **точный существующий доверенный HTTPS origin Home Assistant** (например https://ha.example.org, без path и завершающего /). Если HTTPS пока нет, остановиться здесь и согласовать способ доступа. Не подставлять локальный http://192.168.31.108, не отключать TLS, не вводить пароль в HTTP-страницу редактора. Без действующего HTTPS установка приложения не означает готовность онлайн-приёмки. Не изменять существующий reverse proxy или HA без отдельного согласования.
4. owner — отдельный тестовый логин elena-red01 (или иной Latin username). password — уникальный 20–256 символов из менеджера паролей, не семейный пароль. Заполнять в администраторском интерфейсе HA только по защищённому соединению; не присылать в чат. Опции хранит HA в выделенном /data/options.json, резервные копии защищать как содержащие секреты. Изменение пароля и restart отзывает старые сессии.
5. Start → Open web UI, по тому же HTTPS origin. Show in sidebar по желанию; первый запуск вручную, автоматический старт можно включить после проверки ресурсов. Вход HA + отдельная авторизация редактора. Не отправлять Ingress token/URL с токеном в чат; стабильная навигация через меню HA, ссылку на панель можно сохранить после установки.
6. Пройти acceptance: #004 количество 40 → 41 г, дождаться надписи «Черновик сохранён», закрыть вкладку, открыть редактор снова и убедиться в 41 г. Вернуть 40 г, сохранить черновик, повторно открыть. Не перезапускать HA. #003 optional — черновик, не публикация. Основная книга и HA остаются неизменными.

## Изоляция

Ingress проверяет socket peer Supervisor (172.30.32.2), X-Hass-Source, валидный X-Ingress-Path, forwarded HTTPS origin и POST Origin. Cookie Secure HttpOnly SameSite Strict scoped to this Ingress prefix. CSP iframe same-origin. Гостю, чужому тестовому логину, отозванной cookie — отказ. Нет внешней регистрации или нового сервиса. Runtime user UID/GID 1000, no-new-privileges, очищенное окружение, single worker lock, Node heap limit 256 MB (не гарантия общего лимита RAM; HA не задаёт hard limit этим config). Образ использует Node 24 tag, source SHA фиксирован; apt base packages могут обновляться при сборке.

## Откат и данные

Остановить только этот App, отключить Show in sidebar. Cold backup отдельного App (включает options/password и state) делать только в защищённое хранилище; перед удалением App сохранить backup по согласованию. Не нажимать Uninstall, если нужно сохранить черновики. При смене конфигурации не удалять /data. Если прервалась инициализация, сохранить повреждённое состояние для анализа, не удалять автоматически. Никаких изменений main/production.

CI проверяет Docker image на linux/amd64, persistent /data, отказ прямому клиенту, имитацию Supervisor source IP и cookie prefix. Это не фактическая установка на HP 260 G1; совместимость реального HA Ingress и HTTPS нужно подтвердить при установке владельцем. 

## РЕД-01.2Б: обновление тестового App
Версия 0.1.3, закреплённый source `4bd14a1fbe9498a0ffad9556f37b1a9eed360530`; CI сверяет HEAD образа и SHA256 сервера/контракта. При запуске журнал сообщает публичный source SHA. Перед обновлением — отдельное согласие, cold backup только данного App (секреты внутри, не выгружать в чат). Обновлять через Update, не Uninstall. Каталог /data/red01-private/state не переинициализируется; изменённая формула fingerprint отзывает только сессии, сохраняет drafts/ops/Git. Повторный вход при смене origin или версии обязателен. При rollback — остановить только App, вернуть предыдущую упаковку и сохранить/восстановить согласованный backup. Не сбрасывать каталог. Не открывать 8099 и не отключать строгие проверки Ingress. Подробный акт и согласование: ../online-editor/RED-01.2D-ACCEPTANCE.md.

РЕД-01.2C: runtime choice-validator.mjs, boundaries.json, schema.json; приватный wire-черновик, публикация 422 при конфликте или несогласованной привязке. Старый Android 0.1.88 не считается совместимым. Обновление реального App только по отдельному согласию и после backup.

## РЕД-01.2D: режим владельца
Публикация выключена в UI, API и worker, включая retry старых операций. Даже при наличии старой очереди она не выполняется; старые записи остаются для чтения. Тестовый флаг старых loopback QA не поддерживается в HA Ingress. Сохранение черновика требует серверного подтверждения; при потере сети входные значения остаются в текущей вкладке, при возвращении связи нажать «Сохранить черновик». Закрывать только после подтверждения. Не считать sessionStorage резервной копией. При конфликте выбрать серверный или свой вариант, не перезаписывать молча. При 401 повторно войти. Адрес панели без токена подтвердить только после рабочего HTTPS и Ingress; ранее наблюдался 1033. Не менять china-sto.ru, DNS, Access или HA без отдельного согласия.
