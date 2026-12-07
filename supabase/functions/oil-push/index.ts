// Push-уведомления раздела «Остаток масла».
// Вызывается триггером БД oil_entries_push (новая запись) с заголовком x-hook-secret.
// Ключи VAPID и секрет хука лежат в Supabase Vault (функция public.push_config, только service_role).
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// Кто видит раздел (как ROLES_SEE / USERS_SEE в js/oil.js).
const ROLES_SEE = ["admin", "accountant"];
const USERS_SEE = ["c251937e-f168-4492-8e2c-124ce4fd10af"]; // Мануйлов Андрей

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function short(n: string) {
  const p = String(n || "").trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[1][0]}.` : String(n || "");
}
function waiting(e: Record<string, unknown>) {
  if (e.kind === "invoice") return !e.read_at;
  if (e.kind === "bottled") return !e.written_off_at;
  return !e.ack_at;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method" });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { data: cfg, error: cfgErr } = await db.rpc("push_config");
    if (cfgErr || !cfg) return json(500, { error: "config" });
    if (req.headers.get("x-hook-secret") !== cfg.oil_push_hook) return json(403, { error: "forbidden" });

    const body = await req.json().catch(() => ({}));
    const id = Number(body.id);
    const { data: e } = await db.from("oil_entries").select("*").eq("id", id).maybeSingle();
    if (!e || e.deleted_at) return json(200, { skipped: "no entry" });

    // Получатели — только те, от кого ждут ответа (и кто видит раздел), кроме автора:
    //   накладная / бочка на розлив → бухгалтер; «Списали» → мастера, руководитель, владелец.
    const forAccountant = e.kind !== "writeoff";
    const { data: people } = await db.from("user_profiles")
      .select("user_id, role").eq("is_active", true).is("deleted_at", null);
    const ids = (people || [])
      .filter((p) => ROLES_SEE.includes(p.role) || USERS_SEE.includes(p.user_id))
      .filter((p) => forAccountant ? p.role === "accountant" : ["master", "leader", "admin"].includes(p.role))
      .map((p) => p.user_id).filter((u) => u !== e.created_by);
    if (!ids.length) return json(200, { sent: 0 });
    const { data: subs } = await db.from("push_subscriptions").select("*").in("user_id", ids);
    if (!subs?.length) return json(200, { sent: 0, reason: "no subscriptions" });

    // Цифра на значке — сколько записей ждут именно эту группу.
    const { data: open } = await db.from("oil_entries")
      .select("kind, read_at, written_off_at, ack_at").is("deleted_at", null)
      .gte("created_at", new Date(Date.now() - 1000 * 60 * 60 * 24 * 120).toISOString());
    const count = (open || []).filter((x) => (forAccountant ? x.kind !== "writeoff" : x.kind === "writeoff") && waiting(x)).length;

    const who = short(e.created_by_name);
    const text = [e.note, e.kind === "bottled" && e.box ? `бокс ${e.box}` : ""].filter(Boolean).join(" · ");
    const title = e.kind === "invoice" ? "📄 Новая накладная" : e.kind === "bottled" ? "🛢 Поставили на розлив" : "✅ Списали";
    const payload = JSON.stringify({
      title, body: text ? `${text} — ${who}` : `От ${who}`, count, tag: `oil-${e.id}`, url: "./?tab=oil",
    });

    webpush.setVapidDetails("mailto:bardahl-uka@users.noreply.github.com", cfg.oil_vapid_public, cfg.oil_vapid_private);
    let sent = 0, removed = 0, failed = 0;
    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, urgency: "high" });
        sent++;
        await db.from("push_subscriptions").update({ last_ok_at: new Date().toISOString() }).eq("id", s.id);
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) { removed++; await db.from("push_subscriptions").delete().eq("id", s.id); }
        else { failed++; console.error("push failed", code, String(err)); }
      }
    }));
    return json(200, { sent, removed, failed, count });
  } catch (err) {
    console.error("oil-push error", err);
    return json(500, { error: String(err) });
  }
});
