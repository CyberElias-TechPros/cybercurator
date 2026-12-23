import { createHash, createHmac } from "node:crypto";

/**
 * Minimal SigV4 helpers for binary storage in R2 (store v2, Model B):
 *
 * - `presignUrl` — short-lived query-signed PUT (browser uploads the APK
 *   directly to R2, bypassing serverless request-body limits) and GET
 *   (download redirects) URLs.
 * - `headObjectSize` — header-signed HEAD used at upload-completion time
 *   to verify the object actually landed and learn its true size.
 *
 * Pure functions of (creds, key, method, time) except the HEAD fetch, so
 * presigning is unit-testable. Credentials come from the same env vars
 * as media/db-sync R2 storage.
 */
export interface R2Creds {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secret: string;
}

export function r2CredsFromEnv(): R2Creds {
  const endpoint = process.env.R2_ENDPOINT?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secret = process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secret) {
    throw new Error(
      "R2 credentials missing (R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY)"
    );
  }
  return { endpoint: endpoint.replace(/\/$/, ""), bucket, accessKeyId, secret };
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

function sha256hex(data: string): string {
  return createHash("sha256").update(data).digest("hex");
}

const EMPTY_SHA256 =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

function amzDates(now: Date): { amzDate: string; dateStamp: string; scope: string } {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  return { amzDate, dateStamp, scope: `${dateStamp}/auto/s3/aws4_request` };
}

function signingKey(secret: string, dateStamp: string): Buffer {
  let k = hmac("AWS4" + secret, dateStamp);
  k = hmac(k, "auto");
  k = hmac(k, "s3");
  k = hmac(k, "aws4_request");
  return k;
}

export function presignUrl(args: {
  method: "GET" | "PUT";
  key: string;
  expiresSeconds: number;
  creds: R2Creds;
  now?: Date;
}): string {
  const { method, key, expiresSeconds, creds } = args;
  const { amzDate, dateStamp, scope } = amzDates(args.now ?? new Date());
  const host = new URL(creds.endpoint).host;
  const uri = `/${creds.bucket}/${key}`;
  const params: [string, string][] = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${creds.accessKeyId}/${scope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(expiresSeconds)],
    ["X-Amz-SignedHeaders", "host"],
  ];
  params.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const canonicalQuery = params
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  const canonicalRequest = [
    method,
    uri,
    canonicalQuery,
    `host:${host}\n`,
    "host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const signature = hmac(
    signingKey(creds.secret, dateStamp),
    sha256hex(canonicalRequest)
  ).toString("hex");
  return `${creds.endpoint}${uri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/** Signed HEAD for upload verification. Throws only on network failure;
 *  HTTP statuses are returned for the caller to interpret. */
export async function headObjectSize(
  key: string,
  creds: R2Creds
): Promise<{ status: number; size: number | null }> {
  const { amzDate, dateStamp, scope } = amzDates(new Date());
  const host = new URL(creds.endpoint).host;
  const uri = `/${creds.bucket}/${key}`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${EMPTY_SHA256}\nx-amz-date:${amzDate}\n`;
  const canonicalRequest = ["HEAD", uri, "", canonicalHeaders, signedHeaders, EMPTY_SHA256].join("\n");
  const signature = hmac(
    signingKey(creds.secret, dateStamp),
    sha256hex(canonicalRequest)
  ).toString("hex");
  const res = await fetch(`${creds.endpoint}${uri}`, {
    method: "HEAD",
    headers: {
      "x-amz-date": amzDate,
      "x-amz-content-sha256": EMPTY_SHA256,
      Authorization: `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  });
  const len = res.headers.get("content-length");
  const size = len ? Number(len) : null;
  return { status: res.status, size: Number.isFinite(size) ? size : null };
}
