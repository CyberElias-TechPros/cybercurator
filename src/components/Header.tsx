import Link from "next/link";
import { ThemeToggle } from "./ThemeToggle";

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

function RssIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M4 4.44v2.83c7.03 0 12.73 5.7 12.73 12.73h2.83c0-8.59-6.97-15.56-15.56-15.56zm0 5.66v2.83c3.9 0 7.07 3.17 7.07 7.07h2.83c0-5.47-4.43-9.9-9.9-9.9zM6.18 15.64a2.18 2.18 0 0 0-2.18 2.18c0 1.2.98 2.18 2.18 2.18 1.21 0 2.18-.98 2.18-2.18 0-1.21-.97-2.18-2.18-2.18z" />
    </svg>
  );
}

/**
 * Editorial masthead: hairline status bar + sticky wordmark bar.
 * Pages pass statusLeft/statusRight for the mono ticker (counts, slugs).
 */
export function Header({
  statusLeft = "Free APKs & games — updated daily",
  statusRight,
}: {
  statusLeft?: string;
  statusRight?: string;
}) {
  return (
    <header>
      {/* Status ticker */}
      <div className="border-b border-[var(--border)]">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-4 py-1.5 sm:px-6 lg:px-8">
          <p className="mono-label flex items-center gap-2 !text-[var(--text)]">
            <span className="pulse-dot" aria-hidden="true" />
            {statusLeft}
          </p>
          {statusRight && <p className="mono-label hidden truncate sm:block">{statusRight}</p>}
        </div>
      </div>

      {/* Wordmark bar */}
      <div className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6 lg:flex-nowrap lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="font-display text-[27px] font-bold uppercase leading-none tracking-[0.01em]">
              APK<span className="text-[var(--accent)]">Vault</span>
            </span>
            <span className="pill pill-mint hidden min-[420px]:inline-flex">Free APKs &amp; Games</span>
          </Link>

          <form
            method="get"
            action="/"
            role="search"
            className="order-3 flex w-full min-w-0 flex-1 items-center overflow-hidden rounded-full border border-[var(--border-strong)] bg-[var(--surface)] focus-within:border-[var(--accent)] lg:order-none lg:mx-6 lg:w-auto lg:max-w-md"
          >
            <input
              type="search"
              name="q"
              placeholder="Search apps, games & stories…"
              aria-label="Search apps, games and stories"
              className="min-w-0 flex-1 bg-transparent px-4 py-2 text-sm outline-none placeholder:text-[var(--text-faint)]"
            />
            <button
              type="submit"
              aria-label="Search"
              className="grid size-9 flex-none place-items-center rounded-full bg-[var(--text)] text-[var(--bg)] m-0.5 transition hover:opacity-85"
            >
              <SearchIcon />
            </button>
          </form>

          <nav className="ml-auto flex items-center gap-2 lg:ml-0" aria-label="Primary">
            <Link href="/category/android-games" className="mono-label hidden !text-[var(--text-dim)] transition hover:!text-[var(--accent)] lg:block">
              Games
            </Link>
            <Link href="/category/android-apps" className="mono-label hidden !text-[var(--text-dim)] transition hover:!text-[var(--accent)] lg:block">
              Apps
            </Link>
            <Link href="/category/game-blog" className="mono-label hidden !text-[var(--text-dim)] transition hover:!text-[var(--accent)] lg:block">
              Blog
            </Link>
            <Link href="/apps" className="mono-label hidden !text-[var(--text-dim)] transition hover:!text-[var(--accent)] lg:block">
              APK Downloads
            </Link>
            <ThemeToggle />
            <Link href="/feed.xml" className="btn btn-outline btn-pill btn-sm hidden md:inline-flex">
              <RssIcon />
              RSS Feed
            </Link>
            <Link href="/admin" className="btn btn-primary btn-pill btn-sm hidden sm:inline-flex">
              Admin
            </Link>
          </nav>
        </div>
      </div>
    </header>
  );
}
