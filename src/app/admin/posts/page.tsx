import { sanitizeHtml } from "@/lib/utils";
import { db, type PostRow } from "@/lib/db";
import { formatRelative } from "@/lib/utils";
import { requireAdmin } from "@/lib/admin-guard";
import Link from "next/link";
import { PostActions } from "./actions";

export const dynamic = "force-dynamic";

const STATUS_STYLES: Record<string, string> = {
  published: "bg-[var(--mint)] text-[var(--mint-ink)]",
  ready: "bg-[var(--cobalt-bg)] text-[var(--cobalt-ink)]",
  fetched: "bg-[var(--surface-3)] text-[var(--text-dim)]",
  processing: "bg-[var(--amber-bg)] text-[var(--amber-ink)]",
  failed: "bg-[var(--rose-bg)] text-[var(--rose-ink)]",
  discarded: "bg-[var(--surface-3)] text-[var(--text-faint)] line-through",
};

export default async function AdminPosts({
  searchParams,
}: {
  searchParams: Promise<{ feedId?: string; status?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const feedId = sp.feedId;
  const status = sp.status;
  const d = await db();

  const where: string[] = [];
  const params: (string | number)[] = [];
  if (feedId) {
    where.push("p.feed_id = ?");
    params.push(parseInt(feedId, 10));
  }
  if (status && status !== "all") {
    where.push("p.status = ?");
    params.push(status);
  }

  const posts = await d
    .prepare(
      `SELECT p.*, f.name AS feed_name
       FROM posts p LEFT JOIN feeds f ON f.id = p.feed_id
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY p.created_at DESC LIMIT 60`
    )
    .all(...params) as unknown as (PostRow & { feed_name: string | null })[];

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-[var(--font-grotesk)] text-2xl font-black">Post Queue</h1>
        <div className="flex flex-wrap gap-2 text-xs">
          <a href="/admin/posts" className="rounded border border-[var(--border)] px-3 py-1.5 hover:border-[var(--accent)]">
            All
          </a>
          {["ready", "published", "failed", "fetched", "discarded"].map((s) => (
            <a
              key={s}
              href={`/admin/posts?status=${s}${feedId ? `&feedId=${feedId}` : ""}`}
              className={`rounded border px-3 py-1.5 capitalize ${
                status === s
                  ? "border-[var(--accent)] text-[var(--accent-2)]"
                  : "border-[var(--border)] text-[var(--text-dim)] hover:border-[var(--accent)]"
              }`}
            >
              {s}
            </a>
          ))}
        </div>
      </div>

      {feedId && (
        <p className="mb-4 text-sm text-[var(--text-dim)]">
          Filtered by feed #<span className="text-[var(--text)]">{feedId}</span> ·{" "}
          <Link href="/admin/feeds" className="text-[var(--accent-2)] underline">
            clear
          </Link>
        </p>
      )}

      <div className="glass divide-y divide-[var(--border)]">
        {posts.length === 0 && <p className="p-5 text-sm text-[var(--text-dim)]">Nothing here yet.</p>}
        {posts.map((p) => (
          <div key={p.id} className="flex items-start gap-4 px-5 py-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLES[p.status] ?? "bg-zinc-700/30 text-zinc-400"}`}
                >
                  {p.status}
                </span>
                <p className="truncate font-medium">{p.title || p.source_title}</p>
              </div>
              <p className="mt-1 truncate text-xs text-[var(--text-dim)]">
                {p.feed_name ?? "unknown feed"} · {p.llm_provider ? `spun by ${p.llm_provider}` : "not processed"} ·{" "}
                {formatRelative(p.created_at)}
                {p.error && <span className="text-red-400"> · {p.error}</span>}
              </p>
              {p.content_html && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-[var(--accent-2)]">Preview spun content</summary>
                  <div
                    className="prose mt-2 max-h-64 overflow-y-auto rounded-lg bg-[var(--surface-2)] p-3 text-xs"
                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(p.content_html.slice(0, 3000)) }}
                  />
                </details>
              )}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
              <PostActions postId={p.id} status={p.status} />
              {p.status === "published" && p.published_slug && (
                <a
                  href={`/post/${p.published_slug}`}
                  target="_blank"
                  className="text-xs text-[var(--accent-2)] underline"
                >
                  View post →
                </a>
              )}
              {p.source_url && (
                <a
                  href={p.source_url}
                  target="_blank"
                  rel="noopener"
                  className="text-xs text-[var(--text-dim)] underline"
                >
                  Source
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
