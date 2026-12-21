import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isAuthed, err } from "@/lib/api-helpers";

export const dynamic = "force-dynamic";

// GET /api/posts?status=ready|published|failed|fetched|all&limit=50
export async function GET(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const url = new URL(req.url);
  const status = url.searchParams.get("status") ?? "all";
  const limit = Math.min(100, parseInt(url.searchParams.get("limit") ?? "50", 10) || 50);
  const d = db();

  const where = status === "all" ? "1" : "status = ?";
  const params: (string | number)[] = [];
  if (status !== "all") params.push(status);

  const rows = d
    .prepare(
      `SELECT p.*, f.name AS feed_name
       FROM posts p
       LEFT JOIN feeds f ON f.id = p.feed_id
       WHERE ${where}
       ORDER BY p.created_at DESC
       LIMIT ?`
    )
    .all(...params, limit) as unknown as Record<string, unknown>[];

  return NextResponse.json(rows);
}

// POST /api/posts  (admin)  — manually ingest a one-off article by URL.
// Useful for the "I found a good story not in any feed" case.
export async function POST(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const body = await req.json().catch(() => null);
  const sourceUrl = String(body?.url ?? "");
  if (!/^https?:\/\/\S+$/i.test(sourceUrl)) {
    return err(400, "A valid http(s) URL is required");
  }
  try {
    const { ingestOneOff } = await import("@/engine/pipeline");
    const post = await ingestOneOff(sourceUrl, String(body?.category ?? "Manual"));
    return NextResponse.json(post, { status: 201 });
  } catch (e) {
    return err(500, (e as Error).message);
  }
}
