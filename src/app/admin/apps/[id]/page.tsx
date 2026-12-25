import Link from "next/link";
import { notFound } from "next/navigation";
import { db, type AppRow, type AppVersionRow } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { formatRelative } from "@/lib/utils";
import { AddVersionForm, BinaryUpload, VersionActions } from "../actions";

export const dynamic = "force-dynamic";

function statusPill(status: string) {
  if (status === "approved") return <span className="pill pill-mint">approved</span>;
  if (status === "rejected") return <span className="pill pill-rose">rejected</span>;
  return <span className="pill pill-amber">quarantined</span>;
}

function fmtSize(bytes: number | null): string {
  if (bytes == null) return "—";
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

export default async function AdminAppDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id: idStr } = await params;
  const appId = parseInt(idStr, 10);
  const d = await db();
  const app = await d.prepare("SELECT * FROM apps WHERE id = ?").get(appId) as AppRow | undefined;
  if (!app) notFound();
  const versions = await d
    .prepare("SELECT * FROM app_versions WHERE app_id = ? ORDER BY version_code DESC")
    .all(appId) as unknown as AppVersionRow[];

  return (
    <>
      <Link href="/admin/apps" className="text-xs text-[var(--accent)] hover:underline">
        ← All apps
      </Link>
      <h1 className="mt-2 font-[var(--font-grotesk)] text-2xl font-black">{app.title}</h1>
      <p className="mt-1 font-mono text-sm text-[var(--text-dim)]">
        {app.package_name}
        {app.developer ? ` · ${app.developer}` : ""}
        {app.category ? ` · ${app.category}` : ""}
      </p>
      {app.summary && <p className="mt-2 max-w-2xl text-sm text-[var(--text-dim)]">{app.summary}</p>}
      <p className="mt-1 text-xs text-[var(--text-dim)]">
        Registered {formatRelative(app.created_at)} · structural validation only — not malware
        scanning. Attached binaries stay quarantined until you approve them; approval publishes
        the version to the public catalogue.
      </p>

      <h2 className="mt-8 mb-3 text-sm font-semibold tracking-widest text-[var(--text-dim)] uppercase">
        Register version (goes to quarantine)
      </h2>
      <AddVersionForm appId={app.id} />

      <h2 className="mt-8 mb-3 text-sm font-semibold tracking-widest text-[var(--text-dim)] uppercase">
        Versions
      </h2>
      <div className="glass divide-y divide-[var(--border)]">
        {versions.length === 0 && (
          <p className="p-5 text-sm text-[var(--text-dim)]">
            No versions yet. Register one above; it will land in quarantine for review.
          </p>
        )}
        {versions.map((v) => (
          <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
            <div className="min-w-0">
              <p className="font-medium">
                {v.version_name ?? "—"}{" "}
                <span className="font-mono text-xs text-[var(--text-dim)]">code {v.version_code}</span>
              </p>
              <p className="mt-0.5 break-all font-mono text-xs text-[var(--text-dim)]">
                {fmtSize(v.size_bytes)}
                {v.min_sdk != null ? ` · min SDK ${v.min_sdk}` : ""}
                {v.sha256 ? ` · sha256 ${v.sha256.slice(0, 12)}…` : " · no hash recorded"}
                {v.file_name ? ` · ${v.file_name}` : ""}
                {` · ${formatRelative(v.created_at)}`}
              </p>
              {v.source_url && (
                <p className="mt-0.5 truncate font-mono text-xs text-[var(--text-dim)]">{v.source_url}</p>
              )}
              {v.notes && <p className="mt-0.5 text-xs text-[var(--text-dim)]">{v.notes}</p>}
            </div>
            <span className="flex flex-none flex-wrap items-center gap-3">
              {statusPill(v.status)}
              {v.status === "quarantined" && (
                <BinaryUpload
                  appId={app.id}
                  versionId={v.id}
                  hasBinary={!!v.storage_key}
                  fileName={v.file_name}
                />
              )}
              <VersionActions versionId={v.id} status={v.status} />
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
