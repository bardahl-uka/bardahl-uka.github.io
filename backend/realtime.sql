-- Enable Supabase Realtime change events for the tables the app listens to.
-- Apply once, before publishing the app version that uses live updates.
alter publication supabase_realtime add table
  public.queue_state,
  public.queue_members,
  public.queue_service_log,
  public.work_orders;
