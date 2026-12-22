import { db, type PostRow } from "@/lib/db";
import { PostCard } from "@/components/PostCard";
import Link from "next/link";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 9;

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; category?: string }>;
}) {
  const { q, page: pageParam } = await searchParams;
  const page = Math.max(1, parseInt(pageParam ?? "1", 10) || 1);

  const d = db();

  // Build the query: optional full-text-ish search over title/excerpt, optional
  // category filter, then paginate.
  const where: string[] = ["status = 'published'"];
  const params: (string | number)[] = [];
  if (q && q.trim()) {
    where.push("(title LIKE ? OR excerpt_text LIKE ?)");
    const like = `%${q.trim()}%`;
    params.push(like, like);
  }
  const offset = (page - 1) * PAGE_SIZE;
  params.push(PAGE_SIZE, offset);

  const published = d
    .prepare(
      `SELECT * FROM posts
       WHERE ${where.join(" AND ")}
       ORDER BY published_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params) as unknown as PostRow[];

  const total = (
    d
      .prepare(`SELECT COUNT(*) AS c FROM posts WHERE ${where.join(" AND ")}`)
      .get(...params.slice(0, params.length - 2)) as { c: number }
  ).c;

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const categories = [
    ...new Set(
      (d
        .prepare("SELECT DISTINCT category FROM posts WHERE status = 'published' AND category IS NOT NULL")
        .all() as { category: string }[]).map((r) => r.category)
    ),
  ];

  const [featured, ...rest] = published;
  const isFiltered = !!q || page > 1;

  return (
    <>
      {!isFiltered && (
        <section className="hero-gradient">
          <div className="mx-auto max-w-5xl px-5 pb-10 pt-16 text-center">
            <p className="mb-3 text-sm font-medium tracking-widest text-[var(--accent-2)] uppercase">
              Curation engine · live
            </p>
            <h1 className="font-[var(--font-grotesk)] text-4xl font-black tracking-tight sm:text-5xl">
              The freshest stories,
              <br />
              <span className="bg-gradient-to-r from-[#7c6cff] to-[#c084fc] bg-clip-text text-transparent">
                rewritten for you
              </span>
            </h1>
            <p className="mx-auto mt-4 max-w-lg text-[var(--text-dim)]">
              Pulled from the feeds, spun by AI, and served fresh.
            </p>
          </div>
        </section>
      )}

      {/* Search */}
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 pb-5">
        <form method="get" className="flex gap-2">
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search stories…"
            className="w-56 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            className="rounded-lg bg-gradient-to-r from-[#7c6cff] to-[#c084fc] px-3 py-2 text-sm font-semibold text-[#0a0a0f] transition hover:opacity-90"
          >
            Search
          </button>
        </form>
        {categories.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/"
              className="rounded-full border border-[var(--border)] px-3 py-1 text-xs text-[var(--text-dim)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"
            >
              All
            </Link>
            {categories.map((c) => (
              <Link
                key={c}
                href={`/category/${encodeURIComponent(c.toLowerCase().replace(/\s+/g, "-"))}`}
                className="rounded-full border border-[var(--border)] px-3 py-1 text-xs text-[var(--text-dim)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"
              >
                {c}
              </Link>
            ))}
          </div>
        )}
      </div>

      <main className="mx-auto max-w-5xl px-5 pb-12">
        {published.length === 0 ? (
          <div className="glass p-12 text-center">
            <p className="text-lg font-semibold">
              {q ? `No results for “${q}”` : "No stories yet"}
            </p>
            <p className="mt-1 text-sm text-[var(--text-dim)]">
              {q
                ? "Try a different term or browse a category."
                : "Add a feed in admin, then run the curation engine."}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {featured && !isFiltered && <PostCard post={featured} featured />}
              {rest.map((p) => (
                <PostCard key={p.id} post={p} />
              ))}
            </div>

            {totalPages > 1 && (
              <nav aria-label="Pagination" className="mt-10 flex items-center justify-center gap-2 text-sm">
                {page > 1 ? (
                  <Link
                    href={`/?q=${encodeURIComponent(q ?? "")}&page=${page - 1}`}
                    className="rounded border border-[var(--border)] px-3 py-1.5 hover:border-[var(--accent)]"
                  >
                    ← Newer
                  </Link>
                ) : (
                  <span className="rounded border border-[var(--border)] px-3 py-1.5 opacity-30">← Newer</span>
                )}
                <span className="text-[var(--text-dim)]">
                  Page {page} of {totalPages}
                </span>
                {page < totalPages ? (
                  <Link
                    href={`/?q=${encodeURIComponent(q ?? "")}&page=${page + 1}`}
                    className="rounded border border-[var(--border)] px-3 py-1.5 hover:border-[var(--accent)]"
                  >
                    Older →
                  </Link>
                ) : (
                  <span className="rounded border border-[var(--border)] px-3 py-1.5 opacity-30">Older →</span>
                )}
              </nav>
            )}
          </>
        )}
      </main>

      <footer className="border-t border-[var(--border)] py-8 text-center text-xs text-[var(--text-dim)]">
        Curated by CyberCurator ·{" "}
        <Link href="/feed.xml" className="underline">
          RSS
        </Link>{" "}
        · <Link href="/sitemap.xml" className="underline">sitemap</Link> ·{" "}
        <Link href="/admin" className="underline">admin</Link>
      </footer>
    </>
  );
}
