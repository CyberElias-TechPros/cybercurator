import { adminToken, ADMIN_COOKIE } from "@/lib/auth-tokens";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// /admin/login — sign-in page. The admin layout redirects unauthenticated
// visitors here, so this page must not run the guard.
export default async function LoginPage() {
  const store = await cookies();
  if (store.get(ADMIN_COOKIE)?.value === adminToken()) {
    redirect("/admin");
  }
  return (
    <div className="grid min-h-[60vh] place-items-center px-5">
      <div className="glass w-full max-w-sm p-8">
        <h1 className="mb-1 font-[var(--font-grotesk)] text-xl font-black">Admin access</h1>
        <p className="mb-5 text-xs text-[var(--text-dim)]">
          Enter your <code className="rounded bg-[var(--surface-2)] px-1.5 py-0.5">ADMIN_TOKEN</code> to sign in.
        </p>
        <ClientLoginForm />
      </div>
    </div>
  );
}

import { ClientLoginForm } from "./client";
