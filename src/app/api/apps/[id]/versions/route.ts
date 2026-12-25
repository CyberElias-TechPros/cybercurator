import { db, now } from "@/lib/db";
import { isAuthed, err } from "@/lib/api-helpers";
import { isValidSha256 } from "@/lib/utils";
import { sync as syncDb } from "@/lib/db-sync";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// POST /api/apps/[id]/versions (admin) — register a version into quarantine.
// Metadata intake only; binaries attach afterwards via the presigned-R2
// upload route ([vid]/upload). Status is always forced to 'quarantined'
// here; only an operator review can approve/reject.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const { id: idStr } = await ctx.params;
  const appId = parseInt(idStr, 10);
  if (!appId) return err(400, "Bad app id");
  const d = await db();
  const app = await d.prepare("SELECT id FROM apps WHERE id = ?").get(appId);
  if (!app) return err(404, "App not found");

  const body = await req.json().catch(() => null);
  const versionCode = parseInt(String(body?.versionCode ?? body?.version_code ?? ""), 10);
  if (!Number.isInteger(versionCode) || versionCode < 1)
    return err(400, "versionCode must be a positive integer");
  const versionName =
    String(body?.versionName ?? body?.version_name ?? "").trim().slice(0, 50) || null;
  const shaRaw = String(body?.sha256 ?? "").trim().toLowerCase();
  if (shaRaw && !isValidSha256(shaRaw)) return err(400, "sha256 must be 64 hex characters");
  const sizeRaw = parseInt(String(body?.sizeBytes ?? body?.size_bytes ?? ""), 10);
  const sizeBytes = Number.isInteger(sizeRaw) && sizeRaw >= 0 ? sizeRaw : null;
  const minRaw = parseInt(String(body?.minSdk ?? body?.min_sdk ?? ""), 10);
  const minSdk = Number.isInteger(minRaw) && minRaw >= 0 ? minRaw : null;
  const sourceRaw = String(body?.sourceUrl ?? body?.source_url ?? "").trim();
  let sourceUrl: string | null = null;
  if (sourceRaw) {
    try {
      const u = new URL(sourceRaw);
      if (u.protocol !== "http:" && u.protocol !== "https:")
        return err(400, "sourceUrl must be http(s)");
      sourceUrl = sourceRaw.slice(0, 1000);
    } catch {
      return err(400, "sourceUrl is not a valid URL");
    }
  }
  const notes = String(body?.notes ?? "").trim().slice(0, 500) || null;
  const ts = now();
  try {
    const info = await d
      .prepare(
        `INSERT INTO app_versions (app_id, version_name, version_code, size_bytes, sha256, min_sdk, status, source_url, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'quarantined', ?, ?, ?, ?)`
      )
      .run(appId, versionName, versionCode, sizeBytes, shaRaw || null, minSdk, sourceUrl, notes, ts, ts);
    await syncDb();
    const row = await d
      .prepare("SELECT * FROM app_versions WHERE id = ?")
      .get(info.lastInsertRowid) as Record<string, unknown>;
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    if (String((e as Error).message).includes("UNIQUE"))
      return err(409, "This version code already exists for the app");
    return err(500, (e as Error).message);
  }
}
