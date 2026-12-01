-- BARDAHL: график смен мастеров (вкладка «График», js/schedule.js).
-- Запустите один раз в Supabase: SQL Editor -> вставить -> Run.
-- Изменение только добавляющее: существующие таблицы и данные не затрагиваются.
-- Зависит от функции public.current_app_role() (см. employee-management.sql).

create table if not exists public.master_schedule (
  month      text primary key check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'), -- например '2026-12'
  names      jsonb not null check (jsonb_typeof(names) = 'array'),          -- фамилии мастеров по порядку
  days       jsonb not null check (jsonb_typeof(days) = 'object'),          -- {"1":["8к","9","В",...], "2":[...]}
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

alter table public.master_schedule enable row level security;

drop policy if exists master_schedule_read on public.master_schedule;
drop policy if exists master_schedule_insert on public.master_schedule;
drop policy if exists master_schedule_update on public.master_schedule;
drop policy if exists master_schedule_delete on public.master_schedule;

-- Смотреть график может любой действующий сотрудник (мастер, менеджер, руководитель).
create policy master_schedule_read on public.master_schedule
  for select to authenticated
  using (public.current_app_role() in ('master', 'manager', 'leader'));

-- Менять график может только руководитель.
create policy master_schedule_insert on public.master_schedule
  for insert to authenticated
  with check (public.current_app_role() = 'leader');

create policy master_schedule_update on public.master_schedule
  for update to authenticated
  using (public.current_app_role() = 'leader')
  with check (public.current_app_role() = 'leader');

create policy master_schedule_delete on public.master_schedule
  for delete to authenticated
  using (public.current_app_role() = 'leader');

revoke all on table public.master_schedule from public, anon;
grant select, insert, update, delete on table public.master_schedule to authenticated;
grant all on table public.master_schedule to service_role;
