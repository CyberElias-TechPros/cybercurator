import fs from "node:fs";
import path from "node:path";
import { createHash, createHmac } from "node:crypto";
import { db, DATA_DIR } from "./db";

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

const SNAPSHOT_KEY = "db/cybercurator-latest.db";
const SNAPSHOT_META_KEY = "db/cybercurator-latest.meta.json";

export function dbSyncEnabled(): boolean {
  const flag = process.env.DB_SYNC;
  if (flag === "1") return true;
  if (flag === "0") return false;
  // Auto: enabled on serverless deployments where R2 is the source of truth.
  const hasCreds = !!(process.env.R2_ENDPOINT && process.env.R2_BUCKET && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY);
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
    if (fs.existsSync(file)) return; // persistent volume / first local boot
    try {
      const bytes = await r2Get(SNAPSHOT_KEY);
      if (!bytes) {
        console.warn("[db-sync] no R2 snapshot yet — starting a fresh database");
        return;
      }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes);
      console.log(`[db-sync] restored DB snapshot from R2 (${bytes.length} bytes)`);
    } catch (e) {
      // Restore failure must not crash boot: a blank local DB is still usable,
      // and the next publish will overwrite the stale snapshot.
      console.warn("[db-sync] restore failed, continuing with a fresh database:", (e as Error).message);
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
export async function publishDbSnapshot(): Promise<boolean> {
  if (!dbSyncEnabled()) return true; // local FS is already persistent
  try {
    await ensureDbReady();
    const tmp = localDbFile().replace(/\.db$/, "-snapshot.db");
    db().exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const bytes = fs.readFileSync(tmp);
    try {
      const meta = JSON.stringify({ sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length, at: Date.now() });
      await r2Put(SNAPSHOT_META_KEY, Buffer.from(meta), "application/json");
      await r2Put(SNAPSHOT_KEY, bytes, "application/octet-stream");
      console.log(`[db-sync] published DB snapshot to R2 (${bytes.length} bytes)`);
      return true;
    } finally {
      try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    }
  } catch (e) {
    console.warn("[db-sync] publish failed:", (e as Error).message);
    return false;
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

// ─── R2 SigV4 (shared credential shape with media.ts) ────────────────────

function r2Credentials() {
  const endpoint = process.env.R2_ENDPOINT;
  const bucket = process.env.R2_BUCKET;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secret = process.env.R2_SECRET_ACCESS_KEY;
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

async function r2Get(key: string): Promise<Buffer | null> {
  const { endpoint, bucket } = r2Credentials();
  const host = new URL(endpoint).host;
  const reqPath = `/${bucket}/${key}`;
  const date = new Date();
  const auth = sign("GET", host, reqPath, date, EMPTY_SHA256);
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const res = await fetch(`${endpoint}${reqPath}`, {
    headers: { "x-amz-date": amzDate, "x-amz-content-sha256": EMPTY_SHA256, Authorization: auth },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 GET failed: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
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
  const res = await fetch(`${endpoint}${reqPath}`, {
    method: "PUT",
    body: payload,
    headers: {
      "Content-Type": contentType,
      "x-amz-date": amzDate,
      "x-amz-content-sha256": payloadHash,
      Authorization: auth,
    },
  });
  if (!res.ok) throw new Error(`R2 PUT failed: ${res.status}`);
}
