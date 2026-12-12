-- Очередь филиала одним запросом: состояние, мастера и журнал услуг (раньше три запроса).
-- Приложение вызывает db.rpc('queue_snapshot', {p_branch}). Старые версии приложения функцию
-- не вызывают и продолжают работать как раньше.
-- SECURITY INVOKER: таблицы читаются с правами самого пользователя, по тем же правилам
-- доступа (RLS), что и при трёх отдельных запросах.
create or replace function public.queue_snapshot(p_branch integer)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'state', (select to_jsonb(s) from public.queue_state s where s.id = p_branch),
    'members', coalesce((select jsonb_agg(to_jsonb(m) order by m.position asc nulls last)
                         from public.queue_members m where m.branch_id = p_branch), '[]'::jsonb),
    'services', coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at desc)
                          from (select * from public.queue_service_log x
                                where x.branch_id = p_branch
                                order by x.created_at desc limit 500) l), '[]'::jsonb)
  );
$$;
revoke all on function public.queue_snapshot(integer) from public, anon;
grant execute on function public.queue_snapshot(integer) to authenticated;
