import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { D1Db, d1ConfigFromEnv, isD1Backend, isD1Requested } from "./d1";

// ─── Async DB abstraction ───────────────────────────────────────────────
// One async interface (`db()`) over pluggable backends. The SQLite backend
// below (node:sqlite file under DATA_DIR, durability on serverless via the
// R2 snapshot sync in db-sync.ts) is the default; the interface is shaped so
// a hosted-SQL backend (Cloudflare D1 over its REST API, see d1.ts) slots in
// behind `DB_DRIVER=d1` + CF env vars without call sites changing again. All callers `await`:
//   const d = await db();
//   const rows = await d.prepare("...").all(...) as Row[];
//   await d.prepare("...").run(...);
//   await d.exec("...");
// Statement results mirror node:sqlite's shapes (run → {changes,
// lastInsertRowid} as plain numbers).
//
// Driver resolution (SQLite backend): resolved at RUNTIME so it is never
// bundled. An optional `better-sqlite3` native fallback is only tried if
// `node:sqlite` is missing; it is NOT a declared dependency, so builds never
// compile its native addon (which fails on newer Vercel Node).
//
// Where the DB file lives: an explicit DATA_DIR wins; on Vercel the project
// directory is read-only and only /tmp is writable (state survives across
// cold starts via the R2 snapshot, not the local file); elsewhere, data/
// next to the app. Falling back to the OS temp dir keeps a bad DATA_DIR from
// crashing module import on every route.
function resolveDataDir(): string {
  const preferred = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : process.env.VERCEL
      ? path.join(os.tmpdir(), "cybercurator-data")
      : path.join(process.cwd(), "data");
  try {
    fs.mkdirSync(preferred, { recursive: true });
    return preferred;
  } catch (e) {
    const fallback = path.join(os.tmpdir(), "cybercurator-data");
    console.warn(`[db] DATA_DIR ${preferred} is not writable (${(e as Error).message}); falling back to ${fallback}`);
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}
export const DATA_DIR = resolveDataDir();

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface Statement {
  get(...params: unknown[]): Promise<unknown>;
  all(...params: unknown[]): Promise<unknown[]>;
  run(...params: unknown[]): Promise<RunResult>;
}

export interface Db {
  prepare(sql: string): Statement;
  exec(sql: string): Promise<void>;
}

type DbLike = {
  exec(sql: string): unknown;
  prepare(sql: string): {
    run(...args: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    get(...args: unknown[]): unknown;
    all(...args: unknown[]): unknown[];
  };
};

/** node:sqlite handle behind the async Db interface (sync calls, wrapped). */
class SqliteDb implements Db {
  constructor(private readonly raw: DbLike) {}

  prepare(sql: string): Statement {
    const stmt = this.raw.prepare(sql);
    return {
      get: async (...params: unknown[]) => stmt.get(...params),
      all: async (...params: unknown[]) => stmt.all(...params),
      run: async (...params: unknown[]): Promise<RunResult> => {
        const r = stmt.run(...params);
        return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
      },
    };
  }

  async exec(sql: string): Promise<void> {
    this.raw.exec(sql);
  }
}

function openDriver(file: string): DbLike {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- driver resolved at runtime, never bundled (see below)
  const { createRequire } = require("node:module") as typeof import("node:module");
  const r = createRequire(__filename);
  try {
    // Built-in driver (Node 22.5+ / 23.4+ / 24+). Resolved at RUNTIME so it
    // is never bundled: on a Vercel function (Node 22.x) this throws and we
    // fall through to the native fallback.
    const mod = r("node:sqlite") as { DatabaseSync?: new (p: string, o?: { open?: boolean }) => DbLike };
    if (mod.DatabaseSync) {
      const handle = new mod.DatabaseSync(file, { open: true });
      console.log("[db] driver: node:sqlite");
      return handle;
    }
  } catch { /* older Node: node:sqlite unavailable */ }
  try {
    // Optional fallback only (undeclared dependency). Present in some
    // self-hosted environments; never installed on Vercel.
    const BetterSqlite3 = r("better-sqlite3") as { new (p: string): DbLike };
    const handle = new BetterSqlite3(file);
    console.log("[db] driver: better-sqlite3 fallback");
    return handle;
  } catch {
    throw new Error(
      "No SQLite driver available: runtime lacks node:sqlite and better-sqlite3 is not installed. " +
      "Use Node >= 24 (or 22.5+ with --experimental-sqlite) or install better-sqlite3."
    );
  }
}

let ready: Promise<Db> | null = null;

async function initDb(): Promise<Db> {
  if (isD1Backend()) {
    const cfg = d1ConfigFromEnv();
    if (cfg) {
      const handle = new D1Db(cfg);
      await migrate(handle);
      console.log(`[db] backend: Cloudflare D1 (database ${cfg.databaseId.slice(0, 8)}…)`);
      return handle;
    }
  }
  if (isD1Requested()) {
    console.warn("[db] DB_DRIVER=d1 but the D1 env vars are incomplete (need CF_ACCOUNT_ID, CF_API_TOKEN, D1_DATABASE_ID) — falling back to SQLite");
  }
  const file = path.join(DATA_DIR, "cybercurator.db");
  const raw = openDriver(file);
  raw.exec("PRAGMA journal_mode = WAL;");
  raw.exec("PRAGMA foreign_keys = ON;");
  raw.exec("PRAGMA busy_timeout = 5000;");
  raw.exec("PRAGMA synchronous = NORMAL;");
  const handle = new SqliteDb(raw);
  await migrate(handle);
  return handle;
}

/**
 * The process-wide DB client. The first call opens the backend and runs
 * migrations; concurrent/later callers share the same promise. A failed
 * init clears the cache so the next call can retry (e.g. transient FS or
 * driver errors) instead of poisoning the process forever.
 *
 * Serverless snapshot restore (db-sync) must complete BEFORE first use on
 * the SQLite backend — entrypoints await `ensureDbReady()` (see
 * instrumentation.ts / pipeline) exactly as before.
 */
export function db(): Promise<Db> {
  if (!ready) {
    ready = initDb().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

/**
 * Run the schema migrations against any backend handle. Used by the
 * copy-over migration endpoint, which targets a D1 database that is not
 * (yet) the live backend.
 */
export async function ensureSchema(database: Db): Promise<void> {
  await migrate(database);
}

/** Open an existing SQLite file behind the Db interface (migration source). */
export function openSqliteDbAt(file: string): Db {
  return new SqliteDb(openDriver(file));
}

/** Which backend db() serves from, plus D1 diagnostics for /api/health. */
export function dbBackendInfo(): { backend: "d1" | "sqlite"; d1_requested: boolean; d1_configured: boolean } {
  const configured = d1ConfigFromEnv() !== null;
  const requested = isD1Requested();
  return { backend: requested && configured ? "d1" : "sqlite", d1_requested: requested, d1_configured: configured };
}

// ─── Schema ────────────────────────────────────────────────────────────────
// Migration strategy: idempotent CREATE TABLE IF NOT EXISTS + additive
// ALTER TABLE ... ADD COLUMN guarded by a migrations table so each column is
// only added once. This keeps upgrades non-destructive.
async function migrate(database: Db) {
  await database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id    TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feeds (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      name           TEXT NOT NULL,
      url            TEXT NOT NULL UNIQUE,
      category       TEXT DEFAULT 'News',
      interval_minutes INTEGER NOT NULL DEFAULT 60,
      max_items      INTEGER NOT NULL DEFAULT 5,
      active         INTEGER NOT NULL DEFAULT 1,
      preferred_provider TEXT,
      last_run_at    INTEGER,
      last_error     TEXT,
      locked_at      INTEGER,
      locked_by      TEXT,
      created_at     INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS posts (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      feed_id        INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
      guid           TEXT NOT NULL,
      source_url     TEXT,
      source_title   TEXT,
      source_html    TEXT,
      title          TEXT NOT NULL,
      content_html   TEXT,
      excerpt_text   TEXT,
      category       TEXT,
      og_image       TEXT,
      media_json     TEXT,
      status         TEXT NOT NULL DEFAULT 'fetched',
      llm_provider   TEXT,
      word_count     INTEGER,
      read_minutes   INTEGER,
      published_slug TEXT UNIQUE,
      published_at   INTEGER,
      view_count     INTEGER NOT NULL DEFAULT 0,
      error          TEXT,
      created_at     INTEGER NOT NULL,
      updated_at     INTEGER NOT NULL,
      UNIQUE (feed_id, guid)
    );
    CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status);
    CREATE INDEX IF NOT EXISTS idx_posts_published ON posts(status, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_feed ON posts(feed_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS runs (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      feed_id    INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
      status     TEXT NOT NULL DEFAULT 'running',
      fetched    INTEGER NOT NULL DEFAULT 0,
      published  INTEGER NOT NULL DEFAULT 0,
      failed     INTEGER NOT NULL DEFAULT 0,
      started_at INTEGER NOT NULL,
      finished_at INTEGER,
      log        TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_runs_feed ON runs(feed_id, started_at DESC);

    CREATE TABLE IF NOT EXISTS provider_stats (
      provider    TEXT NOT NULL,
      model       TEXT,
      status      TEXT NOT NULL,
      ms          INTEGER,
      detail      TEXT,
      created_at  INTEGER NOT NULL,
      PRIMARY KEY (provider, created_at)
    );
    CREATE INDEX IF NOT EXISTS idx_provider_stats_time ON provider_stats(created_at DESC);

    CREATE TABLE IF NOT EXISTS error_events (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at  INTEGER NOT NULL,
      message     TEXT NOT NULL,
      path        TEXT,
      route       TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_error_events_time ON error_events(created_at DESC);

    -- Store v2 catalogue. Phase 1: internal registry + quarantine.
    -- Phase 2 (owner waived the doc-27 legal gate 2026-12-23): public
    -- catalogue pages + hosted binaries for operator-approved versions.
    CREATE TABLE IF NOT EXISTS apps (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      package_name  TEXT NOT NULL UNIQUE,
      title         TEXT NOT NULL,
      developer     TEXT,
      category      TEXT,
      summary       TEXT,
      created_at    INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS app_versions (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      app_id        INTEGER NOT NULL REFERENCES apps(id),
      version_name  TEXT,
      version_code  INTEGER NOT NULL,
      size_bytes    INTEGER,
      sha256        TEXT,
      min_sdk       INTEGER,
      storage_key   TEXT,
      file_name     TEXT,
      status        TEXT NOT NULL DEFAULT 'quarantined'
                    CHECK (status IN ('quarantined', 'approved', 'rejected')),
      source_url    TEXT,
      notes         TEXT,
      created_at    INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL,
      UNIQUE (app_id, version_code)
    );
    CREATE INDEX IF NOT EXISTS idx_app_versions_app ON app_versions(app_id, version_code DESC);
    CREATE INDEX IF NOT EXISTS idx_app_versions_status ON app_versions(status, created_at DESC);
  `);

  // Additive column migrations (idempotent).
  const applied = new Set(
    ((await database.prepare("SELECT id FROM schema_migrations").all()) as { id: string }[]).map((r) => r.id)
  );
  const feedColumns = new Set(
    ((await database.prepare("SELECT name FROM pragma_table_info('feeds')").all()) as { name: string }[]).map((r) => r.name)
  );
  const addFeedColumn = async (id: string, column: string, sql: string) => {
    if (applied.has(id) || feedColumns.has(column)) return;
    try {
      await database.exec(sql);
      await database.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(id, Date.now());
      feedColumns.add(column);
    } catch (e) {
      // If the column already exists (concurrent boot), ignore.
      console.warn(`[db] migration ${id} skipped: ${(e as Error).message}`);
    }
  };

  await addFeedColumn("v2_feed_preferred_provider", "preferred_provider", "ALTER TABLE feeds ADD COLUMN preferred_provider TEXT;");
  await addFeedColumn("v3_feed_lock_at", "locked_at", "ALTER TABLE feeds ADD COLUMN locked_at INTEGER;");
  await addFeedColumn("v3_feed_lock_by", "locked_by", "ALTER TABLE feeds ADD COLUMN locked_by TEXT;");

  const postColumns = new Set(
    ((await database.prepare("SELECT name FROM pragma_table_info('posts')").all()) as { name: string }[]).map((r) => r.name)
  );
  const addPostColumn = async (id: string, column: string, sql: string) => {
    if (applied.has(id) || postColumns.has(column)) return;
    try {
      await database.exec(sql);
      await database.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(id, Date.now());
      postColumns.add(column);
    } catch (e) {
      console.warn(`[db] migration ${id} skipped: ${(e as Error).message}`);
    }
  };
  await addPostColumn("v4_post_view_count", "view_count", "ALTER TABLE posts ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0;");
  await addPostColumn("v5_post_og_image_640", "og_image_640", "ALTER TABLE posts ADD COLUMN og_image_640 TEXT;");
  await addPostColumn("v6_post_og_image_1280", "og_image_1280", "ALTER TABLE posts ADD COLUMN og_image_1280 TEXT;");
  await database.exec(`CREATE INDEX IF NOT EXISTS idx_posts_views ON posts(status, view_count DESC);`);

  const appVersionColumns = new Set(
    ((await database.prepare("SELECT name FROM pragma_table_info('app_versions')").all()) as { name: string }[]).map((r) => r.name)
  );
  const addAppVersionColumn = async (id: string, column: string, sql: string) => {
    if (applied.has(id) || appVersionColumns.has(column)) return;
    try {
      await database.exec(sql);
      await database.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(id, Date.now());
      appVersionColumns.add(column);
    } catch (e) {
      console.warn(`[db] migration ${id} skipped: ${(e as Error).message}`);
    }
  };
  await addAppVersionColumn("v7_app_version_storage_key", "storage_key", "ALTER TABLE app_versions ADD COLUMN storage_key TEXT;");
  await addAppVersionColumn("v8_app_version_file_name", "file_name", "ALTER TABLE app_versions ADD COLUMN file_name TEXT;");
}

// ─── Convenience row types ────────────────────────────────────────────────
export interface FeedRow {
  id: number;
  name: string;
  url: string;
  category: string;
  interval_minutes: number;
  max_items: number;
  active: number;
  preferred_provider: string | null;
  last_run_at: number | null;
  last_error: string | null;
  locked_at: number | null;
  locked_by: string | null;
  created_at: number;
}

export interface PostRow {
  id: number;
  feed_id: number;
  guid: string;
  source_url: string | null;
  source_title: string | null;
  source_html: string | null;
  title: string;
  content_html: string | null;
  excerpt_text: string | null;
  category: string | null;
  og_image: string | null;
  og_image_640: string | null;
  og_image_1280: string | null;
  media_json: string | null;
  status: string;
  llm_provider: string | null;
  word_count: number | null;
  read_minutes: number | null;
  published_slug: string | null;
  published_at: number | null;
  view_count: number;
  error: string | null;
  created_at: number;
  updated_at: number;
}

export interface AppRow {
  id: number;
  package_name: string;
  title: string;
  developer: string | null;
  category: string | null;
  summary: string | null;
  created_at: number;
  updated_at: number;
}

export interface AppVersionRow {
  id: number;
  app_id: number;
  version_name: string | null;
  version_code: number;
  size_bytes: number | null;
  sha256: string | null;
  min_sdk: number | null;
  storage_key: string | null;
  file_name: string | null;
  status: string;
  source_url: string | null;
  notes: string | null;
  created_at: number;
  updated_at: number;
}

export interface RunRow {
  id: number;
  feed_id: number;
  status: string;
  fetched: number;
  published: number;
  failed: number;
  started_at: number;
  finished_at: number | null;
  log: string | null;
}

export const now = () => Date.now();

/**
 * Record a spin attempt so the per-provider dashboard can show which gateways
 * actually served recent posts and their success / rate-limit failure rates.
 * Best-effort: a stats write failure must never block the curation pipeline.
 */
export async function recordProviderStat(
  provider: string,
  model: string | null,
  status: "ok" | "error",
  ms: number | null = null,
  detail: string | null = null
): Promise<void> {
  try {
    const d = await db();
    const stmt = d.prepare(
      `INSERT OR IGNORE INTO provider_stats (provider, model, status, ms, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    // PRIMARY KEY (provider, created_at) would silently drop same-millisecond
    // rows from a fast fallback chain; nudge the timestamp until it sticks.
    let ts = Date.now();
    for (let attempt = 0; attempt < 10; attempt++) {
      const r = await stmt.run(provider, model, status, ms, detail, ts);
      if (r.changes > 0) break;
      ts++;
    }
  } catch {
    // ignore
  }
}

/**
 * Retention cleanup: bound the growth of history tables that ride along in
 * every serverless DB snapshot. Deletes run history older than 30 days,
 * provider stats older than 90 days, and discarded posts older than 90 days.
 * Returns the number of rows removed (best-effort).
 */
export async function purgeRetentionData(): Promise<number> {
  try {
    const d = await db();
    const t = Date.now();
    const day = 24 * 60 * 60 * 1000;
    let removed = 0;
    removed += (await d.prepare("DELETE FROM runs WHERE status != 'running' AND started_at < ?").run(t - 30 * day)).changes;
    removed += (await d.prepare("DELETE FROM provider_stats WHERE created_at < ?").run(t - 90 * day)).changes;
    removed += (
      await d.prepare("DELETE FROM posts WHERE status = 'discarded' AND updated_at < ?").run(t - 90 * day)
    ).changes;
    if (removed > 0) console.log(`[db] retention purge removed ${removed} stale rows`);
    return removed;
  } catch {
    return 0;
  }
}

/**
 * Return a stable, random 8-hex identifier for this process. Used by the
 * in-process scheduler as a lock key so two nodes sharing one DB don't
 * double-run a feed in the same tick window.
 */
export function instanceId(): string {
  const g = globalThis as { __ccInstance?: string };
  if (!g.__ccInstance) {
    g.__ccInstance = randomUUID().replace(/-/g, "").slice(0, 8);
  }
  return g.__ccInstance;
}
