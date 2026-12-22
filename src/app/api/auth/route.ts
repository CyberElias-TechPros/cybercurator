import { ADMIN_COOKIE, ADMIN_SESSION_TTL_MS, createAdminSession, safeEqual } from "@/lib/crypto";
import { adminToken } from "@/lib/auth-tokens";
import { err, isAuthed, rateLimit } from "@/lib/api-helpers";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// POST /api/auth  { token } — exchange ADMIN_TOKEN for a signed, expiring
// session cookie. The raw token is never stored in the cookie, so rotating
// ADMIN_TOKEN invalidates every outstanding session.
export async function POST(req: Request) {
  if (!rateLimit(req, "auth", 10, 60_000)) {
    return err(429, "Too many attempts — wait a minute and retry");
  }
  const body = await req.json().catch(() => ({}));
  const token: string = typeof body?.token === "string" ? body.token : "";

  let expected: string;
  try {
    expected = adminToken();
  } catch {
    return err(503, "Server has no ADMIN_TOKEN configured");
  }
  if (!token || !safeEqual(token, expected)) {
    return NextResponse.json({ error: "Invalid token" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, createAdminSession(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(ADMIN_SESSION_TTL_MS / 1000),
  });
  return res;
}

// DELETE /api/auth — logout. Accepts a valid session cookie (the browser
// case the LogoutButton uses) or a Bearer ADMIN_TOKEN.
export async function DELETE(req: Request) {
  if (!isAuthed(req)) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
