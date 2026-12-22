import { NextResponse } from "next/server";
import { isAuthed, err, rateLimit, safeEqual } from "@/lib/api-helpers";
import { runFeed, runDueFeeds } from "../../../engine/pipeline";

export const dynamic = "force-dynamic";
// A single run can legitimately take minutes (provider chain + media).
export const maxDuration = 300;

/**
 * Scheduling entry point. Three caller classes:
 *  - admin (session cookie or Bearer ADMIN_TOKEN) — may run one feed or all due
 *  - Vercel Cron — GET with `Authorization: Bearer $CRON_SECRET`
 *  - GitHub Actions — POST with Bearer ADMIN_TOKEN (see scheduler.yml)
 *
 * Previously the POST "all due" branch was unauthenticated, so anyone on
 * the internet could force full pipeline runs (LLM quota burn, SSRF surface,
 * snapshot churn) at will. It is now authenticated like everything else.
 */
function isCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (bearer && safeEqual(bearer, secret)) return true;
  const header = req.headers.get("x-cron-secret");
  return !!header && safeEqual(header, secret);
}

async function runAllDue(req: Request) {
  if (!isAuthed(req) && !isCron(req)) return err(401, "Authentication required");
  if (!rateLimit(req, "run-all", 12, 60_000)) return err(429, "Too many runs — slow down");
  return NextResponse.json(await runDueFeeds());
}

// GET /api/run — Vercel Cron (vercel.json) hits this with CRON_SECRET.
export async function GET(req: Request) {
  return runAllDue(req);
}

// POST /api/run  { feedId? } — run one feed (admin) or all due feeds.
export async function POST(req: Request) {
  const authed = isAuthed(req);
  const body = await req.json().catch(() => ({}));
  const feedId = body?.feedId ? parseInt(String(body.feedId), 10) : null;

  if (feedId && Number.isFinite(feedId)) {
    if (!authed) return err(401, "Auth required for targeted run");
    if (!rateLimit(req, "run-one", 12, 60_000)) return err(429, "Too many runs — slow down");
    const summary = await runFeed(feedId);
    if (!summary) return err(404, "Feed not found, inactive, or already running");
    return NextResponse.json(summary);
  }

  return runAllDue(req);
}
