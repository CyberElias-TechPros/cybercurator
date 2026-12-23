import Link from "next/link";
import type { PostRow } from "@/lib/db";
import { imageSrcSet } from "@/lib/utils";

/** Deterministic highlighter rotation per category (mint → cobalt → amber → rose). */
const PILL_CYCLE = ["pill-mint", "pill-cobalt", "pill-amber", "pill-rose"] as const;
export function categoryPillClass(category: string | null | undefined): string {
  if (!category) return "pill-outline";
  let h = 0;
  for (let i = 0; i < category.length; i++) h = (Math.imul(h, 31) + category.charCodeAt(i)) | 0;
  return PILL_CYCLE[Math.abs(h) % PILL_CYCLE.length];
}

/** Two-letter monogram tile like the catalog icon cells. */
export function monogram(text: string): string {
  const words = text.replace(/[^a-zA-Z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0]?.slice(0, 2) ?? "CC").toUpperCase();
}

function fmtDate(ts: number | null): string | null {
  if (!ts) return null;
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function ArrowIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

export function PostCard({ post, featured = false }: { post: PostRow; featured?: boolean }) {
  const href = `/post/${post.published_slug ?? post.id}`;
  const date = fmtDate(post.published_at);
  const metaBits = [date, post.read_minutes ? `${post.read_minutes} MIN READ` : null].filter(Boolean);
  const srcSet = imageSrcSet(post.og_image_640, post.og_image_1280);

  if (featured) {
    return (
      <article className="card-hover group glass overflow-hidden sm:col-span-2">
        <div className="flex flex-col sm:flex-row">
          {post.og_image && (
            <Link href={href} className="relative block h-48 flex-none overflow-hidden border-b border-[var(--border)] sm:h-auto sm:w-2/5 sm:border-b-0 sm:border-r" tabIndex={-1} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={post.og_image}
                srcSet={srcSet}
                sizes="(min-width: 640px) 40vw, 100vw"
                alt=""
                className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                loading="eager"
                fetchPriority="high"
                decoding="async"
              />
            </Link>
          )}
          <div className="min-w-0 flex-1 p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pill pill-mint">Latest</span>
              {post.category && <span className={`pill ${categoryPillClass(post.category)}`}>{post.category}</span>}
            </div>
            <Link href={href}>
              <h2 className="font-display mt-3 text-[clamp(1.5rem,3vw,2rem)] font-bold uppercase leading-[1.05] transition group-hover:text-[var(--accent)]">
                {post.title}
              </h2>
            </Link>
            {post.excerpt_text && <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[var(--text-dim)]">{post.excerpt_text}</p>}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <p className="mono-label flex items-center gap-1.5 !text-[var(--accent)]">
                <CheckIcon /> Source verified
                {metaBits.length > 0 && <span className="!text-[var(--text-faint)]">· {metaBits.join(" · ")}</span>}
              </p>
              <Link href={href} className="btn btn-primary btn-pill btn-sm">
                Read story <ArrowIcon />
              </Link>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="card-hover group glass flex h-full flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <span
          aria-hidden="true"
          className="font-display grid size-11 flex-none place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] text-lg font-bold text-[var(--accent)]"
        >
          {monogram(post.category ?? post.title)}
        </span>
        {post.category && <span className={`pill ${categoryPillClass(post.category)}`}>{post.category}</span>}
      </div>
      <Link href={href}>
        <h2 className="mt-3 text-[17px] font-semibold leading-snug transition group-hover:text-[var(--accent)]">{post.title}</h2>
      </Link>
      {metaBits.length > 0 && <p className="mono-label mt-1.5">{metaBits.join(" · ")}</p>}
      {post.excerpt_text && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--text-dim)]">{post.excerpt_text}</p>}
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-[var(--border)] pt-3.5 [margin-top:auto]">
        <p className="mono-label flex items-center gap-1.5 !text-[var(--accent)]">
          <CheckIcon /> Source verified
        </p>
        <Link href={href} className="btn btn-primary btn-pill btn-sm" aria-label={`Read: ${post.title}`}>
          Read <ArrowIcon />
        </Link>
      </div>
    </article>
  );
}
