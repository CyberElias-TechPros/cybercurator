import { notFound } from "next/navigation";
import { db, type PostRow } from "@/lib/db";
import { PostCard, categoryPillClass } from "@/components/PostCard";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import Link from "next/link";
import { siteBaseUrl, stringifyJsonLd } from "@/lib/utils";
import {
  VERTICALS,
  verticalForCategory,
  verticalForSlug,
  verticalCounts,
  verticalNames,
} from "@/lib/categories";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

function slugifyCategory(c: string): string {
  return c.toLowerCase().replace(/\s+/g, "-");
}
// Curated verticals (games / apps / game blog) resolve through
// src/lib/categories.ts; legacy category slugs keep working below.

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const def = verticalForSlug(slug);
  if (def) {
    return {
      title: `${def.name} — ${def.tagline}`,
      description: def.description,
      alternates: { canonical: `/category/${slug}` },
    };
  }
  const label = slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return {
    title: label,
    description: `${label} stories on APK Vault — published daily with full source credit.`,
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
  const d = await db();

  const allCategories = await d
    .prepare(
      `SELECT category, COUNT(*) AS c FROM posts
       WHERE status = 'published' AND category IS NOT NULL AND category != ''
       GROUP BY category ORDER BY c DESC, category ASC`
    )
    .all() as unknown as { category: string; c: number }[];
  const vCounts = verticalCounts(allCategories);

  // Curated verticals aggregate every stored category that maps to
  // them; legacy slugs match their exact stored category name.
  const def = verticalForSlug(slug);
  const vNames = def ? verticalNames(allCategories, def.id) : null;
  // 404 policy: curated verticals always render (the empty state below
  // covers "nothing published yet"); a stored category also renders its
  // empty state. Only slugs matching no vertical and no stored category
  // (in any status) are genuine 404s.
  if (!def) {
    const known = await d
      .prepare(
        `SELECT 1 AS one FROM posts
         WHERE category IS NOT NULL AND category != ''
           AND lower(replace(category, ' ', '-')) = ? LIMIT 1`
      )
      .get(slug);
    if (!known) notFound();
  }

  const where: string[] = ["status = 'published'"];
  const baseParams: string[] = [];
  if (vNames) {
    where.push(`category IN (${vNames.map(() => "?").join(",")})`);
    baseParams.push(...vNames);
  } else {
    where.push("lower(replace(category, ' ', '-')) = ?");
    baseParams.push(slug);
  }
  if (provider) {
    where.push("llm_provider = ?");
    baseParams.push(provider);
  }
  // An empty vertical (no stored category maps to it yet) skips the
  // query entirely — `category IN ()` would be invalid SQL — and falls
  // through to the empty state instead of 404ing.
  const matches =
    vNames && vNames.length === 0
      ? ([] as PostRow[])
      : (await d
          .prepare(
            `SELECT * FROM posts WHERE ${where.join(" AND ")}
             ORDER BY published_at ${sortAsc ? "ASC" : "DESC"} LIMIT 60`
          )
          .all(...baseParams) as unknown as PostRow[]);

  const label = slug.replace(/-/g, " ");
  const current = def?.name ?? matches[0]?.category ?? label;
  const seoIntro =
    def?.description ?? `${current} stories — published daily with full source credit.`;
  const totalInCategory = def
    ? vCounts[def.id]
    : (allCategories.find((r) => slugifyCategory(r.category) === slug)?.c ?? matches.length);

  const sortHref = (asc: boolean) => {
    const sp = new URLSearchParams();
    if (asc) sp.set("sort", "oldest");
    if (provider) sp.set("provider", provider);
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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: stringifyJsonLd({
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: current,
            itemListElement: matches
              .filter((p) => p.published_slug)
              .slice(0, 20)
              .map((p, i) => ({
                "@type": "ListItem",
                position: i + 1,
                name: p.title,
                url: `${siteBaseUrl()}/post/${p.published_slug}`,
              })),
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
              <p className="eyebrow">Verticals</p>
              <ul className="mt-2">
                {VERTICALS.map((v) => {
                  const active = def?.id === v.id;
                  return (
                    <li key={v.id} className="border-b border-[var(--border)] last:border-b-0">
                      <Link
                        href={`/category/${v.slug}`}
                        className={`flex items-center justify-between gap-2 py-2.5 text-sm transition hover:text-[var(--accent)] ${active ? "font-semibold text-[var(--accent)]" : "font-medium"}`}
                        aria-current={active ? "page" : undefined}
                      >
                        <span>{v.name}</span>
                        <span className="mono-label">{vCounts[v.id].toLocaleString()}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="glass p-5">
              <p className="eyebrow">Category</p>
              <ul className="mt-2">
                {allCategories.length === 0 && (
                  <li className="py-2.5 text-sm text-[var(--text-dim)]">No published categories yet</li>
                )}
                {allCategories.map((r) => {
                  const active =
                    slugifyCategory(r.category) === slug ||
                    (def !== null && verticalForCategory(r.category) === def.id);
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
                          {verticalForCategory(r.category) !== "general" && (
                            <span className="mono-label !text-[var(--text-dim)]">
                              {verticalForCategory(r.category)}
                            </span>
                          )}
                        </span>
                        <span className="mono-label">{r.c.toLocaleString()}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

          </aside>

          <div className="min-w-0">
            <p className="mono-label mb-4">
              Showing {matches.length.toLocaleString()} of {totalInCategory.toLocaleString()} stories
              
            </p>
            {matches.length === 0 ? (
              <div className="glass p-10 text-center sm:p-14">
                <p className="font-display text-3xl font-bold uppercase">Nothing here yet</p>
                <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--text-dim)]">
                  No published stories in {current} yet — fresh coverage lands daily. Check back soon.
                </p>
                <Link href="/" className="btn btn-primary btn-pill btn-sm mt-5 inline-flex">
                  Read the latest stories
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {matches.map((p) => (
                  <PostCard key={p.id} post={p} />
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
