import Link from "next/link";
import { notFound } from "next/navigation";
import { db, type AppRow, type AppVersionRow } from "@/lib/db";
import { formatRelative, siteBaseUrl, stringifyJsonLd } from "@/lib/utils";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

export const dynamic = "force-dynamic";

function fmtBytes(bytes: number | null): string {
  if (bytes == null) return "—";
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function downloadHref(appId: number, versionId: number): string {
  return `/api/apps/${appId}/versions/${versionId}/download`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ packageName: string }>;
}) {
  const { packageName } = await params;
  const app = await (await db())
    .prepare("SELECT title, summary FROM apps WHERE package_name = ?")
    .get(decodeURIComponent(packageName)) as Pick<AppRow, "title" | "summary"> | undefined;
  if (!app) return { title: "APK download" };
  return {
    title: `${app.title} APK download`,
    description:
      app.summary ??
      `Download the latest version of ${app.title} for Android from the APK Vault catalogue.`,
  };
}

export default async function AppDetailPage({
  params,
}: {
  params: Promise<{ packageName: string }>;
}) {
  const { packageName } = await params;
  const d = await db();
  const app = await d
    .prepare("SELECT * FROM apps WHERE package_name = ?")
    .get(decodeURIComponent(packageName)) as AppRow | undefined;
  if (!app) notFound();

  // Public surface: operator-approved versions only. Quarantined and
  // rejected versions never render here (and their downloads 404).
  const versions = await d
    .prepare(
      "SELECT * FROM app_versions WHERE app_id = ? AND status = 'approved' ORDER BY version_code DESC"
    )
    .all(app.id) as unknown as AppVersionRow[];
  if (versions.length === 0) notFound();

  const latest = versions[0];
  const base = siteBaseUrl();
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${base}/` },
      { "@type": "ListItem", position: 2, name: "APK downloads", item: `${base}/apps` },
      {
        "@type": "ListItem",
        position: 3,
        name: app.title,
        item: `${base}/apps/${encodeURIComponent(app.package_name)}`,
      },
    ],
  };
  const softwareApp: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: app.title,
    applicationCategory: app.category ?? "AndroidApplication",
    operatingSystem: "Android",
    softwareVersion: latest.version_name ?? String(latest.version_code),
    ...(app.summary ? { description: app.summary } : {}),
    ...(app.developer
      ? { author: { "@type": "Organization", name: app.developer } }
      : {}),
    ...(latest.storage_key
      ? {
          downloadUrl: `${base}${downloadHref(app.id, latest.id)}`,
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        }
      : {}),
    ...(latest.size_bytes != null ? { fileSize: String(latest.size_bytes) } : {}),
  };

  const facts: [string, string][] = [
    ["Package", app.package_name],
    ...(app.developer ? [["Developer", app.developer] as [string, string]] : []),
    ...(app.category ? [["Category", app.category] as [string, string]] : []),
    ["Latest version", `${latest.version_name ?? "—"} (code ${latest.version_code})`],
    ["Size", fmtBytes(latest.size_bytes)],
    ...(latest.min_sdk != null
      ? [["Requires", `Android API ${latest.min_sdk} or higher`] as [string, string]]
      : []),
    ["Updated", formatRelative(latest.updated_at)],
  ];

  return (
    <>
      <Header statusRight={`APK catalogue · ${app.package_name}`} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: stringifyJsonLd(breadcrumbs) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: stringifyJsonLd(softwareApp) }}
      />
      <main id="main-content" className="mx-auto max-w-[1280px] px-4 pb-4 sm:px-6 lg:px-8">
        <p className="mono-label pt-8">
          <Link href="/" className="transition hover:text-[var(--accent)]">Home</Link>
          <span className="mx-1.5 text-[var(--text-faint)]">/</span>
          <Link href="/apps" className="transition hover:text-[var(--accent)]">APK downloads</Link>
          <span className="mx-1.5 text-[var(--text-faint)]">/</span>
          <span className="!text-[var(--text)]">{app.title}</span>
        </p>

        <div className="mt-4 grid gap-10 lg:grid-cols-[minmax(0,1fr)_330px]">
          <div className="min-w-0">
            <h1 className="font-display text-[clamp(2rem,5vw,3.2rem)] font-bold uppercase leading-none">
              {app.title}
            </h1>
            <p className="mono-label mt-3">
              {app.package_name}
              {app.developer ? ` · ${app.developer}` : ""}
              {app.category ? ` · ${app.category}` : ""}
            </p>
            {app.summary && (
              <p className="mt-5 max-w-2xl leading-relaxed text-[var(--text-dim)]">{app.summary}</p>
            )}

            {/* Latest-version download panel */}
            <div className="glass mt-8 p-6 sm:p-8" aria-label={`Download ${app.title}`}>
              <p className="eyebrow">Latest version</p>
              <p className="font-display mt-2 text-2xl font-bold uppercase leading-none">
                {latest.version_name ?? `Version ${latest.version_code}`}
                <span className="ml-2 text-base font-medium normal-case text-[var(--text-dim)]">
                  code {latest.version_code} · {fmtBytes(latest.size_bytes)}
                </span>
              </p>
              {latest.storage_key ? (
                <a
                  href={downloadHref(app.id, latest.id)}
                  className="btn btn-primary btn-pill mt-5 inline-flex"
                >
                  Download APK
                </a>
              ) : latest.source_url ? (
                <a
                  href={latest.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline btn-pill mt-5 inline-flex"
                >
                  Get it from the developer
                </a>
              ) : (
                <p className="mt-5">
                  <span className="pill pill-amber">Hosted download coming soon</span>
                </p>
              )}
              {latest.sha256 && (
                <p className="mt-4 break-all font-mono text-xs text-[var(--text-dim)]">
                  SHA-256 {latest.sha256}
                </p>
              )}
              {latest.min_sdk != null && (
                <p className="mt-2 text-sm text-[var(--text-dim)]">
                  Requires Android API {latest.min_sdk} or higher.
                </p>
              )}
            </div>

            {/* Version history */}
            <h2 className="font-display mt-12 text-[clamp(1.4rem,3vw,2rem)] font-bold uppercase leading-none">
              Version history
            </h2>
            <div className="glass mt-4 divide-y divide-[var(--border)]">
              {versions.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium">
                      {v.version_name ?? `Version ${v.version_code}`}{" "}
                      <span className="font-mono text-xs text-[var(--text-dim)]">
                        code {v.version_code}
                      </span>
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[var(--text-dim)]">
                      {fmtBytes(v.size_bytes)}
                      {v.min_sdk != null ? ` · API ${v.min_sdk}+` : ""}
                      {` · ${formatRelative(v.updated_at)}`}
                    </p>
                  </div>
                  <span className="flex flex-none items-center gap-2">
                    {v.storage_key ? (
                      <a
                        href={downloadHref(app.id, v.id)}
                        className="btn btn-primary btn-pill btn-sm"
                      >
                        Download
                      </a>
                    ) : v.source_url ? (
                      <a
                        href={v.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-outline btn-pill btn-sm"
                      >
                        Developer page
                      </a>
                    ) : (
                      <span className="pill pill-amber">Coming soon</span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Facts rail */}
          <aside className="space-y-5 self-start lg:sticky lg:top-24">
            <div className="glass p-5">
              <p className="eyebrow">App facts</p>
              <dl className="mt-2">
                {facts.map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between gap-3 border-b border-[var(--border)] py-2.5 last:border-b-0"
                  >
                    <dt className="mono-label">{k}</dt>
                    <dd className="break-all text-right font-mono text-sm font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="glass p-5">
              <p className="eyebrow">About this listing</p>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-dim)]">
                Reviewed listings only. App names and trademarks belong to their respective
                owners; listing does not imply endorsement. Hosted files are provided as-is —
                install only software you trust. Rights holders can contact the operator for
                prompt review.
              </p>
            </div>
          </aside>
        </div>
      </main>
      <Footer />
    </>
  );
}
