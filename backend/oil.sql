-- BARDAHL — раздел «Остаток масла» (как группа WhatsApp «остаток масла»).
-- Порядок записи:
--   1. Привезли со склада: мастер или руководитель добавляет фото накладной (oil_create).
--   2. Бухгалтер отмечает «Прочитано» (read), потом «Списал» с комментарием (write_off).
--   3. Мастер или руководитель ставит отметку «Подписал»: на бочке написано «Списано» (sign).
--   Пока бочка не списана, мастер может отметить «Поставили на розлив» (bottle).
--   Владелец (admin) может всё и удаляет ошибочные записи (delete).
-- Видят раздел: мастера, руководитель, бухгалтер, владелец. Менеджеры не видят.
-- Изменения идут только через функции ниже; прямой записи в таблицу нет.

alter table public.user_profiles drop constraint if exists user_profiles_role_check;
alter table public.user_profiles add constraint user_profiles_role_check
  check (role = any (array['master','manager','leader','admin','accountant']));

create table if not exists public.oil_entries (
  id bigint generated always as identity primary key,
  branch_id integer references public.branches(id),
  created_at timestamptz not null default now(),
  created_by uuid,
  created_by_name text not null,
  created_by_role text not null,
  note text check (char_length(note) <= 500),
  photo_path text not null,
  read_at timestamptz,
  read_by_name text,
  bottled_at timestamptz,
  bottled_by_name text,
  written_off_at timestamptz,
  written_off_by_name text,
  written_off_note text check (char_length(written_off_note) <= 500),
  signed_at timestamptz,
  signed_by_name text,
  deleted_at timestamptz
);
create index if not exists oil_entries_created_idx on public.oil_entries (created_at desc);

alter table public.oil_entries enable row level security;
drop policy if exists oil_read on public.oil_entries;
create policy oil_read on public.oil_entries for select to authenticated
  using ((select public.current_app_role()) = any (array['master','leader','admin','accountant']));
revoke insert, update, delete on public.oil_entries from anon, authenticated;
grant select on public.oil_entries to authenticated;

create or replace function public.oil_create(p_photo_path text, p_note text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare r text := public.current_app_role(); p public.user_profiles; new_id bigint;
begin
  if r is null or r not in ('master','leader','admin') then
    raise exception 'Добавлять накладные могут мастер и руководитель' using errcode = '42501';
  end if;
  if p_photo_path is null or p_photo_path not like auth.uid()::text || '/%' then
    raise exception 'Сначала загрузите фото накладной';
  end if;
  select * into p from public.user_profiles where user_id = auth.uid();
  insert into public.oil_entries (branch_id, created_by, created_by_name, created_by_role, note, photo_path)
  values (p.branch_id, auth.uid(), p.display_name, r, nullif(left(trim(coalesce(p_note,'')),500),''), p_photo_path)
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.oil_action(p_id bigint, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r text := public.current_app_role(); n text := public.current_profile_name(); e public.oil_entries;
begin
  if r is null or r not in ('master','leader','admin','accountant') then
    raise exception 'Нет доступа' using errcode = '42501';
  end if;
  select * into e from public.oil_entries where id = p_id and deleted_at is null for update;
  if not found then raise exception 'Запись не найдена'; end if;

  if p_action = 'read' then
    if r not in ('accountant','admin') then raise exception 'Отмечает бухгалтер' using errcode = '42501'; end if;
    if e.read_at is null then
      update public.oil_entries set read_at = now(), read_by_name = n where id = p_id;
    end if;
  elsif p_action = 'write_off' then
    if r not in ('accountant','admin') then raise exception 'Списывает бухгалтер' using errcode = '42501'; end if;
    if e.written_off_at is not null then raise exception 'Уже списано'; end if;
    update public.oil_entries set written_off_at = now(), written_off_by_name = n,
      written_off_note = nullif(left(trim(coalesce(p_note,'')),500),''),
      read_at = coalesce(read_at, now()), read_by_name = coalesce(read_by_name, n)
    where id = p_id;
  elsif p_action = 'bottle' then
    if r not in ('master','leader','admin') then raise exception 'Ставит на розлив мастер' using errcode = '42501'; end if;
    if e.written_off_at is not null then raise exception 'Бочка уже списана'; end if;
    if e.bottled_at is null then
      update public.oil_entries set bottled_at = now(), bottled_by_name = n where id = p_id;
    end if;
  elsif p_action = 'sign' then
    if r not in ('master','leader','admin') then raise exception 'Подписывает мастер или руководитель' using errcode = '42501'; end if;
    if e.written_off_at is null then raise exception 'Сначала бухгалтер должен списать'; end if;
    if e.signed_at is null then
      update public.oil_entries set signed_at = now(), signed_by_name = n where id = p_id;
    end if;
  elsif p_action = 'delete' then
    if r <> 'admin' then raise exception 'Удаляет только владелец' using errcode = '42501'; end if;
    update public.oil_entries set deleted_at = now() where id = p_id;
  else
    raise exception 'Неизвестное действие';
  end if;
end $$;

revoke all on function public.oil_create(text, text) from public, anon;
revoke all on function public.oil_action(bigint, text, text) from public, anon;
grant execute on function public.oil_create(text, text) to authenticated;
grant execute on function public.oil_action(bigint, text, text) to authenticated;

-- Фото накладных: закрытое хранилище, файлы лежат в папке пользователя (<user_id>/...).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('oil-invoices', 'oil-invoices', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists oil_invoices_insert on storage.objects;
create policy oil_invoices_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'oil-invoices'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.current_app_role()) = any (array['master','leader','admin']));
drop policy if exists oil_invoices_read on storage.objects;
create policy oil_invoices_read on storage.objects for select to authenticated
  using (bucket_id = 'oil-invoices'
    and (select public.current_app_role()) = any (array['master','leader','admin','accountant']));

-- Обновления у всех сразу, без перезагрузки страницы.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'oil_entries') then
    alter publication supabase_realtime add table public.oil_entries;
  end if;
end $$;

-- Обновление: бочку на розлив можно отметить без фото (запись сразу «на розливе», ждёт списания бухгалтером).
alter table public.oil_entries alter column photo_path drop not null;
drop function if exists public.oil_create(text, text);
create or replace function public.oil_create(p_photo_path text default null, p_note text default null, p_bottled boolean default false)
returns bigint language plpgsql security definer set search_path = public as $$
declare r text := public.current_app_role(); p public.user_profiles; new_id bigint;
  v_note text := nullif(left(trim(coalesce(p_note,'')),500),''); v_path text := nullif(trim(coalesce(p_photo_path,'')),'');
begin
  if r is null or r not in ('master','leader','admin') then
    raise exception 'Добавлять записи могут мастер и руководитель' using errcode = '42501';
  end if;
  if v_path is not null and v_path not like auth.uid()::text || '/%' then
    raise exception 'Фото загружено неверно, попробуйте ещё раз';
  end if;
  if not coalesce(p_bottled,false) and v_path is null then
    raise exception 'Сначала сфотографируйте накладную';
  end if;
  if coalesce(p_bottled,false) and v_path is null and v_note is null then
    raise exception 'Напишите, какую бочку поставили';
  end if;
  select * into p from public.user_profiles where user_id = auth.uid();
  insert into public.oil_entries (branch_id, created_by, created_by_name, created_by_role, note, photo_path, bottled_at, bottled_by_name)
  values (p.branch_id, auth.uid(), p.display_name, r, v_note, v_path,
          case when coalesce(p_bottled,false) then now() end,
          case when coalesce(p_bottled,false) then p.display_name end)
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.oil_create(text, text, boolean) from public, anon;
grant execute on function public.oil_create(text, text, boolean) to authenticated;

-- ===== Обновление: лента как в WhatsApp (миграция oil_feed_kinds_ack) =====
-- Три вида записей: invoice (накладная, фото), bottled (поставили на розлив: что + бокс), writeoff (бухгалтер: что списали).
-- На каждую запись мастер, руководитель или владелец ставит 👍 (ack). Пока 👍 нет — запись висит в уведомлении.
alter table public.oil_entries add column if not exists kind text;
alter table public.oil_entries add column if not exists box text check (char_length(box) <= 20);
alter table public.oil_entries add column if not exists ack_at timestamptz;
alter table public.oil_entries add column if not exists ack_by_name text;
update public.oil_entries set kind = case when bottled_at is not null then 'bottled' else 'invoice' end where kind is null;
alter table public.oil_entries alter column kind set not null;
alter table public.oil_entries drop constraint if exists oil_entries_kind_check;
alter table public.oil_entries add constraint oil_entries_kind_check check (kind in ('invoice','bottled','writeoff'));
drop function if exists public.oil_create(text, text, boolean);
-- oil_create(p_kind, p_photo_path, p_note, p_box): invoice — фото обязательно; bottled — текст обязателен;
--   writeoff — только бухгалтер или владелец, текст обязателен.
-- oil_action(p_id, 'ack'|'delete'): ack — мастер, руководитель, владелец; delete — владелец.
-- Полный текст обеих функций — в миграции oil_feed_kinds_ack (Supabase → Database → Migrations).

-- ===== Обновление (миграция oil_accountant_marks): отметки бухгалтера на записях =====
-- oil_action: 'read' — бухгалтер отмечает накладную «Прочитано»; 'write_off' — бухгалтер списывает бочку на розливе
--   (только kind = 'bottled', можно с комментарием). 👍 (ack) по-прежнему ставят мастер, руководитель, владелец.

-- ===== Обновление (миграция oil_delete_own_1h) =====
-- oil_action 'delete': удалить запись может только тот, кто её отправил (created_by = auth.uid()),
--   и только в течение 1 часа после отправки. Владелец чужие записи не удаляет.

-- ===== Push-уведомления (миграция oil_push_notifications) =====
-- push_subscriptions — подписки устройств (только через RPC push_subscribe / push_unsubscribe).
-- Триггер oil_entries_push (after insert) через pg_net вызывает Edge Function «oil-push»
--   (supabase/functions/oil-push), заголовок x-hook-secret.
-- Ключи VAPID и секрет хука хранятся в Supabase Vault: oil_vapid_public, oil_vapid_private, oil_push_hook.
--   Читает их только функция public.push_config() (service_role). В репозиторий секреты не попадают.
-- Получатели: все, кто видит раздел (роли admin/accountant + отдельные сотрудники), кроме автора записи.

-- Хранение фото накладных: 3 месяца (миграция oil_invoices_keep_3_months).
-- Раз в сутки (cron 'post-reports-cleanup', 22:10 UTC) post_reports_cleanup_call() обнуляет photo_path
-- у записей старше 3 месяцев, а функция post-reports-cleanup удаляет файлы из «oil-invoices» старше 3 месяцев
-- (список даёт oil_invoices_old_files(), только service_role). Запись в архиве остаётся, без фото.
