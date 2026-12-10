-- Удалены 11.12.2026: старые обёртки очереди, приложение их не вызывало.
-- Если понадобится вернуть — выполнить этот файл (и выдать права authenticated, service_role).
CREATE OR REPLACE FUNCTION public.complete_round(p_name text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $function$ SELECT bardahl_branches_private.queue_action('complete',jsonb_build_object('name',p_name)); $function$;
CREATE OR REPLACE FUNCTION public.delete_service_log(p_id bigint) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $function$ SELECT bardahl_branches_private.queue_action('delete_log',jsonb_build_object('id',p_id)); $function$;
CREATE OR REPLACE FUNCTION public.edit_service_log(p_id bigint, p_service text, p_round_number integer) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $function$ SELECT bardahl_branches_private.queue_action('edit_log',jsonb_build_object('id',p_id,'service',p_service,'rounds',p_round_number)); $function$;
CREATE OR REPLACE FUNCTION public.record_service(p_name text, p_service text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $function$ SELECT bardahl_branches_private.queue_action('record',jsonb_build_object('name',p_name,'services',jsonb_build_array(p_service))); $function$;
CREATE OR REPLACE FUNCTION public.set_services(p_name text, p_services text[]) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $function$ SELECT bardahl_branches_private.queue_action('services',jsonb_build_object('name',p_name,'services',p_services)); $function$;
CREATE OR REPLACE FUNCTION public.set_skip_rounds(p_name text, p_rounds integer) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $function$ SELECT bardahl_branches_private.queue_action('skip',jsonb_build_object('name',p_name,'rounds',p_rounds)); $function$;
CREATE OR REPLACE FUNCTION public.try_advance_round() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO ''
AS $function$ SELECT bardahl_branches_private.queue_action('advance','{}'::jsonb); $function$;
