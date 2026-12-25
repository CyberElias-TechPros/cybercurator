import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createHash, createHmac } from "node:crypto";
import { db, DATA_DIR } from "./db";
import { safeFetch } from "./ssrf";
import { isD1Backend } from "./d1";

/**
 * DB persistence for ephemeral (serverless) filesystems.
 *
 * Vercel's function filesystem is wiped on every cold start, so the SQLite
 * file cannot be the source of truth. When Cloudflare R2 is configured, this
 * module keeps a consistent DB snapshot in the bucket:
 *
 *   restore  — on boot, if the local DB file is missing, download the latest
 *              snapshot from R2 and open that instead of a blank database.
 *   publish  — after a curation run (or admin write), `VACUUM INTO` a clean
 *              single-file copy and upload it.
 *
 * This is optional and best-effort in both directions: with no R2
 * credentials the app runs on the local filesystem exactly as before
 * (self-hosted VPS / home server with a persistent volume).
 *
 * Env (same credentials as media R2 storage):
 *   R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 *   DB_SYNC            1 = force on · 0 = force off · unset = auto
 *                      (auto: on when deployed to Vercel with R2 creds set)
 */

// The snapshot lives alongside media in the same bucket by default, but a
// PUBLIC bucket would expose the full DB (incl. the Telegram token in
// settings). Operators should point DB_SNAPSHOT_KEY at a private prefix
// (or a different bucket) — the app only needs the key to differ.
const SNAPSHOT_KEY = process.env.DB_SNAPSHOT_KEY?.trim() || "db/cybercurator-latest.db";
const SNAPSHOT_META_KEY = SNAPSHOT_KEY.replace(/\.db$/, "") + ".meta.json";

/** sha256 of the remote snapshot this process last restored or published. */
let knownRemoteSha: string | null = null;

/** Outcome of the most recent publish attempt by this process (health UI). */
let lastPublish: { ok: boolean; at: number; error: string | null } | null = null;

/** Last restore / meta-fetch failure messages (sanitized: URLs/hosts only,
 *  never credentials) so /api/health can say WHY sync is unhealthy. */
let lastRestoreError: string | null = null;
let lastMetaError: string | null = null;

function recordSyncError(message: string): void {
  // Surface persistence failures where the operator actually looks
  // (/admin/errors) instead of only the function console, where
  // serverless logs are easy to miss. Best-effort: never throw.
  // Fire-and-forget: the DB client is async now, but callers must not
  // block (or fail) on this diagnostic write.
  void (async () => {
    try {
      const d = await db();
      await d
        .prepare("INSERT INTO error_events (created_at, message, path, route) VALUES (?, ?, ?, ?)")
        .run(Date.now(), message.slice(0, 500), "db-sync", "db-sync");
    } catch { /* ignore */ }
  })();
}

const MERGE_TABLES = ["feeds", "posts", "settings", "runs", "provider_stats", "schema_migrations", "apps", "app_versions", "error_events"] as const;

async function fetchSnapshotMeta(): Promise<{ sha256: string; bytes: number; at: number } | null> {
  const raw = await r2Get(SNAPSHOT_META_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw.toString("utf8")) as { sha256?: string; bytes?: number; at?: number };
    if (parsed && typeof parsed.sha256 === "string") {
      return { sha256: parsed.sha256, bytes: Number(parsed.bytes ?? 0), at: Number(parsed.at ?? 0) };
    }
  } catch {}
  return null;
}

/**
 * Merge a downloaded snapshot INTO the local DB (INSERT OR IGNORE per row,
 * local rows win on conflict). Used when a local file already exists —
 * the old behaviour silently kept the local file and discarded everything
 * the remote snapshot had that this instance never saw (or vice versa).
 */
async function mergeSnapshotIntoLocal(snapshotFile: string, localFile: string): Promise<void> {
  const snap = new DatabaseSync(snapshotFile, { readOnly: true });
  try {
    const local = await db();
    await local.exec(`ATTACH DATABASE '${snapshotFile.replace(/'/g, "''")}' AS snap`);
    try {
      for (const table of MERGE_TABLES) {
        try {
          await local.exec(`INSERT OR IGNORE INTO main.${table} SELECT * FROM snap.${table}`);
        } catch (e) {
          console.warn(`[db-sync] merge of table ${table} skipped: ${(e as Error).message}`);
        }
      }
    } finally {
      await local.exec("DETACH DATABASE snap");
    }
  } finally {
    snap.close();
  }
  void localFile;
}

export function dbSyncEnabled(): boolean {
  // On the D1 backend there is no local file to snapshot: D1 itself is
  // durable and shared, so restore/publish are skipped entirely. (The
  // copy-over migration endpoint still reads the last R2 snapshot via
  // downloadSnapshotBytes below, before DB_DRIVER is flipped.)
  if (isD1Backend()) return false;
  const flag = process.env.DB_SYNC;
  if (flag === "1") return true;
  if (flag === "0") return false;
  // Auto: enabled on serverless deployments where R2 is the source of truth.
  const hasCreds = !!(process.env.R2_ENDPOINT?.trim() && process.env.R2_BUCKET?.trim() && process.env.R2_ACCESS_KEY_ID?.trim() && process.env.R2_SECRET_ACCESS_KEY?.trim());
  if (process.env.VERCEL && hasCreds) return true;
  return false;
}

function localDbFile(): string {
  return path.join(DATA_DIR, "cybercurator.db");
}

// ─── Restore (boot path) ─────────────────────────────────────────────────

let _restore: Promise<void> | null = null;

/**
 * Ensure the local SQLite file exists before first use. No-op when the file
 * is already there or when DB sync is off. Safe to call from every entry
 * point; the actual fetch runs at most once per process.
 */
export function ensureDbReady(): Promise<void> {
  if (_restore) return _restore;
  _restore = (async () => {
    if (!dbSyncEnabled()) return;
    const file = localDbFile();
    const localExists = fs.existsSync(file) && fs.statSync(file).size > 0;
    try {
      const bytes = await r2Get(SNAPSHOT_KEY);
      if (!bytes) {
        if (!localExists) console.warn("[db-sync] no R2 snapshot yet — starting a fresh database");
        return;
      }
      // Verify integrity against the sidecar BEFORE trusting the bytes.
      // The meta file was previously written but never checked, so a
      // truncated/corrupted upload would silently become the database.
      const meta = await fetchSnapshotMeta().catch(() => null);
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (meta && meta.sha256 !== digest) {
        console.error(
          `[db-sync] snapshot integrity check FAILED (meta ${meta.sha256.slice(0, 12)}… vs actual ${digest.slice(0, 12)}…) — refusing to restore`
        );
        return;
      }
      knownRemoteSha = digest;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (!localExists) {
        fs.writeFileSync(file, bytes);
        console.log(`[db-sync] restored DB snapshot from R2 (${bytes.length} bytes)`);
      } else {
        // Local file exists (warm instance / prior boot): merge rather than
        // overwrite or discard, so rows written by other instances survive.
        const tmpSnap = file.replace(/\.db$/, "-restore.db");
        fs.writeFileSync(tmpSnap, bytes);
        try {
          await mergeSnapshotIntoLocal(tmpSnap, file);
          console.log(`[db-sync] merged R2 snapshot into local DB (${bytes.length} bytes)`);
        } finally {
          try { fs.unlinkSync(tmpSnap); } catch { /* ignore */ }
        }
      }
    } catch (e) {
      // Restore failure must not crash boot: a blank local DB is still usable,
      // and the next publish will overwrite the stale snapshot.
      const msg = (e as Error).message;
      console.warn("[db-sync] restore failed, continuing with a fresh database:", msg);
      lastRestoreError = msg;
      recordSyncError(`[db-sync] restore failed: ${msg}`);
    }
  })();
  return _restore;
}

// ─── Publish (post-run path) ─────────────────────────────────────────────

/**
 * Snapshot the live database into a clean single file (VACUUM INTO) and
 * upload it to R2. Best-effort: returns false instead of throwing so a
 * snapshot failure never blocks the curation pipeline.
 */
/** Merge the current remote snapshot into the local DB (INSERT OR IGNORE
 *  semantics: local rows win, remote-only rows are added) and adopt its
 *  digest as known. Used to heal after another instance published first. */
async function mergeRemoteIntoLocal(): Promise<boolean> {
  try {
    const bytes = await r2Get(SNAPSHOT_KEY);
    if (!bytes) return false;
    const file = localDbFile();
    const tmpSnap = file.replace(/\.db$/, "-restore.db");
    fs.writeFileSync(tmpSnap, bytes);
    try {
      await mergeSnapshotIntoLocal(tmpSnap, file);
    } finally {
      try { fs.unlinkSync(tmpSnap); } catch { /* ignore */ }
    }
    knownRemoteSha = createHash("sha256").update(bytes).digest("hex");
    return true;
  } catch (e) {
    console.warn("[db-sync] merge-heal failed:", (e as Error).message);
    return false;
  }
}

async function publishOnce(): Promise<boolean> {
  if (!dbSyncEnabled()) return true; // local FS is already persistent
  try {
    await ensureDbReady();
    const makeSnapshot = async (): Promise<Buffer> => {
      const tmp = localDbFile().replace(/\.db$/, "-snapshot.db");
      await (await db()).exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
      try {
        return fs.readFileSync(tmp);
      } finally {
        try { fs.unlinkSync(tmp); } catch { /* ignore */ }
      }
    };
    let bytes = await makeSnapshot();
    // Lost-update guard: if the remote snapshot changed since this
    // process last restored/published (another instance won the race),
    // merge it in and publish the union instead of overwriting blindly.
    // Skipping WITHOUT adopting the remote digest (the old behavior)
    // permanently poisoned the instance: every later publish kept
    // failing the guard and its writes (settings saves included) were
    // silently lost when the instance recycled.
    // Distinguish "no snapshot exists" (404 -> null) from "meta fetch
    // failed" (transient R2 error). Conflating the two would let a publish
    // during a transient outage blind-overwrite the good snapshot.
    let remote: { sha256: string; bytes: number; at: number } | null = null;
    let remoteUnknown = false;
    try {
      remote = await fetchSnapshotMeta();
    } catch {
      remoteUnknown = true;
    }
    // Heal whenever the remote is not the snapshot we last synced —
    // including knownRemoteSha === null (this instance never restored,
    // e.g. its boot restore failed): publishing in that state would
    // blind-overwrite the remote with a fresh/partial local DB.
    if (remoteUnknown || (remote && remote.sha256 !== knownRemoteSha)) {
      console.warn("[db-sync] remote snapshot changed externally — merging and retrying publish");
      if (await mergeRemoteIntoLocal()) {
        bytes = await makeSnapshot();
      } else {
        lastPublish = { ok: false, at: Date.now(), error: "remote snapshot changed externally (lost-update guard)" };
        recordSyncError("[db-sync] publish skipped: remote snapshot changed externally (lost-update guard)");
        return false;
      }
    }
    const digest = createHash("sha256").update(bytes).digest("hex");
    const meta = JSON.stringify({ sha256: digest, bytes: bytes.length, at: Date.now() });
    await r2Put(SNAPSHOT_META_KEY, Buffer.from(meta), "application/json");
    await r2Put(SNAPSHOT_KEY, bytes, "application/octet-stream");
    knownRemoteSha = digest;
    lastPublish = { ok: true, at: Date.now(), error: null };
    console.log(`[db-sync] published DB snapshot to R2 (${bytes.length} bytes)`);
    return true;
  } catch (e) {
    const msg = (e as Error).message;
    console.warn("[db-sync] publish failed:", msg);
    lastPublish = { ok: false, at: Date.now(), error: msg };
    recordSyncError(`[db-sync] publish failed: ${msg}`);
    return false;
  }
}

/** Serialize publishes so concurrent writes can't interleave VACUUM/PUT
 *  (or race a heal-merge halfway through). Extra callers queue behind the
 *  in-flight publish, then snapshot the freshest DB state. */
let publishInFlight: Promise<boolean> | null = null;

export async function publishDbSnapshot(): Promise<boolean> {
  if (publishInFlight) {
    try { await publishInFlight; } catch { /* the queued publish supersedes it */ }
  }
  const mine = publishOnce();
  publishInFlight = mine;
  try {
    return await mine;
  } finally {
    // Identity check: a caller that queued behind us may already have
    // registered its own publish — never clobber its slot.
    if (publishInFlight === mine) publishInFlight = null;
  }
}

/**
 * Fire-and-forget snapshot for admin write routes. Always returns (never
 * throws, never blocks the response) — a snapshot failure must not turn a
 * successful write into a 500. No-op on a persistent local filesystem.
 */
export function sync(): Promise<void> {
  return publishDbSnapshot().then(() => undefined).catch(() => undefined);
}

// ─── Status (health endpoint) ────────────────────────────────────────────

export interface DbSyncStatus {
  enabled: boolean;
  last_publish_ok: boolean | null;
  last_publish_at: number | null;
  last_publish_error: string | null;
  restore_error: string | null;
  meta_error: string | null;
  /** Hostname from R2_ENDPOINT (not a secret) — helps operators spot a
   *  misconfigured endpoint (expect `<account>.r2.cloudflarestorage.com`). */
  snapshot_host: string | null;
}

export function getDbSyncStatus(): DbSyncStatus {
  let snapshotHost: string | null = null;
  const ep = process.env.R2_ENDPOINT?.trim() ?? "";
  if (ep) {
    try {
      snapshotHost = new URL(ep).host;
    } catch {
      snapshotHost = "(invalid R2_ENDPOINT)";
    }
  }
  return {
    enabled: dbSyncEnabled(),
    last_publish_ok: lastPublish?.ok ?? null,
    last_publish_at: lastPublish?.at ?? null,
    last_publish_error: lastPublish?.error ?? null,
    restore_error: lastRestoreError,
    meta_error: lastMetaError,
    snapshot_host: snapshotHost,
  };
}

/**
 * Best-effort remote snapshot meta for the health endpoint. Returns
 * reachable=false on any error/timeout so a sick R2 endpoint degrades
 * the health payload instead of hanging it.
 */
export async function getRemoteSnapshotMeta(
  timeoutMs = 2500
): Promise<{ meta: { sha256: string; bytes: number; at: number } | null; reachable: boolean }> {
  if (!dbSyncEnabled()) return { meta: null, reachable: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const TIMED_OUT = Symbol("timeout");
    const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs);
    });
    const raced = await Promise.race([fetchSnapshotMeta(), timeout]);
    if (timer) clearTimeout(timer);
    if (raced === TIMED_OUT) {
      lastMetaError = `snapshot meta timed out after ${timeoutMs}ms`;
      return { meta: null, reachable: false };
    }
    lastMetaError = null;
    return { meta: raced, reachable: true };
  } catch (e) {
    if (timer) clearTimeout(timer);
    lastMetaError = (e as Error).message;
    return { meta: null, reachable: false };
  }
}

// ─── R2 SigV4 (shared credential shape with media.ts) ────────────────────

function r2Credentials() {
  // Trim defensively: a trailing space/newline from a dashboard paste
  // silently breaks SigV4 (403 SignatureDoesNotMatch) even with a
  // correct key pair.
  const endpoint = process.env.R2_ENDPOINT?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secret = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secret) {
    throw new Error("R2 credentials missing (R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY)");
  }
  return { endpoint: endpoint.replace(/\/$/, ""), bucket, accessKeyId, secret };
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

function sign(method: string, host: string, path: string, date: Date, payloadHash: string): string {
  const { accessKeyId, secret } = r2Credentials();
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const region = "auto";
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [method, path, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, createHash("sha256").update(canonicalRequest).digest("hex")].join("\n");
  let k = hmac("AWS4" + secret, dateStamp);
  k = hmac(k, region);
  k = hmac(k, "s3");
  k = hmac(k, "aws4_request");
  const signature = hmac(k, stringToSign).toString("hex");
  return `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
}

const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

/** Extract S3 <Code>/<Message> from an R2 error body (no credentials). */
async function readErrorDetail(res: { text(): Promise<string> }): Promise<string> {
  try {
    const text = (await res.text()).slice(0, 1000);
    const code = text.match(/<Code>([^<]+)<\/Code>/)?.[1];
    if (code) return ` ${code}`;
    const msg = text.match(/<Message>([^<]+)<\/Message>/)?.[1];
    return msg ? ` ${msg.slice(0, 120)}` : "";
  } catch {
    return "";
  }
}

async function r2Get(key: string): Promise<Buffer | null> {
  const { endpoint, bucket } = r2Credentials();
  const host = new URL(endpoint).host;
  const reqPath = `/${bucket}/${key}`;
  const date = new Date();
  const auth = sign("GET", host, reqPath, date, EMPTY_SHA256);
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const res = await safeFetch(`${endpoint}${reqPath}`, {
    headers: { "x-amz-date": amzDate, "x-amz-content-sha256": EMPTY_SHA256, Authorization: auth },
    // The R2 endpoint is operator configuration; allowHosts skips the
    // public-IP check for it while safeFetch still pins/validates redirects.
    ssrf: { allowHosts: [new URL(endpoint).hostname] },
    maxBytes: 200_000_000,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 GET failed: ${res.status}${await readErrorDetail(res)}`);
  const chunks: Buffer[] = [];
  if (res.body) {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
    }
  }
  return Buffer.concat(chunks);
}

/**
 * Download the current R2 snapshot bytes (null when no snapshot exists).
 * Used by the D1 copy-over migration endpoint to source the copy from the
 * canonical snapshot. Deliberately NOT gated on dbSyncEnabled(): the
 * migration runs while D1 is configured but not yet the live backend, and
 * may re-run (with force) after cutover to re-copy from the snapshot.
 */
export async function downloadSnapshotBytes(): Promise<Buffer | null> {
  return r2Get(SNAPSHOT_KEY);
}

async function r2Put(key: string, body: Buffer, contentType: string): Promise<void> {
  const { endpoint, bucket } = r2Credentials();
  const host = new URL(endpoint).host;
  const reqPath = `/${bucket}/${key}`;
  const payloadHash = createHash("sha256").update(body).digest("hex");
  const date = new Date();
  const auth = sign("PUT", host, reqPath, date, payloadHash);
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  // A plain copy over a fresh ArrayBuffer so fetch's BodyInit typing accepts it.
  const payload = (body.buffer as ArrayBuffer).slice(body.byteOffset, body.byteOffset + body.byteLength);
  const res = await safeFetch(`${endpoint}${reqPath}`, {
    method: "PUT",
    body: payload,
    headers: {
      "Content-Type": contentType,
      "x-amz-date": amzDate,
      "x-amz-content-sha256": payloadHash,
      Authorization: auth,
    },
    ssrf: { allowHosts: [new URL(endpoint).hostname] },
    maxBytes: 10_000_000,
  });
  if (!res.ok) throw new Error(`R2 PUT failed: ${res.status}${await readErrorDetail(res)}`);
}
