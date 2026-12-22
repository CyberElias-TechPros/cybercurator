import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";

// ─── Single, process-wide SQLite handle ─────────────────────────────────
// Driver: the built-in `node:sqlite` (zero deps, available Node 22.5+/
// 23.4+/24+). Resolved at RUNTIME so it is never bundled. An optional
// `better-sqlite3` native fallback is only tried if `node:sqlite` is
// missing from the runtime; it is NOT a declared dependency, so builds
// never compile its native addon (which fails on newer Vercel Node).
// Both expose the same tiny surface we use: exec / prepare().get/.all/.run.
//
// Where the DB file lives: an explicit DATA_DIR wins; on Vercel the project
// directory is read-only, so default to the writable ephemeral /var (state
// survives across cold starts via the R2 snapshot, not the local file);
// elsewhere, data/ next to the app.
export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : process.env.VERCEL
    ? "/var/cc-data"
    : path.join(process.cwd(), "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

type DbLike = {
  exec(sql: string): unknown;
  prepare(sql: string): {
    run(...args: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    get(...args: unknown[]): unknown;
    all(...args: unknown[]): unknown[];
  };
};

let _db: DbLike | null = null;
let _dbLock = false;

function openDriver(file: string): DbLike {
  const { createRequire } = require("node:module") as typeof import("node:module");
  const r = createRequire(__filename);
  try {
    // Built-in driver (Node 22.5+ / 23.4+ / 24+). Resolved at RUNTIME so it
    // is never bundled: on a Vercel function (Node 22.x) this throws and we
    // fall through to the native fallback.
    const mod = r("node:sqlite") as { DatabaseSync?: new (p: string, o?: { open?: boolean }) => DbLike };
    if (mod.DatabaseSync) {
      _db = new mod.DatabaseSync(file, { open: true });
      console.log("[db] driver: node:sqlite");
      return _db;
    }
  } catch { /* older Node: node:sqlite unavailable */ }
  try {
    // Optional fallback only (undeclared dependency). Present in some
    // self-hosted environments; never installed on Vercel.
    const BetterSqlite3 = r("better-sqlite3") as { new (p: string): DbLike };
    _db = new BetterSqlite3(file);
    console.log("[db] driver: better-sqlite3 fallback");
    return _db;
  } catch {
    throw new Error(
      "No SQLite driver available: runtime lacks node:sqlite and better-sqlite3 is not installed. " +
      "Use Node >= 24 (or 22.5+ with --experimental-sqlite) or install better-sqlite3."
    );
  }
}

export function db(): DbLike {
  if (_db) return _db;
  const file = path.join(DATA_DIR, "cybercurator.db");
  _db = openDriver(file);
  _db!.exec("PRAGMA journal_mode = WAL;");
  _db!.exec("PRAGMA foreign_keys = ON;");
  _db!.exec("PRAGMA busy_timeout = 5000;");
  _db!.exec("PRAGMA synchronous = NORMAL;");
  migrate(_db!);
  _dbLock = true;
  return _db;
}

/** The live handle, for VACUUM INTO in db-sync (call db() first). */
export function driver(): DbLike {
  return db()!;
}

// ─── Schema ────────────────────────────────────────────────────────────────
// Migration strategy: idempotent CREATE TABLE IF NOT EXISTS + additive
// ALTER TABLE ... ADD COLUMN guarded by a migrations table so each column is
// only added once. This keeps upgrades non-destructive.
function migrate(database: DbLike) {
  database.exec(`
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
  `);

  // Additive column migrations (idempotent).
  const applied = new Set(
    (database.prepare("SELECT id FROM schema_migrations").all() as { id: string }[]).map((r) => r.id)
  );
  const addMigration = (id: string, sql: string) => {
    if (applied.has(id)) return;
    try {
      database.exec(sql);
      database.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(id, Date.now());
    } catch (e) {
      // If the column already exists (concurrent boot), ignore.
      console.warn(`[db] migration ${id} skipped: ${(e as Error).message}`);
    }
  };

  addMigration("v2_feed_preferred_provider", "ALTER TABLE feeds ADD COLUMN preferred_provider TEXT;");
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
  media_json: string | null;
  status: string;
  llm_provider: string | null;
  word_count: number | null;
  read_minutes: number | null;
  published_slug: string | null;
  published_at: number | null;
  error: string | null;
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
export function recordProviderStat(
  provider: string,
  model: string | null,
  status: "ok" | "error",
  ms: number | null = null,
  detail: string | null = null
) {
  try {
    db()
      .prepare(
        `INSERT INTO provider_stats (provider, model, status, ms, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(provider, model, status, ms, detail, Date.now());
  } catch {
    // ignore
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

