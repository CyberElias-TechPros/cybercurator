import { db, type PostRow } from "@/lib/db";
import { escapeLikePattern } from "@/lib/utils";
import { PostCard } from "@/components/PostCard";
import {
  VERTICALS,
  verticalCounts,
  verticalNames,
  type VerticalId,
} from "@/lib/categories";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import Link from "next/link";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 9;

const BENEFITS = [
  { no: "01", title: "Fresh every day", text: "New app and game coverage lands daily — releases, updates, and the mod picks people actually search for." },
  { no: "02", title: "Credited sources", text: "Every story links back to its original publisher. Read fast here, or follow the trail to the source." },
  { no: "03", title: "Fast on any phone", text: "Lightweight, bloat-free pages in light or dark mode, made to load quickly on any connection." },
  { no: "04", title: "Free, always", text: "Free to read, forever. Take the RSS feed with you and never miss a drop." },
];

function fmtBytes(bytes: number | null): string {
  if (bytes == null) return "—";
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; category?: string; sort?: string; provider?: string }>;
}) {
  const { q, page: pageParam, category, sort, provider } = await searchParams;
  const page = Math.max(1, parseInt(pageParam ?? "1", 10) || 1);
  const sortAsc = sort === "oldest";
  const sortPopular = sort === "popular";

  const d = await db();

  const where: string[] = ["status = 'published'"];
  const params: (string | number)[] = [];
  if (q && q.trim()) {
    where.push("(title LIKE ? ESCAPE '\\' OR excerpt_text LIKE ? ESCAPE '\\')");
    const like = `%${escapeLikePattern(q.trim())}%`;
    params.push(like, like);
  }
  if (category) { where.push("category = ?"); params.push(category); }
  if (provider) { where.push("llm_provider = ?"); params.push(provider); }
  const whereSql = where.join(" AND ");

  const total = (
    await d.prepare(`SELECT COUNT(*) AS c FROM posts WHERE ${whereSql}`).get(...params) as { c: number }
  ).c;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * PAGE_SIZE;

  const published = await d
    .prepare(
      `SELECT * FROM posts WHERE ${whereSql}
       ORDER BY ${sortPopular ? "view_count DESC, published_at DESC" : `published_at ${sortAsc ? "ASC" : "DESC"}` }
       LIMIT ? OFFSET ?`
    )
    .all(...params, PAGE_SIZE, offset) as unknown as PostRow[];

  const categoryRows = await d
    .prepare(
      `SELECT category, COUNT(*) AS c FROM posts
       WHERE status = 'published' AND category IS NOT NULL AND category != ''
       GROUP BY category ORDER BY c DESC, category ASC`
    )
    .all() as unknown as { category: string; c: number }[];
  const grandTotal = (
    await d.prepare("SELECT COUNT(*) AS c FROM posts WHERE status = 'published'").get() as { c: number }
  ).c;
  const feedsTracked = (
    await d.prepare("SELECT COUNT(*) AS c FROM feeds WHERE active = 1").get() as { c: number }
  ).c;

  const mostRead = await d
    .prepare(
      `SELECT published_slug, title, view_count FROM posts
       WHERE status = 'published' AND published_slug IS NOT NULL AND view_count > 0
       ORDER BY view_count DESC, published_at DESC LIMIT 5`
    )
    .all() as unknown as { published_slug: string; title: string; view_count: number }[];

  // Catalogue strip (store v2 phase 2): latest operator-approved apps
  // that carry a hosted binary, newest version uploads first.
  const catalogueStrip = await d
    .prepare(
      `SELECT a.id AS app_id, a.package_name, a.title, a.developer, a.category,
              v.id AS vid, v.version_name, v.version_code, v.size_bytes, v.storage_key
       FROM apps a
       JOIN app_versions v ON v.id = (
         SELECT id FROM app_versions
         WHERE app_id = a.id AND status = 'approved'
         ORDER BY version_code DESC LIMIT 1
       )
       WHERE v.storage_key IS NOT NULL
       ORDER BY v.created_at DESC LIMIT 6`
    )
    .all() as unknown as {
      app_id: number;
      package_name: string;
      title: string;
      developer: string | null;
      category: string | null;
      vid: number;
      version_name: string | null;
      version_code: number;
      size_bytes: number | null;
      storage_key: string | null;
    }[];

  const isFiltered = !!(q?.trim() || category || provider) || sortAsc || safePage > 1;
  const [featured, ...rest] = published;
  const showFeatured = !!featured && !isFiltered;

  // Vertical tailoring (games / apps / blog): counts come from the
  // taxonomy rows above; per-vertical latest posts are fetched only
  // on the unfiltered home view.
  const vCounts = verticalCounts(categoryRows);
  const verticalPosts = new Map<VerticalId, PostRow[]>();
  if (!isFiltered) {
    for (const v of VERTICALS) {
      const names = verticalNames(categoryRows, v.id);
      if (names.length === 0) continue;
      const ph = names.map(() => "?").join(",");
      verticalPosts.set(
        v.id,
        await d
          .prepare(
            `SELECT * FROM posts WHERE status = 'published' AND category IN (${ph})
             ORDER BY published_at DESC LIMIT 4`
          )
          .all(...names) as unknown as PostRow[]
      );
    }
  }

  const pageHref = (n: number) => {
    const sp = new URLSearchParams();
    if (q?.trim()) sp.set("q", q.trim());
    if (category) sp.set("category", category);
    if (provider) sp.set("provider", provider);
    if (sortAsc) sp.set("sort", "oldest");
    sp.set("page", String(n));
    return `/?${sp.toString()}`;
  };
  const selectCls = "field rounded-full py-2 text-[13px]";
  const labelCls = "mono-label mb-1.5 block";

  return (
    <>
      <Header
        statusRight={`${grandTotal.toLocaleString()} stories published · ${feedsTracked} feeds tracked`}
      />

      {!isFiltered ? (
        <section className="hero-grid border-b border-[var(--border)]">
          <div className="mx-auto max-w-[1280px] px-4 pb-10 pt-12 text-center sm:px-6 sm:pt-16 lg:px-8">
            <p className="pill pill-mint mx-auto">Updated daily</p>
            <h1 className="font-display mx-auto mt-5 max-w-3xl text-[clamp(2.6rem,7.5vw,4.6rem)] font-bold uppercase leading-[0.95] tracking-[0.005em]">
              Free APKs &amp; games, fresh every day
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-[var(--text-dim)]">
              The latest apps, games, updates and mod picks — published daily with full
              source credit and zero filler.
            </p>

            {/* Resolver-style search card */}
            <form
              method="get"
              action="/"
              className="glass mx-auto mt-8 max-w-3xl p-5 text-left sm:p-6"
            >
              <label htmlFor="hero-q" className="mono-label block !text-[var(--text)]">
                Search the archive
              </label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  id="hero-q"
                  type="search"
                  name="q"
                  defaultValue={q ?? ""}
                  placeholder="Story titles, topics, sources…"
                  className="field min-w-0 flex-1 !rounded-full"
                />
                <button type="submit" className="btn btn-primary btn-pill flex-none">
                  Find stories
                </button>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="hero-category" className={labelCls}>Category</label>
                  <select id="hero-category" name="category" defaultValue={category ?? ""} className={selectCls}>
                    <option value="">All categories</option>
                    {categoryRows.map((r) => (
                      <option key={r.category} value={r.category}>
                        {r.category} ({r.c.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="hero-sort" className={labelCls}>Sort by</label>
                  <select id="hero-sort" name="sort" defaultValue={sortPopular ? "popular" : sortAsc ? "oldest" : "newest"} className={selectCls}>
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                    <option value="popular">Most read</option>
                  </select>
                </div>
              </div>

              {showFeatured && featured && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                  <div className="min-w-0">
                    <p className="mono-label flex flex-wrap items-center gap-2">
                      <span className="pill pill-mint">Latest</span>
                      {featured.published_at && (
                        <span>
                          Published{" "}
                          {new Date(featured.published_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                          {featured.read_minutes ? ` · ${featured.read_minutes} MIN` : ""}
                        </span>
                      )}
                    </p>
                    <p className="mt-1 truncate font-semibold">{featured.title}</p>
                  </div>
                  <Link href={`/post/${featured.published_slug ?? featured.id}`} className="btn btn-primary btn-pill btn-sm flex-none">
                    Read now
                  </Link>
                </div>
              )}
            </form>
          </div>
        </section>
      ) : (
        <section className="border-b border-[var(--border)]">
          <div className="mx-auto max-w-[1280px] px-4 pb-8 pt-10 sm:px-6 lg:px-8">
            <p className="eyebrow">{total.toLocaleString()} result{total === 1 ? "" : "s"}</p>
            <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
              <h1 className="font-display max-w-2xl text-[clamp(1.9rem,5vw,3rem)] font-bold uppercase leading-[1.02]">
                {q?.trim() ? <>Results for “{q.trim()}”</> : category ?? "Filtered stories"}
              </h1>
              <Link href="/" className="btn btn-outline btn-pill btn-sm">Clear filters</Link>
            </div>
            <form method="get" action="/" className="mt-5 flex max-w-xl gap-2">
              <input
                type="search"
                name="q"
                defaultValue={q ?? ""}
                placeholder="Search stories…"
                aria-label="Search stories"
                className="field min-w-0 flex-1 !rounded-full"
              />
              {category && <input type="hidden" name="category" value={category} />}
              
              {sortAsc && <input type="hidden" name="sort" value="oldest" />}
              <button type="submit" className="btn btn-primary btn-pill flex-none">Search</button>
            </form>
          </div>
        </section>
      )}

      {!isFiltered && (
        <section aria-label="Browse by vertical" className="border-b border-[var(--border)]">
          <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="eyebrow">Browse the vault</p>
                <h2 className="font-display mt-1 text-[clamp(1.6rem,3.5vw,2.3rem)] font-bold uppercase leading-none">
                  Games &amp; apps, covered daily
                </h2>
              </div>
              <p className="mono-label">
                {grandTotal.toLocaleString()} stories · {feedsTracked} feeds tracked
              </p>
            </div>
            <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
              {VERTICALS.map((v) => (
                <Link key={v.id} href={`/category/${v.slug}`} className="glass card-hover group block p-5">
                  <p className="eyebrow">{v.tagline}</p>
                  <h3 className="font-display mt-2 text-2xl font-bold uppercase leading-none transition group-hover:text-[var(--accent)]">
                    {v.name}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-dim)]">{v.description}</p>
                  <p className="mono-label mt-4">
                    {vCounts[v.id].toLocaleString()} {vCounts[v.id] === 1 ? "story" : "stories"} →
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <main id="main-content" className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_330px]">
          {/* Main column */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--border)] pb-3">
              <div>
                <p className="eyebrow">Section 01 — Latest</p>
                <h2 className="font-display mt-1 text-[clamp(1.6rem,3.5vw,2.3rem)] font-bold uppercase leading-none">
                  {isFiltered ? "Matching stories" : "Fresh drops"}
                </h2>
              </div>
              <p className="mono-label">
                Showing {(safePage - 1) * PAGE_SIZE + (published.length ? 1 : 0)}–{(safePage - 1) * PAGE_SIZE + published.length} of {total.toLocaleString()}
              </p>
            </div>

            {published.length === 0 ? (
              <div className="glass mt-6 p-10 text-center sm:p-14">
                <p className="font-display text-3xl font-bold uppercase">Nothing here yet</p>
                <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--text-dim)]">
                  {isFiltered
                    ? "No published stories match those filters. Try a different term or clear the filters."
                    : "Nothing here yet — fresh coverage lands daily. Check back soon."}
                </p>
                {isFiltered && (
                  <Link href="/" className="btn btn-primary btn-pill btn-sm mt-5">Clear filters</Link>
                )}
              </div>
            ) : (
              <>
                <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                  {showFeatured && featured && <PostCard post={featured} featured />}
                  {(showFeatured ? rest : published).map((p) => (
                    <PostCard key={p.id} post={p} />
                  ))}
                </div>

                {totalPages > 1 && (
                  <nav aria-label="Pagination" className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
                    <p className="mono-label">
                      Page {safePage} of {totalPages}
                    </p>
                    <div className="flex items-center gap-1.5">
                      {safePage > 1 ? (
                        <Link href={pageHref(safePage - 1)} className="btn btn-outline btn-pill btn-sm">← Newer</Link>
                      ) : (
                        <span className="btn btn-outline btn-pill btn-sm opacity-35" aria-disabled="true">← Newer</span>
                      )}
                      {Array.from({ length: totalPages }, (_, i) => i + 1)
                        .filter((n) => n === 1 || n === totalPages || Math.abs(n - safePage) <= 1)
                        .reduce<(number | "…")[]>((acc, n, idx, arr) => {
                          if (idx > 0 && n - (arr[idx - 1] as number) > 1) acc.push("…");
                          acc.push(n);
                          return acc;
                        }, [])
                        .map((n, i) =>
                          n === "…" ? (
                            <span key={`gap-${i}`} className="px-1 text-[var(--text-faint)]">…</span>
                          ) : n === safePage ? (
                            <span key={n} className="btn btn-ink btn-pill btn-sm" aria-current="page">{n}</span>
                          ) : (
                            <Link key={n} href={pageHref(n)} className="btn btn-outline btn-pill btn-sm">{n}</Link>
                          )
                        )}
                      {safePage < totalPages ? (
                        <Link href={pageHref(safePage + 1)} className="btn btn-outline btn-pill btn-sm">Older →</Link>
                      ) : (
                        <span className="btn btn-outline btn-pill btn-sm opacity-35" aria-disabled="true">Older →</span>
                      )}
                    </div>
                  </nav>
                )}
              </>
            )}

            {!isFiltered &&
              VERTICALS.map((v) => {
                const posts = verticalPosts.get(v.id) ?? [];
                if (posts.length === 0) return null;
                return (
                  <section key={v.id} className="mt-14" aria-label={`Latest in ${v.name}`}>
                    <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--border)] pb-3">
                      <div>
                        <p className="eyebrow">
                          {v.id === "blog" ? "From the game blog" : v.id === "games" ? "Android games" : "Android apps"}
                        </p>
                        <h2 className="font-display mt-1 text-[clamp(1.6rem,3.5vw,2.3rem)] font-bold uppercase leading-none">
                          Latest in {v.name}
                        </h2>
                      </div>
                      <Link href={`/category/${v.slug}`} className="mono-label transition hover:text-[var(--accent)]">
                        View all {vCounts[v.id].toLocaleString()} →
                      </Link>
                    </div>
                    <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                      {posts.map((p) => (
                        <PostCard key={p.id} post={p} />
                      ))}
                    </div>
                  </section>
                );
              })}

            {!isFiltered && catalogueStrip.length > 0 && (
              <section className="mt-14" aria-label="Latest APK downloads">
                <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--border)] pb-3">
                  <div>
                    <p className="eyebrow">APK catalogue</p>
                    <h2 className="font-display mt-1 text-[clamp(1.6rem,3.5vw,2.3rem)] font-bold uppercase leading-none">
                      Latest APK downloads
                    </h2>
                  </div>
                  <Link href="/apps" className="mono-label transition hover:text-[var(--accent)]">
                    Browse all downloads →
                  </Link>
                </div>
                <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                  {catalogueStrip.map((a) => (
                    <div key={a.app_id} className="glass card-hover p-5">
                      <Link
                        href={`/apps/${encodeURIComponent(a.package_name)}`}
                        className="font-display text-xl font-bold uppercase leading-tight transition hover:text-[var(--accent)]"
                      >
                        {a.title}
                      </Link>
                      <p className="mt-1 truncate font-mono text-xs text-[var(--text-dim)]">{a.package_name}</p>
                      <p className="mt-2 text-sm text-[var(--text-dim)]">
                        Version {a.version_name ?? a.version_code} · {fmtBytes(a.size_bytes)}
                        {a.developer ? ` · ${a.developer}` : ""}
                      </p>
                      <a
                        href={`/api/apps/${a.app_id}/versions/${a.vid}/download`}
                        className="btn btn-primary btn-pill btn-sm mt-4 inline-flex"
                      >
                        Download APK
                      </a>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {!isFiltered && (
              <section id="why-apk-vault" className="mt-14 scroll-mt-28">
                <p className="eyebrow">Section 02 — Why APK Vault</p>
                <h2 className="font-display mt-1 text-[clamp(1.6rem,3.5vw,2.3rem)] font-bold uppercase leading-none">
                  Built for players
                </h2>
                <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
                  {BENEFITS.map((s) => (
                    <div key={s.no} className="glass card-hover p-5">
                      <p className="mono-label !text-[var(--accent)]">{s.no}</p>
                      <h3 className="font-display mt-2 text-2xl font-bold uppercase leading-none">{s.title}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-[var(--text-dim)]">{s.text}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Rail */}
          <aside className="space-y-5 self-start lg:sticky lg:top-24">
            <div className="glass p-5">
              <p className="eyebrow">Utility tool</p>
              <h2 className="font-display mt-1.5 text-2xl font-bold uppercase leading-none">Story search</h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-dim)]">
                Search the published archive by title, topic, or source.
              </p>
              <form method="get" action="/" className="mt-3">
                <input
                  type="search"
                  name="q"
                  defaultValue={q ?? ""}
                  placeholder="Search the archive…"
                  aria-label="Search the archive"
                  className="field !rounded-full"
                />
                <button type="submit" className="btn btn-primary btn-pill mt-2.5 w-full">Search archive</button>
              </form>
            </div>

            <div className="glass p-5">
              <div className="flex items-center justify-between">
                <p className="eyebrow">At a glance</p>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z" />
                </svg>
              </div>
              <dl className="mt-2">
                {[
                  ["Categories", categoryRows.length.toLocaleString()],
                  ["Stories published", grandTotal.toLocaleString()],
                                  ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-3 border-b border-[var(--border)] py-2.5 last:border-b-0">
                    <dt className="mono-label">{k}</dt>
                    <dd className="font-mono text-sm font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {mostRead.length > 0 && (
              <div className="glass p-5">
                <p className="eyebrow">Most read</p>
                <ul className="mt-2">
                  {mostRead.map((m, i) => (
                    <li key={m.published_slug} className="border-b border-[var(--border)] last:border-b-0">
                      <Link href={`/post/${m.published_slug}`} className="flex items-baseline gap-2.5 py-2.5 text-sm font-medium transition hover:text-[var(--accent)]">
                        <span className="font-mono text-xs font-semibold text-[var(--accent)]">{String(i + 1).padStart(2, "0")}</span>
                        <span className="min-w-0 flex-1 truncate">{m.title}</span>
                        <span className="mono-label flex-none">{m.view_count.toLocaleString()}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {categoryRows.length > 0 && (
              <div className="glass p-5">
                <p className="eyebrow">Browse taxonomy</p>
                <ul className="mt-2">
                  <li className="border-b border-[var(--border)]">
                    <Link href="/" className="flex items-center justify-between py-2.5 text-sm font-medium transition hover:text-[var(--accent)]">
                      All stories
                      <span className="mono-label">{grandTotal.toLocaleString()}</span>
                    </Link>
                  </li>
                  {categoryRows.map((r) => (
                    <li key={r.category} className="border-b border-[var(--border)] last:border-b-0">
                      <Link
                        href={`/category/${encodeURIComponent(r.category.toLowerCase().replace(/\s+/g, "-"))}`}
                        className="flex items-center justify-between py-2.5 text-sm font-medium transition hover:text-[var(--accent)]"
                      >
                        {r.category}
                        <span className="mono-label">{r.c.toLocaleString()}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
      </main>

      <Footer />
    </>
  );
}
