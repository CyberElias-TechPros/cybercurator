import Link from "next/link";
import type { PostRow } from "@/lib/db";

export function PostCard({ post, featured = false }: { post: PostRow; featured?: boolean }) {
  const date = post.published_at ? new Date(post.published_at).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }) : null;

  return (
    <article
      className={`group glass overflow-hidden transition hover:-translate-y-0.5 hover:border-[var(--accent)]/40 ${
        featured ? "md:col-span-2" : ""
      }`}
    >
      {post.og_image && (
        <Link href={`/post/${post.published_slug ?? post.id}`} className="block">
          <div className={`relative overflow-hidden ${featured ? "h-56 md:h-72" : "h-44"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.og_image}
              alt={post.title}
              className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg)]/90 via-transparent" />
          </div>
        </Link>
      )}
      <div className="p-5">
        <div className="mb-2 flex items-center gap-2 text-xs">
          {post.category && (
            <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 font-medium text-[var(--accent-2)]">
              {post.category}
            </span>
          )}
          {date && <span className="text-[var(--text-dim)]">{date}</span>}
          {post.read_minutes && <span className="text-[var(--text-dim)]">· {post.read_minutes} min read</span>}
        </div>
        <Link href={`/post/${post.published_slug ?? post.id}`}>
          <h2
            className={`font-[var(--font-grotesk)] font-bold leading-snug tracking-tight transition group-hover:text-[var(--accent-2)] ${
              featured ? "text-2xl" : "text-lg"
            }`}
          >
            {post.title}
          </h2>
        </Link>
        {post.excerpt_text && (
          <p className={`mt-2 text-sm leading-relaxed text-[var(--text-dim)] ${featured ? "" : "line-clamp-3"}`}>
            {post.excerpt_text}
          </p>
        )}
      </div>
    </article>
  );
}
