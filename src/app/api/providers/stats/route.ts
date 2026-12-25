import { NextResponse } from "next/server";
import { db, now } from "@/lib/db";
import { isAuthed, err } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

/**
 * GET /api/providers/stats — per-provider success / failure / rate-limit
 * dashboard data. `window` is in minutes (default 60). Returns, for each
 * provider tried in the window: total, ok, errors, success %, and avg latency.
 */
export async function GET(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const url = new URL(req.url);
  // Allow up to 30 days (43_200 minutes) — the UI's "30d" button previously
  // sent 86400 and was silently clamped to 24h while labelled "30d".
  const windowMin = Math.max(1, Math.min(43_200, parseInt(url.searchParams.get("window") ?? "60", 10) || 60));
  const since = now() - windowMin * 60_000;

  const d = await db();
  const rows = await d
    .prepare(
      `SELECT
         provider,
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) AS ok,
         SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) AS errors,
         AVG(CASE WHEN status = 'ok' THEN ms END) AS avg_ms,
         MAX(created_at) AS last_used
       FROM provider_stats
       WHERE created_at >= ?
       GROUP BY provider
       ORDER BY total DESC`
    )
    .all(since) as unknown as {
    provider: string;
    total: number;
    ok: number | null;
    errors: number | null;
    avg_ms: number | null;
    last_used: number | null;
  }[];

  const providers = rows.map((r) => {
    const ok = Number(r.ok ?? 0);
    const errors = Number(r.errors ?? 0);
    const total = Number(r.total ?? 0);
    return {
      provider: r.provider,
      total,
      ok,
      errors,
      successRate: total ? Math.round((ok / total) * 100) : null,
      avgMs: r.avg_ms != null ? Math.round(Number(r.avg_ms)) : null,
      lastUsed: r.last_used,
    };
  });

  // Recent failures, newest first, for the "what's rate-limited now" view.
  const recentFailures = await d
    .prepare(
      `SELECT provider, detail, created_at
       FROM provider_stats
       WHERE status = 'error' AND created_at >= ?
       ORDER BY created_at DESC LIMIT 10`
    )
    .all(since) as unknown as { provider: string; detail: string | null; created_at: number }[];

  return NextResponse.json({
    windowMinutes: windowMin,
    providers,
    recentFailures,
  });
}
