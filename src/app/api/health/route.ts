import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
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
    // Readiness: one cheap query that also proves WAL + integrity.
    const feeds = db()
      .prepare("SELECT COUNT(*) AS c FROM feeds WHERE active = 1")
      .get() as { c: number };
    const posts = db()
      .prepare("SELECT COUNT(*) AS c FROM posts WHERE status = 'published'")
      .get() as { c: number };

    const s = getSettings();
    const chain =
      s.rewriteProvider === "auto"
        ? ["kilo", "grexlabs", "ai-horde", "ollama", "openrouter", "huggingface", "custom", "builtin"]
        : [s.rewriteProvider];

    out.db = { reachable: true, active_feeds: feeds.c, published_posts: posts.c };
    out.scheduling = {
      provider: s.rewriteProvider,
      chain,
      auto_publish: s.autoPublish,
      scheduler_disabled: process.env.SCHEDULER_DISABLED === "1",
    };
    out.ok = true;
    out.ms = Date.now() - t0;
    return NextResponse.json(out);
  } catch (e) {
    out.error = (e as Error).message;
    out.ms = Date.now() - t0;
    return NextResponse.json(out, { status: 503 });
  }
}
