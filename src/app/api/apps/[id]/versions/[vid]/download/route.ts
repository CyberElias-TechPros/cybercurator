import { db, type AppVersionRow } from "@/lib/db";
import { err } from "@/lib/api-helpers";
import { r2CredsFromEnv, presignUrl, type R2Creds } from "@/lib/r2-sign";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const DOWNLOAD_URL_TTL_SECONDS = 300;

/**
 * GET /api/apps/[id]/versions/[vid]/download  (public)
 *
 * Serves a hosted binary ONLY for operator-approved versions with an
 * attached storage object. Redirects to a short-lived presigned GET
 * URL so bytes never flow through the function. Quarantined/rejected
 * or binary-less versions 404 — quarantine is enforced here, not just
 * hidden in the UI.
 */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string; vid: string }> }
) {
  const { id: idStr, vid: vidStr } = await ctx.params;
  const appId = parseInt(idStr, 10);
  const vid = parseInt(vidStr, 10);
  if (!appId || !vid) return err(400, "Bad app/version id");

  const ver = await (await db())
    .prepare("SELECT * FROM app_versions WHERE id = ? AND app_id = ?")
    .get(vid, appId) as AppVersionRow | undefined;
  if (!ver || ver.status !== "approved" || !ver.storage_key)
    return err(404, "No downloadable binary for this version");

  let creds: R2Creds;
  try {
    creds = r2CredsFromEnv();
  } catch (e) {
    return err(503, (e as Error).message);
  }
  const url = presignUrl({
    method: "GET",
    key: ver.storage_key,
    expiresSeconds: DOWNLOAD_URL_TTL_SECONDS,
    creds,
  });
  return NextResponse.redirect(url, { status: 302 });
}
