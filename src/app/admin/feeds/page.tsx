import { db, type FeedRow } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { FeedsClient } from "./feeds-client";

export const dynamic = "force-dynamic";

export default async function AdminFeeds() {
  await requireAdmin();
  const d = await db();
  const rows = await d.prepare("SELECT * FROM feeds ORDER BY created_at DESC").all() as unknown as FeedRow[];
  const feeds = rows.map((f) => ({
    id: f.id,
    name: f.name,
    url: f.url,
    category: f.category,
    interval_minutes: f.interval_minutes,
    max_items: f.max_items,
    active: f.active,
    preferred_provider: f.preferred_provider,
    last_run_at: f.last_run_at,
    last_error: f.last_error,
  }));

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-[var(--font-grotesk)] text-2xl font-black">Feeds</h1>
      </div>
      <FeedsClient feeds={feeds} />
    </>
  );
}
