import { adminToken, ADMIN_COOKIE } from "@/lib/crypto";

export { adminToken, ADMIN_COOKIE };

/**
 * Check admin auth on an incoming request.
 * Accepts EITHER the admin cookie (browser UI) OR a Bearer token equal to
 * ADMIN_TOKEN (external schedulers: Vercel Cron, GitHub Actions, cURL).
 */
export function isAuthed(req: Request): boolean {
  const c = req.headers.get("cookie")?.match(new RegExp(`(?:^|; )${ADMIN_COOKIE}=([^;]*)`))?.[1];
  if (c === adminToken()) return true;
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (bearer && bearer === adminToken()) return true;
  return false;
}

export function ok<T>(data: T) {
  return Response.json(data);
}

export function err(status: number, message: string) {
  return Response.json({ error: message }, { status });
}
