# PWA-05 — журнал реализации

База 98719fb5c8ab137edacb56d9ff0a117a614bc3dd, Android e292920cc3c072d7817991b636ffb92e8f751cd5. HEAD совпал с базой. TEST metadata ready 632e75e57a64252293ce13972c763273be3199de (04.1); не публиковать 05. Исходные кадры 04.1: https://github.com/MarilenkusHA/GNOME-Recipes/actions/runs/49260394306/artifacts/16738475384. Сравнение Android CookingSessions.java, MainActivity.java: homeCooking, resumeCooking, openTimerDestination, showCookingChooser, showCook, showTimers.

1. 18c9cec7e677b2ef4bc448060228b78b82e67b22 — отдельная схема cooking v1, owner, транзакции, quarantine, time, run/rev. 36892238b5250bb4b90a13fcaced56aec98147e8 — интерактивный шаг, подготовка, фото/таймеры, независимые действия, профиль. dc8cf6038ca59cd1af40d53906f4153fa9cdfbac — совместимость и графика quiet kitchen. 2. Новые unit/E2E, сравнение до/после; запуск CI после публикации коммитов только в целевую ветку [skip netlify]. Результат ещё не подтверждён.

Закрытая семейная готовка не кэшируется; интеграция 15.3 после согласования owner/verified membership, RLS и invalidation. Токены не сохраняются; после закрытия нужно снова войти в подтверждённый профиль. Нет звукового системного сигнала при lock, только абсолютный deadline и подтверждение при возврате; тестировать на реальном iOS.
