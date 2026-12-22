import { notFound } from "next/navigation";
import { db, type PostRow } from "@/lib/db";
import { PostCard, categoryPillClass } from "@/components/PostCard";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import Link from "next/link";
import { siteBaseUrl, stringifyJsonLd } from "@/lib/utils";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

function slugifyCategory(c: string): string {
  return c.toLowerCase().replace(/\s+/g, "-");
}
const CATEGORY_SEO: Record<string, string> = {
  apps: "Download free Android APKs and follow the latest app news — new releases, updates and mod picks, curated hourly from top Android feeds, rewritten clean, and credited to their sources.",
  games: "Free Android games coverage — new releases, updates, mod APK picks and mobile-gaming stories, curated hourly from top gaming feeds, rewritten clean, and credited to their sources.",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const label = slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const title =
    slug === "apps"
      ? "Android Apps — Latest APKs, News & Downloads"
      : slug === "games"
        ? "Android Games — Latest APKs, Mods & News"
        : label;
  return {
    title,
    description:
      CATEGORY_SEO[slug] ??
      `${label} stories on APK Vault — pulled from tracked feeds, rewritten by AI, and published with full source credit.`,
    alternates: { canonical: `/category/${slug}` },
  };
}


export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ sort?: string; provider?: string }>;
}) {
  const { slug } = await params;
  const { sort, provider } = await searchParams;
  const sortAsc = sort === "oldest";
  const d = db();

  // category names are stored as-is; slugs are lowercase-hyphenated
  const where: string[] = ["status = 'published'", "lower(replace(category, ' ', '-')) = ?"];
  const baseParams: (string)[] = [slug];
  if (provider) {
    where.push("llm_provider = ?");
    baseParams.push(provider);
  }
  const matches = d
    .prepare(
      `SELECT * FROM posts WHERE ${where.join(" AND ")}
       ORDER BY published_at ${sortAsc ? "ASC" : "DESC"} LIMIT 60`
    )
    .all(...baseParams) as unknown as PostRow[];

  if (matches.length === 0) notFound();

  const label = slug.replace(/-/g, " ");
  const current = matches[0]?.category ?? label;
  const seoIntro =
    CATEGORY_SEO[slug] ??
    `${current} — every story below was pulled from a tracked feed, rewritten by AI, and published with full source credit.`;

  const allCategories = d
    .prepare(
      `SELECT category, COUNT(*) AS c FROM posts
       WHERE status = 'published' AND category IS NOT NULL AND category != ''
       GROUP BY category ORDER BY c DESC, category ASC`
    )
    .all() as unknown as { category: string; c: number }[];
  const providers = d
    .prepare(
      `SELECT DISTINCT llm_provider FROM posts
       WHERE status = 'published' AND lower(replace(category, ' ', '-')) = ?
         AND llm_provider IS NOT NULL AND llm_provider != '' ORDER BY llm_provider`
    )
    .all(slug) as unknown as { llm_provider: string }[];

  const totalInCategory = allCategories.find((r) => slugifyCategory(r.category) === slug)?.c ?? matches.length;

  const sortHref = (asc: boolean) => {
    const sp = new URLSearchParams();
    if (asc) sp.set("sort", "oldest");
    if (provider) sp.set("provider", provider);
    const qs = sp.toString();
    return `/category/${slug}${qs ? `?${qs}` : ""}`;
  };
  const providerHref = (p: string | null) => {
    const sp = new URLSearchParams();
    if (sortAsc) sp.set("sort", "oldest");
    if (p) sp.set("provider", p);
    const qs = sp.toString();
    return `/category/${slug}${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <Header statusRight={`Index · ${totalInCategory.toLocaleString()} stories · ${current}`} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: stringifyJsonLd({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: `${siteBaseUrl()}/` },
              { "@type": "ListItem", position: 2, name: current, item: `${siteBaseUrl()}/category/${slug}` },
            ],
          }),
        }}
      />
      <main id="main-content" className="mx-auto max-w-[1280px] px-4 pb-4 pt-10 sm:px-6 lg:px-8">
        <p className="mono-label">
          <Link href="/" className="transition hover:text-[var(--accent)]">Home</Link>
          <span className="mx-1.5 text-[var(--text-faint)]">/</span>
          Category
          <span className="mx-1.5 text-[var(--text-faint)]">/</span>
          <span className="!text-[var(--text)]">{current}</span>
        </p>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)] pb-5">
          <div>
            <p className="eyebrow">Full archive directory</p>
            <h1 className="font-display mt-1 text-[clamp(2rem,5.5vw,3.4rem)] font-bold uppercase leading-[1.0]">
              Browse — {current}
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--text-dim)]">{seoIntro}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="mono-label">Sort by</span>
            {!sortAsc ? (
              <span className="pill pill-mint" aria-current="true">Newest</span>
            ) : (
              <Link href={sortHref(false)} className="pill pill-outline transition hover:border-[var(--border-strong)] hover:text-[var(--text)]">Newest</Link>
            )}
            {sortAsc ? (
              <span className="pill pill-mint" aria-current="true">Oldest</span>
            ) : (
              <Link href={sortHref(true)} className="pill pill-outline transition hover:border-[var(--border-strong)] hover:text-[var(--text)]">Oldest</Link>
            )}
          </div>
        </div>

        <div className="grid gap-8 py-8 lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="space-y-5 self-start lg:sticky lg:top-24">
            <div className="glass p-5">
              <p className="eyebrow">Category</p>
              <ul className="mt-2">
                {allCategories.map((r) => {
                  const active = slugifyCategory(r.category) === slug;
                  return (
                    <li key={r.category} className="border-b border-[var(--border)] last:border-b-0">
                      <Link
                        href={`/category/${encodeURIComponent(slugifyCategory(r.category))}`}
                        className={`flex items-center justify-between gap-2 py-2.5 text-sm transition hover:text-[var(--accent)] ${active ? "font-semibold text-[var(--accent)]" : "font-medium"}`}
                        aria-current={active ? "page" : undefined}
                      >
                        <span className="flex items-center gap-2">
                          <span className={`pill ${categoryPillClass(r.category)} !px-2`}>{r.category.slice(0, 1)}</span>
                          {r.category}
                        </span>
                        <span className="mono-label">{r.c.toLocaleString()}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            {providers.length > 0 && (
              <div className="glass p-5">
                <p className="eyebrow">AI provider</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Link
                    href={providerHref(null)}
                    className={`pill transition ${!provider ? "pill-mint" : "pill-outline hover:border-[var(--border-strong)] hover:text-[var(--text)]"}`}
                  >
                    Any
                  </Link>
                  {providers.map((p) => (
                    <Link
                      key={p.llm_provider}
                      href={providerHref(p.llm_provider)}
                      className={`pill transition ${provider === p.llm_provider ? "pill-mint" : "pill-outline hover:border-[var(--border-strong)] hover:text-[var(--text)]"}`}
                      aria-current={provider === p.llm_provider ? "true" : undefined}
                    >
                      {p.llm_provider}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </aside>

          <div className="min-w-0">
            <p className="mono-label mb-4">
              Showing {matches.length.toLocaleString()} of {totalInCategory.toLocaleString()} stories
              {provider ? ` · spun by ${provider}` : ""}
            </p>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {matches.map((p) => (
                <PostCard key={p.id} post={p} />
              ))}
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
