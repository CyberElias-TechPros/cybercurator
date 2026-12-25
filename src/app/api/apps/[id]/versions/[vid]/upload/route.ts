import { randomUUID } from "node:crypto";
import { db, now, type AppVersionRow } from "@/lib/db";
import { isAuthed, err } from "@/lib/api-helpers";
import { sync as syncDb } from "@/lib/db-sync";
import { r2CredsFromEnv, presignUrl, headObjectSize, type R2Creds } from "@/lib/r2-sign";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Hard ceiling for a single hosted binary (R2 object; upload is direct). */
const MAX_BINARY_BYTES = 1_500_000_000;
const UPLOAD_URL_TTL_SECONDS = 900;

interface VersionJoin extends AppVersionRow {
  package_name: string;
}

/**
 * POST /api/apps/[id]/versions/[vid]/upload  (admin)
 *
 * Binary intake for store v2 (Model B), two-step because serverless
 * request bodies are capped far below APK sizes:
 *   { action: "begin" }    → presigned PUT URL; the browser uploads the
 *                            file straight to R2 (bucket CORS must allow
 *                            PUT from this origin).
 *   { action: "complete" } → server HEAD-verifies the object, records
 *                            storage_key + true size. The version stays
 *                            `quarantined` until operator approval; only
 *                            approved versions can be downloaded.
 */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string; vid: string }> }
) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const { id: idStr, vid: vidStr } = await ctx.params;
  const appId = parseInt(idStr, 10);
  const vid = parseInt(vidStr, 10);
  if (!appId || !vid) return err(400, "Bad app/version id");

  const d = await db();
  const ver = await d
    .prepare(
      `SELECT v.*, a.package_name FROM app_versions v
       JOIN apps a ON a.id = v.app_id
       WHERE v.id = ? AND v.app_id = ?`
    )
    .get(vid, appId) as VersionJoin | undefined;
  if (!ver) return err(404, "Version not found");
  if (ver.status === "rejected")
    return err(409, "Rejected versions are terminal — register a new version");

  const body = await req.json().catch(() => null);
  const action = String(body?.action ?? "");

  let creds: R2Creds;
  try {
    creds = r2CredsFromEnv();
  } catch (e) {
    return err(503, (e as Error).message);
  }

  if (action === "begin") {
    const key = `apps/${ver.package_name}/${ver.version_code}/${randomUUID()}.apk`;
    const url = presignUrl({
      method: "PUT",
      key,
      expiresSeconds: UPLOAD_URL_TTL_SECONDS,
      creds,
    });
    return NextResponse.json({
      url,
      key,
      method: "PUT",
      expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
      maxBytes: MAX_BINARY_BYTES,
    });
  }

  if (action === "complete") {
    const storageKey = String(body?.storageKey ?? body?.storage_key ?? "").trim();
    const expectedPrefix = `apps/${ver.package_name}/`;
    if (!storageKey.startsWith(expectedPrefix))
      return err(400, "storageKey does not belong to this app");
    const fileName =
      String(body?.fileName ?? body?.file_name ?? "")
        .trim()
        .split(/[\\/]/)
        .pop()
        ?.slice(0, 200) || null;

    let head: { status: number; size: number | null };
    try {
      head = await headObjectSize(storageKey, creds);
    } catch (e) {
      return err(502, `Could not verify uploaded object: ${(e as Error).message}`);
    }
    if (head.status === 404)
      return err(400, "Uploaded object not found — the PUT upload did not complete");
    if (head.status !== 200) return err(502, `R2 HEAD failed: ${head.status}`);

    const declared = parseInt(String(body?.sizeBytes ?? ""), 10);
    const size = head.size ?? (Number.isInteger(declared) ? declared : null);
    if (size == null || size < 1) return err(400, "Could not determine uploaded object size");
    if (size > MAX_BINARY_BYTES)
      return err(413, `Binary too large (${size} bytes, max ${MAX_BINARY_BYTES})`);

    await d.prepare(
      "UPDATE app_versions SET storage_key = ?, file_name = ?, size_bytes = ?, updated_at = ? WHERE id = ?"
    ).run(storageKey, fileName, size, now(), vid);
    await syncDb();
    const row = await d
      .prepare("SELECT * FROM app_versions WHERE id = ?")
      .get(vid) as Record<string, unknown>;
    return NextResponse.json(row);
  }

  return err(400, "action must be 'begin' or 'complete'");
}
