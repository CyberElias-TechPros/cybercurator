import { NextResponse } from "next/server";
import { runFeed } from "../../../../../engine/pipeline";
import { isAuthed, err } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// POST /api/feeds/[id]/run — run this feed through the pipeline now
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const { id } = await ctx.params;
  const feedId = parseInt(id, 10);
  if (!Number.isFinite(feedId)) return err(400, "Bad feed id");

  let summary: Awaited<ReturnType<typeof runFeed>>;
  try {
    summary = await runFeed(feedId);
  } catch (e) {
    console.error("[api/feeds/run] unhandled error:", e);
    return err(500, `Feed run failed: ${(e as Error).message}`);
  }
  if (!summary) return err(404, "Feed not found, inactive, or already running");
  return NextResponse.json(summary);
}
