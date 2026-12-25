import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { headers } from "next/headers";
import { db, type PostRow } from "@/lib/db";
import { sanitizeHtml, siteBaseUrl, stringifyJsonLd, isBotUserAgent, imageSrcSet } from "@/lib/utils";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { categoryPillClass, monogram } from "@/components/PostCard";
import { ReadingProgress } from "@/components/ReadingProgress";

export const dynamic = "force-dynamic";

type Params = { slug: string };

function absFor(p: string): string {
  return `${siteBaseUrl()}${p}`;
}

/** Only well-formed http(s) URLs may be used as link hrefs/canonicals. */
function safeHttpUrl(raw: string | null | undefined): string | undefined {
  if (!raw || !/^https?:\/\/[^\s"'<>\]]+$/i.test(raw)) return undefined;
  try {
    new URL(raw);
    return raw;
  } catch {
    return undefined;
  }
}

/**
 * Per-post metadata: title, description, canonical (always self-referential —
 * posts are original rewrites published under our own domain), Open Graph tags, and
 * Twitter cards. This is what search engines + social previewers read.
 */
/**
 * Published-post lookup by slug, with numeric-id fallback (the homepage
 * featured card links `/post/${published_slug ?? id}`). Published-only:
 * unpublished content is never exposed by slug or id.
 */
/** Canonical public path for a post — slug when present, numeric id otherwise. */
function postPath(post: PostRow): string {
  return `/post/${post.published_slug ?? post.id}`;
}

async function findPublishedPost(slug: string): Promise<PostRow | undefined> {
  const d = await db();
  const bySlug = await d
    .prepare("SELECT * FROM posts WHERE status = 'published' AND published_slug = ?")
    .get(slug) as unknown as PostRow | undefined;
  if (bySlug) return bySlug;
  if (/^\d+$/.test(slug)) {
    return await d
      .prepare("SELECT * FROM posts WHERE status = 'published' AND id = ?")
      .get(parseInt(slug, 10)) as unknown as PostRow | undefined;
  }
  return undefined;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const post = await findPublishedPost(slug);
  if (!post) return {};

  const postUrl = absFor(postPath(post));
  const ogImage = post.og_image ? (post.og_image.startsWith("http") ? post.og_image : absFor(post.og_image)) : undefined;
  const ogDesc = post.excerpt_text?.slice(0, 200) ?? "An APK Vault story — published daily with full source credit.";

  return {
    title: post.title,
    description: ogDesc,
    alternates: {
      canonical: postUrl,
    },
    openGraph: {
      type: "article",
      siteName: "APK Vault",
      title: post.title,
      description: ogDesc,
      images: ogImage ? [{ url: ogImage, alt: post.title }] : undefined,
      locale: "en_US",
    } as unknown as Metadata["openGraph"],
    other: Object.fromEntries(
      [
        ["article:published_time", post.published_at ? new Date(post.published_at).toISOString() : null],
        ["article:modified_time", new Date(post.updated_at).toISOString()],
        ["article:section", post.category],
        ...(post.category ? [["article:tag", post.category]] : []),
      ].filter(([, v]) => v != null)
    ),
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title: post.title,
      description: ogDesc,
      images: ogImage ? [ogImage] : undefined,
    },
  };
}

/**
 * Build the article JSON-LD graph (BlogPosting + FAQPage + BreadcrumbList).
 * Emitted inline on the page so crawlers/AI retrievers get the full structured
 * context including a plain-text answer (articleBody) and FAQ snippets.
 */
function postJsonLd(post: PostRow): object {
  const postUrl = absFor(postPath(post));
  const ogImage = post.og_image ? (post.og_image.startsWith("http") ? post.og_image : absFor(post.og_image)) : undefined;
  const sourceUrl = safeHttpUrl(post.source_url);

  const faqItems = (post.content_html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter((q) => q.length > 40 && q.length < 300)
    .slice(0, 3)
    .map((q) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: q },
    }));

  const breadcrumb = {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absFor("/") },
      ...(post.category
        ? [{ "@type": "ListItem", position: 2, name: post.category, item: absFor(`/category/${post.category.toLowerCase().replace(/\s+/g, "-")}`) }]
        : []),
      { "@type": "ListItem", position: post.category ? 3 : 2, name: post.title, item: postUrl },
    ],
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": postUrl,
        mainEntityOfPage: { "@type": "WebPage", "@id": postUrl },
        headline: post.title,
        description: post.excerpt_text?.slice(0, 300),
        datePublished: post.published_at ? new Date(post.published_at).toISOString() : undefined,
        dateModified: new Date(post.updated_at).toISOString(),
        image: ogImage ? [ogImage] : undefined,
        author: { "@type": "Organization", name: "APK Vault", url: absFor("/") },
        publisher: {
          "@type": "Organization",
          name: "APK Vault",
          logo: { "@type": "ImageObject", url: absFor("/icon.svg") },
        },
        about: post.category ? [{ "@type": "Thing", name: post.category }] : undefined,
        articleSection: post.category ?? undefined,
        inLanguage: "en",
        wordCount: post.word_count ?? undefined,
        timeRequired: post.read_minutes ? `PT${post.read_minutes}M` : undefined,
        // Credit the original — an AEO/SEO honesty signal.
        isBasedOn: sourceUrl ? { "@type": "WebPage", url: sourceUrl } : undefined,
        // AEO: a concise plain-text answer the article provides.
        articleBody:
          (post.content_html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 8000) || undefined,
      },
      ...(faqItems.length ? [{ "@type": "FAQPage", mainEntity: faqItems }] : []),
      breadcrumb,
    ],
  };
}

export default async function PostPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const d = await db();
  const post = await findPublishedPost(slug);
  if (!post) notFound();

  // View counter (drives "Most read" + sort=popular). UA sniff only — no
  // cookies, IPs, or fingerprinting; obvious crawlers don't inflate it.
  const ua = (await headers()).get("user-agent") ?? "";
  if (!isBotUserAgent(ua)) {
    try {
      await d.prepare("UPDATE posts SET view_count = COALESCE(view_count, 0) + 1 WHERE id = ?").run(post.id);
    } catch {
      // best-effort counter: never break the read path
    }
  }

  const feed = await d.prepare("SELECT name FROM feeds WHERE id = ?").get(post.feed_id) as
    | unknown as { name: string }
    | undefined;
  const related = await d
    .prepare(
      `SELECT * FROM posts
       WHERE status = 'published' AND id != ? AND (category = ? OR feed_id = ?)
       ORDER BY published_at DESC LIMIT 3`
    )
    .all(post.id, post.category ?? "", post.feed_id) as unknown as PostRow[];

  const jsonLd = postJsonLd(post);
  const heroSrcSet = imageSrcSet(post.og_image_640, post.og_image_1280);
  const sourceSafe = safeHttpUrl(post.source_url);
  const sourceHost = (() => { try { return sourceSafe ? new URL(sourceSafe).hostname : null; } catch { return null; } })();
  const publishedLabel = post.published_at
    ? new Date(post.published_at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
    : null;
  const categoryHref = post.category
    ? `/category/${encodeURIComponent(post.category.toLowerCase().replace(/\s+/g, "-"))}`
    : null;

  return (
    <>
      {/* Per-post structured data (BlogPosting + FAQ + Breadcrumb). */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: stringifyJsonLd(jsonLd) }} />
      <Header statusRight={`Story · ${post.published_slug ?? post.id}`} />
      <ReadingProgress />

      <main id="main-content" className="mx-auto max-w-[1280px] px-4 pb-4 sm:px-6 lg:px-8">
        <p className="mono-label pt-8">
          <Link href="/" className="transition hover:text-[var(--accent)]">Home</Link>
          {post.category && categoryHref && (
            <>
              <span className="mx-1.5 text-[var(--text-faint)]">/</span>
              <a href={categoryHref} className="transition hover:text-[var(--accent)]">{post.category}</a>
            </>
          )}
          <span className="mx-1.5 text-[var(--text-faint)]">/</span>
          <span className="!text-[var(--text)]">{post.published_slug ?? post.id}</span>
        </p>

        <article itemScope itemType="https://schema.org/BlogPosting" className="mt-4">
          {/* Header card */}
          <div className="glass p-5 sm:p-7">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <span
                aria-hidden="true"
                className="font-display hidden size-14 flex-none place-items-center rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] text-2xl font-bold text-[var(--accent)] sm:grid"
              >
                {monogram(post.category ?? post.title)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {post.category && (
                    <span className={`pill ${categoryPillClass(post.category)}`} itemProp="articleSection">
                      {post.category}
                    </span>
                  )}
                  
                  {post.read_minutes && <span className="pill pill-outline">{post.read_minutes} min read</span>}
                </div>
                <h1 className="font-display mt-3 text-[clamp(1.9rem,4.5vw,3.1rem)] font-bold uppercase leading-[1.02]" itemProp="headline">
                  {post.title}
                </h1>
                <p className="mono-label mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {feed?.name && (
                    <span>
                      From <strong className="!text-[var(--text)]">{feed.name}</strong>
                    </span>
                  )}
                  {post.published_at && publishedLabel && (
                    <time dateTime={new Date(post.published_at).toISOString()} itemProp="datePublished">
                      {publishedLabel}
                    </time>
                  )}
                  {post.word_count ? <span>{post.word_count.toLocaleString()} words</span> : null}
                </p>
              </div>
              {sourceSafe && (
                <div className="flex-none sm:text-right">
                  <a href={sourceSafe} rel="noopener" target="_blank" className="btn btn-primary btn-pill">
                    Read original
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M7 17L17 7M9 7h8v8" />
                    </svg>
                  </a>
                  {sourceHost && <p className="mono-label mt-2">Source · {sourceHost}</p>}
                </div>
              )}
            </div>
          </div>

          {post.og_image && (
            <figure className="mt-6 overflow-hidden rounded-2xl border border-[var(--border)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={post.og_image}
                srcSet={heroSrcSet}
                sizes="(max-width: 1280px) 100vw, 1280px"
                alt={post.title}
                className="max-h-[440px] w-full object-cover"
                loading="eager"
                fetchPriority="high"
                decoding="async"
                itemProp="image"
              />
            </figure>
          )}

          <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0">
              <div className="glass p-6 sm:p-9">
                <div
                  className="prose max-w-none"
                  itemProp="articleBody"
                  dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.content_html ?? "") }}
                />
              </div>

              {related.length > 0 && (
                <section className="glass mt-6 p-5 sm:p-6" aria-label="Related stories">
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="eyebrow">Archived builds</p>
                      <h2 className="font-display mt-1 text-2xl font-bold uppercase leading-none">More like this</h2>
                    </div>
                    <p className="mono-label">{related.length} shown</p>
                  </div>
                  <ul className="mt-3">
                    {related.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-3 border-t border-[var(--border)] py-3.5 first:border-t-0">
                        <div className="min-w-0">
                          <a href={`/post/${r.published_slug ?? r.id}`} className="font-semibold leading-snug transition hover:text-[var(--accent)]">
                            {r.title}
                          </a>
                          <p className="mono-label mt-1">
                            {r.published_at
                              ? new Date(r.published_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                              : ""}
                            {r.read_minutes ? ` · ${r.read_minutes} MIN READ` : ""}
                          </p>
                        </div>
                        <a href={`/post/${r.published_slug ?? r.id}`} className="btn btn-outline btn-pill btn-sm flex-none" aria-label={`Read: ${r.title}`}>
                          Read
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            <aside className="space-y-5 self-start lg:sticky lg:top-24">
              <div className="glass p-5">
                <div className="flex items-center justify-between">
                  <p className="eyebrow">Trust &amp; source</p>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                </div>
                <dl className="mt-2">
                  {[
                    ["Source", sourceHost ?? "—"],
                    ["Published", publishedLabel ?? "—"],
                    ["Read time", post.read_minutes ? `${post.read_minutes} min` : "—"],
                    ["Word count", post.word_count ? post.word_count.toLocaleString() : "—"],
                                        ["Category", post.category ?? "—"],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-3 border-b border-[var(--border)] py-2.5 last:border-b-0">
                      <dt className="mono-label">{k}</dt>
                      <dd className="truncate font-mono text-[13px] font-semibold">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="glass p-5">
                <p className="eyebrow">Follow the feed</p>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-dim)]">
                  New stories land in the site RSS the moment they publish — credited to their sources and ready to read.
                </p>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  <a href="/feed.xml" className="btn btn-primary btn-pill btn-sm">RSS feed</a>
                  <Link href="/" className="btn btn-outline btn-pill btn-sm">All stories</Link>
                </div>
              </div>
            </aside>
          </div>
        </article>
      </main>

      <Footer />
    </>
  );
}
