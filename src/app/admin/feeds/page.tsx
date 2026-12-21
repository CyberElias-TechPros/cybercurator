import { db, type FeedRow } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { FeedsClient } from "./feeds-client";

export const dynamic = "force-dynamic";

export default async function AdminFeeds() {
  await requireAdmin();
  const d = db();
  const feeds = d.prepare("SELECT * FROM feeds ORDER BY created_at DESC").all() as unknown as FeedRow[];

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-[var(--font-grotesk)] text-2xl font-black">Feeds</h1>
      </div>
      <FeedsClient feeds={feeds as unknown as import("./feeds-client").FeedItem[]} />
    </>
  );
}
