import { adminToken, ADMIN_COOKIE } from "@/lib/crypto";

export { adminToken, ADMIN_COOKIE };

/** Check the admin cookie on an incoming request (route handlers). */
export function isAuthed(req: Request): boolean {
  const c = req.headers.get("cookie")?.match(new RegExp(`(?:^|; )${ADMIN_COOKIE}=([^;]*)`))?.[1];
  return c === adminToken();
}

export function ok<T>(data: T) {
  return Response.json(data);
}

export function err(status: number, message: string) {
  return Response.json({ error: message }, { status });
}
