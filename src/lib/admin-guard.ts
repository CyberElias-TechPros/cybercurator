import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { adminToken, ADMIN_COOKIE } from "@/lib/auth-tokens";

export async function isAdmin(): Promise<boolean> {
  const store = await cookies();
  return store.get(ADMIN_COOKIE)?.value === adminToken();
}

export async function requireAdmin() {
  if (!(await isAdmin())) {
    redirect("/admin/login");
  }
}
