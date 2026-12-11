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

// Platform administrator: manages accounts of every role (password reset, block, permanent delete).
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

    // Свой аккаунт администратора: только имя, почта и пароль (роль, блокировка и удаление — нельзя).
    if (action === "self_get" || action === "self_update") {
      const { data: me, error: meError } = await admin.from("user_profiles")
        .select("user_id,email,display_name").eq("user_id", actor.user_id).maybeSingle();
      if (meError || !me) return reply(404, { error: "Аккаунт не найден" });
      const authEmail = String(callerData.user.email || me.email || "").toLowerCase();
      if (action === "self_get") return reply(200, { me: { display_name: me.display_name, email: authEmail || me.email } });

      const display_name = String(body.display_name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const current = String(body.current_password || "");
      const okMail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
      if (display_name.length < 2 || display_name.length > 100) return reply(400, { error: "Укажите фамилию и имя (2–100 символов)" });
      if (!okMail) return reply(400, { error: "Проверьте электронную почту" });
      if (password && (password.length < 10 || password.length > 128)) return reply(400, { error: "Новый пароль: от 10 до 128 символов" });
      const emailChanged = email !== authEmail;
      if (emailChanged || password) {
        if (!current) return reply(400, { error: "Введите текущий пароль" });
        const check = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
        const { error: pwErr } = await check.auth.signInWithPassword({ email: authEmail, password: current });
        if (pwErr) return reply(400, { error: "Текущий пароль неверный" });
        await check.auth.signOut({ scope: "local" }).catch(() => {}); // только эта проверочная сессия, телефон не разлогинит
        const changes: Record<string, unknown> = {};
        if (emailChanged) { changes.email = email; changes.email_confirm = true; }
        if (password) changes.password = password;
        const { error: authError } = await admin.auth.admin.updateUserById(actor.user_id, changes);
        if (authError) return reply(400, { error: authError.message || "Не удалось изменить учётную запись" });
      }
      const { error: profErr } = await admin.from("user_profiles").update({ display_name, email }).eq("user_id", actor.user_id);
      if (profErr) {
        if (emailChanged) await admin.auth.admin.updateUserById(actor.user_id, { email: authEmail, email_confirm: true });
        throw profErr;
      }
      await admin.from("employee_audit_log").insert({
        actor_user_id: actor.user_id, target_user_id: actor.user_id, action: "update",
        details: { self: true, display_name, email, old_display_name: me.display_name, email_changed: emailChanged, password_changed: Boolean(password), by: "admin" },
      });
      return reply(200, { ok: true });
    }

    const ROLES = ["leader", "manager", "master", "accountant"];
    const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;

    if (action === "create") {
      const display_name = String(body.display_name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const branch_id = Number(body.branch_id);
      const newRole = String(body.role || "");
      if (!ROLES.includes(newRole)) return reply(400, { error: "Выберите роль" });
      if (display_name.length < 2 || display_name.length > 100) return reply(400, { error: "Укажите фамилию и имя (2–100 символов)" });
      if (!emailOk(email)) return reply(400, { error: "Проверьте электронную почту" });
      if (password.length < 10 || password.length > 128) return reply(400, { error: "Временный пароль должен содержать от 10 до 128 символов" });
      if (![1, 2].includes(branch_id)) return reply(400, { error: "Выберите действующий филиал" });
      const { data: dup } = await admin.from("user_profiles").select("user_id")
        .eq("branch_id", branch_id).ilike("display_name", display_name.replace(/[\\%_]/g, "\\$&")).limit(1);
      if (dup && dup.length) return reply(400, { error: "В этом филиале уже есть аккаунт с таким именем" });
      const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (createError || !created.user) return reply(400, { error: createError?.message || "Не удалось создать учётную запись" });
      const { error: profileError } = await admin.from("user_profiles").insert({
        user_id: created.user.id, email, display_name, role: newRole,
        must_change_password: body.must_change_password !== false,
        branch_id, queue_branch_id: branch_id, is_active: true, deleted_at: null,
      });
      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id);
        return reply(500, { error: "Учётная запись создана не полностью: " + profileError.message });
      }
      await admin.from("employee_audit_log").insert({
        actor_user_id: actor.user_id, target_user_id: created.user.id, action: "create",
        details: { email, display_name, branch_id, role: newRole, by: "admin" },
      });
      return reply(200, { ok: true, user_id: created.user.id });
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

    if (action === "update") {
      if (target.deleted_at) return reply(400, { error: "Архивный аккаунт нельзя редактировать. Сначала восстановите его" });
      const display_name = String(body.display_name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const branch_id = Number(body.branch_id);
      const newRole = String(body.role || target.role);
      const password = String(body.password || "");
      if (!ROLES.includes(newRole)) return reply(400, { error: "Выберите роль" });
      if (display_name.length < 2 || display_name.length > 100) return reply(400, { error: "Укажите фамилию и имя (2–100 символов)" });
      if (!emailOk(email)) return reply(400, { error: "Проверьте электронную почту" });
      if (![1, 2].includes(branch_id)) return reply(400, { error: "Выберите действующий филиал" });
      if (password && (password.length < 10 || password.length > 128)) return reply(400, { error: "Пароль должен содержать от 10 до 128 символов" });

      const nameChanged = display_name !== String(target.display_name || "");
      if (nameChanged || branch_id !== Number(target.branch_id)) {
        const { data: sameName, error: sameError } = await admin.from("user_profiles").select("user_id")
          .eq("branch_id", branch_id).ilike("display_name", display_name.replace(/[\\%_]/g, "\\$&"))
          .neq("user_id", targetId).limit(1);
        if (sameError) throw sameError;
        if (sameName && sameName.length) return reply(400, { error: "В этом филиале уже есть аккаунт с таким именем" });
      }
      const emailChanged = email !== String(target.email || "").toLowerCase();
      if (emailChanged || password) {
        const authChanges: Record<string, unknown> = {};
        if (emailChanged) { authChanges.email = email; authChanges.email_confirm = true; }
        if (password) authChanges.password = password;
        const { error: authError } = await admin.auth.admin.updateUserById(targetId, authChanges);
        if (authError) return reply(400, { error: authError.message || "Не удалось изменить учётную запись" });
      }
      let renamed: Record<string, number> | null = null;
      if (nameChanged && target.role === "master") {
        const { data: renameResult, error: renameError } = await admin.rpc("bardahl_rename_master", {
          p_user_id: targetId, p_old: String(target.display_name || ""), p_new: display_name, p_branch: Number(target.branch_id),
        });
        if (renameError) {
          if (emailChanged) await admin.auth.admin.updateUserById(targetId, { email: String(target.email || ""), email_confirm: true });
          throw renameError;
        }
        renamed = renameResult as Record<string, number>;
      }
      const changes: Record<string, unknown> = { display_name, email, branch_id, queue_branch_id: branch_id, role: newRole };
      if (password) changes.must_change_password = body.must_change_password !== false;
      const { error: profileError } = await admin.from("user_profiles").update(changes).eq("user_id", targetId);
      if (profileError) {
        if (nameChanged && target.role === "master") {
          await admin.rpc("bardahl_rename_master", { p_user_id: targetId, p_old: display_name, p_new: String(target.display_name || ""), p_branch: Number(target.branch_id) });
        }
        if (emailChanged) await admin.auth.admin.updateUserById(targetId, { email: String(target.email || ""), email_confirm: true });
        throw profileError;
      }
      if (target.role === "master" && newRole !== "master") await admin.from("queue_members").delete().eq("user_id", targetId);
      await admin.from("employee_audit_log").insert({
        actor_user_id: actor.user_id, target_user_id: targetId, action: "update",
        details: { display_name, email, branch_id, role: newRole, old_role: target.role, password_changed: Boolean(password), by: "admin",
          ...(nameChanged ? { old_display_name: target.display_name, renamed } : {}) },
      });
      return reply(200, { ok: true, renamed });
    }

    if (action === "restore") {
      if (!target.deleted_at) return reply(400, { error: "Аккаунт не в архиве" });
      const { error: unbanError } = await admin.auth.admin.updateUserById(targetId, { ban_duration: "none" });
      if (unbanError) throw unbanError;
      const { error } = await admin.from("user_profiles").update({ is_active: true, deleted_at: null }).eq("user_id", targetId);
      if (error) {
        await admin.auth.admin.updateUserById(targetId, { ban_duration: "876000h" });
        throw error;
      }
      await admin.from("employee_audit_log").insert({
        actor_user_id: actor.user_id, target_user_id: targetId, action: "restore",
        details: { display_name: target.display_name, role: target.role, by: "admin" },
      });
      return reply(200, { ok: true });
    }

    if (action === "reset_password") {
      if (target.deleted_at) return reply(400, { error: "Для архивного аккаунта пароль не сбрасывается" });
      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      const manual = String(body.password || "");
      if (manual && (manual.length < 10 || manual.length > 128)) return reply(400, { error: "Пароль должен содержать от 10 до 128 символов" });
      const password = manual || Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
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

    if (action === "delete") {
      // Полное удаление аккаунта. Заказы, услуги и история очереди остаются: в них хранятся имя мастера и филиал.
      const { data: purged, error: purgeError } = await admin.rpc("bardahl_purge_account", { p_user_id: targetId });
      if (purgeError) throw purgeError;
      await admin.from("employee_audit_log").insert({
        actor_user_id: actor.user_id, target_user_id: targetId, action: "purge",
        details: { display_name: target.display_name, email: target.email, role: target.role, branch_id: target.branch_id, kept: purged, by: "admin" },
      });
      return reply(200, { ok: true, kept: purged });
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
