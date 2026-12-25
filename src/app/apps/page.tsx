import Link from "next/link";
import { db } from "@/lib/db";
import { escapeLikePattern, siteBaseUrl, stringifyJsonLd } from "@/lib/utils";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "APK Downloads",
  description:
    "Free Android APKs and games from the APK Vault catalogue — latest reviewed versions with sizes and checksums.",
};

function fmtBytes(bytes: number | null): string {
  if (bytes == null) return "—";
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

interface CatalogueRow {
  app_id: number;
  package_name: string;
  title: string;
  developer: string | null;
  category: string | null;
  summary: string | null;
  vid: number;
  version_name: string | null;
  version_code: number;
  size_bytes: number | null;
  storage_key: string | null;
  file_name: string | null;
}

export default async function AppsIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const query = q?.trim() ?? "";
  const d = await db();

  const where: string[] = [];
  const params: (string | number)[] = [];
  if (query) {
    const like = `%${escapeLikePattern(query)}%`;
    where.push("(a.title LIKE ? ESCAPE '\\' OR a.package_name LIKE ? ESCAPE '\\' OR a.developer LIKE ? ESCAPE '\\')");
    params.push(like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const rows = await d
    .prepare(
      `SELECT a.id AS app_id, a.package_name, a.title, a.developer, a.category, a.summary,
              v.id AS vid, v.version_name, v.version_code, v.size_bytes, v.storage_key, v.file_name
       FROM apps a
       JOIN app_versions v ON v.id = (
         SELECT id FROM app_versions
         WHERE app_id = a.id AND status = 'approved'
         ORDER BY version_code DESC LIMIT 1
       )
       ${whereSql}
       ORDER BY a.title ASC`
    )
    .all(...params) as unknown as CatalogueRow[];

  const base = siteBaseUrl();
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "APK Vault catalogue",
    url: `${base}/apps`,
    numberOfItems: rows.length,
    itemListElement: rows.map((r, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: r.title,
      url: `${base}/apps/${encodeURIComponent(r.package_name)}`,
    })),
  };

  return (
    <>
      <Header statusRight={`${rows.length} apps in the catalogue`} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: stringifyJsonLd(itemList) }}
      />
      <main id="main-content" className="mx-auto max-w-[1280px] px-4 pb-4 sm:px-6 lg:px-8">
        <p className="mono-label pt-8">
          <Link href="/" className="transition hover:text-[var(--accent)]">Home</Link>
          <span className="mx-1.5 text-[var(--text-faint)]">/</span>
          <span className="!text-[var(--text)]">APK downloads</span>
        </p>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-[clamp(2rem,5vw,3.2rem)] font-bold uppercase leading-none">
              APK downloads
            </h1>
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-[var(--text-dim)]">
              Free Android apps and games from the APK Vault catalogue. Every listing is
              reviewed by an operator before it appears here, with version history, sizes,
              and checksums where recorded.
            </p>
          </div>
          <form method="get" action="/apps" role="search" className="flex w-full max-w-sm gap-2">
            <label htmlFor="apps-q" className="sr-only">Search the catalogue</label>
            <input
              id="apps-q"
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Search apps & games…"
              className="field min-w-0 flex-1 !rounded-full"
            />
            <button type="submit" className="btn btn-primary btn-pill flex-none">Search</button>
          </form>
        </div>

        {rows.length === 0 ? (
          <div className="glass mt-8 p-10 text-center sm:p-14">
            <p className="font-display text-3xl font-bold uppercase">Nothing here yet</p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--text-dim)]">
              {query
                ? "No catalogue entries match that search. Try a different term."
                : "The catalogue is being stocked. Check back soon — or browse the latest stories meanwhile."}
            </p>
            <Link href="/" className="btn btn-primary btn-pill btn-sm mt-5 inline-flex">
              Read the latest stories
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((r) => (
              <article key={r.app_id} className="glass card-hover flex flex-col p-5">
                <Link
                  href={`/apps/${encodeURIComponent(r.package_name)}`}
                  className="font-display text-xl font-bold uppercase leading-tight transition hover:text-[var(--accent)]"
                >
                  {r.title}
                </Link>
                <p className="mt-1 truncate font-mono text-xs text-[var(--text-dim)]">{r.package_name}</p>
                {r.summary && (
                  <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--text-dim)]">{r.summary}</p>
                )}
                <p className="mt-3 text-sm text-[var(--text-dim)]">
                  Version {r.version_name ?? r.version_code} · {fmtBytes(r.size_bytes)}
                  {r.developer ? ` · ${r.developer}` : ""}
                </p>
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                  {r.storage_key ? (
                    <a
                      href={`/api/apps/${r.app_id}/versions/${r.vid}/download`}
                      className="btn btn-primary btn-pill btn-sm"
                    >
                      Download APK
                    </a>
                  ) : (
                    <span className="pill pill-amber">Details</span>
                  )}
                  {r.category && <span className="pill pill-mint">{r.category}</span>}
                </div>
              </article>
            ))}
          </div>
        )}

        <p className="mt-10 max-w-2xl text-sm leading-relaxed text-[var(--text-dim)]">
          App names and trademarks belong to their respective owners. Listings identify
          software only and do not imply endorsement. Hosted files are provided as-is —
          see the <Link href="/terms" className="text-[var(--accent)] hover:underline">Terms of Use</Link> for
          catalogue download terms.
        </p>
      </main>
      <Footer />
    </>
  );
}
