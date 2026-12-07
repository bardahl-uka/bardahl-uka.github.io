// Фотоотчёт поста: удаление фото старше 3 дней из хранилища «post-reports».
// Вызывается раз в сутки задачей pg_cron (public.post_reports_cleanup_call) с заголовком x-hook-secret.
// Записи старше 3 дней удаляет сама база; здесь — файлы (их можно удалить только через Storage API).
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method" });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: cfg } = await db.rpc("push_config");
    if (!cfg || req.headers.get("x-hook-secret") !== cfg.oil_push_hook) return json(403, { error: "forbidden" });
    let removed = 0;
    for (let round = 0; round < 20; round++) {
      const { data: names, error } = await db.rpc("post_reports_old_files");
      if (error) throw error;
      const list = ((names || []) as unknown[]).map((x) => typeof x === "string" ? x : String(Object.values(x as Record<string, unknown>)[0]));
      if (!list.length) break;
      for (let i = 0; i < list.length; i += 100) {
        const { error: rmErr } = await db.storage.from("post-reports").remove(list.slice(i, i + 100));
        if (rmErr) throw rmErr;
        removed += Math.min(100, list.length - i);
      }
      if (list.length < 1000) break;
    }
    return json(200, { removed });
  } catch (err) {
    console.error("post-reports-cleanup", err);
    return json(500, { error: String(err) });
  }
});
