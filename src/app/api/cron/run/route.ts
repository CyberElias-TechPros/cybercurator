import { NextResponse } from "next/server";
import { bearerToken, safeEqual, adminToken, err } from "@/lib/api-helpers";
import { runDueFeeds } from "@/engine/pipeline";

export const dynamic = "force-dynamic";
// A single run can legitimately take minutes (provider chain + media).
export const maxDuration = 300;

/**
 * Vercel Cron fallback entry point (see vercel.json — daily, the Hobby
 * plan ceiling). GitHub Actions hourly scheduler remains the primary
 * trigger; this route guarantees the feed engine runs at least daily
 * even if GitHub's schedule service drops runs.
 *
 * Auth: Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` when the
 * CRON_SECRET env var is set. We also accept the ADMIN_TOKEN bearer so
 * the same value can be used for both (set CRON_SECRET = ADMIN_TOKEN in
 * Vercel). No other credentials are accepted — there is intentionally
 * no unauthenticated path, including no cookie session.
 */
async function handle(req: Request) {
  const bearer = bearerToken(req);
  let ok = false;
  try {
    const cronSecret = process.env.CRON_SECRET ?? "";
    ok =
      !!bearer &&
      ((cronSecret !== "" && safeEqual(bearer, cronSecret)) ||
        safeEqual(bearer, adminToken()));
  } catch {
    return err(503, "Server misconfigured (ADMIN_TOKEN/CRON_SECRET)");
  }
  if (!ok) return err(401, "Authentication required");

  let summaries: Awaited<ReturnType<typeof runDueFeeds>>;
  try {
    summaries = await runDueFeeds();
  } catch (e) {
    console.error("[api/cron/run] unhandled error:", e);
    return err(500, `Cron run failed: ${(e as Error).message}`);
  }
  return NextResponse.json({
    ok: true,
    runs: summaries.length,
    summaries: summaries.map((s) => ({
      feedId: s.feedId,
      fetched: s.fetched,
      published: s.published,
      failed: s.failed,
    })),
  });
}

// Vercel Cron issues GET requests; POST kept for manual curl probes.
export async function GET(req: Request) {
  return handle(req);
}

export async function POST(req: Request) {
  return handle(req);
}
