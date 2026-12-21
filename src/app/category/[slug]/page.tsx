import { notFound } from "next/navigation";
import { db, type PostRow } from "@/lib/db";
import { PostCard } from "@/components/PostCard";
import { Header } from "@/components/Header";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = db();

  // category names are stored as-is; slugs are lowercase-hyphenated
  const matches = d
    .prepare(
      `SELECT * FROM posts
       WHERE status = 'published'
         AND lower(replace(category, ' ', '-')) = ?
       ORDER BY published_at DESC LIMIT 30`
    )
    .all(slug) as unknown as PostRow[];

  if (matches.length === 0) notFound();

  const label = slug.replace(/-/g, " ");

  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl px-5 pb-20 pt-12">
        <div className="mb-8 flex items-center gap-3">
          <h1 className="font-[var(--font-grotesk)] text-3xl font-black tracking-tight capitalize">
            {label}
          </h1>
          <span className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-xs text-[var(--text-dim)]">
            {matches.length} stories
          </span>
        </div>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {matches.map((p, i) => (
            <PostCard key={p.id} post={p} featured={i === 0} />
          ))}
        </div>
      </main>
      <footer className="border-t border-[var(--border)] py-8 text-center text-xs text-[var(--text-dim)]">
        <Link href="/" className="underline">← All stories</Link>
      </footer>
    </>
  );
}
