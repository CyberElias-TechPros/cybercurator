import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db, type PostRow } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { sanitizeHtml, siteBaseUrl, stringifyJsonLd } from "@/lib/utils";
import { Header } from "@/components/Header";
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
 * Per-post metadata: title, description, canonical (pointed at the original
 * source for SEO credit when enabled), full Open Graph article tags, and
 * Twitter cards. This is what search engines + social previewers read.
 */
export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const d = db();
  const s = getSettings();
  const post = d
    .prepare("SELECT * FROM posts WHERE status = 'published' AND published_slug = ?")
    .get(slug) as unknown as PostRow | undefined;
  if (!post) return {};

  const postUrl = absFor(`/post/${post.published_slug}`);
  const ogImage = post.og_image ? (post.og_image.startsWith("http") ? post.og_image : absFor(post.og_image)) : undefined;
  const sourceUrl = safeHttpUrl(post.source_url);
  const ogDesc = post.excerpt_text?.slice(0, 200) ?? "A curated, AI-rewritten story.";

  return {
    title: post.title,
    description: ogDesc,
    alternates: {
      // Credit the original source when canonical-to-source is on.
      canonical: s.canonicalToSource && sourceUrl ? sourceUrl : postUrl,
    },
    openGraph: {
      type: "article",
      siteName: "CyberCurator",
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
function postJsonLd(post: PostRow, s: ReturnType<typeof getSettings>): object {
  const postUrl = absFor(`/post/${post.published_slug}`);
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
        author: { "@type": "Organization", name: "CyberCurator", url: absFor("/") },
        publisher: {
          "@type": "Organization",
          name: "CyberCurator",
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
  const d = db();
  const s = getSettings();

  const post = d
    .prepare("SELECT * FROM posts WHERE status = 'published' AND published_slug = ?")
    .get(slug) as unknown as PostRow | undefined;
  if (!post) notFound();

  const feed = d.prepare("SELECT name FROM feeds WHERE id = ?").get(post.feed_id) as
    | unknown as { name: string }
    | undefined;
  const related = d
    .prepare(
      `SELECT * FROM posts
       WHERE status = 'published' AND id != ? AND (category = ? OR feed_id = ?)
       ORDER BY published_at DESC LIMIT 3`
    )
    .all(post.id, post.category ?? "", post.feed_id) as unknown as PostRow[];

  const jsonLd = postJsonLd(post, s);

  return (
    <>
      {/* Per-post structured data (BlogPosting + FAQ + Breadcrumb). */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: stringifyJsonLd(jsonLd) }} />
      <Header />
      <ReadingProgress />

      <article itemScope itemType="https://schema.org/BlogPosting" className="mx-auto max-w-3xl px-5 pb-20 pt-10">
        {post.og_image && (
          <div className="mb-8 overflow-hidden rounded-2xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.og_image}
              alt={post.title}
              className="w-full object-cover max-h-[480px]"
              loading="eager"
              itemProp="image"
            />
          </div>
        )}

        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
          {post.category && (
            <span
              className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 font-medium text-[var(--accent-2)]"
              itemProp="articleSection"
            >
              {post.category}
            </span>
          )}
          {post.published_at && (
            <time
              className="text-[var(--text-dim)]"
              dateTime={new Date(post.published_at).toISOString()}
              itemProp="datePublished"
            >
              {new Date(post.published_at).toLocaleDateString(undefined, {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </time>
          )}
          {post.read_minutes && <span className="text-[var(--text-dim)]">{post.read_minutes} min read</span>}
          {post.llm_provider && (
            <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] text-[var(--text-dim)]">
              spun by {post.llm_provider}
            </span>
          )}
        </div>

        <h1 className="font-[var(--font-grotesk)] text-3xl font-black leading-tight tracking-tight sm:text-4xl" itemProp="headline">
          {post.title}
        </h1>

        {safeHttpUrl(post.source_url) && (
          <p className="mt-3 text-sm text-[var(--text-dim)]">
            {feed?.name && <span>From <strong>{feed.name}</strong> · </span>}
            <a
              href={safeHttpUrl(post.source_url)}
              rel="noopener"
              target="_blank"
              className="text-[var(--accent-2)] underline"
            >
              Original source
            </a>
          </p>
        )}

        <div
          className="prose mt-8"
          itemProp="articleBody"
          dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.content_html ?? "") }}
        />
      </article>

      {related.length > 0 && (
        <section className="mx-auto max-w-3xl border-t border-[var(--border)] px-5 py-8">
          <h2 className="mb-4 text-sm font-semibold tracking-widest text-[var(--text-dim)] uppercase">
            More like this
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {related.map((r) => (
              <a key={r.id} href={`/post/${r.published_slug ?? r.id}`} className="glass p-4 transition hover:border-[var(--accent)]/40">
                <p className="text-sm font-semibold leading-snug">{r.title}</p>
                <p className="mt-1 text-xs text-[var(--text-dim)]">{r.read_minutes} min read</p>
              </a>
            ))}
          </div>
        </section>
      )}

      <footer className="border-t border-[var(--border)] py-8 text-center text-xs text-[var(--text-dim)]">
        <a href="/" className="underline">← All stories</a>
      </footer>
    </>
  );
}
