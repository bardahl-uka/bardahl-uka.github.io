-- BARDAHL — «Фотоотчёт поста»: мастерам доступ к миниатюрам фото своего филиала.
-- НЕ ПРИМЕНЕНО. Запустить в SQL Editor Supabase (можно повторно), лучше до публикации правок сайта.
--
-- Сейчас мастер может читать чужое фото, только если его путь записан в post_reports.photos.
-- Миниатюры («…/имя_t.jpg») туда не пишутся, поэтому мастер получает ссылку только на полное фото,
-- и лента у мастеров раньше грузила полные фото (~0,9 МБ) вместо миниатюр (~35 КБ).
-- Правка: миниатюра читается по тем же правилам, что и её полное фото. Остальное не меняется.
create or replace function public.post_reports_can_read_photo(p_name text)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists(
    select 1 from public.post_reports r
    where regexp_replace(p_name, '_t\.jpg$', '.jpg') = any(r.photos)
      and r.branch_id::bigint = public.post_reports_my_branch()
  );
$function$;
