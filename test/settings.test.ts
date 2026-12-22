import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseStoredBool } from "../src/lib/utils.ts"; // re-exported by settings.ts

describe("parseStoredBool", () => {
  it("reads canonical 1/0 and legacy true/false strings", () => {
    // Regression: PUT stored "true"/"false" while reads used !== "0",
    // inverting every boolean toggle on save.
    assert.equal(parseStoredBool("1", false), true);
    assert.equal(parseStoredBool("0", true), false);
    assert.equal(parseStoredBool("true", false), true);
    assert.equal(parseStoredBool("false", true), false);
    assert.equal(parseStoredBool("yes", false), true);
    assert.equal(parseStoredBool("off", true), false);
  });

  it("falls back on empty/unknown values", () => {
    assert.equal(parseStoredBool("", true), true);
    assert.equal(parseStoredBool(undefined, false), false);
    assert.equal(parseStoredBool(null, true), true);
    assert.equal(parseStoredBool("garbage", true), true);
    assert.equal(parseStoredBool("garbage", false), false);
  });
});
