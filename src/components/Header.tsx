import Link from "next/link";

export function Header() {
  return (
    <header className="sticky top-0 z-40 glass rounded-none border-x-0 border-t-0">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
        <Link href="/" className="flex items-center gap-2.5 font-[var(--font-grotesk)] text-lg font-bold tracking-tight">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-[#7c6cff] to-[#c084fc] text-sm text-[#0a0a0f] font-black">
            CC
          </span>
          Cyber<span className="text-[#c084fc]">Curator</span>
        </Link>
        <nav className="flex items-center gap-5 text-sm text-[var(--text-dim)]">
          <Link href="/" className="transition hover:text-[var(--text)]">Stories</Link>
          <Link href="/feed.xml" className="transition hover:text-[var(--text)]">RSS</Link>
          <Link
            href="/admin"
            className="rounded-lg border border-[var(--border)] px-3 py-1.5 transition hover:bg-[var(--surface-2)]"
          >
            Admin
          </Link>
        </nav>
      </div>
    </header>
  );
}
