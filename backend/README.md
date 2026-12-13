# База BARDAHL (Supabase, проект Bardahl_combined)

Состояние на 11.12.2026. Файлы `*.sql` в этой папке — **история** (как создавались части базы);
актуальные определения смотрите в самой базе (Supabase → Database → Functions / Policies).
Удалённые функции с текстом для восстановления — в папке `removed/`.

## Таблицы
| Таблица | Что хранит |
|---|---|
| `branches` | Филиалы: 1 Металлургов (8 боксов), 2 КШТ (4 бокса) |
| `user_profiles` | Сотрудники: роль, филиал, `queue_box` / `queue_box_third` (постоянные боксы), активность |
| `master_schedule` | График смен по филиалу и месяцу (`user_ids`, `days`) |
| `queue_members`, `queue_state`, `queue_daily_state` | Живая очередь, номер круга, рабочий день |
| `queue_service_log`, `queue_round_log` | Услуги по кругам и история кругов |
| `work_orders` | Учёт работ (заказы мастеров) |
| `oil_entries` | Масло: накладные, «Поставили на розлив», «Списано в розлив» (+ `comment`) |
| `post_reports` | Фотоотчёты (фото в хранилище `post-reports`) |
| `push_subscriptions` | Подписки на push-уведомления |
| `employee_audit_log`, `feature_users` | Журнал изменений сотрудников, служебная |

## Основные функции (RPC)
- Очередь: `branch_queue_action`, `enter_queue`, `leave_queue`, `assign_position`, `record_services`,
  `manager_remove_queue_member`, `manager_reset_circles`, `delete_queue_service_for_user`, `ensure_daily_reset`,
  `set_queue_branch`, `queue_substitute` (подмена), `queue_swap` (обмен по времени). Вся логика и проверки прав —
  в `bardahl_branches_private.queue_action`.
- Автоочередь: `bardahl_branches_private.auto_queue(1|2)` — см. `queue-auto.md`.
- Масло: `oil_create`, `oil_action` (ack / read / write_off / delete), `oil_invoice_masters()` — старшие смены.
- Фотоотчёт: `post_report_create`, `post_report_delete`, `post_report_remove_photo`.
- Push: `push_subscribe`, `push_unsubscribe`; ключи — в Vault (`push_config`, только сервис).

## Расписание (pg_cron, время UTC)
| Задача | Когда (Алматы) | Что делает |
|---|---|---|
| `bardahl-auto-queue-0740` | 07:40 | Очередь по графику: Металлургов и КШТ |
| `bardahl-daily-queue-reset` | 20:30 | Сброс очереди |
| `post-reports-cleanup` | 03:10 | Фотоотчёты старше 3 дней, фото накладных старше 3 месяцев |

## Edge-функции
`manage-accounts`, `manage-employees` (сотрудники и аккаунты), `oil-push` (уведомления по маслу; администратору не шлёт),
`post-reports-cleanup` (удаление старых фото), `post-thumbs` (миниатюры для фото без них — запускать вручную при необходимости).
Отключены (отвечают 410, можно удалить в панели): `oil-purge-test-files`, `bardahl-branch2-provision-once`, `storage-orphans-once`.


## Бэкап (обновлено 11.12.2026)
- Автокопий на сервере нет: cron `bardahl-weekly-backup` удалён, хранилище `backups` удалено, функция `weekly-backup` — заглушка 410.
- Админ скачивает копию сам (rpc `backup_snapshot`). Факт скачивания пишется в `backup_log` (rpc `backup_mark`), в разделе показывается `backup_last`; старше 7 дней — красным.

## Чат филиалов (пилот с 11.12.2026)
- Разделы: `channel` = general (Общий) | tools (Инструменты — что купить), у каждого филиала свои.
- Таблицы `chat_messages` (чтение по RLS `chat_can(branch_id)`), `chat_reads` (докуда прочитал). Запись только через rpc:
  `chat_send`, `chat_delete` (своё), `chat_mark_read`, `chat_people`, `chat_unread`, `chat_my_branches`.
- Участники: мастера своего филиала (`user_profiles.branch_id`), руководитель и админ — оба филиала.
- Пилот: `chat_pilot()` = true → в чате только `feature_users(feature='chat')` (Мануйлов, Администратор).
  Открыть всем: `create or replace function public.chat_pilot() returns boolean language sql immutable as $$ select false $$;`
- Файлы: хранилище `chat-media/<филиал>/<user_id>/…` (фото jpg, голосовые m4a/webm).
- Push: триггер `chat_messages_push` → edge `chat-push` (получатели и цифра на значке — `chat_push_targets`).
- Очистка: cron `chat-cleanup` 22:20 UTC → `chat_cleanup_call()`: «Общий» — сообщения, фото, голосовые 3 дня; «Инструменты» — всё 7 дней (файлы удаляет edge `chat-cleanup` по `chat_old_files()`).

## Значок приложения и фотоотчёт (11.12.2026)
- `app_badge(user)` — общая цифра на значке: масло (как раньше по группам) + непрочитанный чат + фотоотчёт (только руководителю: сколько мастеров прислали после `post_seen`). Её ставят oil-push, chat-push, post-push.
- Фотоотчёт: триггер `post_reports_push` → edge `post-push` — push только руководителю, один на мастера (tag). Мастерам и админу push нет.
- «Просмотрено» руководителя/админа — `post_seen` (rpc `post_reports_mark_seen`).
- После уведомления приложение открывает его раздел: SW пишет цель в кэш `bardahl-meta`, читает `js/open-target.js`.

## Настройки мастера (пилот, с 13.12.2026)
- Включается строкой feature_users ('settings', user_id); клиент спрашивает rpc my_features(). Сейчас — только Мануйлов.
- js/settings.js: кнопка палитры у пилота становится шестерёнкой; «Тема и фон» открывает прежнюю палитру.
- Уведомления чата: таблица notify_prefs (chat_general, chat_tools), rpc notify_prefs_get/notify_prefs_set; учитывается в chat_push_targets. Масло и фотоотчёт не отключаются.
- «Проверить уведомление»: edge-функция test-push (JWT, только себе, не чаще раза в 20 с).
- Филиал при запуске и любимый бокс хранятся в localStorage телефона.
