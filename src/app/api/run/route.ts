import { NextResponse } from "next/server";
import { db, now, type RunRow } from "@/lib/db";
import { isAuthed, err } from "@/lib/api-helpers";
import { runFeed, runDueFeeds } from "../../../engine/pipeline";

export const dynamic = "force-dynamic";

// POST /api/run  { feedId? }  — run one feed or all due feeds
export async function POST(req: Request) {
  const authed = isAuthed(req);
  const body = await req.json().catch(() => ({}));
  const feedId = body.feedId ? parseInt(String(body.feedId), 10) : null;

  if (feedId && Number.isFinite(feedId)) {
    if (!authed) return err(401, "Auth required for targeted run");
    const summary = await runFeed(feedId);
    if (!summary) return err(404, "Feed not found or inactive");
    return NextResponse.json(summary);
  }

  // "all due" — anyone can trigger this (idempotent), useful for Vercel Cron
  const summaries = await runDueFeeds();
  return NextResponse.json(summaries);
}
