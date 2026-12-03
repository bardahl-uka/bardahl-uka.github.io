import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function envKey(name: string, jsonName: string) {
  const direct = Deno.env.get(name);
  if (direct) return direct;
  const raw = Deno.env.get(jsonName);
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw);
    return parsed.default || "";
  } catch {
    return "";
  }
}

// Platform administrator: manages accounts of every role (password reset, block, archive).
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { error: "Метод не поддерживается" });

  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const publishableKey = envKey("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS");
    const secretKey = envKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS");
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!url || !publishableKey || !secretKey || !token) {
      return reply(500, { error: "Сервер управления аккаунтами не настроен" });
    }

    const callerClient = createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
    if (callerError || !callerData.user) return reply(401, { error: "Требуется повторный вход" });

    const admin = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: actor, error: actorError } = await admin
      .from("user_profiles")
      .select("user_id, role, is_active, deleted_at, must_change_password")
      .eq("user_id", callerData.user.id)
      .maybeSingle();
    if (
      actorError || !actor || actor.role !== "admin" || actor.is_active !== true ||
      actor.deleted_at || actor.must_change_password !== false
    ) {
      return reply(403, { error: "Доступно только администратору платформы" });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");

    if (action === "list") {
      const { data, error } = await admin
        .from("user_profiles")
        .select("user_id,email,display_name,role,branch_id,is_active,deleted_at,must_change_password,created_at")
        .neq("role", "admin")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return reply(200, { accounts: data || [] });
    }

    const targetId = String(body.user_id || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId)) {
      return reply(400, { error: "Не выбран аккаунт" });
    }
    const { data: target, error: targetError } = await admin
      .from("user_profiles")
      .select("user_id,role,is_active,deleted_at,display_name,email,branch_id")
      .eq("user_id", targetId)
      .maybeSingle();
    if (targetError || !target || target.role === "admin") {
      return reply(404, { error: "Аккаунт не найден" });
    }

    if (action === "reset_password") {
      if (target.deleted_at) return reply(400, { error: "Для архивного аккаунта пароль не сбрасывается" });
      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      const password = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
      const { error: pwError } = await admin.auth.admin.updateUserById(targetId, { password });
      if (pwError) throw pwError;
      const { error } = await admin.from("user_profiles")
        .update({ must_change_password: true }).eq("user_id", targetId);
      if (error) throw error;
      await admin.from("employee_audit_log").insert({
        actor_user_id: actor.user_id, target_user_id: targetId, action: "reset_password",
        details: { display_name: target.display_name, role: target.role, by: "admin" },
      });
      return reply(200, { ok: true, password });
    }

    if (action === "block") {
      const { error: banError } = await admin.auth.admin.updateUserById(targetId, { ban_duration: "876000h" });
      if (banError) throw banError;
      const { error } = await admin.from("user_profiles")
        .update({ is_active: false }).eq("user_id", targetId).is("deleted_at", null);
      if (error) {
        await admin.auth.admin.updateUserById(targetId, { ban_duration: "none" });
        throw error;
      }
      await admin.from("queue_members").delete().eq("user_id", targetId);
    } else if (action === "unblock") {
      if (target.deleted_at) return reply(400, { error: "Архивный аккаунт нельзя разблокировать" });
      const { error: unbanError } = await admin.auth.admin.updateUserById(targetId, { ban_duration: "none" });
      if (unbanError) throw unbanError;
      const { error } = await admin.from("user_profiles")
        .update({ is_active: true }).eq("user_id", targetId).is("deleted_at", null);
      if (error) {
        await admin.auth.admin.updateUserById(targetId, { ban_duration: "876000h" });
        throw error;
      }
    } else if (action === "delete") {
      const { error: banError } = await admin.auth.admin.updateUserById(targetId, { ban_duration: "876000h" });
      if (banError) throw banError;
      const { error } = await admin.from("user_profiles")
        .update({ is_active: false, deleted_at: new Date().toISOString() })
        .eq("user_id", targetId).is("deleted_at", null);
      if (error) {
        await admin.auth.admin.updateUserById(targetId, { ban_duration: "none" });
        throw error;
      }
      await admin.from("queue_members").delete().eq("user_id", targetId);
    } else {
      return reply(400, { error: "Неизвестное действие" });
    }

    await admin.from("employee_audit_log").insert({
      actor_user_id: actor.user_id, target_user_id: targetId, action,
      details: { display_name: target.display_name, role: target.role, by: "admin" },
    });
    return reply(200, { ok: true });
  } catch (error) {
    console.error("manage-accounts error", error);
    return reply(500, { error: error instanceof Error ? error.message : "Внутренняя ошибка сервера" });
  }
});
