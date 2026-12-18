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
| `employee_audit_log` | Журнал изменений сотрудников |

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
`post-reports-cleanup` (удаление старых фото).
Отключены (отвечают 410, можно удалить в панели): `oil-purge-test-files`, `bardahl-branch2-provision-once`, `storage-orphans-once`.


## Бэкап (обновлено 11.12.2026)
- Автокопий на сервере нет: cron `bardahl-weekly-backup` удалён, хранилище `backups` удалено, функция `weekly-backup` — заглушка 410.
- Админ скачивает копию сам (rpc `backup_snapshot`). Факт скачивания пишется в `backup_log` (rpc `backup_mark`), в разделе показывается `backup_last`; старше 7 дней — красным.

## Значок приложения и фотоотчёт (11.12.2026)
- `app_badge(user)` — общая цифра на значке: масло (по группам) + фотоотчёт (руководитель). Используют oil-push и post-push.
- Фотоотчёт: триггер `post_reports_push` → edge `post-push` — push только руководителю, один на мастера (tag). Мастерам и админу push нет.
- «Просмотрено» руководителя/админа — `post_seen` (rpc `post_reports_mark_seen`).
- После уведомления приложение открывает его раздел: SW пишет цель в кэш `bardahl-meta`, читает `js/open-target.js`.

## Загрузка заказов по изменениям (с 14.12.2026)
- Телефон хранит заказы (память + localStorage `bardahl-wo-cache-v1-<uid>-<role>`), при обновлении скачивает только строки с `updated_at` новее прошлого раза (−2 мин запаса).
- `public.work_orders_sync_check(p_user)` (security invoker, видит то же, что RLS) — число заказов и sha256 списка id; не сошлось → полная загрузка.
- Триггер `bardahl_work_orders_touch` ставит `updated_at = now()` на сервере при вставке и изменении.
- При выходе из аккаунта кэш заказов стирается.

## Масло: сроки хранения (с 18.12.2026)
- Накладная от бухгалтера: после подтверждения (мастер/руководитель/админ) запись сразу удаляется (`oil_action` 'ack').
- Все накладные хранятся 2 месяца: cron `oil-retention` (22:00 UTC) → `bardahl_branches_private.oil_retention()`.
- Фото накладных: старше 2 месяцев или без записи больше суток — удаляет ночная очистка (`oil_invoices_old_files`).

## Удалено 18.12.2026
- Чат филиалов (таблицы, функции, cron, push), пилот «Авто» в очереди, `feature_users`, `assert_actor`, `push_unsubscribe`,
  `photos_without_thumbs` (edge `post-thumbs` отключена), разовые функции замены 13.12, резервные таблицы паролей/метаданных.
