import { NextResponse } from "next/server";
import { db, now, type FeedRow } from "@/lib/db";
import { PROVIDERS } from "@/lib/settings";
import { isAuthed, err } from "@/lib/api-helpers";
import { sync as syncDb } from "@/lib/db-sync";

export const dynamic = "force-dynamic";

// GET /api/feeds  (public: minimal listing for the blog UI)
export async function GET(req: Request) {
  const d = await db();
  const authed = isAuthed(req);
  const rows = await d
    .prepare(
      authed
        ? "SELECT * FROM feeds ORDER BY created_at DESC"
        : "SELECT id, name, category, active FROM feeds WHERE active = 1 ORDER BY created_at DESC"
    )
    .all() as unknown as FeedRow[];
  return NextResponse.json(rows);
}

// POST /api/feeds  (admin)  { url, name?, category?, interval_minutes?, max_items? }
// Accepts both form-encoded (from admin UI) and JSON bodies.
export async function POST(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");

  let url = "", name = "", category = "News", intervalMinutes = 60, maxItems = 5, preferredProvider = "";

  const ctype = req.headers.get("content-type") ?? "";
  if (ctype.includes("application/json")) {
    const body = await req.json().catch(() => null);
    url = String(body?.url ?? "");
    name = String(body?.name ?? "");
    category = String(body?.category ?? "News");
    intervalMinutes = parseInt(String(body?.interval_minutes ?? "60"), 10) || 60;
    maxItems = parseInt(String(body?.max_items ?? "5"), 10) || 5;
    preferredProvider = String(body?.preferred_provider ?? "");
  } else {
    const form = await req.formData().catch(() => new URLSearchParams());
    const g = (k: string) =>
      typeof form === "function" ? (form as unknown as URLSearchParams).get(k)?.toString() ?? "" : form.get(k)?.toString() ?? "";
    url = g("url");
    name = g("name");
    category = g("category") || "News";
    intervalMinutes = parseInt(g("interval_minutes") || "60", 10) || 60;
    maxItems = parseInt(g("max_items") || "5", 10) || 5;
    preferredProvider = g("preferred_provider");
  }

  if (!url || !/^https?:\/\/\S+$/i.test(url)) {
    return err(400, "Feed URL required and must start with http(s)://");
  }
  if (!name) {
    try { name = new URL(url).hostname; } catch { name = "Feed"; }
  }
  intervalMinutes = Math.max(0, Math.min(43_200, intervalMinutes));
  maxItems = Math.max(1, Math.min(25, maxItems));
  // Empty string means "use the global auto chain" — store as NULL.
  // Anything that is not a known provider is also treated as "auto".
  const pp = PROVIDERS.includes(preferredProvider as never) ? preferredProvider : null;

  try {
    const d = await db();
    // created_at is NOT NULL with no default — omitting it made every
    // feed creation fail with a 500 on a fresh install. Read the inserted
    // row back with .get(): .run() discards RETURNING rows.
    const r = await d
      .prepare(
        `INSERT INTO feeds (name, url, category, interval_minutes, max_items, preferred_provider, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(url) DO UPDATE SET
           name = excluded.name,
           category = excluded.category,
           interval_minutes = excluded.interval_minutes,
           max_items = excluded.max_items,
           preferred_provider = excluded.preferred_provider
         RETURNING *`
      )
      .get(name, url, category, intervalMinutes, maxItems, pp, now());
    await syncDb();
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    return err(500, (e as Error).message);
  }
}
