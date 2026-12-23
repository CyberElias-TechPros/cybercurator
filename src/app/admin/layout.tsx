import { Header } from "@/components/Header";
import { LogoutButton } from "@/components/LogoutButton";
import Link from "next/link";

export const dynamic = "force-dynamic";

/**
 * Shared admin shell. The auth guard is applied per-page (via requireAdmin
 * in each page) so /admin/login can live in the same tree without a loop.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const links = [
    { href: "/admin", label: "Dashboard" },
    { href: "/admin/providers", label: "AI Providers" },
    { href: "/admin/feeds", label: "Feeds" },
    { href: "/admin/posts", label: "Post Queue" },
    { href: "/admin/errors", label: "Errors" },
    { href: "/admin/apps", label: "Apps" },
    { href: "/admin/settings", label: "Settings" },
  ];

  return (
    <div className="min-h-screen">
      <Header />
      <div className="mx-auto flex max-w-6xl gap-6 px-5 py-8">
        <aside className="w-44 shrink-0">
          <nav className="flex flex-col gap-1 text-sm">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="rounded-lg px-3 py-2 text-[var(--text-dim)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
              >
                {l.label}
              </Link>
            ))}
            <LogoutButton />
          </nav>
        </aside>
        <main id="main-content" className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
