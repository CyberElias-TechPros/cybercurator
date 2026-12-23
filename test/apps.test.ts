import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidPackageName, isValidSha256 } from "../src/lib/utils.ts";

test("isValidPackageName accepts well-formed Android application ids", () => {
  for (const ok of ["com.example.app", "org.mozilla.firefox", "a.b", "com.example_app1.ndk"]) {
    assert.equal(isValidPackageName(ok), true, ok);
  }
});

test("isValidPackageName rejects malformed ids", () => {
  for (const bad of ["", "app", "1com.example", "com.example.", ".com.example", "com.1example", "com example app", "com/example"]) {
    assert.equal(isValidPackageName(bad), false, bad);
  }
});

test("isValidSha256 accepts 64 hex chars only", () => {
  assert.equal(isValidSha256("a".repeat(64)), true);
  assert.equal(isValidSha256("ABCDEF0123".repeat(6) + "abcd"), true);
  assert.equal(isValidSha256("a".repeat(63)), false);
  assert.equal(isValidSha256("g".repeat(64)), false);
  assert.equal(isValidSha256(""), false);
});
