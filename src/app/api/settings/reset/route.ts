import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { isAuthed, err } from "@/lib/api-helpers";
import { sync as syncDb } from "@/lib/db-sync";

export const dynamic = "force-dynamic";

// POST /api/settings/reset — delete ALL stored settings (env/defaults take
// over again). Documented endpoint; POST /api/settings is kept as a legacy
// alias for older clients.
export async function POST(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  await (await db()).exec(`DELETE FROM settings`);
  await syncDb();
  return NextResponse.json({ settings: await getSettings() });
}
