import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  splitStatements,
  d1ConfigFromEnv,
  d1MissingEnvNames,
  isD1Requested,
  isD1Backend,
  D1Db,
} from "../src/lib/d1.ts";

describe("splitStatements", () => {
  it("splits on top-level semicolons", () => {
    assert.deepEqual(splitStatements("SELECT 1; SELECT 2;"), ["SELECT 1", "SELECT 2"]);
  });

  it("keeps semicolons inside string literals", () => {
    const out = splitStatements("INSERT INTO t VALUES ('a;b'); SELECT 1;");
    assert.equal(out.length, 2);
    assert.match(out[0], /'a;b'/);
    assert.equal(out[1], "SELECT 1");
  });

  it("handles doubled-quote escapes inside strings", () => {
    const out = splitStatements("INSERT INTO t VALUES ('it''s; ok');");
    assert.deepEqual(out, ["INSERT INTO t VALUES ('it''s; ok')"]);
  });

  it("strips line comments and ignores semicolons in them", () => {
    assert.deepEqual(splitStatements("-- comment; here\nSELECT 1;"), ["SELECT 1"]);
  });

  it("strips block comments and drops empty statements", () => {
    assert.deepEqual(splitStatements("/* a; b */ SELECT 1;;"), ["SELECT 1"]);
  });

  it("respects double-quoted identifiers", () => {
    const out = splitStatements('CREATE TABLE "weird;name" (x);');
    assert.deepEqual(out, ['CREATE TABLE "weird;name" (x)']);
  });

  it("keeps a trailing statement without a semicolon", () => {
    assert.deepEqual(splitStatements("SELECT 1"), ["SELECT 1"]);
  });

  it("returns [] for empty input", () => {
    assert.deepEqual(splitStatements("  ; ; "), []);
    assert.deepEqual(splitStatements(""), []);
  });

  it("splits a migrate()-style DDL block", () => {
    const ddl = `
      -- Store v2 catalogue. Phase 1: internal registry + quarantine.
      CREATE TABLE IF NOT EXISTS apps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT DEFAULT 'News;weekly'
      );
      CREATE INDEX IF NOT EXISTS idx_apps_cat ON apps(category);
    `;
    const out = splitStatements(ddl);
    assert.equal(out.length, 2);
    assert.match(out[0], /CREATE TABLE IF NOT EXISTS apps/);
    assert.match(out[0], /'News;weekly'/);
    assert.match(out[1], /CREATE INDEX IF NOT EXISTS idx_apps_cat/);
  });
});

describe("D1 env configuration", () => {
  const KEYS = [
    "CF_ACCOUNT_ID", "CF_API_TOKEN", "D1_DATABASE_ID",
    "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_D1_DATABASE_ID",
    "DB_DRIVER",
  ];
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("returns null and lists all missing vars when unconfigured", () => {
    assert.equal(d1ConfigFromEnv(), null);
    assert.deepEqual(d1MissingEnvNames(), ["CF_ACCOUNT_ID", "D1_DATABASE_ID", "CF_API_TOKEN"]);
    assert.equal(isD1Backend(), false);
  });

  it("parses the primary var names (trimmed)", () => {
    process.env.CF_ACCOUNT_ID = " acct ";
    process.env.D1_DATABASE_ID = "db-123";
    process.env.CF_API_TOKEN = "tok";
    assert.deepEqual(d1ConfigFromEnv(), { accountId: "acct", databaseId: "db-123", token: "tok" });
    assert.deepEqual(d1MissingEnvNames(), []);
  });

  it("honors the CLOUDFLARE_* aliases", () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "a";
    process.env.CLOUDFLARE_D1_DATABASE_ID = "d";
    process.env.CLOUDFLARE_API_TOKEN = "t";
    assert.deepEqual(d1ConfigFromEnv(), { accountId: "a", databaseId: "d", token: "t" });
  });

  it("backend activates only with DB_DRIVER=d1 AND full config", () => {
    process.env.CF_ACCOUNT_ID = "a";
    process.env.D1_DATABASE_ID = "d";
    process.env.CF_API_TOKEN = "t";
    assert.equal(isD1Requested(), false);
    assert.equal(isD1Backend(), false);
    process.env.DB_DRIVER = "d1";
    assert.equal(isD1Requested(), true);
    assert.equal(isD1Backend(), true);
    delete process.env.CF_API_TOKEN;
    assert.equal(isD1Backend(), false); // requested but incomplete → SQLite fallback
  });
});

describe("D1Db wire behavior (stubbed fetch)", () => {
  const realFetch = globalThis.fetch;
  let calls: { url: string; init: { headers?: Record<string, string>; body?: string } }[] = [];

  function jsonResponse(body: unknown, status = 200): Response {
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: () => null },
      json: async () => body,
    } as unknown as Response;
  }

  function stub(responder: (callIndex: number) => Response) {
    calls = [];
    globalThis.fetch = (async (url: unknown, init?: unknown) => {
      const idx = calls.length;
      calls.push({ url: String(url), init: (init ?? {}) as { headers?: Record<string, string>; body?: string } });
      return responder(idx);
    }) as typeof fetch;
  }

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  const db = () => new D1Db({ accountId: "acct-1", databaseId: "db-9", token: "tok-xyz" });

  it("get() posts sql+params to the account/database query URL with bearer auth", async () => {
    stub(() => jsonResponse({ success: true, result: [{ success: true, results: [{ id: 7 }], meta: {} }] }));
    const row = await db().prepare("SELECT * FROM posts WHERE id = ?").get(7);
    assert.deepEqual(row, { id: 7 });
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].url,
      "https://api.cloudflare.com/client/v4/accounts/acct-1/d1/database/db-9/query"
    );
    assert.equal(calls[0].init.headers?.Authorization, "Bearer tok-xyz");
    assert.deepEqual(JSON.parse(calls[0].init.body ?? "{}"), {
      sql: "SELECT * FROM posts WHERE id = ?",
      params: [7],
    });
  });

  it("get() returns undefined when there are no rows; all() returns []", async () => {
    stub(() => jsonResponse({ success: true, result: [{ success: true, results: [], meta: {} }] }));
    assert.equal(await db().prepare("SELECT 1").get(), undefined);
    assert.deepEqual(await db().prepare("SELECT 1").all(), []);
  });

  it("run() maps meta changes/last_row_id to RunResult numbers", async () => {
    stub(() => jsonResponse({ success: true, result: [{ success: true, results: [], meta: { changes: 2, last_row_id: "42" } }] }));
    const r = await db().prepare("INSERT INTO feeds(name) VALUES (?)").run("x");
    assert.deepEqual(r, { changes: 2, lastInsertRowid: 42 });
  });

  it("exec() splits a script and sends one batch request", async () => {
    stub(() => jsonResponse({ success: true, result: [{ success: true, meta: {} }, { success: true, meta: {} }] }));
    await db().exec("CREATE TABLE a (x); CREATE TABLE b (y TEXT DEFAULT 'a;b');");
    assert.equal(calls.length, 1);
    const body = JSON.parse(calls[0].init.body ?? "{}") as { batch?: { sql: string }[] };
    assert.equal(body.batch?.length, 2);
    assert.match(body.batch?.[1].sql ?? "", /DEFAULT 'a;b'/);
  });

  it("normalizes undefined/bigint/boolean params", async () => {
    stub(() => jsonResponse({ success: true, result: [{ success: true, results: [], meta: {} }] }));
    await db().prepare("SELECT ?, ?, ?").all(undefined, 10n, true);
    const body = JSON.parse(calls[0].init.body ?? "{}") as { params?: unknown[] };
    assert.deepEqual(body.params, [null, 10, 1]);
  });

  it("throws with the Cloudflare error detail on success:false", async () => {
    stub(() => jsonResponse({ success: false, errors: [{ code: 7500, message: "near x: syntax error" }] }));
    await assert.rejects(db().prepare("SELECT x").all(), /7500.*syntax error/);
  });

  it("retries once after a 429 and then succeeds", async () => {
    stub((i) =>
      i === 0
        ? jsonResponse({ success: false, errors: [{ message: "rate limited" }] }, 429)
        : jsonResponse({ success: true, result: [{ success: true, results: [{ ok: 1 }], meta: {} }] })
    );
    const row = await db().prepare("SELECT 1").get();
    assert.deepEqual(row, { ok: 1 });
    assert.equal(calls.length, 2);
  });
});
