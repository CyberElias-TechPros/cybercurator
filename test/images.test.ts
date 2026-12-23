import { test } from "node:test";
import assert from "node:assert/strict";
import { imageSrcSet } from "../src/lib/utils.ts";

test("imageSrcSet builds 640w/1280w descriptors from stored variants", () => {
  assert.equal(
    imageSrcSet("/media/a-640.webp", "/media/a-1280.webp"),
    "/media/a-640.webp 640w, /media/a-1280.webp 1280w"
  );
  assert.equal(imageSrcSet("/media/a-640.webp", null), "/media/a-640.webp 640w");
  assert.equal(imageSrcSet(null, "/media/a-1280.webp"), "/media/a-1280.webp 1280w");
});

test("imageSrcSet is undefined when no variants were generated", () => {
  assert.equal(imageSrcSet(null, null), undefined);
  assert.equal(imageSrcSet(undefined, undefined), undefined);
});
