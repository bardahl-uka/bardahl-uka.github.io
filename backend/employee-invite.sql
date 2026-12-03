-- BARDAHL: приглашение сотрудников (действия invite / resend_invite функции manage-employees).
-- Выполните один раз в Supabase -> SQL Editor (можно повторно). Данные не затрагиваются.
-- Применено к проекту tbkzbypuxrgqwpledwuk 2026-12-03.

alter table public.employee_audit_log
  drop constraint if exists employee_audit_log_action_check;

alter table public.employee_audit_log
  add constraint employee_audit_log_action_check
  check (action in ('create','block','unblock','delete','update','reset_password','invite','resend_invite'));
