import { db, now } from "@/lib/db";
import { isAuthed, err } from "@/lib/api-helpers";
import { isValidPackageName } from "@/lib/utils";
import { sync as syncDb } from "@/lib/db-sync";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// GET /api/apps (admin) — catalogue registry with versions.
// (Public catalogue lives at /apps; the doc-27 legal gate was waived by
// the owner on 2026-12-23 — see docs/skills/27-store-v2-gate.md §6.)
export async function GET(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const d = await db();
  const apps = await d
    .prepare("SELECT * FROM apps ORDER BY title ASC")
    .all() as unknown as Record<string, unknown>[];
  const versions = await d
    .prepare("SELECT * FROM app_versions ORDER BY version_code DESC")
    .all() as unknown as Record<string, unknown>[];
  const byApp = new Map<number, Record<string, unknown>[]>();
  for (const v of versions) {
    const appId = v.app_id as number;
    const list = byApp.get(appId) ?? [];
    list.push(v);
    byApp.set(appId, list);
  }
  return NextResponse.json({
    apps: apps.map((a) => ({ ...a, versions: byApp.get(a.id as number) ?? [] })),
  });
}

// POST /api/apps (admin) — register an app in the catalogue registry.
export async function POST(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const body = await req.json().catch(() => null);
  const packageName = String(body?.packageName ?? body?.package_name ?? "")
    .trim()
    .toLowerCase();
  const title = String(body?.title ?? "").trim();
  if (!isValidPackageName(packageName))
    return err(400, "Invalid package name (expected e.g. com.example.app)");
  if (!title || title.length > 200) return err(400, "Title is required (max 200 chars)");
  const developer = String(body?.developer ?? "").trim().slice(0, 120) || null;
  const category = String(body?.category ?? "").trim().slice(0, 60) || null;
  const summary = String(body?.summary ?? "").trim().slice(0, 500) || null;
  const d = await db();
  const ts = now();
  try {
    const info = await d
      .prepare(
        "INSERT INTO apps (package_name, title, developer, category, summary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .run(packageName, title, developer, category, summary, ts, ts);
    await syncDb();
    const row = await d
      .prepare("SELECT * FROM apps WHERE id = ?")
      .get(info.lastInsertRowid) as Record<string, unknown>;
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    if (String((e as Error).message).includes("UNIQUE"))
      return err(409, "An app with this package name already exists");
    return err(500, (e as Error).message);
  }
}
