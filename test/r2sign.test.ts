import { test } from "node:test";
import assert from "node:assert/strict";
import { presignUrl, type R2Creds } from "../src/lib/r2-sign.ts";

const creds: R2Creds = {
  endpoint: "https://acc.r2.cloudflarestorage.com",
  bucket: "vault",
  accessKeyId: "AKIDEXAMPLE",
  secret: "secret123",
};
const now = new Date("2026-12-23T10:00:00Z");

test("presignUrl builds a query-signed PUT URL", () => {
  const url = presignUrl({
    method: "PUT",
    key: "apps/com.x.app/1/u.apk",
    expiresSeconds: 900,
    creds,
    now,
  });
  assert.ok(
    url.startsWith("https://acc.r2.cloudflarestorage.com/vault/apps/com.x.app/1/u.apk?"),
    url
  );
  assert.match(url, /X-Amz-Algorithm=AWS4-HMAC-SHA256/);
  assert.match(url, /X-Amz-Credential=AKIDEXAMPLE%2F20261223%2Fauto%2Fs3%2Faws4_request/);
  assert.match(url, /X-Amz-Date=20261223T100000Z/);
  assert.match(url, /X-Amz-Expires=900/);
  assert.match(url, /X-Amz-SignedHeaders=host/);
  assert.match(url, /X-Amz-Signature=[a-f0-9]{64}/);
});

test("presignUrl is deterministic and key/method-sensitive", () => {
  const a = presignUrl({ method: "GET", key: "apps/a.apk", expiresSeconds: 300, creds, now });
  const b = presignUrl({ method: "GET", key: "apps/a.apk", expiresSeconds: 300, creds, now });
  const c = presignUrl({ method: "GET", key: "apps/b.apk", expiresSeconds: 300, creds, now });
  const d = presignUrl({ method: "PUT", key: "apps/a.apk", expiresSeconds: 300, creds, now });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
});
