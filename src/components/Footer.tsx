import Link from "next/link";

const COLS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "Explore",
    links: [
      { label: "Android Games", href: "/category/android-games" },
      { label: "Android Apps", href: "/category/android-apps" },
      { label: "Game Blog", href: "/category/game-blog" },
      { label: "APK downloads", href: "/apps" },
      { label: "Latest stories", href: "/" },
      { label: "RSS feed", href: "/feed.xml" },
      { label: "Sitemap", href: "/sitemap.xml" },
      { label: "llms.txt", href: "/llms.txt" },
    ],
  },
  {
    title: "APK Vault",
    links: [
      { label: "System health", href: "/api/health" },
      { label: "API documentation", href: "/api/openapi" },
      { label: "Admin console", href: "/admin" },
    ],
  },
  {
    title: "About",
    links: [
      { label: "Why APK Vault", href: "/#why-apk-vault" },
      { label: "Privacy policy", href: "/privacy" },
      { label: "Terms of use", href: "/terms" },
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
              Free Android APKs, mods and games — plus the latest app and gaming stories,
              published daily with full source credit.
            </p>
            <p className="mono-label mt-4 flex items-center gap-2">
              <span className="pulse-dot" aria-hidden="true" /> Updated daily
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
          <p className="mono-label !text-[var(--accent)]">Free to read · Credited always</p>
        </div>
      </div>
    </footer>
  );
}
