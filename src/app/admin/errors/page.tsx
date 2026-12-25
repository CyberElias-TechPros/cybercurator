import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { formatRelative } from "@/lib/utils";
import { ClearErrorsButton } from "./clear-button";

export const dynamic = "force-dynamic";

interface ErrorRow {
  id: number;
  created_at: number;
  message: string;
  path: string | null;
  route: string | null;
}

export default async function AdminErrorsPage() {
  await requireAdmin();
  const d = await db();
  const total = (await d.prepare("SELECT COUNT(*) AS c FROM error_events").get() as { c: number }).c;
  const rows = await d
    .prepare(
      "SELECT id, created_at, message, path, route FROM error_events ORDER BY id DESC LIMIT 50"
    )
    .all() as unknown as ErrorRow[];

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[var(--font-grotesk)] text-2xl font-black">Error log</h1>
          <p className="mt-1 text-sm text-[var(--text-dim)]">
            Unhandled server errors, newest first. {total} recorded · last 500 kept.
          </p>
        </div>
        {total > 0 && <ClearErrorsButton />}
      </div>

      <div className="glass divide-y divide-[var(--border)]">
        {rows.length === 0 && (
          <p className="p-5 text-sm text-[var(--text-dim)]">
            No errors recorded. Unhandled server errors will appear here automatically.
          </p>
        )}
        {rows.map((r) => (
          <div key={r.id} className="px-5 py-3.5">
            <p className="break-words text-sm font-medium">{r.message}</p>
            <p className="mt-0.5 text-xs text-[var(--text-dim)]">
              {formatRelative(r.created_at)}
              {r.path ? ` · ${r.path}` : ""}
              {r.route ? ` · route: ${r.route}` : ""}
            </p>
          </div>
        ))}
      </div>
    </>
  );
}
