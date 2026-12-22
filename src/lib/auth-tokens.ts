import { ADMIN_COOKIE, verifyAdminSession } from "@/lib/crypto";

export {
  adminToken,
  ADMIN_COOKIE,
  ADMIN_SESSION_TTL_MS,
  createAdminSession,
  verifyAdminSession,
  safeEqual,
  sha256,
} from "@/lib/crypto";

/** Check the admin session cookie on an incoming request (route handlers). */
export function isAuthed(req: Request): boolean {
  const raw = req.headers.get("cookie")?.match(new RegExp(`(?:^|; )${ADMIN_COOKIE}=([^;]*)`))?.[1];
  if (!raw) return false;
  let value: string;
  try {
    value = decodeURIComponent(raw);
  } catch {
    value = raw;
  }
  return verifyAdminSession(value);
}
