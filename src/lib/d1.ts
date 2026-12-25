import type { Db, RunResult, Statement } from "./db";

// ─── Cloudflare D1 backend (REST API) ─────────────────────────────────────
// Implements the async Db interface (see db.ts) against a hosted D1
// database over HTTPS: POST /accounts/{id}/d1/database/{id}/query.
//
// Why D1: with the SQLite+R2-snapshot backend every Vercel instance serves
// its own copy of the file and republishes a union merge after writes —
// rows deleted on one instance are resurrected by the merge from another.
// D1 is a single shared database, so a DELETE/UPDATE is simply durable.
//
// Account API quota: the query endpoint shares the account-wide
// 1,200 requests / 5 min limit, so writes are batched (the {batch} form)
// where the interface allows it (exec, migrations) and 429s are retried
// with backoff. Read retries are generous; write retries only replay when
// the request provably did not execute (429) so a write is never applied
// twice after an ambiguous failure.

export interface D1Config {
  accountId: string;
  databaseId: string;
  token: string;
}

function envFirst(...names: string[]): string {
  for (const n of names) {
    const v = process.env[n]?.trim();
    if (v) return v;
  }
  return "";
}

/** Primary env var names, in preference order. */
const ACCOUNT_VARS = ["CF_ACCOUNT_ID", "CLOUDFLARE_ACCOUNT_ID"];
const DATABASE_VARS = ["D1_DATABASE_ID", "CLOUDFLARE_D1_DATABASE_ID"];
const TOKEN_VARS = ["CF_API_TOKEN", "CLOUDFLARE_API_TOKEN"];

export function d1ConfigFromEnv(): D1Config | null {
  const accountId = envFirst(...ACCOUNT_VARS);
  const databaseId = envFirst(...DATABASE_VARS);
  const token = envFirst(...TOKEN_VARS);
  if (!accountId || !databaseId || !token) return null;
  return { accountId, databaseId, token };
}

/** Names of the still-missing primary vars (for operator-facing errors). */
export function d1MissingEnvNames(): string[] {
  const missing: string[] = [];
  if (!envFirst(...ACCOUNT_VARS)) missing.push(ACCOUNT_VARS[0]);
  if (!envFirst(...DATABASE_VARS)) missing.push(DATABASE_VARS[0]);
  if (!envFirst(...TOKEN_VARS)) missing.push(TOKEN_VARS[0]);
  return missing;
}

/** Operator opt-in: DB_DRIVER=d1 (the backend only activates with full config). */
export function isD1Requested(): boolean {
  return (process.env.DB_DRIVER ?? "").trim().toLowerCase() === "d1";
}

/** True when db() serves from D1: requested AND fully configured. */
export function isD1Backend(): boolean {
  return isD1Requested() && d1ConfigFromEnv() !== null;
}

// ─── SQL statement splitting (for multi-statement exec) ───────────────────
/**
 * Split a SQL script into individual statements on top-level semicolons.
 * Single/double/backtick-quoted spans are respected (including ''-style
 * doubled-quote escapes) and -- / /* *\/ comments are stripped, so a
 * semicolon inside a string literal or comment never splits. D1's query
 * endpoint takes one statement per request (or a batch array), unlike
 * node:sqlite's multi-statement exec.
 */
export function splitStatements(sql: string): string[] {
  const out: string[] = [];
  let cur = "";
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const ch = sql[i];
    const next = sql[i + 1] ?? "";
    if (ch === "-" && next === "-") {
      while (i < n && sql[i] !== "\n") i++;
      cur += " ";
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < n && !(sql[i] === "*" && sql[i + 1] === "/")) i++;
      i = Math.min(n, i + 2);
      cur += " ";
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const q = ch;
      cur += ch;
      i++;
      while (i < n) {
        cur += sql[i];
        if (sql[i] === q) {
          if (sql[i + 1] === q) {
            cur += sql[i + 1];
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === ";") {
      const stmt = cur.trim();
      if (stmt) out.push(stmt);
      cur = "";
      i++;
      continue;
    }
    cur += ch;
    i++;
  }
  const tail = cur.trim();
  if (tail) out.push(tail);
  return out;
}

// ─── D1 REST plumbing ─────────────────────────────────────────────────────

interface D1StatementInput {
  sql: string;
  params: (string | number | null)[];
}

interface D1ResultItem {
  success?: boolean;
  results?: Record<string, unknown>[];
  meta?: {
    changes?: number;
    last_row_id?: number | string;
    rows_read?: number;
    rows_written?: number;
  };
  error?: string;
}

interface D1Response {
  success: boolean;
  errors?: { code?: number; message?: string }[];
  result?: D1ResultItem[];
}

function normalizeParam(v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number" || typeof v === "string") return v;
  if (v instanceof Date) return v.getTime();
  return String(v);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function summarizeErrors(json: D1Response, status: number): string {
  const parts: string[] = [];
  for (const e of json.errors ?? []) {
    parts.push(e.code ? `[${e.code}] ${e.message ?? ""}` : (e.message ?? "unknown error"));
  }
  for (const r of json.result ?? []) {
    if (r.success === false && r.error) parts.push(r.error);
  }
  return `D1 request failed (HTTP ${status}): ${parts.length ? parts.join("; ") : "no error detail"}`;
}

export class D1Db implements Db {
  private readonly cfg: D1Config;
  private readonly url: string;

  constructor(cfg: D1Config) {
    this.cfg = cfg;
    this.url = `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/d1/database/${cfg.databaseId}/query`;
  }

  /**
   * POST a body to the query endpoint. `ambiguousRetry` (reads) also
   * retries network errors / 5xx; writes pass false and only retry 429
   * (where the request provably never executed).
   */
  private async request(body: unknown, ambiguousRetry: boolean): Promise<D1Response> {
    const maxAttempts = 4;
    let lastError: Error | null = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let res: Response;
      try {
        res = await fetch(this.url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.cfg.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });
      } catch (e) {
        lastError = e instanceof Error ? e : new Error(String(e));
        if (!ambiguousRetry || attempt === maxAttempts) break;
        await sleep(Math.min(4000, 300 * 2 ** (attempt - 1)) + Math.random() * 150);
        continue;
      }
      if (res.status === 429) {
        lastError = new Error("D1 rate limited (HTTP 429)");
        if (attempt === maxAttempts) break;
        const retryAfter = Number(res.headers.get("retry-after") ?? "");
        const wait = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(10_000, retryAfter * 1000)
          : Math.min(4000, 300 * 2 ** (attempt - 1)) + Math.random() * 150;
        await sleep(wait);
        continue;
      }
      const json = (await res.json().catch(() => null)) as D1Response | null;
      if (!res.ok || !json || json.success === false) {
        lastError = new Error(
          json ? summarizeErrors(json, res.status) : `D1 request failed (HTTP ${res.status}, non-JSON response)`
        );
        if (res.status >= 500 && ambiguousRetry && attempt < maxAttempts) {
          await sleep(Math.min(4000, 300 * 2 ** (attempt - 1)) + Math.random() * 150);
          continue;
        }
        break;
      }
      return json;
    }
    throw lastError ?? new Error("D1 request failed");
  }

  private async queryOne(stmt: D1StatementInput, ambiguousRetry: boolean): Promise<D1ResultItem> {
    const json = await this.request({ sql: stmt.sql, params: stmt.params }, ambiguousRetry);
    const item = json.result?.[0];
    if (!item) throw new Error("D1 returned no result for query");
    if (item.success === false) {
      throw new Error(summarizeErrors({ success: false, result: [item] }, 200));
    }
    return item;
  }

  /** Run many statements in as few requests as possible (chunks of 100). */
  async batch(statements: D1StatementInput[]): Promise<void> {
    const CHUNK = 100;
    for (let i = 0; i < statements.length; i += CHUNK) {
      const slice = statements.slice(i, i + CHUNK);
      const json = await this.request(
        { batch: slice.map((s) => ({ sql: s.sql, params: s.params })) },
        false
      );
      const items = json.result ?? [];
      const failed = items.find((r) => r.success === false);
      if (failed) {
        throw new Error(summarizeErrors({ success: false, result: [failed] }, 200));
      }
    }
  }

  prepare(sql: string): Statement {
    const params = (...p: unknown[]): (string | number | null)[] => p.map(normalizeParam);
    return {
      get: async (...p: unknown[]) => {
        const item = await this.queryOne({ sql, params: params(...p) }, true);
        return item.results?.[0];
      },
      all: async (...p: unknown[]) => {
        const item = await this.queryOne({ sql, params: params(...p) }, true);
        return (item.results ?? []) as unknown[];
      },
      run: async (...p: unknown[]): Promise<RunResult> => {
        const item = await this.queryOne({ sql, params: params(...p) }, false);
        return {
          changes: Number(item.meta?.changes ?? 0),
          lastInsertRowid: Number(item.meta?.last_row_id ?? 0),
        };
      },
    };
  }

  async exec(sql: string): Promise<void> {
    const statements = splitStatements(sql).map((s) => ({ sql: s, params: [] as (string | number | null)[] }));
    if (statements.length === 0) return;
    await this.batch(statements);
  }
}
