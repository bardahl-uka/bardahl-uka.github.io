// Ежедневная очистка хранилища (раз в сутки, задача pg_cron → public.post_reports_cleanup_call, заголовок x-hook-secret):
//   «post-reports»  — фото фотоотчётов старше 3 дней (записи удаляет сама база);
//   «oil-invoices»  — фото накладных старше 3 месяцев (запись в архиве остаётся, без фото).
// Файлы можно удалить только через Storage API, поэтому это делает функция.
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const JOBS = [
  { bucket: "post-reports", rpc: "post_reports_old_files" },
  { bucket: "oil-invoices", rpc: "oil_invoices_old_files" },
];

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method" });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: cfg } = await db.rpc("push_config");
    if (!cfg || req.headers.get("x-hook-secret") !== cfg.oil_push_hook) return json(403, { error: "forbidden" });
    const removed: Record<string, number> = {};
    for (const job of JOBS) {
      removed[job.bucket] = 0;
      for (let round = 0; round < 20; round++) {
        const { data: names, error } = await db.rpc(job.rpc);
        if (error) throw error;
        const list = ((names || []) as unknown[]).map((x) => typeof x === "string" ? x : String(Object.values(x as Record<string, unknown>)[0]));
        if (!list.length) break;
        for (let i = 0; i < list.length; i += 100) {
          const { error: rmErr } = await db.storage.from(job.bucket).remove(list.slice(i, i + 100));
          if (rmErr) throw rmErr;
          removed[job.bucket] += Math.min(100, list.length - i);
        }
        if (list.length < 1000) break;
      }
    }
    return json(200, { removed });
  } catch (err) {
    console.error("storage-cleanup", err);
    return json(500, { error: String(err) });
  }
});
