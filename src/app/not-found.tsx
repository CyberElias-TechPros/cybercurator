import Link from "next/link";

export default function NotFound() {
  return (
    <div className="grid min-h-[70vh] place-items-center px-5">
      <div className="text-center">
        <p className="mb-2 text-6xl font-[var(--font-grotesk)] font-black text-[var(--accent)]">404</p>
        <h1 className="text-xl font-semibold">That story isn’t here</h1>
        <p className="mt-2 max-w-sm text-sm text-[var(--text-dim)]">
          The page you’re looking for was moved, unpublished, or never existed.
        </p>
        <div className="mt-6 flex gap-3 justify-center">
          <Link
            href="/"
            className="rounded-lg bg-gradient-to-r from-[#7c6cff] to-[#c084fc] px-4 py-2 text-sm font-semibold text-[#0a0a0f] transition hover:opacity-90"
          >
            Back to the front page
          </Link>
          <Link
            href="/feed.xml"
            className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm text-[var(--text-dim)] transition hover:border-[var(--accent)]"
          >
            RSS feed
          </Link>
        </div>
      </div>
    </div>
  );
}
