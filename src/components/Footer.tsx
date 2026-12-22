import Link from "next/link";

const COLS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "Explore",
    links: [
      { label: "Latest stories", href: "/" },
      { label: "RSS feed", href: "/feed.xml" },
      { label: "Sitemap", href: "/sitemap.xml" },
      { label: "llms.txt", href: "/llms.txt" },
    ],
  },
  {
    title: "Engine",
    links: [
      { label: "System health", href: "/api/health" },
      { label: "API documentation", href: "/api/openapi" },
      { label: "Admin console", href: "/admin" },
    ],
  },
  {
    title: "How it works",
    links: [
      { label: "Fetch → Extract → Spin → Publish", href: "/#how-it-works" },
      { label: "Source attribution", href: "/#how-it-works" },
    ],
  },
];

export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="mt-16 border-t border-[var(--border)] bg-[var(--surface-2)]">
      <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <p className="font-display text-2xl font-bold uppercase leading-none">
              APK<span className="text-[var(--accent)]">Vault</span>
            </p>
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-[var(--text-dim)]">
              Free Android APKs, mods and games — plus app and gaming stories pulled from
              tracked feeds, rewritten clean, and published with full source credit.
            </p>
            <p className="mono-label mt-4 flex items-center gap-2">
              <span className="pulse-dot" aria-hidden="true" /> Engine operational
            </p>
          </div>
          {COLS.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <p className="mono-label !text-[var(--text)]">{col.title}</p>
              <ul className="mt-3 space-y-2 text-sm">
                {col.links.map((l) => (
                  <li key={l.label}>
                    <Link href={l.href} className="text-[var(--text-dim)] transition hover:text-[var(--accent)]">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
          <p className="mono-label">© 2025–{year} APK Vault · Free Android APKs &amp; Games — credited always</p>
          <p className="mono-label !text-[var(--accent)]">Verified curation pipeline</p>
        </div>
      </div>
    </footer>
  );
}
