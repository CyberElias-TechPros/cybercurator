import { db, dbBackendInfo } from "@/lib/db";
import { getSettings, AUTO_CHAIN } from "@/lib/settings";
import { ensureDbReady, getDbSyncStatus, getRemoteSnapshotMeta } from "@/lib/db-sync";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Liveness + readiness. The in-process scheduler can ping this every tick
 * (a dead-man's switch); external monitors use it to page on an outage.
 * - Liveness: the process is up and the DB is reachable.
 * - Readiness: settings load, the scheduler is enabled, and there's a
 *   valid provider chain (builtin always counts, so this never blocks).
 */
export async function GET() {
  const t0 = Date.now();
  const out: Record<string, unknown> = {
    ok: false,
    ts: new Date().toISOString(),
    uptime_s: Math.round(process.uptime()),
    version: process.env.npm_package_version ?? "1.0.0",
  };

  try {
    // Serverless cold start: make sure the R2 snapshot restore has run
    // before reporting counts (instrumentation normally beats us to it).
    await ensureDbReady();
    // Readiness: one cheap query that also proves WAL + integrity.
    const feeds = await (await db())
      .prepare("SELECT COUNT(*) AS c FROM feeds WHERE active = 1")
      .get() as { c: number };
    const posts = await (await db())
      .prepare("SELECT COUNT(*) AS c FROM posts WHERE status = 'published'")
      .get() as { c: number };

    const s = await getSettings();
    const chain = s.rewriteProvider === "auto" ? [...AUTO_CHAIN] : [s.rewriteProvider];

    const backend = dbBackendInfo();
    out.db = {
      reachable: true,
      backend: backend.backend,
      d1_requested: backend.d1_requested,
      d1_configured: backend.d1_configured,
      active_feeds: feeds.c,
      published_posts: posts.c,
    };
    out.scheduling = {
      provider: s.rewriteProvider,
      chain,
      auto_publish: s.autoPublish,
      scheduler_disabled: process.env.SCHEDULER_DISABLED === "1",
      cron_secret_set: !!(process.env.CRON_SECRET ?? "").trim(),
    };

    // Persistence visibility: is the R2 snapshot enabled, did the last
    // publish from this instance succeed, and is a snapshot reachable?
    // (snapshot_reachable=false + enabled=true = R2 creds/endpoint broken:
    // data will NOT survive instance churn until fixed.)
    const remote = await getRemoteSnapshotMeta();
    const syncStatus = getDbSyncStatus(); // after meta fetch: picks up its error
    out.db_sync = {
      enabled: syncStatus.enabled,
      last_publish_ok: syncStatus.last_publish_ok,
      last_publish_at: syncStatus.last_publish_at,
      last_publish_error: syncStatus.last_publish_error,
      snapshot_reachable: syncStatus.enabled ? remote.reachable : null,
      snapshot_at: remote.meta?.at ?? null,
      snapshot_bytes: remote.meta?.bytes ?? null,
      snapshot_host: syncStatus.snapshot_host,
      restore_error: syncStatus.restore_error,
      meta_error: syncStatus.meta_error,
    };
    out.ok = true;
    out.ms = Date.now() - t0;
    return NextResponse.json(out);
  } catch (e) {
    console.error("[health] readiness check failed:", (e as Error).message);
    out.error = "unhealthy";
    out.ms = Date.now() - t0;
    return NextResponse.json(out, { status: 503 });
  }
}
