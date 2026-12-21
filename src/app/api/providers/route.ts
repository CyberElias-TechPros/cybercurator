import { NextResponse } from "next/server";
import { isAuthed, err } from "@/lib/api-helpers";
import { probeProviders } from "@/engine/probe-providers";

export const dynamic = "force-dynamic";

// GET /api/providers — live status of every configured AI gateway.
export async function GET(req: Request) {
  if (!isAuthed(req)) return err(401, "Not authenticated");
  const result = await probeProviders();
  return NextResponse.json(result);
}
