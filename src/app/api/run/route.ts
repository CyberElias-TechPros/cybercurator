import { NextResponse } from "next/server";
import { isAuthed, err, rateLimit } from "@/lib/api-helpers";
import { runFeed, runDueFeeds } from "../../../engine/pipeline";

export const dynamic = "force-dynamic";
// A single run can legitimately take minutes (provider chain + media).
export const maxDuration = 300;

/**
 * Scheduling entry point (POST only, admin-authenticated):
 *  - session cookie or `Authorization: Bearer <ADMIN_TOKEN>` required for
 *    both branches — there is no unauthenticated trigger anymore.
 * External schedulers: the GitHub Actions hourly workflow
 * (.github/workflows/scheduler.yml) POSTs `{}` here with the bearer token;
 * self-hosted setups can use SCHEDULER_MODE=in-process instead.
 *
 * Previously the POST "all due" branch was unauthenticated, so anyone on
 * the internet could force full pipeline runs (LLM quota burn, SSRF surface,
 * snapshot churn) at will.
 */
export async function POST(req: Request) {
  try {
    if (!isAuthed(req)) return err(401, "Authentication required");
    if (!rateLimit(req, "run", 12, 60_000)) return err(429, "Too many runs — slow down");

    const body = await req.json().catch(() => ({}));
    const feedId = body?.feedId ? parseInt(String(body.feedId), 10) : null;

    if (feedId && Number.isFinite(feedId)) {
      const summary = await runFeed(feedId);
      if (!summary) return err(404, "Feed not found, inactive, or already running");
      return NextResponse.json(summary);
    }

    return NextResponse.json(await runDueFeeds());
  } catch (e) {
    // Loud JSON 500s: the scheduler annotation shows this body, so an
    // execution failure is diagnosable without digging through logs.
    console.error("[api/run] unhandled error:", e);
    return err(500, `Run failed: ${(e as Error).message}`);
  }
}
