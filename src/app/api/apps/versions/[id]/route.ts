import { db, now } from "@/lib/db";
import { isAuthed, err } from "@/lib/api-helpers";
import { sync as syncDb } from "@/lib/db-sync";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// PATCH /api/apps/versions/[id] (admin) { status: "approved" | "rejected" }
// Only quarantined versions can be reviewed. Approval is the publish
// switch: approved versions appear in the public catalogue, and those
// with an attached binary become downloadable.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const { id: idStr } = await ctx.params;
  const id = parseInt(idStr, 10);
  if (!id) return err(400, "Bad version id");
  const body = await req.json().catch(() => null);
  const status = String(body?.status ?? "");
  if (status !== "approved" && status !== "rejected")
    return err(400, "status must be 'approved' or 'rejected'");
  const d = await db();
  const ver = await d.prepare("SELECT * FROM app_versions WHERE id = ?").get(id) as
    | { status: string }
    | undefined;
  if (!ver) return err(404, "Version not found");
  if (ver.status !== "quarantined")
    return err(409, `Version is already ${ver.status}; only quarantined versions can be reviewed`);
  await d.prepare("UPDATE app_versions SET status = ?, updated_at = ? WHERE id = ?").run(status, now(), id);
  await syncDb();
  const row = await d.prepare("SELECT * FROM app_versions WHERE id = ?").get(id) as Record<
    string,
    unknown
  >;
  return NextResponse.json(row);
}
