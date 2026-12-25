import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isAuthed, err } from "@/lib/api-helpers";
import { escapeLikePattern } from "@/lib/utils";

export const dynamic = "force-dynamic";

// GET /api/posts?status=ready|published|failed|fetched|all&limit=50&offset=0&feed_id=1&q=keyword
export async function GET(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const url = new URL(req.url);
  const status = url.searchParams.get("status") ?? "all";
  const limit = Math.max(1, Math.min(100, parseInt(url.searchParams.get("limit") ?? "50", 10) || 50));
  const offset = Math.max(0, parseInt(url.searchParams.get("offset") ?? "0", 10) || 0);
  const feedId = url.searchParams.get("feed_id");
  const q = url.searchParams.get("q");
  const d = await db();

  const where: string[] = [];
  const params: (string | number)[] = [];
  if (status !== "all") { where.push("p.status = ?"); params.push(status); }
  if (feedId) { where.push("p.feed_id = ?"); params.push(parseInt(feedId, 10)); }
  if (q) {
    where.push("(p.title LIKE ? ESCAPE '\\' OR p.excerpt_text LIKE ? ESCAPE '\\')");
    const pattern = `%${escapeLikePattern(q)}%`;
    params.push(pattern, pattern);
  }
  const whereSql = where.length ? where.join(" AND ") : "1";

  const rows = await d
    .prepare(
      `SELECT p.*, f.name AS feed_name
       FROM posts p
       LEFT JOIN feeds f ON f.id = p.feed_id
       WHERE ${whereSql}
       ORDER BY p.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as unknown as Record<string, unknown>[];

  return NextResponse.json({ items: rows, next_cursor: rows.length > 0 ? String(offset + limit) : null });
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
