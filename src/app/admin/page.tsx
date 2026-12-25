import { db, type RunRow } from "@/lib/db";
import { formatRelative } from "@/lib/utils";
import { requireAdmin } from "@/lib/admin-guard";
import Link from "next/link";
import { OneOffIngest } from "./ingest";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function AdminDashboard() {
  await requireAdmin();
  const d = await db();
  const feeds = await d.prepare("SELECT COUNT(*) AS c FROM feeds").get() as { c: number };
  const activeFeeds = await d.prepare("SELECT COUNT(*) AS c FROM feeds WHERE active = 1").get() as { c: number };
  const published = await d.prepare("SELECT COUNT(*) AS c FROM posts WHERE status = 'published'").get() as { c: number };
  const ready = await d.prepare("SELECT COUNT(*) AS c FROM posts WHERE status = 'ready'").get() as { c: number };
  const failed = await d.prepare("SELECT COUNT(*) AS c FROM posts WHERE status = 'failed'").get() as { c: number };

  const recentRuns = await d
    .prepare(
      `SELECT r.*, f.name AS feed_name
       FROM runs r JOIN feeds f ON f.id = r.feed_id
       ORDER BY r.started_at DESC LIMIT 8`
    )
    .all() as unknown as (RunRow & { feed_name: string })[];

  const settings = await getSettings();
  const errorCount = (await d.prepare("SELECT COUNT(*) AS c FROM error_events").get() as { c: number }).c;
  const recentErrors = await d
    .prepare("SELECT id, created_at, message, path FROM error_events ORDER BY id DESC LIMIT 5")
    .all() as unknown as { id: number; created_at: number; message: string; path: string | null }[];

  const stats = [
    { label: "Feeds", value: activeFeeds.c, sub: `${feeds.c} total` },
    { label: "Published", value: published.c, sub: "live on blog" },
    { label: "Ready", value: ready.c, sub: "awaiting publish" },
    { label: "Failed", value: failed.c, sub: "need attention" },
  ];

  return (
    <>
      <h1 className="mb-6 font-[var(--font-grotesk)] text-2xl font-black">Dashboard</h1>
      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="glass p-5">
            <p className="text-xs font-medium tracking-widest text-[var(--text-dim)] uppercase">{s.label}</p>
            <p className="mt-2 text-3xl font-black">{s.value}</p>
            <p className="mt-1 text-xs text-[var(--text-dim)]">{s.sub}</p>
          </div>
        ))}
      </div>

      {ready.c > 0 && !settings.autoPublish && (
        <div className="glass mb-8 p-5 text-sm text-[var(--text-dim)]">
          <strong className="text-[var(--text)]">
            {ready.c} {ready.c === 1 ? "story is" : "stories are"} processed and waiting in review.
          </strong>{" "}
          Auto-publish is off, so nothing reaches the homepage until you publish{" "}
          {ready.c === 1 ? "it" : "them"} from{" "}
          <Link href="/admin/posts" className="text-[var(--accent)] hover:underline">
            Posts
          </Link>{" "}
          — or turn on auto-publish in{" "}
          <Link href="/admin/settings" className="text-[var(--accent)] hover:underline">
            Settings
          </Link>
          .
        </div>
      )}

      <h2 className="mb-3 text-sm font-semibold tracking-widest text-[var(--text-dim)] uppercase">Recent runs</h2>
      <div className="glass divide-y divide-[var(--border)]">
        {recentRuns.length === 0 && <p className="p-5 text-sm text-[var(--text-dim)]">No runs yet.</p>}
        {recentRuns.map((r) => (
          <div key={r.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium">{r.feed_name}</p>
              <p className="text-xs text-[var(--text-dim)]">
                {formatRelative(r.started_at)} · {r.status}
              </p>
            </div>
            <div className="flex shrink-0 gap-3 text-xs">
              <span className="text-[var(--accent-2)]">{r.fetched} fetched</span>
              <span className="text-emerald-400">{r.published} pub</span>
              {r.failed > 0 && <span className="text-red-400">{r.failed} failed</span>}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8 flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-widest text-[var(--text-dim)] uppercase">
          Server errors
        </h2>
        <Link href="/admin/errors" className="text-xs text-[var(--accent)] hover:underline">
          View all ({errorCount})
        </Link>
      </div>
      <div className="glass mt-3 divide-y divide-[var(--border)]">
        {recentErrors.length === 0 && (
          <p className="p-5 text-sm text-[var(--text-dim)]">No unhandled errors recorded.</p>
        )}
        {recentErrors.map((e) => (
          <div key={e.id} className="px-5 py-3">
            <p className="truncate text-sm font-medium">{e.message}</p>
            <p className="text-xs text-[var(--text-dim)]">
              {formatRelative(e.created_at)}
              {e.path ? ` · ${e.path}` : ""}
            </p>
          </div>
        ))}
      </div>

      <OneOffIngest />
    </>
  );
}
