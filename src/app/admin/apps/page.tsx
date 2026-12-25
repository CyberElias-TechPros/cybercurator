import Link from "next/link";
import { db, type AppRow, type AppVersionRow } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { AddAppForm } from "./actions";

export const dynamic = "force-dynamic";

export default async function AdminAppsPage() {
  await requireAdmin();
  const d = await db();
  const apps = await d.prepare("SELECT * FROM apps ORDER BY title ASC").all() as unknown as AppRow[];
  const versions = await d
    .prepare("SELECT app_id, status FROM app_versions")
    .all() as unknown as Pick<AppVersionRow, "app_id" | "status">[];

  const counts = new Map<number, { total: number; quarantined: number }>();
  for (const v of versions) {
    const c = counts.get(v.app_id) ?? { total: 0, quarantined: 0 };
    c.total += 1;
    if (v.status === "quarantined") c.quarantined += 1;
    counts.set(v.app_id, c);
  }
  const quarantinedTotal = versions.filter((v) => v.status === "quarantined").length;

  return (
    <>
      <h1 className="mb-6 font-[var(--font-grotesk)] text-2xl font-black">App catalogue</h1>

      <div className="glass mb-6 p-5 text-sm leading-relaxed text-[var(--text-dim)]">
        <span className="font-semibold text-[var(--text)]">Catalogue live (phase 2).</span>{" "}
        Entries sit in quarantine until an operator reviews them. Approved versions appear in the
        public catalogue at <span className="font-mono text-xs">/apps</span>; approved versions with
        an attached binary (presigned upload straight to R2 — bucket CORS must allow PUT from this
        origin) are directly downloadable. The doc-27 legal gate was waived by the owner on
        2026-12-23 (<span className="font-mono text-xs">docs/skills/27-store-v2-gate.md</span> §6).
        Structural validation only — this is not malware scanning.
      </div>

      <p className="mb-6 text-sm text-[var(--text-dim)]">
        {apps.length} app{apps.length === 1 ? "" : "s"} · {quarantinedTotal} version
        {quarantinedTotal === 1 ? "" : "s"} awaiting review
      </p>

      <h2 className="mb-3 text-sm font-semibold tracking-widest text-[var(--text-dim)] uppercase">
        Register app
      </h2>
      <AddAppForm />

      <h2 className="mt-8 mb-3 text-sm font-semibold tracking-widest text-[var(--text-dim)] uppercase">
        Registered apps
      </h2>
      <div className="glass divide-y divide-[var(--border)]">
        {apps.length === 0 && (
          <p className="p-5 text-sm text-[var(--text-dim)]">
            No apps registered yet. Register one above to start the quarantine intake flow.
          </p>
        )}
        {apps.map((a) => {
          const c = counts.get(a.id) ?? { total: 0, quarantined: 0 };
          return (
            <Link
              key={a.id}
              href={`/admin/apps/${a.id}`}
              className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm transition hover:bg-[var(--surface-2)]"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{a.title}</span>
                <span className="block truncate font-mono text-xs text-[var(--text-dim)]">
                  {a.package_name}
                  {a.category ? ` · ${a.category}` : ""}
                </span>
              </span>
              <span className="flex flex-none items-center gap-2 text-xs">
                {c.quarantined > 0 && (
                  <span className="pill pill-amber">{c.quarantined} in quarantine</span>
                )}
                <span className="text-[var(--text-dim)]">
                  {c.total} version{c.total === 1 ? "" : "s"}
                </span>
              </span>
            </Link>
          );
        })}
      </div>
    </>
  );
}
