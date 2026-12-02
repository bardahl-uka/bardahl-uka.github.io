-- BARDAHL: график смен мастеров по филиалам (вкладка «График», js/schedule.js).
-- Запустите один раз в Supabase: SQL Editor -> вставить -> Run.
-- Скрипт можно запускать повторно. Если таблица master_schedule уже создана прошлой версией
-- скрипта (ключ только month), она дополняется колонкой филиала, сохранённые графики остаются
-- и относятся к филиалу 1 (Металлургов).
-- Зависит от функции public.current_app_role() (см. employee-management.sql).

-- Филиал текущего сотрудника (только для действующей учётной записи).
create or replace function public.current_app_branch()
returns integer
language sql
stable
security definer
set search_path to 'public'
as $function$
  select branch_id
  from public.user_profiles
  where user_id = auth.uid()
    and must_change_password = false
    and is_active = true
    and deleted_at is null
  limit 1;
$function$;

revoke all on function public.current_app_branch() from public, anon;
grant execute on function public.current_app_branch() to authenticated, service_role;

create table if not exists public.master_schedule (
  branch_id  integer not null default 1,                                     -- 1 Металлургов, 2 КШТ
  month      text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),    -- например '2026-12'
  names      jsonb not null check (jsonb_typeof(names) = 'array'),          -- фамилии мастеров по порядку
  days       jsonb not null check (jsonb_typeof(days) = 'object'),          -- {"1":["8к","9","В",...], "2":[...]}
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (branch_id, month)
);

-- Обновление таблицы из первой версии: добавить филиал и поменять первичный ключ.
alter table public.master_schedule add column if not exists branch_id integer not null default 1;
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.master_schedule'::regclass and contype = 'p' and array_length(conkey, 1) = 1
  ) then
    alter table public.master_schedule drop constraint master_schedule_pkey;
    alter table public.master_schedule add primary key (branch_id, month);
  end if;
end $$;

alter table public.master_schedule enable row level security;

drop policy if exists master_schedule_read on public.master_schedule;
drop policy if exists master_schedule_insert on public.master_schedule;
drop policy if exists master_schedule_update on public.master_schedule;
drop policy if exists master_schedule_delete on public.master_schedule;

-- Руководитель видит графики всех филиалов; мастер — только своего филиала. Менеджер график не видит.
create policy master_schedule_read on public.master_schedule
  for select to authenticated
  using (
    public.current_app_role() = 'leader'
    or (public.current_app_role() = 'master' and branch_id = public.current_app_branch())
  );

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
