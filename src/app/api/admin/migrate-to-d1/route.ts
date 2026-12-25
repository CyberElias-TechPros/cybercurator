import { NextResponse } from "next/server";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isAuthed, err, rateLimit } from "@/lib/api-helpers";
import { D1Db, d1ConfigFromEnv, d1MissingEnvNames, isD1Backend } from "@/lib/d1";
import { DATA_DIR, ensureSchema, openSqliteDbAt, type Db } from "@/lib/db";
import { downloadSnapshotBytes } from "@/lib/db-sync";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * One-time copy-over migration: SQLite (source of truth today) → Cloudflare D1.
 *
 * POST /api/admin/migrate-to-d1  { "confirm": "migrate" }
 *   - admin auth required (session cookie or Authorization: Bearer ADMIN_TOKEN)
 *   - requires CF_ACCOUNT_ID / CF_API_TOKEN / D1_DATABASE_ID in the env
 *   - copies from the R2 snapshot (the canonical merged state), falling back
 *     to the local SQLite file when no snapshot exists
 *   - wipe-and-copy per table, so re-running is safe and idempotent
 *   - preserves every id/slug/setting exactly; verifies row counts after
 *
 * Cutover sequence for the operator:
 *   1. create the D1 database + token (Account → D1 → Edit), set the three
 *      CF env vars in Vercel (leave DB_DRIVER unset for now)
 *   2. POST this endpoint once
 *   3. set DB_DRIVER=d1 and redeploy; /api/health then reports backend "d1"
 *      and the R2 snapshot sync stands down (D1 itself is durable)
 *
 * If DB_DRIVER=d1 is already live, this endpoint refuses unless the body
 * also carries { "force": true } — re-copying would discard writes made
 * against D1 since cutover.
 */

// Children before parents so FK constraints hold during the wipe; parents
// first on the way back in. (settings/provider_stats/error_events/
// schema_migrations have no FKs.)
const DELETE_ORDER = [
  "app_versions", "posts", "runs", "feeds", "apps",
  "error_events", "provider_stats", "settings", "schema_migrations",
];
const INSERT_ORDER = [
  "feeds", "apps", "settings", "schema_migrations",
  "provider_stats", "error_events", "posts", "runs", "app_versions",
];

const MAX_BATCH_BYTES = 384 * 1024;

function rowValue(v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number" || typeof v === "string") return v;
  return String(v);
}

async function tableColumns(db: Db, table: string): Promise<string[]> {
  // Table names come from the fixed lists above, never from the request.
  const rows = (await db
    .prepare(`SELECT name FROM pragma_table_info('${table}')`)
    .all()) as { name: string }[];
  return rows.map((r) => r.name);
}

async function tableCount(db: Db, table: string): Promise<number> {
  const row = (await db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get()) as { c: number };
  return Number(row.c);
}

async function copyTable(
  d1: D1Db,
  source: Db,
  table: string
): Promise<{ source: number; target: number }> {
  const columns = await tableColumns(source, table);
  const rows = (await source.prepare(`SELECT * FROM ${table}`).all()) as Record<string, unknown>[];
  if (rows.length === 0) return { source: 0, target: await tableCount(d1, table) };

  const placeholders = columns.map(() => "?").join(", ");
  const sql = `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})`;
  const maxStatements = table === "posts" ? 20 : 100; // posts carry big HTML bodies

  let batch: { sql: string; params: (string | number | null)[] }[] = [];
  let batchBytes = 0;
  const flush = async () => {
    if (batch.length === 0) return;
    await d1.batch(batch);
    batch = [];
    batchBytes = 0;
  };
  for (const row of rows) {
    const params = columns.map((c) => rowValue(row[c]));
    const stmt = { sql, params };
    const size = JSON.stringify(stmt).length;
    if (batch.length >= maxStatements || (batch.length > 0 && batchBytes + size > MAX_BATCH_BYTES)) {
      await flush();
    }
    batch.push(stmt);
    batchBytes += size;
  }
  await flush();
  return { source: rows.length, target: await tableCount(d1, table) };
}

export async function POST(req: Request) {
  const t0 = Date.now();
  try {
    if (!isAuthed(req)) return err(401, "Authentication required");
    if (!rateLimit(req, "migrate-to-d1", 3, 60_000)) return err(429, "Too many migration attempts — slow down");

    const body = (await req.json().catch(() => ({}))) as { confirm?: unknown; force?: unknown };
    if (body?.confirm !== "migrate") {
      return err(400, 'Refusing to run without confirmation. POST {"confirm":"migrate"} (add "force":true only to overwrite a live D1 backend).');
    }

    const cfg = d1ConfigFromEnv();
    if (!cfg) {
      return err(400, `D1 is not configured. Set: ${d1MissingEnvNames().join(", ")} (create the database + token in Cloudflare: Account → Workers & Pages → D1 → Edit).`);
    }

    if (isD1Backend() && body.force !== true) {
      return err(409, "DB_DRIVER=d1 is already live: re-copying from the SQLite snapshot would discard writes made against D1 since cutover. Pass {\"confirm\":\"migrate\",\"force\":true} only if you really mean to roll D1 back to the snapshot state.");
    }

    // ── Source: R2 snapshot first (canonical), local file as fallback ──
    let bytes: Buffer | null = null;
    let sourceLabel = "";
    let snapshotError: string | null = null;
    try {
      bytes = await downloadSnapshotBytes();
    } catch (e) {
      snapshotError = (e as Error).message;
    }
    if (bytes && bytes.length > 0) {
      sourceLabel = "R2 snapshot (db/cybercurator-latest.db)";
    } else {
      const localFile = path.join(DATA_DIR, "cybercurator.db");
      if (fs.existsSync(localFile) && fs.statSync(localFile).size > 0) {
        bytes = fs.readFileSync(localFile);
        sourceLabel = snapshotError
          ? `local SQLite file (R2 snapshot unavailable: ${snapshotError})`
          : "local SQLite file (no R2 snapshot exists yet)";
      }
    }
    if (!bytes) {
      return err(400, "Nothing to copy: no R2 snapshot and no local database file found.");
    }

    const tmpFile = path.join(os.tmpdir(), `cc-migrate-${Date.now()}.db`);
    fs.writeFileSync(tmpFile, bytes);
    try {
      const source = openSqliteDbAt(tmpFile);
      const d1 = new D1Db(cfg);
      await ensureSchema(d1);

      for (const table of DELETE_ORDER) {
        await d1.prepare(`DELETE FROM ${table}`).run();
      }

      const tables: Record<string, { source: number; target: number }> = {};
      let mismatches = 0;
      for (const table of INSERT_ORDER) {
        const result = await copyTable(d1, source, table);
        tables[table] = result;
        if (result.source !== result.target) mismatches++;
      }

      const totalRows = Object.values(tables).reduce((n, t) => n + t.target, 0);
      const report = { source: sourceLabel, tables, total_rows: totalRows, ms: Date.now() - t0 };
      if (mismatches > 0) {
        console.error("[migrate-to-d1] row-count mismatch after copy:", report);
        return NextResponse.json(
          { ok: false, error: `${mismatches} table(s) have mismatched row counts after copy — see tables. Re-running is safe (wipe-and-copy).`, ...report },
          { status: 500 }
        );
      }
      console.log(`[migrate-to-d1] copied ${totalRows} rows from ${sourceLabel} to D1`);
      return NextResponse.json({ ok: true, ...report });
    } finally {
      try { fs.unlinkSync(tmpFile); } catch { /* ignore */ }
    }
  } catch (e) {
    console.error("[migrate-to-d1] failed:", e);
    return err(500, `Migration failed: ${(e as Error).message}. If it stopped mid-copy, D1 may hold partial data — fix the cause and re-run; the copy is wipe-and-copy idempotent.`);
  }
}
